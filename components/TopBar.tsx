"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { firebaseReady } from "@/lib/firebase";

/** Shared top bar + role-aware navigation — Official Government style. */
export default function TopBar() {
  const { user, logout, notifications, demoMode, liveError } = useStore();
  const unread = notifications.filter((n) => !n.read && (n.toRole === "all" || !user || n.toRole === user.role)).length;
  return (
    <header className="sticky top-0 z-40 border-b border-slate-300 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-sm bg-[#1E40AF] font-serif text-sm font-bold text-white">LC</span>
          <span>
            <span className="block font-serif text-base font-bold tracking-wide text-slate-900">🇮🇳 LOCALITY CIVIC PORTAL</span>
            <span className="block text-[11px] text-slate-500">Government of Karnataka · Municipality Services — Bengaluru</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link className="rounded-sm px-2 py-1 hover:bg-amber-50" href="/">Home</Link>
          {user?.role === "resident" || user?.role === "social_worker" ? (
            <Link className="rounded-sm px-2 py-1 hover:bg-amber-50" href="/resident">Resident Home</Link>
          ) : null}
          {user?.role === "officer" ? <Link className="rounded-sm px-2 py-1 hover:bg-amber-50" href="/officer">Officer Dashboard</Link> : null}
          {user?.role === "contractor" ? <Link className="rounded-sm px-2 py-1 hover:bg-amber-50" href="/contractor">Contractor Dashboard</Link> : null}
          {user ? (
            <>
              <span className="ml-2 rounded-sm bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800" title="Unread notifications">
                {unread} notice{unread === 1 ? "" : "s"}
              </span>
              <Link className="ml-2 rounded-sm px-2 py-1 text-xs hover:bg-amber-50" href="/profile">My Profile</Link>
              <span className="ml-2 hidden text-xs text-slate-500 sm:block">{user.name} · {user.role.replace("_", " ")}</span>
              <button onClick={logout} className="ml-2 rounded-sm border border-slate-300 px-2 py-1 text-xs hover:bg-amber-50">Sign out</button>
            </>
          ) : (
            <>
              <Link href="/signup" className="ml-2 rounded-sm px-2 py-1 text-sm text-[#1E40AF] hover:bg-amber-50">Create an account</Link>
              <Link href="/login" className="ml-2 rounded-sm bg-[#1E40AF] px-3 py-1.5 text-white hover:bg-[#1E3A8A]">Login</Link>
            </>
          )}
        </nav>
      </div>
      <div className="gov-tricolour" aria-hidden="true" />
      {liveError ? (
        <div className="border-b border-red-200 bg-red-50 px-4 py-1 text-center text-[11px] text-red-800">
          LIVE ERROR — {liveError}
        </div>
      ) : null}
      {demoMode ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1 text-center text-[11px] text-amber-800">
          DEMO MODE — no Firebase config detected. Seed data is used and saved in your browser (localStorage). Add .env.local to go live. Firebase: {firebaseReady ? "configured" : "not configured"}
        </div>
      ) : null}
    </header>
  );
}
