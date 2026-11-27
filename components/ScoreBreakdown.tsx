"use client";
import type { PriorityBreakdown } from "@/lib/types";

/** Transparent AI priority breakdown — never a black box (Final Plan §4). */
export default function ScoreBreakdown({ p, compact = false }: { p: PriorityBreakdown; compact?: boolean }) {
  const rows: [string, number, string][] = [
    ["Severity", p.severity, "40%"],
    ["People affected", p.affected, "30%"],
    ["Pre-requirements ready", p.prerequisites, "15%"],
    ["Contractor free", p.contractorFree, "15%"],
  ];
  return (
    <div className="gov-card p-3">
      <div className="flex items-baseline justify-between">
        <span className="gov-eyebrow">AI Priority Score</span>
        <span className={`font-serif text-xl font-bold ${p.total >= 70 ? "text-red-700" : p.total >= 45 ? "text-amber-700" : "text-emerald-700"}`}>{p.total}<span className="text-xs text-slate-400">/100</span></span>
      </div>
      {p.blocked ? <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">Blocked — pre-requirements not ready. Held in queue.</p> : null}
      {compact ? null : (
        <div className="mt-2 space-y-1">
          {rows.map(([label, val, w]) => (
            <div key={label} className="flex items-center gap-2 text-xs">
              <span className="w-40 text-slate-600">{label} <span className="text-slate-400">({w})</span></span>
              <span className="h-2 flex-1 overflow-hidden rounded bg-slate-100"><span className="block h-full bg-[#1E40AF]" style={{ width: `${val}%` }} /></span>
              <span className="w-8 text-right font-mono">{val}</span>
            </div>
          ))}
          <p className="text-xs text-slate-500">Ageing bonus: +{p.ageingBonus} (max +10)</p>
          <ul className="mt-1 list-disc pl-4 text-xs text-slate-600">{p.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
