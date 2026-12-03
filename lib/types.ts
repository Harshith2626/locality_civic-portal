// Locality Civic Portal — shared types.
// Mirrors sections 3, 8, 14 of the Final Plan.

export type Role = "officer" | "contractor" | "social_worker" | "resident";
export type LoginType = "admin" | "resident";
export type Trade = "Road" | "Electrical" | "Drainage" | "Water" | "Construction" | "Other";
export type Category = "Pothole" | "Street Light" | "Drainage" | "Unfinished Construction" | "Water" | "Other";
export type Severity = "Critical" | "High" | "Medium" | "Low";

export type ComplaintStatus =
  | "raised"
  | "ai_checked"
  | "assigned"
  | "in_progress"
  | "submitted"
  | "verified"
  | "closed"
  | "rework";

export const STATUS_LABEL: Record<ComplaintStatus, string> = {
  raised: "Raised",
  ai_checked: "AI Checked / Merged",
  assigned: "Assigned",
  in_progress: "In Progress",
  submitted: "Submitted as Completed",
  verified: "Verified",
  closed: "Closed",
  rework: "Rework — back in queue",
};

export const STATUS_ORDER: ComplaintStatus[] = [
  "raised",
  "ai_checked",
  "assigned",
  "in_progress",
  "submitted",
  "verified",
  "closed",
];

export interface TimelineEvent {
  at: string; // ISO date
  status: ComplaintStatus;
  by: string;
  note: string;
}

export interface Prerequisite {
  label: string;
  done: boolean;
}

export interface PriorityBreakdown {
  severity: number; // 0-100 sub-score
  affected: number;
  prerequisites: number;
  contractorFree: number;
  ageingBonus: number;
  total: number; // 0-100 + ageing bonus, capped at 100
  blocked: boolean;
  reasons: string[];
}

export interface Complaint {
  id: string;
  category: Category;
  title: string;
  description: string;
  severity: Severity;
  location: { lat: number; lng: number; area: string; landmark: string };
  photoName: string | null;
  photoDataUrl: string | null; // demo mode: object URL / placeholder, never a real path
  geoTaggedAt: string | null;
  raisedBy: string;
  raisedByName: string;
  raisedAt: string;
  affectedCount: number; // reports + "Me too"
  mergedCount: number; // similar reports merged into this one
  mergeGroupId: string;
  status: ComplaintStatus;
  assignedContractorId: string | null;
  deadline: string | null; // ISO date, set on assignment
  prerequisites: Prerequisite[];
  progressPct: number;
  afterPhotoName: string | null;
  verification: {
    socialWorkerName: string | null;
    result: "pending" | "done" | "not_done" | null;
    verifiedAt: string | null;
    afterPhotoName: string | null;
    residentDecision: "pending" | "confirmed" | "disputed" | null;
    residentDecisionAt: string | null;
    confirmDeadline: string | null; // +48h from social-worker verification
  } | null;
  reworkCount: number;
  /** v2: Bengaluru locality this complaint belongs to (constituency area). */
  localityId?: string;
  timeline: TimelineEvent[];
  messages: { at: string; from: string; role: Role; text: string }[];
}

export interface Contractor {
  id: string;
  name: string;
  trade: Trade;
  phone: string;
  /** v2: localities this contractor is allotted to (constituency areas). */
  localityIds?: string[];
  assignedCount: number;
  rating: number; // 0-5, after verification
  completedWorks: number;
}

export interface WorkAlert {
  id: string;
  title: string;
  road: string;
  area: string;
  startDate: string;
  endDate: string;
  alternateRoute: string;
  postedBy: string;
  postedByRole: Role;
  /** v2: locality this ongoing work belongs to. */
  localityId?: string;
  postedAt: string;
  linkedComplaintId: string | null;
}

export interface DemoUser {
  id: string;
  name: string;
  role: Role;
  loginType: LoginType;
  email: string;
  password: string; // demo only — never use for a real account
  approved: boolean; // false = pending approval, powers locked
  locality: string;
  /** v2: locality id from lib/localities.ts (e.g. 'hebbal'). */
  localityId?: string;
  /** v2: how the locality was set — 'gps' (live location), 'manual' (dropdown), 'nearest' (outside every radius). */
  localitySource?: "gps" | "manual" | "nearest";
  /** v2: phone number (contractors, and any user who adds one on /profile). */
  phone?: string;
  /** Live mode: the contractors/{id} record this user works as, if a contractor.
      Demo mode: the contractor page also falls back to the demo-id mapping. */
  contractorId?: string;
}

export interface ApprovalRequest {
  id: string;
  name: string;
  /** For 'signup': the role requested. For 'role_change': the NEW role requested. */
  role: Role;
  email: string;
  idProof: string;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
  /** v2: 'signup' (default) or 'role_change' (existing user asking to change role). */
  type?: "signup" | "role_change";
  /** v2 role_change only: the user's current role. */
  currentRole?: Role;
  /** v2 role_change to contractor only: trade + phone for the new contractor record. */
  trade?: Trade;
  phone?: string;
}

export interface Notification {
  id: string;
  at: string;
  toRole: Role | "all";
  toUserId?: string;
  text: string;
  read: boolean;
}

export const CATEGORIES: Category[] = [
  "Pothole",
  "Street Light",
  "Drainage",
  "Unfinished Construction",
  "Water",
  "Other",
];

export const TRADES: Trade[] = ["Road", "Electrical", "Drainage", "Water", "Construction", "Other"];

/** Which trade fixes which category. A drainage contractor must not get a street-light job. */
export const CATEGORY_TRADE: Record<Category, Trade> = {
  Pothole: "Road",
  "Street Light": "Electrical",
  Drainage: "Drainage",
  "Unfinished Construction": "Construction",
  Water: "Water",
  Other: "Other",
};

/** SLA in days, by severity (Final Plan §4 / §12). */
export const SLA_DAYS: Record<Severity, number> = {
  Critical: 3,
  High: 7,
  Medium: 14,
  Low: 30,
};

export const SEVERITY_SCORE: Record<Severity, number> = {
  Critical: 100,
  High: 75,
  Medium: 50,
  Low: 25,
};
