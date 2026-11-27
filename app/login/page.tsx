"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { DEMO_USERS } from "@/lib/seed";
import type { LoginType } from "@/lib/types";

/** Dual login: Admin (Officer, Contractor) and Residents (Resident, Social Worker). */
export default function LoginPage() {
  const { login } = useStore();
  const router = useRouter();
  const [loginType, setLoginType] = useState<LoginType>("resident");
  const [email, setEmail] = useState("resident@demo.local");
  const [password, setPassword] = useState("resident123");
  const [error, setError] = useState("");

  const accounts = DEMO_USERS.filter((u) => u.loginType === loginType);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await login(email, password);
    if (!r.ok) { setError(r.error ?? "Login failed"); return; }
    // Live mode: the signed-in user comes back from Firebase Auth + the
    // users/{uid} profile. Demo mode: the matching demo account.
    const u = r.user ?? DEMO_USERS.find((x) => x.email === email)!;
    router.push(u.role === "officer" ? "/officer" : u.role === "contractor" ? "/contractor" : "/resident");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="gov-heading text-2xl">Login — Civic Complaint Portal</h1>
      <p className="text-sm text-slate-600">Government of Karnataka · Municipality Services · Ward 4 · Yelahanka New Town, Bengaluru</p>
      <div className="flex gap-2">
        {(["resident", "admin"] as LoginType[]).map((t) => (
          <button key={t} onClick={() => { setLoginType(t); const first = DEMO_USERS.find((u) => u.loginType === t)!; setEmail(first.email); setPassword(first.password); setError(""); }}
            className={`rounded border px-4 py-2 text-sm ${loginType === t ? "border-[#1E40AF] bg-[#1E40AF] text-white" : "border-slate-300 bg-white"}`}>
            {t === "admin" ? "Admin — Officer / Contractor" : "Residents — Resident / Social Worker"}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="gov-card space-y-3 p-5">
        <label className="block text-sm">Email<input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block text-sm">Password<input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error ? <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        <button className="rounded bg-[#1E40AF] px-4 py-2 text-sm text-white">Sign in</button>
        <p className="text-xs text-slate-500">Officer / contractor / social worker accounts need approval (ID proof) before they get those powers. Try the pending account below to see the lock.</p>
        <p className="text-sm text-slate-600">New here? <a className="text-[#1E40AF] underline" href="/signup">Create an account →</a> Residents are approved immediately; social workers and contractors need officer approval.</p>
      </form>
      <section className="gov-card p-5">
        <h2 className="gov-eyebrow">Demo Accounts — Click to Fill</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {accounts.map((u) => (
            <li key={u.id}>
              <button className="text-left hover:text-[#1E40AF]" onClick={() => { setEmail(u.email); setPassword(u.password); setError(""); }}>
                <b>{u.name}</b> · {u.role.replace("_", " ")} · {u.email} · <span className="font-mono text-xs">{u.password}</span> {u.approved ? "" : "· ⛔ pending approval"}
              </button>
            </li>
          ))}
          <li><button className="text-left hover:text-[#1E40AF]" onClick={() => { setEmail("anil.pending@demo.local"); setPassword("pending123"); setError(""); }}><b>Anil Shetty (pending)</b> · contractor · anil.pending@demo.local · <span className="font-mono text-xs">pending123</span> · ⛔ pending approval</button></li>
        </ul>
      </section>
    </div>
  );
}
