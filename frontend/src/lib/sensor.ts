import { IN_X0, IN_Z0 } from './dimensions';

/**
 * The presence sensor, placed in the flat's own frame (metres, +X along the width, +Z along the depth, Y up).
 * The lights service reads it and keeps where it stands: when the sensor is moved it places itself again, and
 * this app draws from what that service says (`/api/sensor/placement`), every moment from where it stood then.
 * Until the service answers, no sensor is drawn.
 *
 * Someone near the walls at x ≈ 0 and z ≈ 0 is pulled onto them by the tracker: their echo and the wall's
 * reflection of it merge, and the reading lands on the wall however far from it they stand. A body cannot be
 * in a wall, so a reading closer than {@link WALL_GAP} to either is drawn that far from it.
 */
export type Placement = {
  x: number;
  z: number;
  height: number;
  /** The way it faces, as an angle from +X towards +Z (so negative is north of east), in radians. */
  facing: number;
};

/** As the lights service sends it: the same, facing in degrees. */
export type SentPlacement = { x: number; z: number; height: number; facing: number };

export function fromSent(p: SentPlacement): Placement {
  return { x: p.x, z: p.z, height: p.height, facing: (p.facing * Math.PI) / 180 };
}

/** Each time it placed itself again, newest first: the move counts from `movedAt` (ms since 1970). */
export type Recalibration = { movedAt: number; from: Placement; to: Placement };

/** Where it stood at `t`: after the last move before then, or before the first one known; null is now. */
export function placementAt(now: Placement, moves: Recalibration[], t: number | null): Placement {
  if (t === null) return now;
  const after = moves.find((m) => m.movedAt <= t);
  if (after) return after.to;
  return moves.length ? moves[moves.length - 1].from : now;
}

/** The nearest to the inner faces of the walls at x ≈ 0 and z ≈ 0 that anyone is drawn. */
export const WALL_GAP = 0.6;
const WALL_X = IN_X0 + WALL_GAP;
const WALL_Z = IN_Z0 + WALL_GAP;

/** The tracker sees 60 degrees either side and about 6 m out. */
export const TRACKER_HALF = Math.PI / 3;
export const TRACKER_REACH = 6;

/** Floor distance for a straight-line distance from the sensor; a body's middle is about a metre off the floor. */
export function across(r: number, p: Placement): number {
  const drop = Math.max(0, p.height - 1);
  return Math.sqrt(Math.max(0, r * r - drop * drop));
}

/**
 * A tracker position (x to the sensor's right, y ahead, metres) as a point on the flat's floor, kept
 * {@link WALL_GAP} off the walls at x ≈ 0 and z ≈ 0.
 */
export function toFloor(x: number, y: number, p: Placement): { x: number; z: number } {
  const r = Math.hypot(x, y);
  const k = r > 0 ? across(r, p) / r : 0;
  const ax = Math.cos(p.facing);
  const az = Math.sin(p.facing);
  // To the right of someone looking the way the sensor faces, seen from above with Y up: (-az, ax).
  const gx = x * k;
  const gy = y * k;
  return {
    x: Math.max(WALL_X, p.x + gy * ax - gx * az),
    z: Math.max(WALL_Z, p.z + gy * az + gx * ax),
  };
}

/** A point ahead of the sensor at `angle` from straight ahead (positive to its right) and `dist` along the floor. */
export function alongFloor(angle: number, dist: number, p: Placement): { x: number; z: number } {
  const a = p.facing + angle;
  return { x: p.x + Math.cos(a) * dist, z: p.z + Math.sin(a) * dist };
}

/** What the lights service sends, trimmed to what the flat draws. Metres and percent. */
export type SensorReading = {
  online: boolean;
  heardAt: string;
  tracker: { presence: boolean; targets: Array<{ n: number; x: number; y: number; speed: number }> };
  range: {
    presence: boolean;
    still: boolean;
    stillDistance: number | null;
    gate: number;
    moveGates: Array<number | null>;
    stillGates: Array<number | null>;
  };
};
