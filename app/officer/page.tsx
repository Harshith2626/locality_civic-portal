"use client";
import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { CATEGORY_TRADE } from "@/lib/types";
import { isSlaBreached, suggestNextContractor } from "@/lib/priority";
import { ComplaintCard } from "@/components/ComplaintCard";
import ScoreBreakdown from "@/components/ScoreBreakdown";

/** Officer dashboard: AI-ordered queue, contractors, assign, messages, cross-check, approvals. */
export default function OfficerPage() {
  const { user, complaints, contractors, approvals, notifications, assign, officerRequeue, sendMessage, approveAccount, priorityOf, markNotificationsRead } = useStore();
  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [contractorId, setContractorId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [msgFor, setMsgFor] = useState<string | null>(null);
  const [msgText, setMsgText] = useState("");

  const ordered = [...complaints].sort((a, b) => {
    const pa = priorityOf(a); const pb = priorityOf(b);
    if (pa.blocked !== pb.blocked) return pa.blocked ? 1 : -1;
    return pb.total - pa.total;
  });
  const pending = ordered.filter((c) => c.status !== "closed" && c.status !== "verified");
  const submitted = complaints.filter((c) => c.status === "submitted");
  const failed = complaints.filter((c) => c.verification?.result === "not_done" || c.status === "rework");
  const closed = complaints.filter((c) => c.status === "closed");
  const avgDays = complaints.length ? Math.round(complaints.reduce((s, c) => s + (Date.now() - new Date(c.raisedAt).getTime()) / 86400000, 0) / complaints.length) : 0;

  // FIX: role guard + no "Me too" for officers. The officer queue is for
  // assigning and monitoring — an officer must never raise a complaint or
  // vote on the affected count.
  if (!user) {
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">Officer Dashboard — sign in first</h1>
        <p className="mt-1 text-sm text-slate-700">This dashboard is for authorised officers only. <Link className="underline" href="/login">Sign in as an officer</Link> to see the AI-ordered queue.</p>
      </div>
    );
  }
  if (user.role !== "officer") {
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">This dashboard is for officers only</h1>
        <p className="mt-1 text-sm text-slate-700">You are signed in as {user.name} ({user.role.replace("_", " ")}).</p>
        <p className="mt-3 text-sm"><Link className="rounded bg-[#1E40AF] px-3 py-1.5 text-white" href={user.role === "contractor" ? "/contractor" : "/resident"}>Go to my dashboard →</Link></p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="gov-heading text-2xl">Officer Dashboard — AI-Analysed Queue</h1>
      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <div className="gov-card p-3"><dt className="text-xs text-slate-500">Pending requests</dt><dd className="font-mono text-xl font-bold">{pending.length}</dd></div>
        <div className="gov-card p-3"><dt className="text-xs text-slate-500">Submitted — awaiting verification</dt><dd className="font-mono text-xl font-bold">{submitted.length}</dd></div>
        <div className="gov-card p-3"><dt className="text-xs text-slate-500">Failed verification / rework</dt><dd className="font-mono text-xl font-bold">{failed.length}</dd></div>
        <div className="gov-card p-3"><dt className="text-xs text-slate-500">Closed · avg age {avgDays}d</dt><dd className="font-mono text-xl font-bold">{closed.length}</dd></div>
      </dl>

      <section className="gov-card p-4">
        <h2 className="gov-eyebrow">Notifications</h2>
        <ul className="mt-2 space-y-1 text-sm">{notifications.filter((n) => n.toRole === "all" || n.toRole === "officer").slice(0, 5).map((n) => <li key={n.id}>• {n.text} <span className="text-xs text-slate-400">{new Date(n.at).toLocaleString("en-IN")}</span></li>)}</ul>
        <button className="mt-2 text-xs underline" onClick={markNotificationsRead}>Mark all read</button>
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">AI-Ordered Request List — Highest Score First, Blocked Last</h2>
        <p className="text-xs text-slate-500">Score = Severity 40% + People Affected 30% + Pre-requirements 15% + Contractor Free 15% + ageing (max +10). Click a card for its timeline and messages.</p>
        <div className="mt-3 space-y-3">
          {ordered.map((c) => {
            const p = priorityOf(c);
            const trade = CATEGORY_TRADE[c.category];
            const pool = contractors.filter((ct) => ct.trade === trade);
            return (
              <div key={c.id}>
                <ComplaintCard c={c} showMeToo={false} />
                <div className="ml-4 mt-1 flex flex-wrap items-center gap-2 border-l-2 border-blue-200 pl-3 text-xs">
                  {isSlaBreached(c) ? <span className="rounded bg-red-100 px-2 py-0.5 font-bold text-red-700">SLA BREACHED — auto-escalated</span> : null}
                  {c.status === "raised" || c.status === "ai_checked" || c.status === "rework" ? (
                    <>
                      <button className="rounded bg-[#1E40AF] px-2 py-1 text-white" onClick={() => { setAssignFor(assignFor === c.id ? null : c.id); setContractorId(pool[0]?.id ?? ""); }}>Assign work…</button>
                      {assignFor === c.id ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <select className="rounded border border-slate-300 px-2 py-1" value={contractorId} onChange={(e) => setContractorId(e.target.value)}>
                            {pool.map((ct) => <option key={ct.id} value={ct.id}>{ct.name} — {ct.assignedCount} assigned</option>)}
                          </select>
                          <input type="date" className="rounded border border-slate-300 px-2 py-1" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                          <button className="rounded bg-emerald-600 px-2 py-1 text-white" onClick={() => { if (!contractorId || !deadline) return; assign(c.id, contractorId, deadline, c.prerequisites.map((x) => x.label)); setAssignFor(null); }}>Confirm assignment</button>
                          {pool.length === 0 ? <span className="text-red-600">No {trade} contractor registered.</span> : null}
                        </span>
                      ) : null}
                    </>
                  ) : null}
                  {c.verification?.result === "not_done" || c.status === "rework" ? (
                    <button className="rounded bg-red-600 px-2 py-1 text-white" onClick={() => officerRequeue(c.id)}>Re-queue on officer instruction (rework, priority re-calculated)</button>
                  ) : null}
                  <button className="rounded border border-slate-300 px-2 py-1" onClick={() => setMsgFor(msgFor === c.id ? null : c.id)}>Message contractor…</button>
                  {msgFor === c.id ? (
                    <span className="flex gap-2">
                      <input className="rounded border border-slate-300 px-2 py-1" placeholder="Instruction for the contractor" value={msgText} onChange={(e) => setMsgText(e.target.value)} />
                      <button className="rounded bg-[#1E40AF] px-2 py-1 text-white" onClick={() => { if (!msgText.trim()) return; sendMessage(c.id, msgText); setMsgText(""); setMsgFor(null); }}>Send</button>
                    </span>
                  ) : null}
                  <span className="text-slate-500">Suggested next free {trade}: {suggestNextContractor(trade, contractors, c.assignedContractorId)?.name ?? "none"}</span>
                </div>
                <div className="mt-2"><ScoreBreakdown p={p} /></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="gov-card p-4">
          <h2 className="gov-eyebrow">Contractors — Status</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {contractors.map((ct) => (
              <li key={ct.id} className="flex justify-between border-b border-slate-100 pb-2">
                <span><b>{ct.name}</b> · {ct.trade} · {ct.phone}<br /><span className="text-xs text-slate-500">★ {ct.rating} · {ct.completedWorks} works completed</span></span>
                <span className={`h-fit rounded-sm px-2 py-0.5 text-xs ${ct.assignedCount === 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{ct.assignedCount === 0 ? "Free" : `${ct.assignedCount} assigned`}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="gov-card p-4">
          <h2 className="gov-eyebrow">Submitted as Completed — Cross-Check</h2>
          {submitted.length === 0 && failed.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing awaiting cross-check.</p> : null}
          {submitted.map((c) => <p key={c.id} className="mt-2 text-sm"><Link className="font-semibold hover:text-[#1E40AF]" href={`/complaint/${c.id}`}>{c.id} — {c.title}</Link> · after-photo: {c.afterPhotoName ?? "none"} · awaiting social worker verification</p>)}
          {failed.map((c) => <p key={c.id} className="mt-2 text-sm text-red-700"><Link className="font-semibold underline" href={`/complaint/${c.id}`}>{c.id} — {c.title}</Link> · verification: NOT DONE · rework #{c.reworkCount}</p>)}
          <h2 className="gov-eyebrow mt-4">Account Approvals — Pending</h2>
          {approvals.filter((a) => a.status === "pending").length === 0 ? <p className="mt-2 text-sm text-slate-500">No pending approvals.</p> : approvals.filter((a) => a.status === "pending").map((a) => (
            <p key={a.id} className="mt-2 text-sm">{a.name} · {a.role} · {a.email} · ID: {a.idProof}
              <button className="ml-2 rounded bg-emerald-600 px-2 py-0.5 text-white" onClick={() => approveAccount(a.id, true)}>Approve</button>
              <button className="ml-1 rounded bg-red-600 px-2 py-0.5 text-white" onClick={() => approveAccount(a.id, false)}>Reject</button>
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}
