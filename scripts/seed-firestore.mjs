// Seed script — run ONCE after creating the Firebase project.
//   cd code && npm run seed:firestore
//
// What it does (client SDK only — no service account, no admin key):
//   1. Reads .env.local (never commit it — .gitignore already excludes it).
//   2. Creates the 6 demo Auth users (Email/Password) + their users/{uid}
//      profile docs (role / approved / locality / contractorId).
//   3. Signs in as the officer and seeds contractors, workAlerts, approvals.
//   4. Signs in as the resident and seeds the 6 complaints (raisedBy is
//      rewritten to the resident's real Auth uid — the demo "u-resident"
//      id only exists in demo mode).
// It is idempotent: re-running it overwrites the same docs and reuses
// existing Auth accounts (it signs in when the email already exists).
// WARNING: run it once. Re-running it will reset the seeded complaints
// to their original state. Never paste .env.local anywhere — not in chat,
// not in git, not in a screenshot.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, getFirestore, setDoc } from "firebase/firestore";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CODE_DIR = join(__dirname, "..");

// --- 1. Read .env.local -------------------------------------------------
function loadEnv() {
  let raw;
  try {
    raw = readFileSync(join(CODE_DIR, ".env.local"), "utf8");
  } catch {
    console.error("ERROR: code/.env.local not found. Copy .env.example to .env.local and fill it in first (see README.md, 'Go live').");
    process.exit(1);
  }
  const env = {};
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/);
    if (m) env[m[1]] = m[2].replace(/"$/, "");
  }
  if (!env.NEXT_PUBLIC_FIREBASE_API_KEY || !env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    console.error("ERROR: .env.local is missing NEXT_PUBLIC_FIREBASE_API_KEY / NEXT_PUBLIC_FIREBASE_PROJECT_ID.");
    process.exit(1);
  }
  return env;
}

const env = loadEnv();
const app = initializeApp({
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const db = getFirestore(app);
const LOCALITY = "Yelahanka New Town";
const LOCALITY_ID = "yelahanka-new-town"; // v2: locality id for the v1 seed set

// --- 2. Seed data (mirrors lib/seed.ts — keep the two in sync) ----------
const DEMO_USERS = [
  { name: "Meera Rao", role: "officer", loginType: "admin", email: "officer@demo.local", password: "officer123", approved: true },
  { name: "Ravi Kumar — RK Roadworks", role: "contractor", loginType: "admin", email: "ravi.road@demo.local", password: "contractor123", approved: true, contractorId: "c-road-1" },
  { name: "Suresh Gowda — Drainage Works", role: "contractor", loginType: "admin", email: "suresh.drain@demo.local", password: "contractor123", approved: true, contractorId: "c-drain-1" },
  { name: "Lakshmi Devi", role: "social_worker", loginType: "resident", email: "lakshmi@demo.local", password: "social123", approved: true },
  { name: "Harshith H.", role: "resident", loginType: "resident", email: "resident@demo.local", password: "resident123", approved: true },
  { name: "Anil Shetty (pending)", role: "contractor", loginType: "admin", email: "anil.pending@demo.local", password: "pending123", approved: false },
];

const CONTRACTORS = [
  { id: "c-road-1", name: "Ravi Kumar — RK Roadworks", trade: "Road", phone: "+91 98450 11111", localityIds: ["yelahanka-new-town"], assignedCount: 1, rating: 4.6, completedWorks: 18 },
  { id: "c-road-2", name: "Manjunath Constructions", trade: "Road", phone: "+91 98450 22222", localityIds: ["hebbal", "sarvagnanagar"], assignedCount: 0, rating: 4.2, completedWorks: 11 },
  { id: "c-elec-1", name: "BrightLine Electricals", trade: "Electrical", phone: "+91 98450 33333", localityIds: ["yelahanka-new-town", "malleshwaram"], assignedCount: 1, rating: 4.8, completedWorks: 24 },
  { id: "c-drain-1", name: "Suresh Gowda — Drainage Works", trade: "Drainage", phone: "+91 98450 44444", localityIds: ["yelahanka-new-town", "hebbal"], assignedCount: 2, rating: 4.1, completedWorks: 9 },
  { id: "c-water-1", name: "AquaFix Water Works", trade: "Water", phone: "+91 98450 55555", localityIds: ["btm-layout", "bangalore-south"], assignedCount: 0, rating: 4.5, completedWorks: 14 },
  { id: "c-cons-1", name: "Namma Build Constructions", trade: "Construction", phone: "+91 98450 66666", localityIds: ["mahadevapura"], assignedCount: 1, rating: 3.9, completedWorks: 7 },
  { id: "c-heb-1", name: "Hebbal Roadworks — Prakash Shetty", trade: "Road", phone: "+91 98450 77777", localityIds: ["hebbal"], assignedCount: 1, rating: 4.4, completedWorks: 12 },
  { id: "c-mah-1", name: "Mahadevapura Drainage — Imran Khan", trade: "Drainage", phone: "+91 98450 88888", localityIds: ["mahadevapura"], assignedCount: 1, rating: 4.0, completedWorks: 8 },
];

const ALERTS = [
  { id: "AL-1", title: "Doddaballapur Road service lane under repair", road: "Doddaballapur Road service lane", area: "Yelahanka New Town", startDate: "2026-11-25", endDate: "2026-11-27", alternateRoute: "Use 16th Cross → 9th Main to reach Doddaballapur Road. Avoid the service lane 9 am–5 pm.", postedBy: "Ravi Kumar", postedByRole: "contractor", postedAt: "2026-11-25T09:00:00+05:30", linkedComplaintId: "CMP-1002", localityId: "yelahanka-new-town" },
  { id: "AL-2", title: "Drain cleaning on 16th Cross — 3 days", road: "16th Cross", area: "Yelahanka New Town", startDate: "2026-11-26", endDate: "2026-11-28", alternateRoute: "Use 15th Cross for two-wheelers; heavy vehicles use the main road.", postedBy: "Suresh Gowda", postedByRole: "contractor", postedAt: "2026-11-26T08:00:00+05:30", linkedComplaintId: "CMP-1001", localityId: "yelahanka-new-town" },
  { id: "AL-3", title: "Footpath work on 12th Cross — pedestrians use the road", road: "12th Cross", area: "Yelahanka New Town", startDate: "2026-11-26", endDate: "2026-11-30", alternateRoute: "Pedestrians: use the opposite footpath on 12th Cross. Work is paused pending BESCOM clearance.", postedBy: "Lakshmi Devi", postedByRole: "social_worker", postedAt: "2026-11-26T10:00:00+05:30", linkedComplaintId: "CMP-1005", localityId: "yelahanka-new-town" },
  { id: "AL-4", title: "Hebbal flyover service road repair", road: "Hebbal flyover service road", area: "Hebbal", startDate: "2026-11-27", endDate: "2026-12-03", alternateRoute: "Use Outer Ring Road service lane via Hebbal lake road.", postedBy: "Prakash Shetty", postedByRole: "contractor", postedAt: "2026-11-27T09:00:00+05:30", linkedComplaintId: "CMP-1007", localityId: "hebbal" },
  { id: "AL-5", title: "Drain desilting near Mahadevapura lake", road: "Mahadevapura lake bund road", area: "Mahadevapura", startDate: "2026-11-26", endDate: "2026-11-30", alternateRoute: "Use Whitefield Road via the lake bund diversion.", postedBy: "Imran Khan", postedByRole: "contractor", postedAt: "2026-11-26T08:00:00+05:30", linkedComplaintId: "CMP-1008", localityId: "mahadevapura" },
  { id: "AL-6", title: "Water pipeline repair on 100 Feet Road, BTM Layout", road: "100 Feet Road, BTM Layout", area: "BTM Layout", startDate: "2026-11-27", endDate: "2026-12-02", alternateRoute: "Water supply to 1st Stage BTM Layout may be low 10 am–2 pm.", postedBy: "AquaFix Water Works", postedByRole: "contractor", postedAt: "2026-11-27T08:00:00+05:30", linkedComplaintId: "CMP-1010", localityId: "btm-layout" },
];

const APPROVALS = [
  { id: "AP-1", name: "Anil Shetty", role: "contractor", email: "anil.pending@demo.local", idProof: "Trade licence no. TRD-2026-8841 (uploaded)", requestedAt: "2026-11-25T12:00:00+05:30", status: "pending" },
  { id: "AP-2", name: "Kavya N.", role: "social_worker", email: "kavya@demo.local", idProof: "Resident Welfare Association letter (uploaded)", requestedAt: "2026-11-26T09:00:00+05:30", status: "pending" },
];

// Complaints are copied from lib/seed.ts; raisedBy is rewritten to the
// resident's real Auth uid in step 4 below.
const COMPLAINTS = [
  { id: "CMP-1001", category: "Drainage", title: "Open drain overflowing near 16th Cross", description: "Drain has been overflowing for 4 days, waterlogging the road and mosquitoes are breeding. School children walk this way.", severity: "Critical", location: { lat: 13.1206, lng: 77.6128, area: "16th Cross, Yelahanka New Town", landmark: "Near Govt School gate" }, photoName: "drain-16th-cross.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-22T08:12:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-22T08:12:00+05:30", affectedCount: 14, mergedCount: 5, mergeGroupId: "MG-DRAIN-16", status: "assigned", assignedContractorId: "c-drain-1", deadline: "2026-11-29T00:00:00+05:30", prerequisites: [{ label: "Jetting machine available", done: true }, { label: "Traffic clearance for 16th Cross", done: true }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, timeline: [{ at: "2026-11-22T08:12:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }, { at: "2026-11-22T08:14:00+05:30", status: "ai_checked", by: "AI Assistant", note: "5 similar reports merged (same category, within 100 m)" }, { at: "2026-11-23T10:00:00+05:30", status: "assigned", by: "Meera Rao (Officer)", note: "Assigned to Suresh Gowda — Drainage Works, deadline 29 Nov" }], messages: [{ at: "2026-11-23T10:05:00+05:30", from: "Meera Rao", role: "officer", text: "Please start with the blockage near the school gate first — children use this road in the morning." }] },
  { id: "CMP-1002", category: "Pothole", title: "Deep pothole on Doddaballapur Road service lane", description: "Pothole about 2 ft wide, two two-wheelers slipped here this week.", severity: "High", location: { lat: 13.1212, lng: 77.6135, area: "Doddaballapur Road service lane", landmark: "Opposite RMZ Galleria" }, photoName: "pothole-service-lane.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-20T18:40:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-20T18:40:00+05:30", affectedCount: 8, mergedCount: 2, mergeGroupId: "MG-POT-SVC", status: "in_progress", assignedContractorId: "c-road-1", deadline: "2026-11-27T00:00:00+05:30", prerequisites: [{ label: "Bitumen material delivered", done: true }], progressPct: 55, afterPhotoName: null, verification: null, reworkCount: 0, timeline: [{ at: "2026-11-20T18:40:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }, { at: "2026-11-20T18:42:00+05:30", status: "ai_checked", by: "AI Assistant", note: "2 similar reports merged" }, { at: "2026-11-21T09:00:00+05:30", status: "assigned", by: "Meera Rao (Officer)", note: "Assigned to RK Roadworks" }, { at: "2026-11-25T11:00:00+05:30", status: "in_progress", by: "Ravi Kumar", note: "Filling started — 55% complete" }], messages: [] },
  { id: "CMP-1003", category: "Street Light", title: "Street light not working on 9th Main", description: "Three consecutive street lights dead for a week, the stretch is fully dark after 7 pm.", severity: "High", location: { lat: 13.1198, lng: 77.6119, area: "9th Main, Yelahanka New Town", landmark: "Near park entrance" }, photoName: "streetlight-9th-main.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-24T19:30:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-24T19:30:00+05:30", affectedCount: 6, mergedCount: 1, mergeGroupId: "MG-LIGHT-9", status: "submitted", assignedContractorId: "c-elec-1", deadline: "2026-11-28T00:00:00+05:30", prerequisites: [{ label: "Replacement lamps in stock", done: true }], progressPct: 100, afterPhotoName: "streetlight-fixed.jpg", verification: { socialWorkerName: null, result: "pending", verifiedAt: null, afterPhotoName: "streetlight-fixed.jpg", residentDecision: "pending", residentDecisionAt: null, confirmDeadline: null }, reworkCount: 0, timeline: [{ at: "2026-11-24T19:30:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }, { at: "2026-11-25T09:00:00+05:30", status: "assigned", by: "Meera Rao (Officer)", note: "Assigned to BrightLine Electricals" }, { at: "2026-11-26T16:00:00+05:30", status: "submitted", by: "BrightLine Electricals", note: "Submitted as completed with after-photo — awaiting social worker verification" }], messages: [] },
  { id: "CMP-1004", category: "Pothole", title: "Pothole patch washed away on 4th Cross", description: "Patch done last month has washed away again after the rain. Same spot as before.", severity: "Medium", location: { lat: 13.1201, lng: 77.6141, area: "4th Cross, Yelahanka New Town", landmark: "Near bus stop" }, photoName: "pothole-4th-cross.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-18T07:50:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-18T07:50:00+05:30", affectedCount: 5, mergedCount: 0, mergeGroupId: "MG-POT-4", status: "rework", assignedContractorId: null, deadline: null, prerequisites: [{ label: "Proper compaction — previous patch failed", done: false }], progressPct: 0, afterPhotoName: null, verification: { socialWorkerName: "Lakshmi Devi", result: "not_done", verifiedAt: "2026-11-25T17:00:00+05:30", afterPhotoName: "pothole-4th-after.jpg", residentDecision: "disputed", residentDecisionAt: "2026-11-25T18:00:00+05:30", confirmDeadline: null }, reworkCount: 1, timeline: [{ at: "2026-11-18T07:50:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }, { at: "2026-11-20T09:00:00+05:30", status: "assigned", by: "Meera Rao (Officer)", note: "Assigned to RK Roadworks" }, { at: "2026-11-24T15:00:00+05:30", status: "submitted", by: "Ravi Kumar", note: "Submitted as completed" }, { at: "2026-11-25T17:00:00+05:30", status: "verified", by: "Lakshmi Devi (Social Worker)", note: "Verification: NOT DONE — patch washed away, photo attached" }, { at: "2026-11-25T18:00:00+05:30", status: "rework", by: "Meera Rao (Officer)", note: "AI notified officer; on officer instruction, put back in queue as rework #1. Priority re-calculated." }], messages: [{ at: "2026-11-25T18:05:00+05:30", from: "Meera Rao", role: "officer", text: "Rework needed — use proper compaction this time. Do not close without a social worker check." }] },
  { id: "CMP-1005", category: "Unfinished Construction", title: "Unfinished footpath work blocking 12th Cross", description: "Footpath dug up 3 weeks ago and left unfinished, pedestrians forced onto the road.", severity: "Medium", location: { lat: 13.1195, lng: 77.6132, area: "12th Cross, Yelahanka New Town", landmark: "Near clinic" }, photoName: "footpath-12th-cross.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-15T10:20:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-15T10:20:00+05:30", affectedCount: 4, mergedCount: 0, mergeGroupId: "MG-FOOT-12", status: "raised", assignedContractorId: null, deadline: null, prerequisites: [{ label: "BESCOM cable clearance", done: false }, { label: "Paving slabs delivered", done: false }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, timeline: [{ at: "2026-11-15T10:20:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1006", category: "Water", title: "Water pipeline leak near 2nd Main junction", description: "Clean water leaking from a pipeline joint, road is getting damaged.", severity: "High", location: { lat: 13.121, lng: 77.612, area: "2nd Main junction", landmark: "Near water tank" }, photoName: "water-leak-2nd-main.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-25T06:30:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-25T06:30:00+05:30", affectedCount: 3, mergedCount: 0, mergeGroupId: "MG-WATER-2", status: "ai_checked", assignedContractorId: null, deadline: null, prerequisites: [{ label: "BWSSB shutdown window", done: false }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, timeline: [{ at: "2026-11-25T06:30:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }, { at: "2026-11-25T06:32:00+05:30", status: "ai_checked", by: "AI Assistant", note: "No duplicates found. Priority scored — awaiting officer assignment." }], messages: [] },
  { id: "CMP-1007", category: "Pothole", title: "Potholes on Hebbal flyover service road", description: "Several potholes on the service road below Hebbal flyover.", severity: "High", location: { lat: 13.0528, lng: 77.5872, area: "Hebbal flyover service road", landmark: "Near Hebbal lake" }, photoName: "pothole-hebbal.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-26T09:10:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-26T09:10:00+05:30", affectedCount: 9, mergedCount: 1, mergeGroupId: "MG-POT-HEB", status: "assigned", assignedContractorId: "c-heb-1", deadline: "2026-12-03T00:00:00+05:30", prerequisites: [{ label: "Bitumen material delivered", done: true }], progressPct: 20, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "hebbal", timeline: [{ at: "2026-11-26T09:10:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1008", category: "Drainage", title: "Storm drain blocked near Mahadevapura lake", description: "Storm drain blocked with silt near the lake bund.", severity: "Critical", location: { lat: 13.0095, lng: 77.6945, area: "Mahadevapura lake bund road", landmark: "Near Mahadevapura lake" }, photoName: "drain-mahadevapura.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-25T07:40:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-25T07:40:00+05:30", affectedCount: 11, mergedCount: 2, mergeGroupId: "MG-DRAIN-MAH", status: "assigned", assignedContractorId: "c-mah-1", deadline: "2026-11-30T00:00:00+05:30", prerequisites: [{ label: "Jetting machine available", done: true }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "mahadevapura", timeline: [{ at: "2026-11-25T07:40:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1009", category: "Street Light", title: "Street lights dead on 8th Cross, Malleshwaram", description: "Four street lights dead on 8th Cross, market stretch dark after 7 pm.", severity: "Medium", location: { lat: 13.0062, lng: 77.5642, area: "8th Cross, Malleshwaram", landmark: "Near Malleshwaram market" }, photoName: "light-malleshwaram.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-24T19:00:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-24T19:00:00+05:30", affectedCount: 5, mergedCount: 0, mergeGroupId: "MG-LIGHT-MAL", status: "raised", assignedContractorId: null, deadline: null, prerequisites: [{ label: "Replacement lamps in stock", done: false }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "malleshwaram", timeline: [{ at: "2026-11-24T19:00:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1010", category: "Water", title: "Water pipeline leak on 100 Feet Road, BTM Layout", description: "Water leaking from a pipeline joint on 100 Feet Road, 1st Stage BTM Layout.", severity: "High", location: { lat: 12.9165, lng: 77.6105, area: "100 Feet Road, BTM Layout 1st Stage", landmark: "Near BTM water tank" }, photoName: "water-btm.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-26T06:50:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-26T06:50:00+05:30", affectedCount: 4, mergedCount: 0, mergeGroupId: "MG-WATER-BTM", status: "in_progress", assignedContractorId: "c-water-1", deadline: "2026-12-02T00:00:00+05:30", prerequisites: [{ label: "BWSSB shutdown window", done: true }], progressPct: 40, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "btm-layout", timeline: [{ at: "2026-11-26T06:50:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1011", category: "Unfinished Construction", title: "Unfinished footpath near Hebbal lake", description: "Footpath dug up near Hebbal lake and left unfinished for two weeks.", severity: "Medium", location: { lat: 13.053, lng: 77.588, area: "Hebbal lake walkway", landmark: "Near Hebbal lake gate" }, photoName: "footpath-hebbal.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-23T10:00:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-23T10:00:00+05:30", affectedCount: 3, mergedCount: 0, mergeGroupId: "MG-FOOT-HEB", status: "raised", assignedContractorId: null, deadline: null, prerequisites: [{ label: "Paving slabs delivered", done: false }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "hebbal", timeline: [{ at: "2026-11-23T10:00:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
  { id: "CMP-1012", category: "Pothole", title: "Pothole on Whitefield Road, Mahadevapura", description: "Deep pothole on Whitefield Road near the Mahadevapura junction.", severity: "High", location: { lat: 13.0085, lng: 77.696, area: "Whitefield Road, Mahadevapura", landmark: "Near Mahadevapura junction" }, photoName: "pothole-mahadevapura.jpg", photoDataUrl: null, geoTaggedAt: "2026-11-27T08:20:00+05:30", raisedByName: "Harshith H.", raisedAt: "2026-11-27T08:20:00+05:30", affectedCount: 7, mergedCount: 0, mergeGroupId: "MG-POT-MAH", status: "raised", assignedContractorId: null, deadline: null, prerequisites: [{ label: "Bitumen material delivered", done: false }], progressPct: 0, afterPhotoName: null, verification: null, reworkCount: 0, localityId: "mahadevapura", timeline: [{ at: "2026-11-27T08:20:00+05:30", status: "raised", by: "Harshith H.", note: "Raised with geo-tagged photo" }], messages: [] },
];

// --- 3. Helpers -----------------------------------------------------------
async function ensureAuthUser(email, password) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    console.log(`  Auth: created ${email}`);
    return cred.user.uid;
  } catch (e) {
    if (e.code === "auth/email-already-in-use") {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      console.log(`  Auth: already exists, signed in as ${email}`);
      return cred.user.uid;
    }
    throw e;
  }
}

// --- 4. Run ----------------------------------------------------------------
async function main() {
  console.log(`Seeding Firebase project ${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID} (run once)…`);
  const uids = {};

  // Step 1: Auth users + their own users/{uid} profile docs.
  for (const u of DEMO_USERS) {
    const uid = await ensureAuthUser(u.email, u.password);
    uids[u.email] = uid;
    await setDoc(doc(db, "users", uid), {
      id: uid, name: u.name, role: u.role, loginType: u.loginType,
      email: u.email, approved: u.approved, locality: LOCALITY, localityId: LOCALITY_ID, localitySource: "manual",
      ...(u.contractorId ? { contractorId: u.contractorId } : {}),
      meTooIds: [],
    });
    await signOut(auth);
  }
  console.log(`  Users: ${DEMO_USERS.length} profiles written.`);

  // Step 2: as the officer, seed contractors / alerts / approvals.
  await signInWithEmailAndPassword(auth, "officer@demo.local", "officer123");
  for (const c of CONTRACTORS) await setDoc(doc(db, "contractors", c.id), c);
  for (const a of ALERTS) await setDoc(doc(db, "workAlerts", a.id), a);
  for (const a of APPROVALS) await setDoc(doc(db, "approvals", a.id), a);
  console.log(`  Contractors: ${CONTRACTORS.length}, alerts: ${ALERTS.length}, approvals: ${APPROVALS.length}.`);
  await signOut(auth);

  // Step 3: as the resident, seed complaints (raisedBy = resident's Auth uid).
  const residentUid = uids["resident@demo.local"];
  await signInWithEmailAndPassword(auth, "resident@demo.local", "resident123");
  for (const c of COMPLAINTS) {
    await setDoc(doc(db, "complaints", c.id), { ...c, raisedBy: residentUid });
  }
  console.log(`  Complaints: ${COMPLAINTS.length}.`);
  await signOut(auth);

  console.log("Done. Restart the app (npm run dev) and sign in with the seeded accounts — the DEMO MODE banner should be gone.");
  console.log("If you re-run this script it will reset the seeded data to its original state.");
}

main().catch((e) => {
  console.error("SEED FAILED:", e.code ?? "", e.message ?? e);
  console.error("Check: .env.local values, Email/Password Auth enabled, Firestore created, and firestore.rules published.");
  process.exit(1);
});
