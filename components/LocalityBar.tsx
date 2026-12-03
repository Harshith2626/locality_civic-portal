"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { ALL_BENGALURU, LOCALITIES, getLocality } from "@/lib/localities";

/**
 * v2 locality bar — shown on every feed (home / resident / officer /
 * contractor). The feed follows the locality stored on the user's profile
 * (set at signup); this bar lets them view another locality, view All
 * Bengaluru, or refresh from live GPS. A GPS result in a different
 * locality never switches the feed silently — the user must confirm.
 */
export default function LocalityBar() {
  const { viewLocalityId, setViewLocality, refreshMyLocation, pendingLocalitySwitch, confirmLocalitySwitch, clearPendingLocalitySwitch, user } = useStore();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const current = getLocality(viewLocalityId === ALL_BENGALURU ? undefined : viewLocalityId);

  const refresh = async () => {
    setBusy(true);
    setMsg("");
    const r = await refreshMyLocation();
    setBusy(false);
    if (!r.ok) { setMsg(r.error ?? "Could not get your location."); return; }
    if (r.same) setMsg(`You are in ${getLocality(r.localityId)?.name ?? ""} — already your locality.`);
    else setMsg("Your live location is in a different locality — confirm below to switch your feed.");
  };

  return (
    <div className="gov-card space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">📍 Showing:</span>
        <select
          className="rounded border border-slate-300 px-2 py-1.5"
          value={viewLocalityId}
          onChange={(e) => { setViewLocality(e.target.value); setMsg(""); }}
          aria-label="Choose locality to view"
        >
          <option value={ALL_BENGALURU}>All Bengaluru</option>
          {LOCALITIES.map((l) => (
            <option key={l.id} value={l.id}>{l.name} — {l.constituency}</option>
          ))}
        </select>
        <button onClick={refresh} disabled={busy} className="rounded bg-[#1E40AF] px-3 py-1.5 text-white disabled:opacity-60">
          {busy ? "Locating…" : "⟳ Refresh my location"}
        </button>
        {user ? (
          <span className="text-xs text-slate-500">
            Your locality: <b>{getLocality(user.localityId)?.name ?? "Yelahanka New Town"}</b>
            {user.localitySource ? ` (set by ${user.localitySource === "gps" ? "live location" : user.localitySource === "nearest" ? "nearest locality" : "your choice"})` : ""}
            {" · "}<a className="underline" href="/profile">Update profile</a>
          </span>
        ) : (
          <span className="text-xs text-slate-500">Sign in to set your home locality — or pick one above to browse.</span>
        )}
      </div>
      {current ? <p className="text-xs text-slate-500">{current.ward} · Constituency: {current.constituency} · Range: ~{current.radiusKm} km around {current.centre.lat}, {current.centre.lng}</p> : null}
      {msg ? <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">{msg}</p> : null}
      {pendingLocalitySwitch ? (
        <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          <p><b>Your live location is in {getLocality(pendingLocalitySwitch.localityId)?.name}</b>
            {pendingLocalitySwitch.source === "nearest" ? ` — outside every locality range, this is the nearest one (${pendingLocalitySwitch.distanceKm.toFixed(1)} km away)` : " — inside its range"}.
            Switch your locality (and your feed) to it?</p>
          <p className="mt-1 text-xs text-slate-500">GPS accuracy: ±{Math.round(pendingLocalitySwitch.accuracy)} m. Your stored locality only changes if you confirm.</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => { void confirmLocalitySwitch(); setMsg(`Switched to ${getLocality(pendingLocalitySwitch.localityId)?.name}.`); }} className="rounded bg-emerald-600 px-3 py-1 text-white">Yes — switch to {getLocality(pendingLocalitySwitch.localityId)?.name}</button>
            <button onClick={() => { clearPendingLocalitySwitch(); setMsg("Kept your current locality."); }} className="rounded border border-slate-300 px-3 py-1">No — keep mine</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
