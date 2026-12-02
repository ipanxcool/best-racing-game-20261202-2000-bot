// The ridge circuit: a closed Catmull-Rom loop sampled into a dense centreline, with helpers
// that answer "where on the track is this point?" — the nearest sample, the distance along the
// lap, and whether a point is on the asphalt or off in the grass.

import { TRACK_HALF_WIDTH, TRACK_POINTS } from './config.js';

/** World units between centreline samples; small enough that the loop reads as smooth. */
const SAMPLE_SPACING = 6;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the dense centreline: points, the heading of each, and the lap distance at each. */
function buildCentreline() {
  const n = TRACK_POINTS.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_SPACING));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  const points = [];
  let total = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const next = raw[(i + 1) % raw.length];
    const dx = next[0] - raw[i][0];
    const dy = next[1] - raw[i][1];
    const heading = Math.atan2(dy, dx);
    points.push({ x: raw[i][0], y: raw[i][1], heading, distance: total });
    total += Math.hypot(dx, dy);
  }
  return { points, length: total };
}

const centreline = buildCentreline();

export const TRACK_LENGTH = centreline.length;
export const TRACK_SAMPLES = centreline.points.length;

/** The centreline sample at lap distance `s` (wraps around the loop). */
export function sampleAt(s) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const index = Math.floor((wrapped / TRACK_LENGTH) * TRACK_SAMPLES) % TRACK_SAMPLES;
  return centreline.points[index];
}

/** The start/finish sample: lap distance zero, on the long sunset straight. */
export function startSample() {
  return centreline.points[0];
}

/**
 * Find the centreline sample nearest to (x, y), searching outward from a hint index so the
 * call stays cheap even with hundreds of samples. Returns the sample and the lateral offset
 * (positive to the left of the direction of travel).
 */
export function nearestSample(x, y, hint) {
  let best = hint;
  let bestDist = Infinity;
  // Search a window around the hint; cars never teleport, so the nearest sample is always near.
  for (let off = -40; off <= 40; off += 1) {
    const i = (((hint + off) % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES;
    const p = centreline.points[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  // If the window missed (a respawn, or the first call), fall back to a full scan.
  if (bestDist > TRACK_HALF_WIDTH * TRACK_HALF_WIDTH * 4) {
    for (let i = 0; i < TRACK_SAMPLES; i += 1) {
      const p = centreline.points[i];
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
  }
  const p = centreline.points[best];
  const nx = Math.cos(p.heading + Math.PI / 2);
  const ny = Math.sin(p.heading + Math.PI / 2);
  return { index: best, point: p, lateral: (x - p.x) * nx + (y - p.y) * ny, distance: Math.sqrt(bestDist) };
}

/** True when (x, y) is on the asphalt (inside the half width, with a small margin). */
export function isOnTrack(x, y, hint) {
  return nearestSample(x, y, hint).distance <= TRACK_HALF_WIDTH + 4;
}

/** Lap distance of a sample index, in world units along the loop. */
export function distanceOf(index) {
  return centreline.points[((index % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES].distance;
}
