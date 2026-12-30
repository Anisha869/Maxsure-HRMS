export interface GeoPayload {
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  locationLabel: string;
}

/**
 * Capture the employee's current GPS coordinates via the browser Geolocation API.
 * Never blocks check-in forever; falls back cleanly if permission is denied or unavailable.
 */
export function captureCurrentLocation(): Promise<GeoPayload> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      resolve({ locationLabel: "Geolocation not supported" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(6));
        const longitude = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Number(pos.coords.accuracy.toFixed(1));
        resolve({
          latitude,
          longitude,
          accuracy,
          locationLabel: `${latitude.toFixed(5)}, ${longitude.toFixed(5)} (±${Math.round(accuracy)}m)`,
        });
      },
      (err) => {
        resolve({
          locationLabel:
            err.code === 1
              ? "Location permission denied"
              : "Location unavailable",
        });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  });
}
