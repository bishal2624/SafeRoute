export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteSegment {
  index: number;
  start: LatLng;
  end: LatLng;
  midpoint: LatLng;
  lengthMeters: number;
  startFraction: number;
  endFraction: number;
}

const EARTH_RADIUS_METERS = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Local equirectangular projection for short pedestrian distances (sub-50 km),
 * used for fast, deterministic point-to-segment distance calculations.
 */
export function pointToSegmentDistanceMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const meanLatRad = toRadians((a.lat + b.lat + p.lat) / 3);
  const metersPerLat = 111320;
  const metersPerLng = 111320 * Math.cos(meanLatRad);

  const ax = 0;
  const ay = 0;
  const bx = (b.lng - a.lng) * metersPerLng;
  const by = (b.lat - a.lat) * metersPerLat;
  const px = (p.lng - a.lng) * metersPerLng;
  const py = (p.lat - a.lat) * metersPerLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq <= 1e-9) {
    return Math.hypot(px - ax, py - ay);
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;

  return Math.hypot(px - projX, py - projY);
}

/**
 * Decodes Google/Valhalla encoded polyline strings (precision 6 for Valhalla, 5 for OSRM).
 */
export function decodePolyline(encoded: string, precision = 6): LatLng[] {
  const factor = Math.pow(10, precision);
  const coordinates: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    coordinates.push({
      lat: lat / factor,
      lng: lng / factor,
    });
  }

  return coordinates;
}

/**
 * Splits a coordinate polyline into deterministic segments up to `maxSegmentMeters`.
 */
export function segmentizeCoordinates(
  coordinates: LatLng[],
  maxSegmentMeters = 80
): RouteSegment[] {
  if (coordinates.length < 2) return [];

  const rawSegments: Array<{ start: LatLng; end: LatLng; lengthMeters: number }> = [];
  for (let i = 0; i < coordinates.length - 1; i++) {
    const start = coordinates[i]!;
    const end = coordinates[i + 1]!;
    const dist = haversineMeters(start, end);
    if (dist < 0.5) continue;

    if (dist <= maxSegmentMeters) {
      rawSegments.push({ start, end, lengthMeters: dist });
    } else {
      const steps = Math.ceil(dist / maxSegmentMeters);
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const p0: LatLng = {
          lat: start.lat + (end.lat - start.lat) * t0,
          lng: start.lng + (end.lng - start.lng) * t0,
        };
        const p1: LatLng = {
          lat: start.lat + (end.lat - start.lat) * t1,
          lng: start.lng + (end.lng - start.lng) * t1,
        };
        rawSegments.push({
          start: p0,
          end: p1,
          lengthMeters: haversineMeters(p0, p1),
        });
      }
    }
  }

  const totalMeters = rawSegments.reduce((acc, s) => acc + s.lengthMeters, 0);
  if (totalMeters <= 0) return [];

  let cumulative = 0;
  return rawSegments.map((seg, index) => {
    const startFraction = cumulative / totalMeters;
    cumulative += seg.lengthMeters;
    const endFraction = cumulative / totalMeters;
    return {
      index,
      start: seg.start,
      end: seg.end,
      midpoint: {
        lat: (seg.start.lat + seg.end.lat) / 2,
        lng: (seg.start.lng + seg.end.lng) / 2,
      },
      lengthMeters: Number(seg.lengthMeters.toFixed(2)),
      startFraction,
      endFraction,
    };
  });
}

export function boundingBoxFromCoordinates(
  coordinates: LatLng[],
  paddingDeg = 0.0025
): { minLat: number; maxLat: number; minLng: number; maxLng: number } | null {
  if (coordinates.length === 0) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const c of coordinates) {
    if (c.lat < minLat) minLat = c.lat;
    if (c.lat > maxLat) maxLat = c.lat;
    if (c.lng < minLng) minLng = c.lng;
    if (c.lng > maxLng) maxLng = c.lng;
  }

  return {
    minLat: minLat - paddingDeg,
    maxLat: maxLat + paddingDeg,
    minLng: minLng - paddingDeg,
    maxLng: maxLng + paddingDeg,
  };
}
