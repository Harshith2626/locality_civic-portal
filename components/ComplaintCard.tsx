"use client";
import { useState } from "react";
import Link from "next/link";
import type { Complaint } from "@/lib/types";
import { STATUS_LABEL, STATUS_ORDER } from "@/lib/types";
import { useStore } from "@/lib/store";
import ScoreBreakdown from "./ScoreBreakdown";
import { isSlaBreached, slaDeadline } from "@/lib/priority";

export function statusChip(status: Complaint["status"]) {
  const map: Record<string, string> = {
    raised: "bg-slate-100 text-slate-700", ai_checked: "bg-amber-100 text-amber-800",
    assigned: "bg-blue-100 text-blue-800", in_progress: "bg-amber-100 text-amber-800",
    submitted: "bg-amber-100 text-amber-800", verified: "bg-emerald-100 text-emerald-800",
    closed: "bg-slate-200 text-slate-600", rework: "bg-red-100 text-red-800",
  };
  return <span className={`rounded-sm border px-2 py-0.5 text-[11px] font-medium ${map[status]}`}>{STATUS_LABEL[status]}</span>;
}

/**
 * Shared complaint card.
 * FIX — "Me too" is residents-only: it is shown ONLY when the signed-in user
 * is a resident / social worker, is NOT the person who raised this complaint,
 * and has not already counted it. Officers and contractors see no button at
 * all (they must not vote on the affected count), guests are asked to sign in.
 * `showMeToo={false}` hides it entirely (officer queue, etc.).
 */
export function ComplaintCard({ c, showMeToo }: { c: Complaint; showMeToo?: boolean }) {
  const { priorityOf, meToo, meTooIds, user } = useStore();
  const p = priorityOf(c);
  const breached = isSlaBreached(c);
  const [meTooMsg, setMeTooMsg] = useState("");
  const isResidentRole = user?.role === "resident" || user?.role === "social_worker";
  const alreadyCounted = meTooIds.includes(c.id);
  const isOwn = !!user && c.raisedBy === user.id;
  const canMeToo = showMeToo !== false && isResidentRole && !isOwn && !alreadyCounted && c.status !== "closed";
  const handleMeToo = () => {
    const r = meToo(c.id);
    if (r.ok) setMeTooMsg(`✓ Counted — now ${r.count} people affected.`);
    else if (r.already) setMeTooMsg("You already counted this one.");
    else setMeTooMsg("Only residents can say “Me too”.");
  };
  return (
    <article className="gov-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link href={`/complaint/${c.id}`} className="font-serif text-base font-bold text-slate-900 hover:text-[#1E40AF]">{c.title}</Link>
          <p className="mt-0.5 text-xs text-slate-500">Complaint No. {c.id} · {c.category} · Priority: {c.severity} · {c.location.area} · raised {new Date(c.raisedAt).toLocaleDateString("en-IN")}</p>
        </div>
        {statusChip(c.status)}
      </div>
      <p className="mt-2 text-sm text-slate-600">{c.description}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_220px]">
        <div className="text-xs text-slate-600">
          <p>👥 {c.affectedCount} people affected {c.mergedCount > 0 ? `· ${c.mergedCount} similar report(s) merged` : ""}</p>
          <p className="mt-1">📍 {c.location.lat.toFixed(4)}, {c.location.lng.toFixed(4)} {c.photoName ? `· 📷 ${c.photoName} (geo-tagged ${c.geoTaggedAt ? new Date(c.geoTaggedAt).toLocaleString("en-IN") : ""})` : ""}</p>
          <p className="mt-1">SLA deadline: {new Date(slaDeadline(c)).toLocaleDateString("en-IN")} {breached ? <span className="font-bold text-red-600">· SLA BREACHED — auto-escalated to officer</span> : ""}</p>
          {c.assignedContractorId ? <p className="mt-1">Assigned: {c.assignedContractorId} · progress {c.progressPct}%</p> : <p className="mt-1">Not assigned yet</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {canMeToo ? (
              <button onClick={handleMeToo} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">+ Me too — I&apos;m also affected</button>
            ) : showMeToo === false ? null : !user ? (
              <Link href="/login" className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-500">Sign in as a resident to say “Me too”</Link>
            ) : alreadyCounted ? (
              <span className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">✓ You counted this — {c.affectedCount} affected</span>
            ) : isOwn ? (
              <span className="rounded bg-slate-50 px-2 py-1 text-xs text-slate-500">You raised this complaint</span>
            ) : (
              <span className="rounded bg-slate-50 px-2 py-1 text-xs text-slate-500">“Me too” is for residents — officers &amp; contractors don&apos;t vote on the affected count</span>
            )}
            <Link href={`/complaint/${c.id}`} className="rounded bg-[#1E40AF] px-2 py-1 text-xs text-white">View timeline →</Link>
          </div>
          {meTooMsg ? <p className="mt-1 text-xs font-medium text-emerald-700">{meTooMsg}</p> : null}
        </div>
        <ScoreBreakdown p={p} compact />
      </div>
    </article>
  );
}

export function Timeline({ c }: { c: Complaint }) {
  const done = new Set(c.timeline.map((t) => t.status));
  return (
    <div>
      <ol className="flex flex-wrap gap-1">
        {STATUS_ORDER.map((s) => (
          <li key={s} className={`rounded-sm px-2 py-1 text-[11px] ${done.has(s) ? "bg-[#1E40AF] text-white" : "bg-slate-100 text-slate-500"}`}>{STATUS_LABEL[s]}</li>
        ))}
        {c.status === "rework" ? <li className="rounded-sm bg-red-600 px-2 py-1 text-[11px] text-white">Rework → Re-assigned</li> : null}
      </ol>
      <ul className="mt-3 space-y-2 border-l-2 border-slate-200 pl-4">
        {c.timeline.map((t, i) => (
          <li key={i} className="text-sm">
            <span className="font-mono text-xs text-slate-400">{new Date(t.at).toLocaleString("en-IN")}</span>
            <p><b>{STATUS_LABEL[t.status]}</b> — {t.by}</p>
            <p className="text-slate-600">{t.note}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
