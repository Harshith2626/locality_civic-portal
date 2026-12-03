// Browser Geolocation helper (v2) — one-shot live location.
// HTTPS only (localhost is fine in dev). Never called on render — only
// from an explicit user tap ("Use my live location" / "Refresh my location").

export interface LivePosition {
  lat: number;
  lng: number;
  accuracy: number; // metres, as reported by the device
}

export function getLivePosition(): Promise<LivePosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not available in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      (err) => {
        if (err.code === 1) reject(new Error("Location permission denied — please allow location access in your browser, or pick your locality from the list."));
        else if (err.code === 2) reject(new Error("Location unavailable — GPS is off or no fix yet. Please try again outdoors, or pick your locality from the list."));
        else reject(new Error("Location timed out — please try again, or pick your locality from the list."));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}
