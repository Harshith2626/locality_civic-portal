"use client";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useStore } from "@/lib/store";
import { PORTAL_OFFICIALS } from "@/lib/seed";
import { LOCALITIES, ALL_BENGALURU, getLocality, matchesView } from "@/lib/localities";
import { ComplaintCard } from "@/components/ComplaintCard";
import LocalityBar from "@/components/LocalityBar";

const LocalityMap = dynamic(() => import("@/components/LocalityMap"), { ssr: false });

/**
 * Public home (before login): what the portal is, how it works, the
 * contractors and officials with their allotted localities and tasks,
 * ongoing works grouped by locality, and the public complaint list —
 * all filtered by the locality chosen in the bar (default: Yelahanka
 * New Town). No demo login credentials anywhere on this page.
 * After login, the same feed follows the locality stored on the
 * user's profile (see LocalityBar + /resident).
 */
export default function Home() {
  const { complaints, alerts, contractors, user, priorityOf, viewLocalityId, userPosition } = useStore();
  const [showMap, setShowMap] = useState(false);
  const ordered = [...complaints]
    .filter((c) => matchesView(c.localityId, viewLocalityId))
    .sort((a, b) => priorityOf(b).total - priorityOf(a).total);
  const open = ordered.filter((c) => c.status !== "closed");
  const viewAlerts = alerts.filter((a) => matchesView(a.localityId, viewLocalityId));
  const viewOfficials = viewLocalityId === ALL_BENGALURU ? PORTAL_OFFICIALS : PORTAL_OFFICIALS.filter((o) => o.localityIds.includes(viewLocalityId));
  const viewContractors = viewLocalityId === ALL_BENGALURU ? contractors : contractors.filter((ct) => !ct.localityIds || ct.localityIds.includes(viewLocalityId));
  const viewName = viewLocalityId === ALL_BENGALURU ? "All Bengaluru" : getLocality(viewLocalityId)?.name ?? "Yelahanka New Town";

  return (
    <div className="space-y-6">
      <section className="gov-card p-5">
        <p className="gov-eyebrow">Civic Complaint Portal · Government of Karnataka · Municipality Services · Bengaluru</p>
        <h1 className="gov-heading mt-1 text-3xl">Raise a problem. Track it. Verify it was fixed.</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          For Bengaluru — {LOCALITIES.length} localities by Assembly constituency, from Yelahanka New Town
          to BTM Layout. Residents raise geo-tagged complaints, an AI assistant removes duplicates and
          prioritises them by severity, people affected, pre-requirements and contractor
          availability — then officials assign the work, contractors update progress,
          and social workers verify the fix before it closes. Your feed follows your locality.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {user ? (
            <Link href={user.role === "officer" ? "/officer" : user.role === "contractor" ? "/contractor" : "/resident"} className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white">Go to my dashboard →</Link>
          ) : (
            <>
              <Link href="/login" className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white">Login — Admin / Resident →</Link>
              <Link href="/signup" className="rounded border border-[#1E40AF] px-4 py-2 text-sm text-[#1E40AF]">Create an account</Link>
            </>
          )}
          {(!user || user.role === "resident" || user.role === "social_worker") ? (
            <Link href="/resident" className="rounded border border-slate-300 px-4 py-2 text-sm">Raise a complaint</Link>
          ) : (
            <span className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-500">Officers &amp; contractors can&apos;t raise complaints — use your dashboard.</span>
          )}
          <button onClick={() => setShowMap((s) => !s)} className="rounded border border-slate-300 px-4 py-2 text-sm">{showMap ? "Hide map" : "🗺️ Show locality map"}</button>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Open requests — {viewName}</dt><dd className="font-mono text-xl font-bold">{open.length}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Ongoing works — {viewName}</dt><dd className="font-mono text-xl font-bold">{viewAlerts.length}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Localities covered</dt><dd className="font-mono text-xl font-bold">{LOCALITIES.length}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Contractors — {viewName}</dt><dd className="font-mono text-xl font-bold">{viewContractors.length}</dd></div>
        </dl>
      </section>

      <LocalityBar />
      {showMap ? (
        <section className="gov-card p-4">
          <h2 className="gov-eyebrow">Locality Map — {viewName}</h2>
          {viewLocalityId === ALL_BENGALURU ? (
            <p className="mt-2 text-sm text-slate-600">Pick one locality above to see its range on the map. The blue circle is that locality&apos;s range (~3–4 km around its centre).</p>
          ) : (
            <div className="mt-2"><LocalityMap localityId={viewLocalityId} complaints={ordered} userPosition={userPosition} /></div>
          )}
        </section>
      ) : null}

      <section className="gov-card p-5">
        <h2 className="gov-eyebrow">About the portal — how it works</h2>
        <ol className="mt-3 grid gap-3 text-sm md:grid-cols-4">
          <li className="rounded border border-slate-200 p-3"><b>1 · Residents</b><br />Raise a geo-tagged complaint in your locality, with a photo. Say “Me too” on a neighbour&apos;s complaint instead of raising a duplicate.</li>
          <li className="rounded border border-slate-200 p-3"><b>2 · AI assistant</b><br />Merges duplicates, then orders the queue by severity, people affected, pre-requirements and contractor availability — not first-come-first-served.</li>
          <li className="rounded border border-slate-200 p-3"><b>3 · Officials &amp; contractors</b><br />Officers assign work to the right contractor for the locality. Contractors accept, update progress and submit the work as completed.</li>
          <li className="rounded border border-slate-200 p-3"><b>4 · Social workers verify</b><br />An authorised social worker checks the fix on the spot. The resident gets 48 hours to confirm or dispute — only then does it close.</li>
        </ol>
        <p className="mt-3 text-xs text-slate-500">Every complaint has a public timeline — no one can silently close one. Your locality is set at sign-up (pick it, or use your live location) and your feed follows it; refresh it any time from the bar above.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="gov-card p-4">
          <h2 className="gov-eyebrow">Contractors — {viewName}</h2>
          <p className="text-xs text-slate-500">Name, trade, allotted localities, assigned works, rating and completed works.</p>
          <ul className="mt-2 space-y-2 text-sm">
            {viewContractors.length === 0 ? <li className="text-slate-500">No contractors allotted to this locality yet.</li> : viewContractors.map((ct) => (
              <li key={ct.id} className="border-b border-slate-100 pb-2">
                <b>{ct.name}</b> · {ct.trade} · {ct.phone}<br />
                <span className="text-xs text-slate-500">Allotted: {(ct.localityIds ?? []).map((id) => getLocality(id)?.name ?? id).join(", ") || "—"} · ★ {ct.rating} · {ct.completedWorks} works completed · {ct.assignedCount === 0 ? "Free" : `${ct.assignedCount} assigned`}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="gov-card p-4">
          <h2 className="gov-eyebrow">Officials — {viewName}</h2>
          <p className="text-xs text-slate-500">Officers and authorised social workers, their allotted localities and tasks in progress.</p>
          <ul className="mt-2 space-y-2 text-sm">
            {viewOfficials.length === 0 ? <li className="text-slate-500">No officials listed for this locality yet.</li> : viewOfficials.map((o) => (
              <li key={o.name} className="border-b border-slate-100 pb-2">
                <b>{o.name}</b> · {o.title}<br />
                <span className="text-xs text-slate-500">Allotted: {o.localityIds.map((id) => getLocality(id)?.name ?? id).join(", ")} · {o.tasksInProgress} task{o.tasksInProgress === 1 ? "" : "s"} in progress</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Ongoing Works — {viewName} · Plan Your Route</h2>
        <p className="text-xs text-slate-500">Posted by contractors / social workers. Check here before you travel — choose an alternate path.</p>
        {viewAlerts.length === 0 ? <p className="mt-2 text-sm text-slate-500">No ongoing works in {viewName} right now.</p> : (
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {viewAlerts.map((a) => (
              <article key={a.id} className="rounded-sm border border-amber-200 bg-amber-50 p-4">
                <p className="font-serif font-bold">{a.title}</p>
                <p className="mt-1 text-sm">🚧 {a.road} · {a.startDate} → {a.endDate}</p>
                <p className="mt-1 text-sm"><b>Alternate route:</b> {a.alternateRoute}</p>
                <p className="mt-2 text-xs text-slate-500">Posted by {a.postedBy} ({a.postedByRole.replace("_", " ")}) · {getLocality(a.localityId)?.name ?? a.area} · {new Date(a.postedAt).toLocaleDateString("en-IN")}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Public Requests — {viewName} · AI-Ordered (Highest Priority First)</h2>
        <p className="text-xs text-slate-500">Every complaint has a public timeline. No one can silently close one.</p>
        {ordered.length === 0 ? (
          <p className="mt-3 rounded border border-slate-200 bg-white p-4 text-sm text-slate-600">No complaints in {viewName} yet — be the first to report one.</p>
        ) : (
          <div className="mt-3 space-y-3">{ordered.map((c) => <ComplaintCard key={c.id} c={c} />)}</div>
        )}
      </section>
    </div>
  );
}
