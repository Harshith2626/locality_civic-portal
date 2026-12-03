"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { LOCALITIES, getLocality, resolveLocality } from "@/lib/localities";
import { getLivePosition } from "@/lib/geolocation";
import { TRADES } from "@/lib/types";
import type { Role, Trade } from "@/lib/types";

/**
 * v2 — My Profile, for ALL users (resident / social worker / contractor /
 * officer). Edit name, phone and locality (dropdown + live-location detect).
 * Request a role change (e.g. resident → social worker): it creates a
 * pending approval; the user keeps their current role until an officer
 * approves it. Officer role can never be requested here.
 */
const ROLE_OPTIONS: { role: Exclude<Role, "officer">; label: string }[] = [
  { role: "resident", label: "Resident" },
  { role: "social_worker", label: "Social Worker" },
  { role: "contractor", label: "Contractor" },
];

export default function ProfilePage() {
  const { user, updateProfile, requestRoleChange, approvals } = useStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [localityId, setLocalityId] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [gpsMsg, setGpsMsg] = useState("");
  const [requestedRole, setRequestedRole] = useState<Exclude<Role, "officer">>("social_worker");
  const [idProof, setIdProof] = useState("");
  const [trade, setTrade] = useState<Trade>("Road");
  const [rolePhone, setRolePhone] = useState("");
  const [roleMsg, setRoleMsg] = useState("");

  if (!user) {
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">My Profile — sign in first</h1>
        <p className="mt-1 text-sm text-slate-700">Sign in to update your profile or request a role change. <Link className="underline" href="/login">Sign in →</Link></p>
      </div>
    );
  }

  const myRoleRequests = approvals.filter((a) => a.type === "role_change" && a.email === user.email);

  // Pre-fill the form once the profile loads (live mode: user arrives async).
  useEffect(() => {
    if (name === "") setName(user.name);
    if (phone === "" && user.phone) setPhone(user.phone);
    if (localityId === "") setLocalityId(user.localityId ?? "yelahanka-new-town");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.localityId]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const r = await updateProfile({ name: name.trim(), phone: phone.trim(), localityId, localitySource: "manual" });
    setBusy(false);
    setMsg(r.ok ? "Profile updated — your feed now follows your new locality." : r.error ?? "Update failed.");
  };

  const detect = async () => {
    setGpsMsg("");
    try {
      const pos = await getLivePosition();
      const r = resolveLocality(pos.lat, pos.lng);
      setLocalityId(r.locality.id);
      setGpsMsg(r.source === "gps" ? `Live location: ${r.locality.name}. Save below to make it your locality.` : `Outside every range — nearest is ${r.locality.name} (${r.distanceKm.toFixed(1)} km away). Check it, then save.`);
    } catch (err: unknown) {
      setGpsMsg(err instanceof Error ? err.message : "Could not get your location.");
    }
  };

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleMsg("");
    const r = await requestRoleChange({ requestedRole, idProof, trade, phone: rolePhone });
    setRoleMsg(r.ok ? `Role-change request sent — an officer will review it. You stay a ${user.role.replace("_", " ")} until it is approved.` : r.error ?? "Request failed.");
    if (r.ok) { setIdProof(""); setRolePhone(""); }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="gov-heading text-2xl">My Profile</h1>
      <p className="text-sm text-slate-600">{user.name} · {user.email} · {user.role.replace("_", " ")} · Locality: {getLocality(user.localityId)?.name ?? "Yelahanka New Town"}{user.approved ? "" : " (pending approval)"}</p>

      <form onSubmit={save} className="gov-card space-y-4 p-5">
        <h2 className="gov-eyebrow">Update my details</h2>
        <label className="block text-sm">Full name<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-sm">Phone number<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" /></label>
        <div className="block text-sm">
          <label>My locality — Bengaluru
            <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={localityId} onChange={(e) => setLocalityId(e.target.value)}>
              {LOCALITIES.map((l) => <option key={l.id} value={l.id}>{l.name} — {l.constituency}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => void detect()} className="mt-2 rounded border border-[#1E40AF] px-3 py-1.5 text-[#1E40AF]">📍 Detect from live location</button>
          {gpsMsg ? <p className="mt-1 rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">{gpsMsg}</p> : null}
        </div>
        {msg ? <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p> : null}
        <button disabled={busy} className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white disabled:opacity-60">{busy ? "Saving…" : "Save profile"}</button>
      </form>

      <form onSubmit={request} className="gov-card space-y-4 p-5">
        <h2 className="gov-eyebrow">Request a role change</h2>
        <p className="text-sm text-slate-600">For example, a resident can become a social worker, or a social worker can become a contractor. An officer reviews it — you keep your current role until it is approved. Officer accounts are created by the portal admin only, never by request.</p>
        <label className="block text-sm">I want to become
          <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={requestedRole} onChange={(e) => setRequestedRole(e.target.value as Exclude<Role, "officer">)}>
            {ROLE_OPTIONS.filter((o) => o.role !== user.role).map((o) => <option key={o.role} value={o.role}>{o.label}</option>)}
          </select>
        </label>
        {requestedRole === "contractor" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm">Trade
              <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={trade} onChange={(e) => setTrade(e.target.value as Trade)}>
                {TRADES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="block text-sm">Phone number (required)<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={rolePhone} onChange={(e) => setRolePhone(e.target.value)} placeholder="+91 …" /></label>
          </div>
        ) : null}
        <label className="block text-sm">ID proof / reason (required)
          <textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" rows={2} value={idProof} onChange={(e) => setIdProof(e.target.value)} placeholder="e.g. Resident Welfare Association letter, or trade licence no." />
        </label>
        {roleMsg ? <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{roleMsg}</p> : null}
        <button className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white">Send role-change request</button>
        {myRoleRequests.length > 0 ? (
          <div className="text-sm">
            <p className="font-semibold">My role-change requests</p>
            {myRoleRequests.map((a) => <p key={a.id} className="mt-1">{a.currentRole?.replace("_", " ")} → {a.role.replace("_", " ")} · {a.status} · {new Date(a.requestedAt).toLocaleDateString("en-IN")}</p>)}
          </div>
        ) : null}
      </form>
      <p className="text-sm"><Link className="text-[#1E40AF] underline" href="/">← Back to home</Link></p>
    </div>
  );
}
