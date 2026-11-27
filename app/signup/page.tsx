"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { TRADES } from "@/lib/types";
import type { Trade } from "@/lib/types";

type SignupRole = "resident" | "social_worker" | "contractor";

const ROLE_CARDS: { role: SignupRole; title: string; desc: string }[] = [
  { role: "resident", title: "Resident", desc: "Raise complaints and verify fixes in your locality. Approved immediately." },
  { role: "social_worker", title: "Social Worker", desc: "A respected resident who updates works and verifies fixes. Needs officer approval (ID proof)." },
  { role: "contractor", title: "Contractor", desc: "Municipality contractor who accepts works and updates progress. Needs officer approval (ID proof)." },
];

/** Public sign-up — residents are approved at once; social workers and
    contractors are pending until an officer approves them (Final Plan §3).
    Officer accounts are never created here — only by the portal admin. */
export default function SignupPage() {
  const { signup, user } = useStore();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<SignupRole>("resident");
  const [locality, setLocality] = useState("Yelahanka New Town, Bengaluru");
  const [idProof, setIdProof] = useState("");
  const [trade, setTrade] = useState<Trade>("Road");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);

  const needsProof = role !== "resident";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) { setError("Please enter your full name."); return; }
    if (!email.includes("@")) { setError("Please enter a valid email address."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    if (needsProof && !idProof.trim()) {
      setError("ID proof / reason is required for a Social Worker or Contractor account.");
      return;
    }
    if (role === "contractor" && !phone.trim()) {
      setError("Phone number is required for a Contractor account.");
      return;
    }
    setBusy(true);
    const r = await signup({
      name: name.trim(), email: email.trim(), password, role,
      locality: locality.trim() || "Yelahanka New Town, Bengaluru",
      idProof: idProof.trim(), trade, phone: phone.trim(),
    });
    setBusy(false);
    if (!r.ok) { setError(r.error ?? "Sign-up failed"); return; }
    if (r.pending) { setPending(true); return; }
    const u = r.user;
    router.push(u?.role === "contractor" ? "/contractor" : "/resident");
  };

  if (user) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="gov-heading text-2xl">You are already signed in</h1>
        <p className="text-sm text-slate-600">
          You are signed in as {user.name} ({user.role.replace("_", " ")}). Sign out first to create a new account.
        </p>
        <p className="text-sm">
          <Link className="rounded bg-[#1E40AF] px-4 py-2 text-white" href={user.role === "officer" ? "/officer" : user.role === "contractor" ? "/contractor" : "/resident"}>
            Go to my dashboard →
          </Link>
        </p>
      </div>
    );
  }

  if (pending) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="gov-heading text-2xl">Account Created — Pending Approval</h1>
        <div className="gov-card space-y-3 p-5">
          <p className="rounded-sm border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Your {role.replace("_", " ")} account request for <b>{email}</b> has been sent to the officer.
            You cannot sign in with {role.replace("_", " ")} powers until an officer approves it (ID proof).
          </p>
          <p className="text-sm text-slate-600">
            An officer will review your request on the Officer Dashboard → Account Approvals.
            Once approved, sign in with the same email and password.
          </p>
          <p className="text-sm">
            <Link className="rounded bg-[#1E40AF] px-4 py-2 text-white" href="/login">Go to Login →</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="gov-heading text-2xl">Create an Account — Civic Complaint Portal</h1>
      <p className="text-sm text-slate-600">Government of Karnataka · Municipality Services · Ward 4 · Yelahanka New Town, Bengaluru</p>

      <form onSubmit={submit} className="gov-card space-y-4 p-5">
        <div>
          <p className="gov-eyebrow mb-2">I am signing up as</p>
          <div className="grid gap-2 md:grid-cols-3">
            {ROLE_CARDS.map((c) => (
              <button
                type="button"
                key={c.role}
                onClick={() => setRole(c.role)}
                className={`rounded-sm border p-3 text-left ${role === c.role ? "border-[#1E40AF] bg-[#EEF2FF]" : "border-slate-300 bg-white"}`}
              >
                <span className="block text-sm font-bold">{c.title}</span>
                <span className="mt-1 block text-xs text-slate-500">{c.desc}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 rounded-sm border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <b>Officer</b> — officer accounts are created by the portal admin only, not by public
            sign-up. If you are an authorised officer, contact the portal admin to get an account.
          </div>
        </div>

        <label className="block text-sm">Full name<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" /></label>
        <label className="block text-sm">Email<input type="email" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm">Password (min 6 characters)<input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <label className="block text-sm">Confirm password<input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        </div>
        <label className="block text-sm">Locality<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={locality} onChange={(e) => setLocality(e.target.value)} /></label>

        {role === "contractor" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm">Trade
              <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={trade} onChange={(e) => setTrade(e.target.value as Trade)}>
                {TRADES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="block text-sm">Phone number<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" /></label>
          </div>
        ) : null}

        <label className="block text-sm">
          ID proof / reason {needsProof ? <span className="text-red-600">(required)</span> : <span className="text-slate-400">(optional for residents)</span>}
          <textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" rows={2} value={idProof} onChange={(e) => setIdProof(e.target.value)}
            placeholder={role === "contractor" ? "e.g. Trade licence no. TRD-2026-… (uploaded / reference)" : role === "social_worker" ? "e.g. Resident Welfare Association letter (uploaded / reference)" : "e.g. Resident of 16th Cross, Yelahanka New Town"} />
        </label>

        {error ? <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        <button disabled={busy} className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white disabled:opacity-60">
          {busy ? "Creating account…" : "Create my account"}
        </button>
        <p className="text-xs text-slate-500">
          {role === "resident"
            ? "Residents are approved immediately — you can sign in and raise a complaint right away."
            : "Social Worker / Contractor accounts are pending until an officer approves them. You will not be able to sign in with those powers until then."}
        </p>
      </form>

      <p className="text-sm text-slate-600">
        Already have an account? <Link className="text-[#1E40AF] underline" href="/login">Sign in →</Link>
      </p>
    </div>
  );
}
