// Live Firestore layer — used ONLY when Firebase is configured
// (firebaseReady === true). Demo mode never touches this file.
//
// Collections (doc id = the app id, e.g. complaints/CMP-1001):
//   complaints/{id}    — full Complaint object (messages stay as a sub-array
//                        on the complaint doc, per the Final Plan data model)
//   complaints/{id}/meToo/{uid} — one doc per "Me too", so a person can
//                        only count once (enforced in a transaction + rules)
//   contractors/{id}   — Contractor records
//   workAlerts/{id}    — ongoing-work alerts
//   approvals/{id}     — account-approval requests
//   users/{uid}        — portal profile for a Firebase Auth user:
//                        { id, name, role, loginType, email, approved,
//                          locality, contractorId?, meTooIds: string[] }
// Notifications are NOT stored in Firestore — they are local, in-memory
// only (see lib/store.tsx pushNote). That keeps the live surface small.
//
// Photos: NO Firebase Storage (it now requires a Blaze billing account —
// deliberately skipped). photoName / afterPhotoName stay file-name
// references in live mode. Real upload is a Phase 2 item.

import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type {
  ApprovalRequest,
  Complaint,
  Contractor,
  DemoUser,
  TimelineEvent,
  WorkAlert,
} from "./types";

/**
 * Firestore rejects `undefined` field values outright
 * ("invalid-argument ... Unsupported field value: undefined") — that is
 * what broke public sign-up for ALL roles on 2026-11-27: the profile was
 * built with `contractorId: undefined` for non-contractors. This strips
 * `undefined` keys (recursively) from plain objects/arrays before any
 * write, so a future undefined field can never break a write again.
 * `null` values are kept (Firestore allows null). Non-plain objects —
 * Date, and Firestore sentinels such as arrayUnion()/increment() — are
 * passed through untouched.
 */
function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripUndefined(v)) as T;
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

export function subscribeCollection<T>(
  db: Firestore,
  name: string,
  onData: (rows: T[]) => void
): Unsubscribe {
  return onSnapshot(collection(db, name), (snap) => {
    onData(snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }) as T));
  });
}

/** Portal profile for a Firebase Auth uid, or null if there is no users/{uid} doc. */
export async function liveGetUserProfile(
  db: Firestore,
  uid: string
): Promise<(DemoUser & { meTooIds?: string[]; contractorId?: string }) | null> {
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const d = snap.data() as Record<string, unknown>;
  return {
    id: uid,
    name: String(d.name ?? "User"),
    role: d.role as DemoUser["role"],
    loginType: d.loginType as DemoUser["loginType"],
    email: String(d.email ?? ""),
    password: "",
    approved: d.approved === true,
    locality: String(d.locality ?? ""),
    localityId: typeof d.localityId === "string" ? d.localityId : undefined,
    localitySource: d.localitySource as DemoUser["localitySource"],
    phone: typeof d.phone === "string" ? d.phone : undefined,
    contractorId: typeof d.contractorId === "string" ? d.contractorId : undefined,
    meTooIds: Array.isArray(d.meTooIds) ? (d.meTooIds as string[]) : [],
  };
}

/** Append a timeline event to a complaint doc. */
export async function livePatchComplaint(
  db: Firestore,
  id: string,
  patch: Record<string, unknown>,
  timelineEvent?: TimelineEvent
): Promise<void> {
  const data: Record<string, unknown> = { ...stripUndefined(patch) };
  if (timelineEvent) data.timeline = arrayUnion(timelineEvent);
  await updateDoc(doc(db, "complaints", id), data);
}

/** Create a complaint; if it duplicates an existing one, bump that one's counts. */
export async function liveRaiseComplaint(
  db: Firestore,
  complaint: Complaint,
  dupTargetId: string | null
): Promise<void> {
  await runTransaction(db, async (tx) => {
    if (dupTargetId) {
      const targetRef = doc(db, "complaints", dupTargetId);
      const target = await tx.get(targetRef);
      if (target.exists()) {
        tx.update(targetRef, {
          affectedCount: increment(1),
          mergedCount: increment(1),
        });
      }
    }
    tx.set(doc(db, "complaints", complaint.id), stripUndefined(complaint) as unknown as Record<string, unknown>);
  });
}

/**
 * "Me too", once per person. Returns "ok" (with the new affected count),
 * "already" (a meToo doc already exists for this user), or "not-allowed"
 * (the user raised this complaint themselves).
 */
export async function liveMeToo(
  db: Firestore,
  uid: string,
  complaintId: string
): Promise<{ result: "ok" | "already" | "not-allowed"; count?: number }> {
  return runTransaction(db, async (tx) => {
    const complaintRef = doc(db, "complaints", complaintId);
    const meTooRef = doc(db, "complaints", complaintId, "meToo", uid);
    const userRef = doc(db, "users", uid);
    const [complaintSnap, meTooSnap] = await Promise.all([
      tx.get(complaintRef),
      tx.get(meTooRef),
    ]);
    if (!complaintSnap.exists()) return { result: "not-allowed" as const };
    const data = complaintSnap.data() as { raisedBy?: string; affectedCount?: number };
    if (data.raisedBy === uid) return { result: "not-allowed" as const };
    if (meTooSnap.exists()) {
      return { result: "already" as const, count: Number(data.affectedCount ?? 0) };
    }
    const count = Number(data.affectedCount ?? 0) + 1;
    tx.set(meTooRef, { uid, at: new Date().toISOString() });
    tx.update(complaintRef, { affectedCount: increment(1) });
    tx.update(userRef, { meTooIds: arrayUnion(complaintId) });
    return { result: "ok" as const, count };
  });
}

/** Assign a complaint to a contractor (complaint patch + contractor load, atomically). */
export async function liveAssign(
  db: Firestore,
  complaintId: string,
  contractorId: string,
  deadline: string,
  prereqLabels: string[],
  timelineEvent: TimelineEvent
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const contractorRef = doc(db, "contractors", contractorId);
    const contractorSnap = await tx.get(contractorRef);
    const current = Number(
      (contractorSnap.data() as { assignedCount?: number } | undefined)?.assignedCount ?? 0
    );
    tx.update(doc(db, "complaints", complaintId), {
      status: "assigned",
      assignedContractorId: contractorId,
      deadline,
      prerequisites: prereqLabels.map((label) => ({ label, done: false })),
      timeline: arrayUnion(timelineEvent),
    });
    tx.update(contractorRef, { assignedCount: current + 1 });
  });
}

/** Reject a work: complaint back to the AI queue + contractor load decremented. */
export async function liveReject(
  db: Firestore,
  complaintId: string,
  oldContractorId: string | null,
  timelineEvent: TimelineEvent
): Promise<void> {
  await runTransaction(db, async (tx) => {
    tx.update(doc(db, "complaints", complaintId), {
      status: "ai_checked",
      assignedContractorId: null,
      deadline: null,
      timeline: arrayUnion(timelineEvent),
    });
    if (oldContractorId) {
      const contractorRef = doc(db, "contractors", oldContractorId);
      const snap = await tx.get(contractorRef);
      const current = Number(
        (snap.data() as { assignedCount?: number } | undefined)?.assignedCount ?? 0
      );
      tx.update(contractorRef, { assignedCount: Math.max(0, current - 1) });
    }
  });
}

/** Append a threaded message to a complaint doc. */
export async function liveSendMessage(
  db: Firestore,
  complaintId: string,
  message: { at: string; from: string; role: string; text: string }
): Promise<void> {
  await updateDoc(doc(db, "complaints", complaintId), {
    messages: arrayUnion(stripUndefined(message)),
  });
}

/** Post an ongoing-work alert. */
export async function livePostAlert(db: Firestore, alert: WorkAlert): Promise<void> {
  await setDoc(doc(db, "workAlerts", alert.id), stripUndefined(alert) as unknown as Record<string, unknown>);
}

/** Approve / reject an account request; on approve, flip the user's approved flag. */
export async function liveApproveAccount(
  db: Firestore,
  approvalId: string,
  approve: boolean,
  email: string,
  name: string,
  approval?: ApprovalRequest
): Promise<void> {
  await updateDoc(doc(db, "approvals", approvalId), {
    status: approve ? "approved" : "rejected",
  });
  if (!approve) return;
  const snap = await getDocs(
    query(collection(db, "users"), where("email", "==", email))
  );
  for (const d of snap.docs) {
    const patch: Record<string, unknown> = { approved: true, name };
    // v2 role-change: flip the user's role on approval.
    if (approval?.type === "role_change" && approval.role) {
      patch.role = approval.role;
      patch.loginType = approval.role === "contractor" ? "admin" : "resident";
      if (approval.role === "contractor") {
        const contractorId = `c-${d.id}`;
        patch.contractorId = contractorId;
        await setDoc(
          doc(db, "contractors", contractorId),
          stripUndefined({
            id: contractorId, name, trade: approval.trade ?? "Other",
            phone: approval.phone ?? "", assignedCount: 0, rating: 0, completedWorks: 0,
          }) as unknown as Record<string, unknown>
        );
      }
    }
    await updateDoc(d.ref, stripUndefined(patch));
  }
}

/** v2: update the signed-in user's own profile (name / phone / locality). */
export async function liveUpdateProfile(
  db: Firestore,
  uid: string,
  patch: Record<string, unknown>
): Promise<void> {
  await updateDoc(doc(db, "users", uid), stripUndefined(patch));
}

/** v2: file a role-change request (approvals doc, type 'role_change'). */
export async function liveRequestRoleChange(
  db: Firestore,
  approval: ApprovalRequest
): Promise<void> {
  await setDoc(doc(db, "approvals", approval.id), stripUndefined(approval) as unknown as Record<string, unknown>);
}

/**
 * Public sign-up, in order: the users/{uid} profile first (the rules read
 * role() from it), then the contractor record (if any) and the pending
 * approval request (if any). The caller signs the user out afterwards
 * when the account is pending approval.
 */
export async function liveSignup(
  db: Firestore,
  uid: string,
  profile: Record<string, unknown>,
  contractor: Contractor | null,
  approval: ApprovalRequest | null
): Promise<void> {
  await setDoc(doc(db, "users", uid), stripUndefined(profile));
  if (contractor) {
    await setDoc(doc(db, "contractors", contractor.id), stripUndefined(contractor) as unknown as Record<string, unknown>);
  }
  if (approval) {
    await setDoc(doc(db, "approvals", approval.id), stripUndefined(approval) as unknown as Record<string, unknown>);
  }
}

/** Seed helpers — used by scripts/seed-firestore.mjs via the client SDK. */
export async function liveSetDoc(
  db: Firestore,
  collectionName: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  await setDoc(doc(db, collectionName, id), stripUndefined(data));
}

export type { Complaint, Contractor, WorkAlert, ApprovalRequest };
