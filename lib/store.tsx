// Locality Civic Portal — store.
//
// TWO MODES, one UI and one data model:
// - DEMO mode (no Firebase config): all state lives here and persists to
//   localStorage, so every flow works end-to-end offline. Demo login uses
//   the demo accounts in lib/seed.ts.
// - LIVE mode (Firebase config present in .env.local): Auth is real Firebase
//   Auth, and complaints / contractors / workAlerts / approvals / users come
//   from Firestore via onSnapshot (see lib/live.ts). Writes go to Firestore;
//   onSnapshot then reflects them back. Notifications stay local/in-memory
//   in both modes — they are not a Firestore collection.
// Priority scoring is unchanged and client-side (lib/priority.ts).
// Photos: NO Firebase Storage (Blaze billing required — deliberately
// skipped). photoName / afterPhotoName stay file-name references in live
// mode; real upload is a Phase 2 item.

"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { auth, db, firebaseReady } from "./firebase";
import {
  liveApproveAccount,
  liveAssign,
  liveGetUserProfile,
  liveMeToo,
  livePatchComplaint,
  livePostAlert,
  liveRaiseComplaint,
  liveReject,
  liveRequestRoleChange,
  liveSendMessage,
  liveSignup,
  liveUpdateProfile,
  subscribeCollection,
} from "./live";
import { ALL_BENGALURU, DEFAULT_LOCALITY_ID, getLocality, resolveLocality } from "./localities";
import { getLivePosition } from "./geolocation";
import type {
  ApprovalRequest,
  Complaint,
  Contractor,
  DemoUser,
  LoginType,
  Notification,
  Role,
  Trade,
  WorkAlert,
} from "./types";
import { CATEGORY_TRADE, SLA_DAYS } from "./types";
import { computePriority, findDuplicates, suggestNextContractor } from "./priority";
import {
  DEMO_USERS,
  SEED_ALERTS,
  SEED_APPROVALS,
  SEED_COMPLAINTS,
  SEED_CONTRACTORS,
  SEED_NOTIFICATIONS,
} from "./seed";

export interface RaiseInput {
  category: Complaint["category"];
  title: string;
  description: string;
  severity: Complaint["severity"];
  area: string;
  landmark: string;
  lat: number;
  lng: number;
  photoName: string | null;
  prerequisites: string[];
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  /** Public sign-up only — officer accounts are created by the portal admin. */
  role: "resident" | "social_worker" | "contractor";
  locality: string;
  /** v2: locality id from lib/localities.ts (dropdown / GPS). */
  localityId?: string;
  /** v2: how the locality was resolved. */
  localitySource?: "gps" | "manual" | "nearest";
  /** ID proof / reason — required for social worker and contractor. */
  idProof: string;
  /** Contractor only. */
  trade?: Trade;
  /** Contractor only. */
  phone?: string;
}

interface Store {
  user: DemoUser | null;
  users: DemoUser[];
  complaints: Complaint[];
  contractors: Contractor[];
  alerts: WorkAlert[];
  approvals: ApprovalRequest[];
  notifications: Notification[];
  demoMode: boolean;
  /** Live-mode write failures surface here (TopBar shows them). Null in demo mode. */
  liveError: string | null;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string; user?: DemoUser }>;
  signup: (input: SignupInput) => Promise<{ ok: boolean; error?: string; pending?: boolean; user?: DemoUser }>;
  logout: () => void;
  raiseComplaint: (input: RaiseInput) => { id: string; duplicates: number; ok: boolean; error?: string };
  mergeInto: (newId: string, targetId: string) => void;
  meToo: (id: string) => { ok: boolean; already?: boolean; count?: number };
  meTooIds: string[];
  assign: (complaintId: string, contractorId: string, deadline: string, prereqLabels: string[]) => void;
  acceptWork: (complaintId: string) => void;
  rejectWork: (complaintId: string, reason: string) => { suggested: Contractor | null };
  updateProgress: (complaintId: string, pct: number, note: string) => void;
  submitCompleted: (complaintId: string, afterPhotoName: string | null) => void;
  verifySocialWorker: (complaintId: string, result: "done" | "not_done", afterPhotoName: string | null) => void;
  residentDecision: (complaintId: string, decision: "confirmed" | "disputed") => void;
  officerRequeue: (complaintId: string) => void;
  sendMessage: (complaintId: string, text: string) => void;
  postAlert: (a: Omit<WorkAlert, "id" | "postedAt" | "postedBy" | "postedByRole">) => void;
  approveAccount: (approvalId: string, approve: boolean) => void;
  /** v2 — locality feed: the locality the current feed is showing
      (a locality id, or 'all' for All Bengaluru). Defaults to the
      locality stored on the user's profile at signup/login — never
      re-resolved silently on load. */
  viewLocalityId: string;
  setViewLocality: (id: string) => void;
  /** v2: the user's last GPS fix (lat/lng/accuracy), for the map. */
  userPosition: { lat: number; lng: number; accuracy: number } | null;
  /** v2: GPS refresh — resolves the live location; if it is a different
      locality from the profile, it does NOT switch yet — it returns the
      candidate and the UI asks the user to confirm. */
  refreshMyLocation: () => Promise<{ ok: boolean; error?: string; localityId?: string; same?: boolean; source?: "gps" | "nearest" }>;
  pendingLocalitySwitch: { localityId: string; source: "gps" | "nearest"; distanceKm: number; accuracy: number } | null;
  confirmLocalitySwitch: () => Promise<void>;
  clearPendingLocalitySwitch: () => void;
  /** v2: update own profile (name / phone / locality). */
  updateProfile: (input: { name?: string; phone?: string; localityId?: string; localitySource?: "gps" | "manual" | "nearest" }) => Promise<{ ok: boolean; error?: string }>;
  /** v2: request a role change (e.g. resident -> social_worker). Creates a
      pending approvals doc; the user keeps their current role until an
      officer approves. Officer role can never be requested here. */
  requestRoleChange: (input: { requestedRole: Exclude<Role, "officer">; idProof: string; trade?: Trade; phone?: string }) => Promise<{ ok: boolean; error?: string }>;
  markNotificationsRead: () => void;
  resetDemo: () => void;
  priorityOf: (c: Complaint) => ReturnType<typeof computePriority>;
}

const Ctx = createContext<Store | null>(null);
const LS_KEY = "lcp-demo-v1";
const isLive = firebaseReady && db !== null;

function nowIso(): string {
  return new Date().toISOString();
}

function load<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(`${LS_KEY}-${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>(SEED_COMPLAINTS);
  const [contractors, setContractors] = useState<Contractor[]>(SEED_CONTRACTORS);
  const [alerts, setAlerts] = useState<WorkAlert[]>(SEED_ALERTS);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(SEED_APPROVALS);
  const [notifications, setNotifications] = useState<Notification[]>(SEED_NOTIFICATIONS);
  const [users, setUsers] = useState<DemoUser[]>(DEMO_USERS);
  const [hydrated, setHydrated] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  // "Me too" is once per user per complaint (demo mode: per login session;
  // live mode: also enforced by the complaints/{id}/meToo/{uid} doc).
  // Without this, one person could click it repeatedly and inflate the
  // affected count — and with no feedback it looked like nothing happened.
  const [meTooIds, setMeTooIds] = useState<string[]>([]);
  // v2 — locality feed state.
  const [viewLocalityId, setViewLocalityId] = useState<string>(DEFAULT_LOCALITY_ID);
  const [userPosition, setUserPosition] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [pendingLocalitySwitch, setPendingLocalitySwitch] = useState<{ localityId: string; source: "gps" | "nearest"; distanceKm: number; accuracy: number } | null>(null);

  // --- LIVE: restore the Firebase Auth session + its portal profile. ---
  useEffect(() => {
    if (!isLive || !auth || !db) return;
    // Local const: TS cannot narrow the mutable module-level `db` inside
    // the nested onAuthStateChanged callback, so capture it here.
    const liveDb = db;
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setMeTooIds([]);
        return;
      }
      liveGetUserProfile(liveDb, fbUser.uid)
        .then((profile) => {
          if (!profile) {
            setLiveError(
              "Signed in to Firebase Auth, but no users/{uid} profile was found. Run the seed script once: npm run seed:firestore"
            );
            setUser(null);
            return;
          }
          if (!profile.approved) {
            setUser(null);
            setMeTooIds([]);
            return;
          }
          setUser(profile);
          setMeTooIds(profile.meTooIds ?? []);
        })
        .catch((e: unknown) => setLiveError(`Could not load your portal profile: ${String(e)}`));
    });
    return unsub;
  }, []);

  // v2: when the signed-in user (or their stored locality) changes, the
  // feed follows the stored locality — the "previously located one".
  // The user can still switch the view with the locality switcher, or
  // refresh their live location; that never happens silently here.
  useEffect(() => {
    if (user?.localityId) setViewLocalityId(user.localityId);
    else if (user) setViewLocalityId(DEFAULT_LOCALITY_ID);
  }, [user?.id, user?.localityId]);

  // --- LIVE: real-time Firestore reads. First snapshot replaces seed data.
  // complaints / contractors / workAlerts are public to read, so everyone
  // subscribes. users / approvals are signed-in-only in the rules, so
  // they are only subscribed once someone is signed in (otherwise a guest
  // on the public home page would get permission-denied listener errors).
  useEffect(() => {
    if (!isLive || !db) return;
    const unsubs = [
      subscribeCollection<Complaint>(db, "complaints", (rows) => setComplaints(rows)),
      subscribeCollection<Contractor>(db, "contractors", (rows) => setContractors(rows)),
      subscribeCollection<WorkAlert>(db, "workAlerts", (rows) => setAlerts(rows)),
    ];
    if (user) {
      unsubs.push(
        subscribeCollection<ApprovalRequest>(db, "approvals", (rows) => setApprovals(rows)),
        subscribeCollection<DemoUser>(db, "users", (rows) =>
          setUsers(rows.map((u) => ({ ...u, password: "" })))
        )
      );
    }
    return () => unsubs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // --- DEMO only: hydrate from localStorage. Skipped entirely in live mode. ---
  useEffect(() => {
    if (isLive) {
      setHydrated(true);
      return;
    }
    setComplaints(load("complaints", SEED_COMPLAINTS));
    setContractors(load("contractors", SEED_CONTRACTORS));
    setAlerts(load("alerts", SEED_ALERTS));
    setApprovals(load("approvals", SEED_APPROVALS));
    setNotifications(load("notifications", SEED_NOTIFICATIONS));
    // Demo sign-ups must survive a reload too — users were not persisted
    // before, so a demo account created on /signup vanished on refresh.
    setUsers(load("users", DEMO_USERS));
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- DEMO only: persist to localStorage. ---
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-complaints`, JSON.stringify(complaints)); }, [complaints, hydrated]);
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-contractors`, JSON.stringify(contractors)); }, [contractors, hydrated]);
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-alerts`, JSON.stringify(alerts)); }, [alerts, hydrated]);
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-approvals`, JSON.stringify(approvals)); }, [approvals, hydrated]);
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-notifications`, JSON.stringify(notifications)); }, [notifications, hydrated]);
  useEffect(() => { if (hydrated && !isLive) localStorage.setItem(`${LS_KEY}-users`, JSON.stringify(users)); }, [users, hydrated]);

  const pushNote = (text: string, toRole: Notification["toRole"], toUserId?: string) =>
    setNotifications((ns) => [{ id: `N-${Date.now()}`, at: nowIso(), toRole, toUserId, text, read: false }, ...ns]);

  /** Patch a complaint: Firestore in live mode (onSnapshot reflects it back),
      local state in demo mode. `by` is the display name for the timeline. */
  const patchComplaint = (
    id: string,
    patch: Partial<Complaint>,
    timelineNote?: { status: Complaint["status"]; note: string }
  ) => {
    const event = timelineNote
      ? { at: nowIso(), status: timelineNote.status, by: user?.name ?? "System", note: timelineNote.note }
      : undefined;
    if (isLive && db) {
      void livePatchComplaint(db, id, patch as Record<string, unknown>, event).catch((e: unknown) =>
        setLiveError(`Live save failed for ${id}: ${String(e)}`)
      );
      return;
    }
    setComplaints((cs) =>
      cs.map((c) => {
        if (c.id !== id) return c;
        const next: Complaint = { ...c, ...patch };
        if (event) next.timeline = [...c.timeline, event];
        return next;
      })
    );
  };

  const value: Store = useMemo(() => ({
    user, users, complaints, contractors, alerts, approvals, notifications, meTooIds,
    demoMode: !firebaseReady,
    liveError,

    login: async (email, password) => {
      if (isLive && auth && db) {
        try {
          const cred = await signInWithEmailAndPassword(auth, email, password);
          const profile = await liveGetUserProfile(db, cred.user.uid);
          if (!profile) {
            await signOut(auth);
            return { ok: false, error: "Signed in, but no portal profile exists for this account. Run the seed script once: npm run seed:firestore" };
          }
          if (!profile.approved) {
            await signOut(auth);
            return { ok: false, error: `${profile.name} is pending approval. An officer must approve this account (ID proof) before it gets ${profile.role} powers.` };
          }
          setUser(profile);
          setMeTooIds(profile.meTooIds ?? []);
          return { ok: true, user: profile };
        } catch (e: unknown) {
          const code = (e as { code?: string }).code ?? "";
          if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential") {
            return { ok: false, error: "No account matches that email / password. Use a seeded account from the login page." };
          }
          return { ok: false, error: `Sign-in failed: ${String(e)}` };
        }
      }
      // DEMO login (unchanged).
      const u = users.find((x) => x.email === email && x.password === password);
      if (!u) return { ok: false, error: "No demo account matches that email / password. Use a demo account from the login page." };
      if (!u.approved) return { ok: false, error: `${u.name} is pending approval. An officer must approve this account (ID proof) before it gets ${u.role} powers.` };
      setUser(u);
      setMeTooIds([]);
      return { ok: true, user: u };
    },
    signup: async (input) => {
      // Approval rule (Final Plan §3): residents are approved immediately;
      // social workers and contractors are PENDING until an officer
      // approves them on the Officer dashboard. Officers can never sign
      // up here — their accounts are created by the portal admin.
      const approved = input.role === "resident";
      const loginType: LoginType =
        input.role === "contractor" ? "admin" : "resident";
      if (isLive && auth && db) {
        // If the profile write fails AFTER the Auth account was created,
        // the Auth user would be left with no users/{uid} profile — an
        // orphan that then shows "LIVE ERROR — no users/{uid} profile was
        // found" on every visit. Track it so the catch below can delete it.
        let createdUser: User | null = null;
        try {
          const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
          createdUser = cred.user;
          const uid = cred.user.uid;
          const contractorId = input.role === "contractor" ? `c-${uid}` : undefined;
          // FIX (signup bug, 2026-11-27): contractorId must NOT be in the
          // profile as `undefined` for non-contractors — Firestore's
          // setDoc() rejects undefined field values with
          // "invalid-argument ... Unsupported field value: undefined
          // (found in field contractorId ...)", which broke sign-up for
          // ALL roles. Only include the field when it has a value.
          const locId = input.localityId ?? DEFAULT_LOCALITY_ID;
          const profile: DemoUser & { meTooIds: string[] } = {
            id: uid, name: input.name, role: input.role, loginType,
            email: input.email, password: "", approved,
            locality: getLocality(locId)?.name ?? input.locality,
            localityId: locId,
            localitySource: input.localitySource ?? "manual",
            ...(input.phone ? { phone: input.phone } : {}),
            ...(contractorId ? { contractorId } : {}),
            meTooIds: [],
          };
          const contractor: Contractor | null =
            input.role === "contractor"
              ? { id: contractorId!, name: input.name, trade: input.trade ?? "Other", phone: input.phone ?? "", assignedCount: 0, rating: 0, completedWorks: 0 }
              : null;
          const approval: ApprovalRequest | null = approved
            ? null
            : { id: `AP-${Date.now()}`, name: input.name, role: input.role, email: input.email, idProof: input.idProof, requestedAt: nowIso(), status: "pending", type: "signup" };
          // Profile first (rules read role() from it), then contractor
          // record and approval request.
          await liveSignup(db, uid, profile as unknown as Record<string, unknown>, contractor, approval);
          if (approved) {
            setUser(profile);
            setMeTooIds([]);
            return { ok: true, user: profile };
          }
          // Pending: sign straight back out, exactly like a pending login.
          // The officer approves the request; only then can they sign in.
          await signOut(auth);
          setUser(null);
          pushNote(`New ${input.role.replace("_", " ")} account request: ${input.name} (${input.email}) — needs officer approval.`, "officer");
          return { ok: true, pending: true };
        } catch (e: unknown) {
          // Orphan cleanup: if the Auth account was created but a later
          // step (profile / contractor / approval write) failed, delete
          // the just-created Auth user and sign out, so the user is not
          // left signed in with no profile (the "LIVE ERROR" state) and
          // can retry with the same email. deleteUser works here because
          // the account was created moments ago (recent login). If the
          // delete itself fails, say so — the orphan must then be deleted
          // by hand in Firebase console → Authentication → Users.
          let orphanRemoved = false;
          if (createdUser) {
            try {
              await deleteUser(createdUser);
              orphanRemoved = true;
            } catch {
              orphanRemoved = false;
            }
            try { await signOut(auth); } catch { /* already signed out */ }
            setUser(null);
          }
          const retryHint = createdUser
            ? orphanRemoved
              ? " The incomplete account was removed — please try signing up again."
              : " The incomplete account could not be removed automatically — please delete that email in Firebase console → Authentication → Users, then try signing up again."
            : "";
          const code = (e as { code?: string }).code ?? "";
          if (code === "auth/email-already-in-use") {
            return { ok: false, error: "An account with this email already exists. Try signing in instead." };
          }
          if (code === "auth/weak-password") {
            return { ok: false, error: "Password is too weak — use at least 6 characters." };
          }
          if (code === "auth/invalid-email") {
            return { ok: false, error: "That email address does not look valid." };
          }
          if (code === "auth/operation-not-allowed") {
            return { ok: false, error: "Email/password sign-up is not enabled for this project. Enable it in Firebase Authentication." };
          }
          if (code === "auth/network-request-failed") {
            return { ok: false, error: "Network error — check your connection and try again." };
          }
          return { ok: false, error: `Sign-up failed: ${String(e)}${retryHint}` };
        }
      }
      // DEMO sign-up (same instant / pending logic, persisted to localStorage).
      if (users.some((x) => x.email.toLowerCase() === input.email.toLowerCase())) {
        return { ok: false, error: "An account with this email already exists. Try signing in instead." };
      }
      const id = `u-${Date.now()}`;
      const contractorId = input.role === "contractor" ? `c-${id}` : undefined;
      const locId = input.localityId ?? DEFAULT_LOCALITY_ID;
      const newUser: DemoUser = {
        id, name: input.name, role: input.role, loginType,
        email: input.email, password: input.password, approved,
        locality: getLocality(locId)?.name ?? input.locality,
        localityId: locId,
        localitySource: input.localitySource ?? "manual",
        ...(input.phone ? { phone: input.phone } : {}),
        ...(contractorId ? { contractorId } : {}),
      };
      setUsers((us) => [...us, newUser]);
      if (contractorId) {
        setContractors((cs) => [
          ...cs,
          { id: contractorId, name: input.name, trade: input.trade ?? "Other", phone: input.phone ?? "", assignedCount: 0, rating: 0, completedWorks: 0 },
        ]);
      }
      if (!approved) {
        setApprovals((xs) => [
          ...xs,
          { id: `AP-${Date.now()}`, name: input.name, role: input.role, email: input.email, idProof: input.idProof, requestedAt: nowIso(), status: "pending", type: "signup" },
        ]);
        pushNote(`New ${input.role.replace("_", " ")} account request: ${input.name} (${input.email}) — needs officer approval.`, "officer");
        return { ok: true, pending: true };
      }
      setUser(newUser);
      setMeTooIds([]);
      return { ok: true, user: newUser };
    },
    logout: () => {
      if (isLive && auth) void signOut(auth).catch(() => undefined);
      setUser(null);
      setMeTooIds([]);
    },

    raiseComplaint: (input) => {
      // FIX: only residents / social workers may raise. Officers and
      // contractors must never raise a complaint, and a guest must sign in
      // first — previously a guest/officer submit silently created a
      // complaint attributed to the wrong account ("u-resident" fallback).
      if (!user) return { id: "", duplicates: 0, ok: false, error: "Please sign in as a resident to raise a complaint." };
      if (user.role !== "resident" && user.role !== "social_worker") {
        return { id: "", duplicates: 0, ok: false, error: `Officers and contractors cannot raise complaints. Use your ${user.role.replace("_", " ")} dashboard instead.` };
      }
      // FIX: id from the highest existing CMP number, not from list length —
      // length-based ids could collide after merges.
      const maxNum = complaints.reduce((m, c) => {
        const n = parseInt(c.id.replace("CMP-", ""), 10);
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 1000);
      const id = `CMP-${maxNum + 1}`;
      const dupes = findDuplicates(
        { category: input.category, location: { lat: input.lat, lng: input.lng, area: input.area, landmark: input.landmark }, title: input.title, description: input.description },
        complaints
      );
      const resolvedLoc = resolveLocality(input.lat, input.lng);
      const c: Complaint = {
        id, category: input.category, title: input.title, description: input.description,
        localityId: resolvedLoc.locality.id,
        severity: input.severity,
        location: { lat: input.lat, lng: input.lng, area: input.area, landmark: input.landmark },
        photoName: input.photoName, photoDataUrl: null, geoTaggedAt: nowIso(),
        raisedBy: user.id, raisedByName: user.name,
        raisedAt: nowIso(), affectedCount: 1, mergedCount: dupes.length,
        mergeGroupId: dupes.length > 0 ? dupes[0].complaint.mergeGroupId : `MG-${id}`,
        status: "ai_checked", assignedContractorId: null, deadline: null,
        prerequisites: input.prerequisites.map((label) => ({ label, done: false })),
        progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0,
        timeline: [
          { at: nowIso(), status: "raised", by: user.name, note: "Raised with geo-tagged photo" },
          { at: nowIso(), status: "ai_checked", by: "AI Assistant", note: dupes.length > 0 ? `${dupes.length} similar report(s) found (same category, within 100 m) — merged into the count` : "No duplicates found. Priority scored — awaiting officer assignment." },
        ],
        messages: [],
      };
      if (isLive && db) {
        // Live: Firestore transaction (new doc + duplicate's counts bumped
        // atomically). onSnapshot reflects it; the returned id is optimistic
        // so the UI can confirm immediately. Failures surface via liveError.
        void liveRaiseComplaint(db, c, dupes.length > 0 ? dupes[0].complaint.id : null).catch((e: unknown) =>
          setLiveError(`Live save failed for ${id}: ${String(e)}`)
        );
      } else {
        // DEMO: merged duplicates feed the affected count of the existing complaint.
        if (dupes.length > 0) {
          const target = dupes[0].complaint;
          setComplaints((cs) => cs.map((x) => x.id === target.id ? { ...x, affectedCount: x.affectedCount + 1, mergedCount: x.mergedCount + 1 } : x));
        }
        setComplaints((cs) => [c, ...cs]);
      }
      pushNote(`New ${input.category} complaint ${id} raised in ${input.area}.`, "officer");
      return { id, duplicates: dupes.length, ok: true };
    },

    mergeInto: (newId, targetId) => {
      if (isLive && db) {
        // Live: delete the duplicate doc and bump the target's counts.
        // (The UI's main path is raiseComplaint's transaction; this is the
        // manual-merge fallback and is rarely used.)
        const liveDb = db;
        void (async () => {
          const { doc, runTransaction, increment } = await import("firebase/firestore");
          try {
            await runTransaction(liveDb, async (tx) => {
              const targetRef = doc(liveDb, "complaints", targetId);
              const goneRef = doc(liveDb, "complaints", newId);
              const target = await tx.get(targetRef);
              if (!target.exists()) return;
              tx.update(targetRef, { affectedCount: increment(1), mergedCount: increment(1) });
              tx.delete(goneRef);
            });
          } catch (e: unknown) {
            setLiveError(`Live merge failed: ${String(e)}`);
          }
        })();
        return;
      }
      setComplaints((cs) => {
        const target = cs.find((x) => x.id === targetId);
        const gone = cs.find((x) => x.id === newId);
        if (!target || !gone) return cs;
        return cs
          .filter((x) => x.id !== newId)
          .map((x) => x.id === targetId ? { ...x, affectedCount: x.affectedCount + 1, mergedCount: x.mergedCount + 1 } : x);
      });
    },

    meToo: (id) => {
      // FIX: "Me too" is residents-only, once per person, with a visible
      // result. Previously every role saw the button, one person could click
      // it forever, and there was no confirmation — so it looked broken.
      if (!user) return { ok: false };
      if (user.role !== "resident" && user.role !== "social_worker") return { ok: false };
      const target = complaints.find((c) => c.id === id);
      if (!target || target.raisedBy === user.id) return { ok: false };
      if (meTooIds.includes(id)) return { ok: false, already: true, count: target.affectedCount };
      if (isLive && db) {
        // Live: transaction enforces once-per-person server-side
        // (complaints/{id}/meToo/{uid} doc). Optimistically mark it counted
        // locally so the button disables immediately; onSnapshot corrects
        // the count.
        setMeTooIds((xs) => [...xs, id]);
        void liveMeToo(db, user.id, id)
          .then((r) => {
            if (r.result === "already") setMeTooIds((xs) => xs.filter((x) => x !== id));
          })
          .catch((e: unknown) => {
            setMeTooIds((xs) => xs.filter((x) => x !== id));
            setLiveError(`Live "Me too" failed for ${id}: ${String(e)}`);
          });
        return { ok: true, count: target.affectedCount + 1 };
      }
      setMeTooIds((xs) => [...xs, id]);
      setComplaints((cs) => cs.map((c) => (c.id === id ? { ...c, affectedCount: c.affectedCount + 1 } : c)));
      return { ok: true, count: target.affectedCount + 1 };
    },

    assign: (complaintId, contractorId, deadline, prereqLabels) => {
      const ct = contractors.find((x) => x.id === contractorId);
      const note = `Assigned to ${ct?.name ?? contractorId}, deadline ${deadline}`;
      if (isLive && db) {
        void liveAssign(db, complaintId, contractorId, deadline, prereqLabels, {
          at: nowIso(), status: "assigned", by: user?.name ?? "System", note,
        }).catch((e: unknown) => setLiveError(`Live assign failed for ${complaintId}: ${String(e)}`));
      } else {
        patchComplaint(complaintId, {
          status: "assigned", assignedContractorId: contractorId, deadline,
          prerequisites: prereqLabels.map((label) => ({ label, done: false })),
        }, { status: "assigned", note });
        setContractors((xs) => xs.map((x) => (x.id === contractorId ? { ...x, assignedCount: x.assignedCount + 1 } : x)));
      }
      pushNote(`New work assigned: ${complaintId} → ${ct?.name ?? contractorId}.`, "contractor", contractorId);
    },

    acceptWork: (complaintId) => {
      patchComplaint(complaintId, { status: "in_progress", progressPct: 5 }, { status: "in_progress", note: "Contractor accepted — work started" });
    },

    rejectWork: (complaintId, reason) => {
      const c = complaints.find((x) => x.id === complaintId);
      const trade = c ? CATEGORY_TRADE[c.category] : "Other";
      const suggested = suggestNextContractor(trade, contractors, c?.assignedContractorId ?? null);
      const note = `Rejected by contractor — reason: ${reason}. Back in AI queue.${suggested ? ` Suggested next: ${suggested.name} (${suggested.trade}).` : " No other free contractor of this trade."}`;
      if (isLive && db) {
        void liveReject(db, complaintId, c?.assignedContractorId ?? null, {
          at: nowIso(), status: "ai_checked", by: user?.name ?? "System", note,
        }).catch((e: unknown) => setLiveError(`Live reject failed for ${complaintId}: ${String(e)}`));
      } else {
        if (c?.assignedContractorId) {
          setContractors((xs) => xs.map((x) => (x.id === c.assignedContractorId ? { ...x, assignedCount: Math.max(0, x.assignedCount - 1) } : x)));
        }
        patchComplaint(complaintId, { status: "ai_checked", assignedContractorId: null, deadline: null }, { status: "ai_checked", note });
      }
      pushNote(`Contractor rejected ${complaintId}: ${reason}`, "officer");
      return { suggested };
    },

    updateProgress: (complaintId, pct, note) => {
      patchComplaint(complaintId, { status: "in_progress", progressPct: pct }, { status: "in_progress", note: note || `Progress updated to ${pct}%` });
    },

    submitCompleted: (complaintId, afterPhotoName) => {
      patchComplaint(complaintId, {
        status: "submitted", progressPct: 100, afterPhotoName,
        verification: { socialWorkerName: null, result: "pending", verifiedAt: null, afterPhotoName, residentDecision: "pending", residentDecisionAt: null, confirmDeadline: null },
      }, { status: "submitted", note: `Submitted as completed${afterPhotoName ? ` with after-photo ${afterPhotoName}` : ""} — awaiting social worker verification` });
      pushNote(`${complaintId} submitted as completed — social worker verification needed.`, "social_worker");
    },

    verifySocialWorker: (complaintId, result, afterPhotoName) => {
      const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
      if (result === "done") {
        patchComplaint(complaintId, {
          status: "verified",
          verification: { socialWorkerName: user?.name ?? "Social Worker", result: "done", verifiedAt: nowIso(), afterPhotoName, residentDecision: "pending", residentDecisionAt: null, confirmDeadline: deadline },
        }, { status: "verified", note: `Social worker verified: DONE (geo-tagged check). Resident has 48h to confirm or dispute — auto-closes ${new Date(deadline).toLocaleString("en-IN")}.` });
        pushNote(`${complaintId} verified by social worker — please confirm within 48h or it auto-closes.`, "resident");
      } else {
        patchComplaint(complaintId, {
          status: "verified",
          verification: { socialWorkerName: user?.name ?? "Social Worker", result: "not_done", verifiedAt: nowIso(), afterPhotoName, residentDecision: "pending", residentDecisionAt: null, confirmDeadline: null },
        }, { status: "verified", note: "Social worker verification: NOT DONE — AI notified the officer. Awaiting officer instruction to re-queue." });
        pushNote(`Verification failed on ${complaintId} — AI notified you. Review it and re-queue on your instruction.`, "officer");
      }
    },

    residentDecision: (complaintId, decision) => {
      if (decision === "confirmed") {
        patchComplaint(complaintId, { status: "closed" }, { status: "closed", note: "Resident confirmed the fix — closed." });
      } else {
        patchComplaint(complaintId, { status: "rework", reworkCount: (complaints.find((c) => c.id === complaintId)?.reworkCount ?? 0) + 1 }, { status: "rework", note: "Resident disputed the fix — back in queue as rework. Priority re-calculated." });
        pushNote(`Resident disputed ${complaintId} — rework needed.`, "officer");
      }
    },

    officerRequeue: (complaintId) => {
      const c = complaints.find((x) => x.id === complaintId);
      patchComplaint(complaintId, {
        status: "rework", assignedContractorId: null, deadline: null,
        reworkCount: (c?.reworkCount ?? 0) + 1,
      }, { status: "rework", note: "On officer instruction, AI put the request back in the queue. Priority re-calculated." });
      pushNote(`${complaintId} re-queued as rework by the officer.`, "all");
    },

    sendMessage: (complaintId, text) => {
      if (!user) return;
      const message = { at: nowIso(), from: user.name, role: user.role, text };
      if (isLive && db) {
        void liveSendMessage(db, complaintId, message).catch((e: unknown) =>
          setLiveError(`Live message failed for ${complaintId}: ${String(e)}`)
        );
        return;
      }
      setComplaints((cs) => cs.map((c) => c.id === complaintId ? { ...c, messages: [...c.messages, message] } : c));
    },

    postAlert: (a) => {
      const alert: WorkAlert = { ...a, id: `AL-${Date.now()}`, postedBy: user?.name ?? "Portal", postedByRole: user?.role ?? "officer", postedAt: nowIso(), localityId: user?.localityId ?? DEFAULT_LOCALITY_ID };
      if (isLive && db) {
        void livePostAlert(db, alert).catch((e: unknown) =>
          setLiveError(`Live alert failed: ${String(e)}`)
        );
      } else {
        setAlerts((xs) => [alert, ...xs]);
      }
      pushNote(`New ongoing-work alert: ${a.title} (${a.startDate} – ${a.endDate}).`, "all");
    },

    approveAccount: (approvalId, approve) => {
      const ap = approvals.find((a) => a.id === approvalId);
      if (isLive && db) {
        if (!ap) return;
        void liveApproveAccount(db, approvalId, approve, ap.email, ap.name, ap).catch((e: unknown) =>
          setLiveError(`Live approval failed for ${approvalId}: ${String(e)}`)
        );
        return;
      }
      setApprovals((xs) => xs.map((a) => (a.id === approvalId ? { ...a, status: approve ? "approved" : "rejected" } : a)));
      if (approve && ap) {
        // v2 role-change: flip the user's role (and create a contractor
        // record if they are becoming a contractor). Signup approvals
        // only flip approved, as before.
        if (ap.type === "role_change") {
          const contractorId = ap.role === "contractor" ? `c-${Date.now()}` : undefined;
          setUsers((us) => us.map((u) => (u.email === ap.email ? { ...u, approved: true, name: ap.name, role: ap.role, loginType: ap.role === "contractor" ? "admin" : "resident", ...(contractorId ? { contractorId } : {}) } : u)));
          if (contractorId) {
            setContractors((cs) => [...cs, { id: contractorId, name: ap.name, trade: ap.trade ?? "Other", phone: ap.phone ?? "", assignedCount: 0, rating: 0, completedWorks: 0 }]);
          }
        } else {
          setUsers((us) => us.map((u) => (u.email === ap.email ? { ...u, approved: true, name: ap.name } : u)));
        }
      }
    },

    // --- v2: locality feed, profile update, role change ----------------
    viewLocalityId,
    setViewLocality: (id) => setViewLocalityId(id === ALL_BENGALURU ? ALL_BENGALURU : id),
    userPosition,
    pendingLocalitySwitch,
    clearPendingLocalitySwitch: () => setPendingLocalitySwitch(null),
    refreshMyLocation: async () => {
      try {
        const pos = await getLivePosition();
        setUserPosition(pos);
        const resolved = resolveLocality(pos.lat, pos.lng);
        const profileLoc = user?.localityId ?? DEFAULT_LOCALITY_ID;
        if (resolved.locality.id === profileLoc) {
          setViewLocalityId(profileLoc);
          return { ok: true, localityId: profileLoc, same: true, source: resolved.source };
        }
        setPendingLocalitySwitch({ localityId: resolved.locality.id, source: resolved.source, distanceKm: resolved.distanceKm, accuracy: pos.accuracy });
        return { ok: true, localityId: resolved.locality.id, source: resolved.source };
      } catch (e: unknown) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    confirmLocalitySwitch: async () => {
      if (!pendingLocalitySwitch || !user) return;
      const locId = pendingLocalitySwitch.localityId;
      const patch = { localityId: locId, locality: getLocality(locId)?.name ?? "", localitySource: pendingLocalitySwitch.source };
      if (isLive && db) {
        try { await liveUpdateProfile(db, user.id, patch); } catch (e: unknown) { setLiveError(`Live profile update failed: ${String(e)}`); return; }
      }
      setUser({ ...user, ...patch });
      setUsers((us) => us.map((u) => (u.id === user.id ? { ...u, ...patch } : u)));
      setViewLocalityId(locId);
      setPendingLocalitySwitch(null);
    },
    updateProfile: async (input) => {
      if (!user) return { ok: false, error: "Sign in first to update your profile." };
      const patch: Record<string, unknown> = {};
      if (input.name !== undefined) patch.name = input.name.trim();
      if (input.phone !== undefined) patch.phone = input.phone.trim();
      if (input.localityId) {
        patch.localityId = input.localityId;
        patch.locality = getLocality(input.localityId)?.name ?? "";
        patch.localitySource = input.localitySource ?? "manual";
      }
      if (Object.keys(patch).length === 0) return { ok: true };
      if (isLive && db) {
        try { await liveUpdateProfile(db, user.id, patch); } catch (e: unknown) { return { ok: false, error: `Profile update failed: ${String(e)}` }; }
      }
      const next = { ...user, ...(patch as Partial<DemoUser>) };
      setUser(next);
      setUsers((us) => us.map((u) => (u.id === user.id ? { ...u, ...(patch as Partial<DemoUser>) } : u)));
      if (input.localityId) setViewLocalityId(input.localityId);
      return { ok: true };
    },
    requestRoleChange: async (input) => {
      if (!user) return { ok: false, error: "Sign in first to request a role change." };
      if (input.requestedRole === user.role) return { ok: false, error: `You are already a ${user.role.replace("_", " ")}.` };
      if (!input.idProof.trim()) return { ok: false, error: "ID proof / reason is required for a role change." };
      if (input.requestedRole === "contractor" && !input.phone?.trim()) return { ok: false, error: "Phone number is required to become a contractor." };
      const approval: ApprovalRequest = {
        id: `AP-${Date.now()}`, name: user.name, role: input.requestedRole, email: user.email,
        idProof: input.idProof.trim(), requestedAt: nowIso(), status: "pending",
        type: "role_change", currentRole: user.role,
        ...(input.trade ? { trade: input.trade } : {}),
        ...(input.phone ? { phone: input.phone.trim() } : {}),
      };
      if (isLive && db) {
        try { await liveRequestRoleChange(db, approval); } catch (e: unknown) { return { ok: false, error: `Role-change request failed: ${String(e)}` }; }
      } else {
        setApprovals((xs) => [...xs, approval]);
      }
      pushNote(`Role-change request: ${user.name} (${user.role.replace("_", " ")} → ${input.requestedRole.replace("_", " ")}).`, "officer");
      return { ok: true };
    },

    markNotificationsRead: () => setNotifications((ns) => ns.map((n) => ({ ...n, read: true }))),

    resetDemo: () => {
      if (isLive) return; // live data lives in Firestore — there is no local demo to reset.
      ["complaints", "contractors", "alerts", "approvals", "notifications", "users"].forEach((k) => localStorage.removeItem(`${LS_KEY}-${k}`));
      setComplaints(SEED_COMPLAINTS); setContractors(SEED_CONTRACTORS);
      setAlerts(SEED_ALERTS); setApprovals(SEED_APPROVALS); setNotifications(SEED_NOTIFICATIONS);
      setUsers(DEMO_USERS);
    },

    priorityOf: (c) => computePriority(c, contractors),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [user, users, complaints, contractors, alerts, approvals, notifications, meTooIds, liveError]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}

/** SLA in days for a complaint, from the plan. */
export function slaDaysFor(c: Complaint): number {
  return SLA_DAYS[c.severity];
}
