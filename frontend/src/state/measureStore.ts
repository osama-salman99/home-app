import { create } from 'zustand';
import { WALLS, WALL_THICKNESS } from '../lib/dimensions';

export type Pt = [number, number]; // x, z in metres

interface MeasureState {
  /** Measuring: taps on the floor place the two ends instead of selecting furniture. */
  active: boolean;
  a: Pt | null;
  b: Pt | null;
  setActive: (v: boolean) => void;
  /** A tap on the floor: the start, then the end, then a fresh start. */
  tap: (p: Pt) => void;
  /** An end dragged to a new place (0 = start, 1 = end). */
  moveEnd: (i: 0 | 1, p: Pt) => void;
}

/** How close (metres) a tap must land to a wall face, or to the line straight across from the other end, to snap. */
const SNAP_M = 0.14;
/** An end within this many degrees of straight across from the other is set exactly straight across. */
const STRAIGHT_DEG = 7;

interface Face {
  axis: 'x' | 'z'; // the coordinate the face fixes
  at: number;
  lo: number;
  hi: number;
}

/** Both faces of every wall run: where a tape measure would actually touch. */
const FACES: Face[] = WALLS.flatMap((w): Face[] => {
  const t = (w.t ?? WALL_THICKNESS) / 2;
  if (Math.abs(w.z1 - w.z2) < 1e-6) {
    const lo = Math.min(w.x1, w.x2);
    const hi = Math.max(w.x1, w.x2);
    return [
      { axis: 'z' as const, at: w.z1 - t, lo, hi },
      { axis: 'z' as const, at: w.z1 + t, lo, hi },
    ];
  }
  const lo = Math.min(w.z1, w.z2);
  const hi = Math.max(w.z1, w.z2);
  return [
    { axis: 'x' as const, at: w.x1 - t, lo, hi },
    { axis: 'x' as const, at: w.x1 + t, lo, hi },
  ];
});

/** The nearest wall face within reach on each axis, so a tap near a wall lands on it, and near a corner on both. */
export function snapToWalls([x, z]: Pt): Pt {
  let bestX: number | null = null;
  let dX = SNAP_M;
  let bestZ: number | null = null;
  let dZ = SNAP_M;
  for (const f of FACES) {
    if (f.axis === 'x') {
      if (z < f.lo - SNAP_M || z > f.hi + SNAP_M) continue;
      const d = Math.abs(x - f.at);
      if (d < dX) {
        dX = d;
        bestX = f.at;
      }
    } else {
      if (x < f.lo - SNAP_M || x > f.hi + SNAP_M) continue;
      const d = Math.abs(z - f.at);
      if (d < dZ) {
        dZ = d;
        bestZ = f.at;
      }
    }
  }
  return [bestX ?? x, bestZ ?? z];
}

/** Sets `p` exactly straight across from `from` when it is nearly so, the usual intent when measuring a room. */
function straighten(from: Pt, p: Pt): Pt {
  const dx = p[0] - from[0];
  const dz = p[1] - from[1];
  if (Math.hypot(dx, dz) < 0.05) return p;
  const deg = (Math.atan2(Math.abs(dz), Math.abs(dx)) * 180) / Math.PI;
  if (deg < STRAIGHT_DEG) return [p[0], from[1]];
  if (deg > 90 - STRAIGHT_DEG) return [from[0], p[1]];
  return p;
}

export function lengthCm(a: Pt, b: Pt): number {
  return Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 100);
}

export const useMeasureStore = create<MeasureState>((set, get) => ({
  active: false,
  a: null,
  b: null,
  setActive: (v) => set(v ? { active: true } : { active: false, a: null, b: null }),
  tap: (raw) => {
    const p = snapToWalls(raw);
    const { a, b } = get();
    if (!a || b) set({ a: p, b: null });
    else set({ b: straighten(a, p) });
  },
  moveEnd: (i, raw) => {
    const { a, b } = get();
    const p = snapToWalls(raw);
    if (i === 0) set({ a: b ? straighten(b, p) : p });
    else if (a) set({ b: straighten(a, p) });
  },
}));
