"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { LOCALITY } from "@/lib/seed";
import { ComplaintCard } from "@/components/ComplaintCard";

/** Public home: locality details, ongoing-work feed, public complaint list. */
export default function Home() {
  const { complaints, alerts, user, priorityOf } = useStore();
  const ordered = [...complaints].sort((a, b) => priorityOf(b).total - priorityOf(a).total);
  const open = ordered.filter((c) => c.status !== "closed");
  return (
    <div className="space-y-6">
      <section className="gov-card p-5">
        <p className="gov-eyebrow">Civic Complaint Portal · Government of Karnataka · Municipality Services</p>
        <h1 className="gov-heading mt-1 text-3xl">Raise a problem. Track it. Verify it was fixed.</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          For {LOCALITY.name}, {LOCALITY.city} ({LOCALITY.ward}, {LOCALITY.pincode}).
          Residents raise geo-tagged complaints, an AI assistant removes duplicates and
          prioritises them by severity, people affected, pre-requirements and contractor
          availability — then officials assign the work, contractors update progress,
          and social workers verify the fix before it closes.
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
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Open requests</dt><dd className="font-mono text-xl font-bold">{open.length}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Ongoing works</dt><dd className="font-mono text-xl font-bold">{alerts.length}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Population</dt><dd className="font-mono text-xl font-bold">{LOCALITY.population}</dd></div>
          <div className="rounded-sm border border-slate-200 bg-[#FFFBEB] p-3"><dt className="text-xs text-slate-500">Locality</dt><dd className="font-mono text-sm font-bold">{LOCALITY.lat}, {LOCALITY.lng}</dd></div>
        </dl>
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Ongoing Works — Feed · Plan Your Route</h2>
        <p className="text-xs text-slate-500">Posted by contractors / social workers. Check here before you travel — choose an alternate path.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {alerts.map((a) => (
            <article key={a.id} className="rounded-sm border border-amber-200 bg-amber-50 p-4">
              <p className="font-serif font-bold">{a.title}</p>
              <p className="mt-1 text-sm">🚧 {a.road} · {a.startDate} → {a.endDate}</p>
              <p className="mt-1 text-sm"><b>Alternate route:</b> {a.alternateRoute}</p>
              <p className="mt-2 text-xs text-slate-500">Posted by {a.postedBy} ({a.postedByRole.replace("_", " ")}) · {new Date(a.postedAt).toLocaleDateString("en-IN")}</p>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="gov-eyebrow text-sm">Public Requests — AI-Ordered (Highest Priority First)</h2>
        <p className="text-xs text-slate-500">Every complaint has a public timeline. No one can silently close one.</p>
        <div className="mt-3 space-y-3">{ordered.map((c) => <ComplaintCard key={c.id} c={c} />)}</div>
      </section>
    </div>
  );
}
