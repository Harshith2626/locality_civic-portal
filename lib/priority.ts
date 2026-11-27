// Locality Civic Portal — AI assistant (RULE-BASED, transparent).
// Final Plan §4: priority is NOT first-come-first-served.
// Weights: Severity 40%, People Affected 30%, Pre-requirements ready 15%,
// Contractor free 15%, plus an ageing bonus. Every factor is shown to the officer.

import {
  CATEGORY_TRADE,
  Complaint,
  Contractor,
  PriorityBreakdown,
  SEVERITY_SCORE,
} from "./types";

export const WEIGHTS = { severity: 0.4, affected: 0.3, prerequisites: 0.15, contractorFree: 0.15 };
export const AGEING_PER_DAY = 1; // +1 point per day open, capped at +10
export const AGEING_CAP = 10;

/** Days between two ISO dates (rounded down, never negative). */
export function daysBetween(fromIso: string, toIso: string): number {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/** Haversine distance in metres — used for the ~100 m duplicate rule. */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

/** Jaccard similarity of two texts, 0–1. */
export function textSimilarity(a: string, b: string): number {
  const A = tokenize(a);
  const B = tokenize(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  A.forEach((w) => { if (B.has(w)) inter += 1; });
  return inter / (A.size + B.size - inter);
}

export interface DuplicateMatch {
  complaint: Complaint;
  distanceM: number;
  similarity: number;
}

/**
 * Duplicate rule (Final Plan §5): same category + location within ~100 m
 * + similar text (title/description). Returns candidates sorted by closeness.
 */
export function findDuplicates(
  candidate: Pick<Complaint, "category" | "location" | "title" | "description">,
  all: Complaint[]
): DuplicateMatch[] {
  return all
    .filter((c) => c.status !== "closed")
    .map((c) => ({
      complaint: c,
      distanceM: distanceMeters(
        candidate.location.lat, candidate.location.lng,
        c.location.lat, c.location.lng
      ),
      similarity: textSimilarity(
        `${candidate.title} ${candidate.description}`,
        `${c.title} ${c.description}`
      ),
    }))
    .filter((m) => m.complaint.category === candidate.category && m.distanceM <= 100 && m.similarity >= 0.25)
    .sort((x, y) => x.distanceM - y.distanceM);
}

function affectedScore(affectedCount: number): number {
  // 1 person = 20, 5 = 60, 10 = 85, 20+ = 100
  return Math.min(100, Math.round(100 * (1 - Math.exp(-affectedCount / 6))));
}

export function computePriority(
  c: Complaint,
  contractors: Contractor[],
  nowIso: string = new Date().toISOString()
): PriorityBreakdown {
  const reasons: string[] = [];
  const severity = SEVERITY_SCORE[c.severity];
  reasons.push(`${c.severity} severity (${c.category})`);

  const affected = affectedScore(c.affectedCount);
  reasons.push(`${c.affectedCount} people affected${c.mergedCount > 0 ? ` — ${c.mergedCount} similar report(s) merged` : ""}`);

  const totalPre = c.prerequisites.length;
  const donePre = c.prerequisites.filter((p) => p.done).length;
  const prerequisites = totalPre === 0 ? 100 : Math.round((donePre / totalPre) * 100);
  const blocked = totalPre > 0 && donePre < totalPre;
  if (blocked) reasons.push(`Blocked: ${totalPre - donePre} of ${totalPre} pre-requirement(s) not ready`);
  else reasons.push("All pre-requirements ready");

  const trade = CATEGORY_TRADE[c.category];
  const free = contractors.filter((ct) => ct.trade === trade && ct.assignedCount < 3);
  const contractorFree = free.length > 0 ? 100 : contractors.some((ct) => ct.trade === trade) ? 40 : 0;
  if (free.length > 0) reasons.push(`${free.length} ${trade} contractor(s) free`);
  else reasons.push(`No free ${trade} contractor — queue will wait`);

  const ageDays = daysBetween(c.raisedAt, nowIso);
  const ageingBonus = Math.min(AGEING_CAP, ageDays * AGEING_PER_DAY);
  if (ageingBonus > 0) reasons.push(`Ageing bonus +${ageingBonus} (${ageDays} day(s) open)`);
  if (c.reworkCount > 0) reasons.push(`Rework #${c.reworkCount} — failed verification, priority re-calculated`);

  const total = Math.min(
    100,
    Math.round(
      severity * WEIGHTS.severity +
      affected * WEIGHTS.affected +
      prerequisites * WEIGHTS.prerequisites +
      contractorFree * WEIGHTS.contractorFree +
      ageingBonus
    )
  );
  return { severity, affected, prerequisites, contractorFree, ageingBonus, total, blocked, reasons };
}

/** SLA deadline for a complaint, from its raised date and severity. */
export function slaDeadline(c: Complaint): string {
  const days = { Critical: 3, High: 7, Medium: 14, Low: 30 }[c.severity];
  return new Date(new Date(c.raisedAt).getTime() + days * 86_400_000).toISOString();
}

/** True when the SLA deadline has passed and the complaint is not closed/verified. */
export function isSlaBreached(c: Complaint, nowIso: string = new Date().toISOString()): boolean {
  if (c.status === "closed" || c.status === "verified") return false;
  return new Date(nowIso).getTime() > new Date(slaDeadline(c)).getTime();
}

/** Next free contractor of the same trade (fewest assigned works). Used on reject. */
export function suggestNextContractor(
  trade: string,
  contractors: Contractor[],
  excludeId: string | null
): Contractor | null {
  const pool = contractors
    .filter((ct) => ct.trade === trade && ct.id !== excludeId)
    .sort((a, b) => a.assignedCount - b.assignedCount);
  return pool[0] ?? null;
}
