"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { Timeline, statusChip } from "@/components/ComplaintCard";
import ScoreBreakdown from "@/components/ScoreBreakdown";
import { isSlaBreached, slaDeadline } from "@/lib/priority";

/** Public complaint detail: full timeline, score breakdown, messages, verification. */
export default function ComplaintDetail() {
  const params = useParams();
  const { complaints, contractors, priorityOf, sendMessage, user, meToo, meTooIds } = useStore();
  const [msg, setMsg] = useState("");
  const [meTooMsg, setMeTooMsg] = useState("");
  const c = complaints.find((x) => x.id === params.id);
  if (!c) return <p className="text-sm">Complaint not found. <a className="underline" href="/">Back home</a></p>;
  const p = priorityOf(c);
  const ct = contractors.find((x) => x.id === c.assignedContractorId);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="gov-heading text-2xl">{c.title}</h1>
        <p className="text-sm text-slate-500">Complaint No. {c.id} · {c.category} · Priority: {c.severity} · {c.location.area} · {c.location.landmark}</p>
        <div className="mt-2 flex gap-2">{statusChip(c.status)}{isSlaBreached(c) ? <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">SLA BREACHED — auto-escalated</span> : null}</div>
      </div>
      <p className="text-sm text-slate-700">{c.description}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(user?.role === "resident" || user?.role === "social_worker") && c.raisedBy !== user.id && !meTooIds.includes(c.id) && c.status !== "closed" ? (
          <button className="rounded border border-slate-300 bg-white px-3 py-1.5" onClick={() => { const r = meToo(c.id); if (r.ok) setMeTooMsg(`✓ Counted — now ${r.count} people affected.`); }}>+ Me too — I&apos;m also affected</button>
        ) : meTooIds.includes(c.id) ? (
          <span className="rounded bg-emerald-50 px-3 py-1.5 text-emerald-800">✓ You counted this — {c.affectedCount} affected</span>
        ) : user && (user.role === "officer" || user.role === "contractor") ? (
          <span className="rounded bg-slate-50 px-3 py-1.5 text-xs text-slate-500">“Me too” is for residents — officers &amp; contractors don&apos;t vote on the affected count</span>
        ) : null}
        {meTooMsg ? <span className="text-sm font-medium text-emerald-700">{meTooMsg}</span> : null}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="gov-card p-4 text-sm">
          <h2 className="gov-eyebrow">Details</h2>
          <p className="mt-2">Raised by {c.raisedByName} · {new Date(c.raisedAt).toLocaleString("en-IN")}</p>
          <p>📍 {c.location.lat.toFixed(5)}, {c.location.lng.toFixed(5)} · 📷 {c.photoName ?? "no photo"} {c.geoTaggedAt ? `(geo-tagged ${new Date(c.geoTaggedAt).toLocaleString("en-IN")})` : ""}</p>
          <p>👥 {c.affectedCount} affected · {c.mergedCount} merged · group {c.mergeGroupId}</p>
          <p>Assigned: {ct ? `${ct.name} (${ct.trade})` : "—"} · Deadline: {c.deadline ? new Date(c.deadline).toLocaleDateString("en-IN") : "—"} · SLA: {new Date(slaDeadline(c)).toLocaleDateString("en-IN")}</p>
          <p>Progress: {c.progressPct}% · Rework: #{c.reworkCount}</p>
          <p className="mt-2">Pre-requirements: {c.prerequisites.map((x) => `${x.label} (${x.done ? "✓ ready" : "✗ not ready"})`).join(", ") || "none"}</p>
          {c.verification ? (
            <div className="mt-2 rounded bg-slate-50 p-2">
              <p><b>Verification:</b> social worker {c.verification.socialWorkerName ?? "—"} → {c.verification.result ?? "pending"} · after-photo {c.verification.afterPhotoName ?? c.afterPhotoName ?? "—"}</p>
              <p>Resident decision: {c.verification.residentDecision ?? "pending"}{c.verification.confirmDeadline ? ` · confirm by ${new Date(c.verification.confirmDeadline).toLocaleString("en-IN")} (48h, then auto-close)` : ""}</p>
            </div>
          ) : null}
        </div>
        <ScoreBreakdown p={p} />
      </div>
      <section className="gov-card p-4">
        <h2 className="gov-eyebrow">Public Timeline</h2>
        <div className="mt-3"><Timeline c={c} /></div>
      </section>
      <section className="gov-card p-4">
        <h2 className="gov-eyebrow">Messages — Threaded per Work</h2>
        {c.messages.length === 0 ? <p className="mt-2 text-sm text-slate-500">No messages yet.</p> : c.messages.map((m, i) => <p key={i} className="mt-2 text-sm"><b>{m.from}</b> ({m.role.replace("_", " ")}): {m.text} <span className="text-xs text-slate-400">{new Date(m.at).toLocaleString("en-IN")}</span></p>)}
        {user?.role === "officer" ? (
          <div className="mt-3 flex gap-2">
            <input className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Message / instruction to the contractor" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <button className="rounded bg-[#1E40AF] px-3 py-1 text-sm text-white" onClick={() => { if (!msg.trim()) return; sendMessage(c.id, msg); setMsg(""); }}>Send</button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
