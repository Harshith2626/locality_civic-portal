"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { LOCALITY } from "@/lib/seed";
import { ALL_BENGALURU, DEFAULT_LOCALITY_ID, getLocality, matchesView } from "@/lib/localities";
import LocalityBar from "@/components/LocalityBar";
import dynamic from "next/dynamic";
const LocalityMap = dynamic(() => import("@/components/LocalityMap"), { ssr: false });
import { CATEGORIES } from "@/lib/types";
import type { Category, Severity } from "@/lib/types";
import { findDuplicates } from "@/lib/priority";
import { ComplaintCard } from "@/components/ComplaintCard";

/** Resident home: locality + ongoing-works feed + raise complaint + verify. */
export default function ResidentPage() {
  const { user, complaints, alerts, raiseComplaint, mergeInto, verifySocialWorker, residentDecision, postAlert, viewLocalityId, userPosition } = useStore();
  const [showMap, setShowMap] = useState(false);
  const [cat, setCat] = useState<Category>("Pothole");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [severity, setSeverity] = useState<Severity>("Medium");
  const [area, setArea] = useState("");
  const [landmark, setLandmark] = useState("");
  const [lat, setLat] = useState<number>(LOCALITY.lat);
  const [lng, setLng] = useState<number>(LOCALITY.lng);
  const [photo, setPhoto] = useState("");
  const [geoMsg, setGeoMsg] = useState("");
  const [prereq, setPrereq] = useState("");
  const [result, setResult] = useState("");
  const [alertTitle, setAlertTitle] = useState("");
  const [alertRoad, setAlertRoad] = useState("");
  const [alertRoute, setAlertRoute] = useState("");

  const dupes = useMemo(
    () => (title.trim().length > 3 ? findDuplicates({ category: cat, location: { lat, lng, area, landmark }, title, description: desc }, complaints) : []),
    [title, desc, cat, lat, lng, area, landmark, complaints]
  );

  const myComplaints = complaints.filter((c) => !user || c.raisedBy === user.id);
  const viewComplaints = complaints.filter((c) => matchesView(c.localityId, viewLocalityId));
  const viewAlerts = alerts.filter((a) => matchesView(a.localityId, viewLocalityId));
  const toVerify = viewComplaints.filter((c) => c.status === "submitted" && c.verification?.result === "pending");
  const toConfirm = viewComplaints.filter((c) => c.status === "verified" && c.verification?.result === "done" && c.verification.residentDecision === "pending");
  const viewName = viewLocalityId === ALL_BENGALURU ? "All Bengaluru" : getLocality(viewLocalityId)?.name ?? "Yelahanka New Town";

  const getLocation = () => {
    if (!navigator.geolocation) { setGeoMsg("Geolocation is not available in this browser."); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLat(pos.coords.latitude); setLng(pos.coords.longitude); setGeoMsg(`Location captured: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} — attached to the photo as geo-tag.`); },
      () => setGeoMsg("Location permission denied — using the locality centre as a fallback. Please allow location for a real geo-tag."),
      { enableHighAccuracy: true }
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !desc.trim() || !area.trim()) { setResult("Please fill title, description and area."); return; }
    const r = raiseComplaint({ category: cat, title, description: desc, severity, area, landmark, lat, lng, photoName: photo || null, prerequisites: prereq ? [prereq] : [] });
    if (!r.ok) { setResult(r.error ?? "Could not raise this complaint."); return; }
    setResult(`Complaint ${r.id} raised. ${r.duplicates > 0 ? `${r.duplicates} similar report(s) were merged into the affected count.` : "No duplicates found — it is now in the AI-ordered queue for the officer."} See it in “My complaints” below.`);
    setTitle(""); setDesc(""); setArea(""); setLandmark(""); setPhoto(""); setPrereq("");
  };

  // FIX: role guard — officers and contractors must never see the Raise
  // Complaint form. Previously this page rendered it for anyone who opened
  // /resident directly, including a signed-in officer.
  if (user && (user.role === "officer" || user.role === "contractor")) {
    return (
      <div className="rounded-sm border border-amber-200 bg-amber-50 p-5">
        <h1 className="gov-heading text-lg">This page is for residents</h1>
        <p className="mt-1 text-sm text-slate-700">You are signed in as {user.name} ({user.role.replace("_", " ")}). Officers and contractors cannot raise complaints or say “Me too” — that would let officials inflate the affected count.</p>
        <p className="mt-3 text-sm"><Link className="rounded bg-[#1E40AF] px-3 py-1.5 text-white" href={user.role === "officer" ? "/officer" : "/contractor"}>Go to my {user.role} dashboard →</Link></p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="gov-card p-5">
        <h1 className="gov-heading text-2xl">Resident Home — {viewName}</h1>
        <p className="text-sm text-slate-600">{LOCALITY.city} · {getLocality(viewLocalityId === ALL_BENGALURU ? DEFAULT_LOCALITY_ID : viewLocalityId)?.ward ?? LOCALITY.ward} · {LOCALITY.pincode} · {LOCALITY.population}</p>
        {!user ? <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">You are browsing as a guest in demo mode. <Link className="underline" href="/login">Sign in</Link> as a resident to raise and verify complaints.</p> : null}
        <button onClick={() => setShowMap((s) => !s)} className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm">{showMap ? "Hide map" : "🗺️ Show locality map"}</button>
      </section>
      <LocalityBar />
      {showMap && viewLocalityId !== ALL_BENGALURU ? (
        <section className="gov-card p-4"><h2 className="gov-eyebrow">Locality Map — {viewName}</h2><div className="mt-2"><LocalityMap localityId={viewLocalityId} complaints={viewComplaints} userPosition={userPosition} /></div></section>
      ) : null}

      <section>
        <h2 className="gov-eyebrow text-sm">Ongoing Works in {viewName}</h2>
        {viewAlerts.length === 0 ? <p className="mt-2 text-sm text-slate-500">No ongoing works in {viewName} right now.</p> : null}
        <div className="mt-2 grid gap-3 md:grid-cols-3">
          {viewAlerts.map((a) => (
            <article key={a.id} className="rounded-sm border border-amber-200 bg-amber-50 p-4 text-sm">
              <p className="font-semibold">{a.title}</p>
              <p>🚧 {a.road} · {a.startDate} → {a.endDate}</p>
              <p><b>Alternate route:</b> {a.alternateRoute}</p>
            </article>
          ))}
        </div>
        {user?.role === "social_worker" ? (
          <form className="mt-3 rounded border border-slate-200 bg-white p-4 text-sm" onSubmit={(e) => { e.preventDefault(); if (!alertTitle || !alertRoad) return; postAlert({ title: alertTitle, road: alertRoad, area: viewName, startDate: new Date().toISOString().slice(0, 10), endDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), alternateRoute: alertRoute || "See the portal feed for updates.", linkedComplaintId: null }); setAlertTitle(""); setAlertRoad(""); setAlertRoute(""); }}>
            <p className="font-semibold">Post an ongoing-work alert (social worker)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input className="rounded border border-slate-300 px-2 py-1" placeholder="Work title" value={alertTitle} onChange={(e) => setAlertTitle(e.target.value)} />
              <input className="rounded border border-slate-300 px-2 py-1" placeholder="Road / area" value={alertRoad} onChange={(e) => setAlertRoad(e.target.value)} />
              <input className="rounded border border-slate-300 px-2 py-1" placeholder="Alternate route" value={alertRoute} onChange={(e) => setAlertRoute(e.target.value)} />
              <button className="rounded bg-[#1E40AF] px-3 py-1 text-white">Post alert</button>
            </div>
          </form>
        ) : null}
      </section>

      {toVerify.length > 0 && user?.role === "social_worker" ? (
        <section className="rounded border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold">Verify work — social worker check (step 1 of verification)</h2>
          {toVerify.map((c) => (
            <div key={c.id} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span><b>{c.id}</b> — {c.title} · after-photo: {c.afterPhotoName ?? "none"}</span>
              <button className="rounded bg-emerald-600 px-2 py-1 text-white" onClick={() => verifySocialWorker(c.id, "done", c.afterPhotoName)}>Verify: DONE (geo-tagged check)</button>
              <button className="rounded bg-red-600 px-2 py-1 text-white" onClick={() => verifySocialWorker(c.id, "not_done", c.afterPhotoName)}>Verify: NOT DONE — notify officer</button>
            </div>
          ))}
        </section>
      ) : null}

      {toConfirm.length > 0 ? (
        <section className="rounded border border-emerald-200 bg-emerald-50 p-4">
          <h2 className="font-semibold">Your turn to confirm — 48 hours</h2>
          {toConfirm.map((c) => (
            <div key={c.id} className="mt-2 text-sm">
              <p><b>{c.id}</b> — {c.title} · verified by {c.verification?.socialWorkerName}. Confirm by {c.verification?.confirmDeadline ? new Date(c.verification.confirmDeadline).toLocaleString("en-IN") : ""} or it auto-closes.</p>
              <div className="mt-1 flex gap-2">
                <button className="rounded bg-emerald-600 px-2 py-1 text-white" onClick={() => residentDecision(c.id, "confirmed")}>Confirm — it is fixed</button>
                <button className="rounded bg-red-600 px-2 py-1 text-white" onClick={() => residentDecision(c.id, "disputed")}>Dispute — it is NOT fixed (back to queue)</button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <section className="gov-card p-5">
        <h2 className="gov-eyebrow text-sm">Raise a Complaint</h2>
        <form onSubmit={submit} className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-sm">Category
            <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={cat} onChange={(e) => setCat(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <label className="text-sm">Severity
            <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>{(["Critical", "High", "Medium", "Low"] as Severity[]).map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          <label className="text-sm">Title<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Deep pothole on 16th Cross" /></label>
          <label className="text-sm">Area / street<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={area} onChange={(e) => setArea(e.target.value)} placeholder="16th Cross, Yelahanka New Town" /></label>
          <label className="text-sm md:col-span-2">Description<textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What is the problem, since when, who is affected?" /></label>
          <label className="text-sm">Landmark (optional)<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={landmark} onChange={(e) => setLandmark(e.target.value)} /></label>
          <label className="text-sm">Pre-requirement before work can start (optional)<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={prereq} onChange={(e) => setPrereq(e.target.value)} placeholder="e.g. BESCOM clearance" /></label>
          <div className="text-sm md:col-span-2">
            <p className="font-medium">Geo-tagged photo</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <button type="button" onClick={getLocation} className="rounded border border-slate-300 px-3 py-1.5">📍 Capture my location</button>
              <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0]?.name ?? "")} className="text-xs" />
              <span className="font-mono text-xs">lat {lat.toFixed(5)}, lng {lng.toFixed(5)}</span>
            </div>
            {geoMsg ? <p className="mt-1 text-xs text-slate-500">{geoMsg}</p> : null}
            {photo ? <p className="text-xs text-slate-500">Photo: {photo} — saved as a file-name reference only. Real photo upload needs Firebase Storage (Blaze billing) — Phase 2, Storage is intentionally skipped for now.</p> : null}
          </div>
          {dupes.length > 0 ? (
            <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800 md:col-span-2">
              <b>AI duplicate check:</b> {dupes.length} similar report(s) found — same category, within 100 m, similar text.
              {dupes.map((d) => (
                <span key={d.complaint.id} className="ml-2">
                  {d.complaint.id} ({Math.round(d.distanceM)} m away) — will merge on raise
                </span>
              ))}
              Use “Me too” on the existing complaint instead of raising a duplicate, or raise anyway and it merges into the affected count.
            </div>
          ) : null}
          <button className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white md:col-span-2">Raise complaint</button>
          {result ? <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800 md:col-span-2">{result}</p> : null}
        </form>
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Complaints in {viewName}</h2>
        {viewComplaints.length === 0 ? <p className="mt-2 rounded border border-slate-200 bg-white p-4 text-sm text-slate-600">No complaints in {viewName} yet — be the first to report one.</p> : (
          <div className="mt-3 space-y-3">{viewComplaints.map((c) => <ComplaintCard key={c.id} c={c} />)}</div>
        )}
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">My Complaints</h2>
        <div className="mt-3 space-y-3">
          {myComplaints.length === 0 ? <p className="text-sm text-slate-500">No complaints raised by this account yet in demo mode.</p> : myComplaints.map((c) => <ComplaintCard key={c.id} c={c} />)}
        </div>
        <p className="mt-2 text-xs text-slate-500">All complaints (public list) are on the home page. “Me too” on any card adds you to its affected count.</p>
      </section>
    </div>
  );
}
