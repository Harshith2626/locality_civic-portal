// Locality Civic Portal v2 — Bengaluru localities (Assembly constituencies).
//
// Bangalore only, for now. Each locality is a centre point + a radius —
// NOT a fake precise ward polygon. GPS resolution is haversine distance
// <= radiusKm. The range is drawn on the map as a circle of that radius.
// Centres are real approximate coordinates for the area; radii are
// approximate coverage (~3-4 km, the size of a constituency's core area).

export interface Locality {
  id: string; // kebab-case, stored as localityId on users/complaints/alerts
  name: string;
  constituency: string; // Karnataka Assembly constituency
  ward: string; // area label shown in the UI
  centre: { lat: number; lng: number };
  radiusKm: number;
}

export const LOCALITIES: Locality[] = [
  { id: "yelahanka-new-town", name: "Yelahanka New Town", constituency: "Yelahanka", ward: "Ward 4 — Yelahanka New Town", centre: { lat: 13.1203, lng: 77.613 }, radiusKm: 4 },
  { id: "hebbal", name: "Hebbal", constituency: "Hebbal", ward: "Hebbal — Outer Ring Road", centre: { lat: 13.0525, lng: 77.5875 }, radiusKm: 3.5 },
  { id: "mahadevapura", name: "Mahadevapura", constituency: "Mahadevapura", ward: "Mahadevapura — Whitefield Road", centre: { lat: 13.009, lng: 77.695 }, radiusKm: 4 },
  { id: "malleshwaram", name: "Malleshwaram", constituency: "Malleshwaram", ward: "Malleshwaram — 8th Cross", centre: { lat: 13.006, lng: 77.564 }, radiusKm: 3 },
  { id: "basavanagudi", name: "Basavanagudi", constituency: "Basavanagudi", ward: "Basavanagudi — Gandhi Bazaar", centre: { lat: 12.94, lng: 77.574 }, radiusKm: 3 },
  { id: "btm-layout", name: "BTM Layout", constituency: "Bommanahalli", ward: "BTM Layout — 1st Stage", centre: { lat: 12.916, lng: 77.61 }, radiusKm: 3 },
  { id: "bommanahalli", name: "Bommanahalli", constituency: "Bommanahalli", ward: "Bommanahalli — Hosur Road", centre: { lat: 12.898, lng: 77.625 }, radiusKm: 3 },
  { id: "padmanabhanagar", name: "Padmanabhanagar", constituency: "Padmanabhanagar", ward: "Padmanabhanagar — 2nd Phase", centre: { lat: 12.91, lng: 77.552 }, radiusKm: 3.5 },
  { id: "rajajinagar", name: "Rajajinagar", constituency: "Rajajinagar", ward: "Rajajinagar — 1st Block", centre: { lat: 13.008, lng: 77.551 }, radiusKm: 3 },
  { id: "shivajinagar", name: "Shivajinagar", constituency: "Shivajinagar", ward: "Shivajinagar — Commercial Street", centre: { lat: 13.0, lng: 77.603 }, radiusKm: 2.5 },
  { id: "sarvagnanagar", name: "Sarvagnanagar", constituency: "Sarvagnanagar", ward: "Sarvagnanagar — Frazer Town", centre: { lat: 13.025, lng: 77.615 }, radiusKm: 3.5 },
  { id: "bangalore-south", name: "Bangalore South (JP Nagar)", constituency: "Bangalore South", ward: "JP Nagar — 2nd Phase", centre: { lat: 12.907, lng: 77.585 }, radiusKm: 4 },
  { id: "yeshwanthpur", name: "Yeshwanthpur", constituency: "Yeshwanthpur", ward: "Yeshwanthpur — Tumkur Road", centre: { lat: 13.03, lng: 77.535 }, radiusKm: 3.5 },
];

export const DEFAULT_LOCALITY_ID = "yelahanka-new-town";
/** Special view id for "show every locality" — not a real locality. */
export const ALL_BENGALURU = "all";

export function getLocality(id?: string | null): Locality | undefined {
  return LOCALITIES.find((l) => l.id === id);
}

export function localityName(id?: string | null): string {
  if (id === ALL_BENGALURU) return "All Bengaluru";
  return getLocality(id)?.name ?? "Yelahanka New Town";
}

/** Haversine distance in km between two lat/lng points. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export interface ResolvedLocality {
  locality: Locality;
  /** 'gps' = point fell inside this locality's radius; 'nearest' = outside
      every radius, this is the closest locality by centre distance. */
  source: "gps" | "nearest";
  distanceKm: number;
}

/**
 * Resolve a GPS point to a locality: the first locality whose radius
 * contains the point (nearest such one if radii overlap), otherwise the
 * nearest locality overall, labelled 'nearest'.
 */
export function resolveLocality(lat: number, lng: number): ResolvedLocality {
  const scored = LOCALITIES.map((l) => ({
    locality: l,
    distanceKm: distanceKm(lat, lng, l.centre.lat, l.centre.lng),
  })).sort((a, b) => a.distanceKm - b.distanceKm);
  const inside = scored.find((s) => s.distanceKm <= s.locality.radiusKm);
  if (inside) return { locality: inside.locality, source: "gps", distanceKm: inside.distanceKm };
  const nearest = scored[0];
  return { locality: nearest.locality, source: "nearest", distanceKm: nearest.distanceKm };
}

/** Does a doc with this localityId belong in the given feed view? Old docs
    without a localityId are treated as Yelahanka New Town (the v1 locality). */
export function matchesView(localityId: string | undefined, viewId: string): boolean {
  if (viewId === ALL_BENGALURU) return true;
  return (localityId ?? DEFAULT_LOCALITY_ID) === viewId;
}
