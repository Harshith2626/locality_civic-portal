"use client";
import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { CATEGORY_TRADE } from "@/lib/types";
import { suggestNextContractor } from "@/lib/priority";
import { statusChip } from "@/components/ComplaintCard";
import LocalityBar from "@/components/LocalityBar";
import { ALL_BENGALURU, getLocality, matchesView } from "@/lib/localities";

/** Contractor dashboard: only my assigned works, accept/reject, update progress. */
export default function ContractorPage() {
  const { user, complaints, contractors, acceptWork, rejectWork, updateProgress, submitCompleted, sendMessage, viewLocalityId } = useStore();
  const viewName = viewLocalityId === ALL_BENGALURU ? "All Bengaluru" : getLocality(viewLocalityId)?.name ?? "Yelahanka New Town";
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [suggested, setSuggested] = useState<{ id: string; name: string } | null>(null);
  const [pct, setPct] = useState<Record<string, number>>({});
  const [afterPhoto, setAfterPhoto] = useState("");

  // Live mapping: the signed-in contractor account owns one contractor
  // record — via users/{uid}.contractorId in live mode, via the demo ids
  // in demo mode, falling back to the first Road contractor.
  const myRecord = user?.contractorId
    ? contractors.find((c) => c.id === user.contractorId)
    : user?.id === "u-contractor-road" ? contractors.find((c) => c.id === "c-road-1")
    : user?.id === "u-contractor-drain" ? contractors.find((c) => c.id === "c-drain-1")
    : contractors.find((c) => c.trade === "Road");
  // v2: assigned works, filtered to the feed locality (All Bengaluru shows all).
  const mine = complaints.filter((c) => c.assignedContractorId === myRecord?.id && matchesView(c.localityId, viewLocalityId));
  const waiting = mine.filter((c) => c.status === "assigned");
  const active = mine.filter((c) => c.status === "in_progress");
  const done = mine.filter((c) => c.status === "submitted" || c.status === "verified" || c.status === "closed");

  // FIX: role guard — only contractors see assigned works here.
  if (!user) {
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">Contractor Dashboard — sign in first</h1>
        <p className="mt-1 text-sm text-slate-700">This dashboard is for authorised contractors only. <Link className="underline" href="/login">Sign in as a contractor</Link> to see your assigned works.</p>
      </div>
    );
  }
  if (user.role !== "contractor") {
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">This dashboard is for contractors only</h1>
        <p className="mt-1 text-sm text-slate-700">You are signed in as {user.name} ({user.role.replace("_", " ")}).</p>
        <p className="mt-3 text-sm"><Link className="rounded bg-[#1E40AF] px-3 py-1.5 text-white" href={user.role === "officer" ? "/officer" : "/resident"}>Go to my dashboard →</Link></p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="gov-heading text-2xl">Contractor Dashboard — {myRecord?.name ?? "Contractor"}</h1>
      <LocalityBar />
      <p className="text-sm text-slate-600">Showing assigned works in <b>{viewName}</b> · Allotted localities: {(myRecord?.localityIds ?? []).map((id) => getLocality(id)?.name ?? id).join(", ") || "—"}</p>
      <p className="text-sm text-slate-600">You see <b>only your assigned works</b> — not the officer queue, not other contractors&apos; work. Trade: {myRecord?.trade} · {myRecord?.assignedCount ?? 0} assigned · ★ {myRecord?.rating} · {myRecord?.completedWorks} completed.</p>

      {waiting.length > 0 ? (
        <section>
          <h2 className="gov-eyebrow text-sm">Awaiting Your Decision — Accept or Reject</h2>
          {waiting.map((c) => (
            <article key={c.id} className="mt-2 rounded border border-slate-200 bg-white p-4">
              <div className="flex justify-between"><Link className="font-semibold hover:text-[#1E40AF]" href={`/complaint/${c.id}`}>{c.id} — {c.title}</Link>{statusChip(c.status)}</div>
              <p className="text-sm text-slate-600">{c.description} · {c.location.area} · Deadline: {c.deadline ? new Date(c.deadline).toLocaleDateString("en-IN") : "—"}</p>
              <p className="text-xs text-slate-500">Pre-requirements: {c.prerequisites.map((p) => `${p.label} (${p.done ? "ready" : "not ready"})`).join(", ") || "none"}</p>
              <div className="mt-2 flex gap-2">
                <button className="rounded bg-emerald-600 px-3 py-1 text-sm text-white" onClick={() => acceptWork(c.id)}>Accept — start work</button>
                <button className="rounded bg-red-600 px-3 py-1 text-sm text-white" onClick={() => setRejectFor(rejectFor === c.id ? null : c.id)}>Reject…</button>
              </div>
              {rejectFor === c.id ? (
                <div className="mt-2 rounded bg-red-50 p-3 text-sm">
                  <p className="font-semibold text-red-800">Rejecting requires a reason — it goes to the officer.</p>
                  <div className="mt-1 flex gap-2">
                    <input className="flex-1 rounded border border-slate-300 px-2 py-1" placeholder="Reason, e.g. No jetting machine available this week" value={reason} onChange={(e) => setReason(e.target.value)} />
                    <button className="rounded bg-red-600 px-3 py-1 text-white" onClick={() => {
                      if (!reason.trim()) return;
                      const r = rejectWork(c.id, reason);
                      setSuggested(r.suggested ? { id: r.suggested.id, name: r.suggested.name } : null);
                      setReason(""); setRejectFor(null);
                    }}>Confirm reject</button>
                  </div>
                  {suggested ? <p className="mt-2 text-emerald-800">AI auto-suggest: next free {CATEGORY_TRADE[c.category]} contractor is <b>{suggested.name}</b> — the officer can assign them.</p> : null}
                </div>
              ) : null}
            </article>
          ))}
        </section>
      ) : <p className="text-sm text-slate-500">No works awaiting your decision.</p>}

      <section>
        <h2 className="gov-eyebrow text-sm">In Progress — Update Progress</h2>
        {active.length === 0 ? <p className="mt-2 text-sm text-slate-500">No active works.</p> : active.map((c) => (
          <article key={c.id} className="mt-2 rounded border border-slate-200 bg-white p-4">
            <div className="flex justify-between"><Link className="font-semibold hover:text-[#1E40AF]" href={`/complaint/${c.id}`}>{c.id} — {c.title}</Link>{statusChip(c.status)}</div>
            <p className="text-sm">Progress: {c.progressPct}%</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <input type="range" min={0} max={100} value={pct[c.id] ?? c.progressPct} onChange={(e) => setPct({ ...pct, [c.id]: Number(e.target.value) })} />
              <span className="font-mono">{pct[c.id] ?? c.progressPct}%</span>
              <button className="rounded bg-[#1E40AF] px-3 py-1 text-white" onClick={() => updateProgress(c.id, pct[c.id] ?? c.progressPct, `Progress updated to ${pct[c.id] ?? c.progressPct}%`)}>Update progress</button>
              <input type="file" accept="image/*" className="text-xs" onChange={(e) => setAfterPhoto(e.target.files?.[0]?.name ?? "")} />
              <button className="rounded bg-emerald-600 px-3 py-1 text-white" onClick={() => submitCompleted(c.id, afterPhoto || null)}>Submit as completed {afterPhoto ? `(${afterPhoto})` : ""}</button>
            </div>
            <p className="mt-1 text-xs text-slate-500">Submitting sends it to the social worker for verification — with your after-photo from the same spot.</p>
          </article>
        ))}
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Submitted / Done</h2>
        {done.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing submitted yet.</p> : done.map((c) => (
          <p key={c.id} className="mt-1 text-sm"><Link className="font-semibold hover:text-[#1E40AF]" href={`/complaint/${c.id}`}>{c.id} — {c.title}</Link> · {statusChip(c.status)}</p>
        ))}
      </section>

      <section className="gov-card p-4">
        <h2 className="gov-eyebrow">Messages from the Officer (Threaded per Work)</h2>
        {mine.flatMap((c) => c.messages.map((m) => ({ ...m, cid: c.id }))).length === 0
          ? <p className="mt-2 text-sm text-slate-500">No messages yet.</p>
          : mine.flatMap((c) => c.messages.map((m) => ({ ...m, cid: c.id }))).map((m, i) => (
            <p key={i} className="mt-1 text-sm"><b>{m.cid}</b> — {m.from}: {m.text} <span className="text-xs text-slate-400">{new Date(m.at).toLocaleString("en-IN")}</span></p>
          ))}
      </section>
    </div>
  );
}
