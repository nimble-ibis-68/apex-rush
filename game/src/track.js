// Track geometry: a closed Catmull-Rom loop through the control points,
// sampled densely so the game can ask "where on the track is this car?"
// in O(1) with a coarse grid lookup.
import { TRACK_HALF_WIDTH } from './config.js';

const SAMPLES_PER_SPAN = 48;

/** One point of a Catmull-Rom segment. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(def) {
    this.def = def;
    const pts = def.points;
    const n = pts.length;
    const raw = [];
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SPAN; k += 1) {
        raw.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SPAN));
      }
    }
    // Resample to even spacing so "sample index" maps linearly to distance.
    const cum = [0];
    for (let i = 1; i <= raw.length; i += 1) {
      const a = raw[i - 1];
      const b = raw[i % raw.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = cum[raw.length];
    const count = 720;
    this.samples = [];
    let j = 0;
    for (let i = 0; i < count; i += 1) {
      const target = (i / count) * this.length;
      while (j < raw.length - 1 && cum[j + 1] < target) j += 1;
      const a = raw[j];
      const b = raw[(j + 1) % raw.length];
      const seg = cum[j + 1] - cum[j] || 1;
      const f = Math.min(1, Math.max(0, (target - cum[j]) / seg));
      this.samples.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    // Heading at each sample, from its neighbours.
    this.headings = this.samples.map((_, i) => {
      const a = this.samples[(i - 1 + count) % count];
      const b = this.samples[(i + 1) % count];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    });
    this.count = count;
    this.halfWidth = TRACK_HALF_WIDTH;
    // Coarse grid (64px cells) for fast nearest-sample lookup.
    this.grid = new Map();
    const cell = 64;
    this.samples.forEach((p, i) => {
      const key = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    });
    this.cell = cell;
  }

  /** Point on the centreline at distance `s` along the lap (wraps). */
  pointAt(s) {
    const i = this.indexAt(s);
    return this.samples[i];
  }

  /** Centreline heading at distance `s` along the lap (wraps). */
  headingAt(s) {
    return this.headings[this.indexAt(s)];
  }

  indexAt(s) {
    const wrapped = ((s % this.length) + this.length) % this.length;
    return Math.floor((wrapped / this.length) * this.count) % this.count;
  }

  /**
   * Nearest centreline sample to (x, y): returns { index, dist, s, lateral }
   * where lateral is signed (positive = left of the driving direction).
   */
  nearest(x, y) {
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    let best = -1;
    let bestD2 = Infinity;
    for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
      for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
        const list = this.grid.get(`${gx},${gy}`);
        if (!list) continue;
        for (const i of list) {
          const p = this.samples[i];
          const dx = p[0] - x;
          const dy = p[1] - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = i;
          }
        }
      }
    }
    if (best === -1) {
      // Far outside the grid: fall back to a full scan (rare, off-track).
      for (let i = 0; i < this.count; i += 1) {
        const p = this.samples[i];
        const dx = p[0] - x;
        const dy = p[1] - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    }
    const p = this.samples[best];
    const h = this.headings[best];
    const dx = x - p[0];
    const dy = y - p[1];
    // Lateral offset: cross product of heading with (car - centreline).
    const lateral = -Math.sin(h) * dx + Math.cos(h) * dy;
    return { index: best, dist: Math.sqrt(bestD2), s: (best / this.count) * this.length, lateral };
  }

  /** Start-line pose: on the line, pointing along the track, staggered. */
  startPose(slot, lateral) {
    const s = -26 - slot * 30;
    const p = this.pointAt(s);
    const h = this.headingAt(s);
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    return { x: p[0] + nx * lateral, y: p[1] + ny * lateral, heading: h };
  }
}
