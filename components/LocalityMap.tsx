"use client";
import { useEffect, useRef, useState } from "react";
import type { Complaint } from "@/lib/types";
import { getLocality } from "@/lib/localities";

/**
 * v2 map — Leaflet + OpenStreetMap tiles, loaded client-only (the parent
 * loads this with next/dynamic ssr:false). Shows the current locality
 * range as a circle, complaint markers for that locality, and the user's
 * GPS marker + accuracy circle when available. Circle markers are used
 * instead of Leaflet's default image icon (its asset URLs break under
 * webpack/Turbopack).
 */
export default function LocalityMap({ localityId, complaints, userPosition }: {
  localityId: string;
  complaints: Complaint[];
  userPosition: { lat: number; lng: number; accuracy: number } | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<unknown>(null);
  const [failed, setFailed] = useState(false);
  const loc = getLocality(localityId);

  useEffect(() => {
    if (!ref.current || !loc) return;
    let cancelled = false;
    (async () => {
      try {
        const L = await import("leaflet");
        await import("leaflet/dist/leaflet.css");
        if (cancelled || !ref.current) return;
        const map = L.map(ref.current).setView([loc.centre.lat, loc.centre.lng], 13);
        mapRef.current = map;
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        }).addTo(map);
        L.circle([loc.centre.lat, loc.centre.lng], {
          radius: loc.radiusKm * 1000, color: "#1E40AF", weight: 2, fillColor: "#1E40AF", fillOpacity: 0.08,
        }).addTo(map).bindPopup(`<b>${loc.name}</b><br/>Constituency: ${loc.constituency}<br/>Range: ~${loc.radiusKm} km`);
        L.circleMarker([loc.centre.lat, loc.centre.lng], { radius: 5, color: "#1E40AF", fillColor: "#1E40AF", fillOpacity: 1 }).addTo(map).bindPopup(`${loc.name} centre`);
        for (const c of complaints) {
          L.circleMarker([c.location.lat, c.location.lng], { radius: 7, color: "#B45309", fillColor: "#F59E0B", fillOpacity: 0.9 })
            .addTo(map).bindPopup(`<b>${c.id}</b> — ${c.title}<br/>${c.category} · ${c.status}`);
        }
        if (userPosition) {
          L.circleMarker([userPosition.lat, userPosition.lng], { radius: 8, color: "#047857", fillColor: "#10B981", fillOpacity: 1 })
            .addTo(map).bindPopup("You are here");
          L.circle([userPosition.lat, userPosition.lng], { radius: userPosition.accuracy, color: "#047857", weight: 1, fillColor: "#10B981", fillOpacity: 0.12 }).addTo(map);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      const m = mapRef.current as { remove?: () => void } | null;
      try { m?.remove?.(); } catch { /* already removed */ }
      mapRef.current = null;
    };
    // Rebuild when the locality / markers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localityId, complaints.length, userPosition?.lat, userPosition?.lng]);

  if (!loc) return null;
  if (failed) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Map could not load (Leaflet). Locality range: <b>{loc.name}</b> — centre {loc.centre.lat}, {loc.centre.lng}, radius ~{loc.radiusKm} km. Complaints in this locality: {complaints.length}.
      </div>
    );
  }
  return (
    <div>
      <div ref={ref} className="h-80 w-full rounded-sm border border-slate-300" />
      <p className="mt-1 text-xs text-slate-500">Blue circle = {loc.name} range (~{loc.radiusKm} km). Amber dots = complaints in this locality. Green dot = your live location (when available). Map: Leaflet + © OpenStreetMap contributors.</p>
    </div>
  );
}
