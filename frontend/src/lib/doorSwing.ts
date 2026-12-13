/**
 * How each hinged door turns, and how far it can go before it meets a wall, a fixture, a piece of furniture or
 * another door. Angles are degrees from closed, 0 to 180. No three.js in here.
 */
import { APARTMENT, type DoorSpec } from './apartment';
import { doorBlockers, itemFootprint, intersects, type Poly } from './clearance';
import { DOOR_HEAD, PARTITION, SOLID_VOIDS } from './dimensions';
import type { PlacedItem } from './types';

export const LEAF_T = 0.04;
/** The lever handle: how high it sits, how far from the free edge, how long, and how far it stands out. */
export const HANDLE = { y: 1.05, fromEdge: 0.09, length: 0.12, out: 0.055 };

export interface HingedDoor {
  /** The pin: on the jamb, at the wall's face on the side the door opens to. Metres. */
  px: number;
  pz: number;
  /** Width and height of the leaf, metres. */
  w: number;
  h: number;
  color: string;
  /** The front door has a peephole and a long plate behind its lever. */
  entrance: boolean;
  /** Turn about Y when closed (the leaf runs along its own +X), and which way it turns to open. */
  closedRot: number;
  dir: 1 | -1;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function hinged(d: DoorSpec): HingedDoor | null {
  const leaf = d.leaf;
  if (!leaf || leaf.sliding) return null;
  const alongX = d.axis === 'x';
  const along = alongX ? leaf.hx : leaf.hz;
  const towardsTo = Math.abs(along - d.from) <= Math.abs(along - d.to);
  // The leaf runs along (cos rot, -sin rot), so these are "to +X", "to -X", "to +Z" and "to -Z".
  const closedRot = alongX ? (towardsTo ? 0 : Math.PI) : towardsTo ? -Math.PI / 2 : Math.PI / 2;
  const ajar = Math.abs(wrap(leaf.rot - closedRot)) > 0.01;
  // Which side it opens to: where its tip is drawn, or for a door drawn shut the face it lies in.
  const across = ajar ? (alongX ? -Math.sin(leaf.rot) : Math.cos(leaf.rot)) : (alongX ? leaf.hz : leaf.hx) - d.at;
  const side = across < 0 ? -1 : 1;
  const face = d.at + (side * (d.t ?? PARTITION)) / 2;
  const jamb = towardsTo ? d.from : d.to;
  // Turning by +1 moves the tip towards (-sin rot, -cos rot).
  const turnsTo = alongX ? -Math.cos(closedRot) : -Math.sin(closedRot);
  return {
    px: alongX ? jamb : face,
    pz: alongX ? face : jamb,
    w: leaf.w ?? d.to - d.from,
    h: d.head ?? DOOR_HEAD,
    color: leaf.color ?? '#f0ede6',
    entrance: !!d.entrance,
    closedRot,
    dir: turnsTo * side > 0 ? 1 : -1,
  };
}

export const HINGED_DOORS: HingedDoor[] = APARTMENT.doors.map(hinged).filter((d): d is HingedDoor => !!d);

export const ALL_SHUT = HINGED_DOORS.map(() => 0);

export const rotAt = (d: HingedDoor, deg: number) => d.closedRot + (d.dir * deg * Math.PI) / 180;

/** A box in the leaf's own frame (along it, then out from the pin's face; metres) as a footprint in cm. */
function part(d: HingedDoor, deg: number, a0: number, a1: number, o0: number, o1: number): Poly {
  const r = rotAt(d, deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  // Into the leaf from the face the pin is on.
  const k = d.dir;
  return [
    [a0, o0],
    [a1, o0],
    [a1, o1],
    [a0, o1],
  ].map(([a, o]) => ({ x: (d.px + a * c + k * o * s) * 100, z: (d.pz - a * s + k * o * c) * 100 }));
}

// A hair off every edge, so a door resting against its own jamb or wall does not count as running into it.
const HAIR = 0.004;
const leafPoly = (d: HingedDoor, deg: number) => part(d, deg, HAIR, d.w - HAIR, HAIR, LEAF_T - HAIR);
const handlePoly = (d: HingedDoor, deg: number) =>
  part(d, deg, d.w - HANDLE.fromEdge - HANDLE.length / 2, d.w - HANDLE.fromEdge + HANDLE.length / 2, -HANDLE.out, LEAF_T + HANDLE.out);

interface Blocker {
  poly: Poly;
  /** From and to height, cm. */
  y0: number;
  y1: number;
}

const VOID_BLOCKERS: Blocker[] = SOLID_VOIDS.map((v) => ({
  poly: [
    { x: v.x1 * 100, z: v.z1 * 100 },
    { x: v.x2 * 100, z: v.z1 * 100 },
    { x: v.x2 * 100, z: v.z2 * 100 },
    { x: v.x1 * 100, z: v.z2 * 100 },
  ],
  y0: 0,
  y1: Infinity,
}));
const FIXED: Blocker[] = [...doorBlockers(), ...VOID_BLOCKERS];

/** A door passes over anything lower than this, cm: a rug. */
const PASSES_OVER = 4;

const pieces = (items: PlacedItem[]): Blocker[] =>
  items
    .filter((i) => (i.y ?? 0) + i.h > PASSES_OVER)
    .flatMap((i) => itemFootprint(i).map((poly) => ({ poly, y0: i.y ?? 0, y1: (i.y ?? 0) + i.h })));

/** Within reach of the door at all, so the turn below only looks at what could matter. */
function near(d: HingedDoor, b: Blocker): boolean {
  const reach = (d.w + 0.1) * 100;
  const xs = b.poly.map((p) => p.x);
  const zs = b.poly.map((p) => p.z);
  const dx = Math.max(Math.min(...xs) - d.px * 100, 0, d.px * 100 - Math.max(...xs));
  const dz = Math.max(Math.min(...zs) - d.pz * 100, 0, d.pz * 100 - Math.max(...zs));
  return Math.hypot(dx, dz) < reach && b.y0 < d.h * 100;
}

/**
 * How far door `i` opens before something stops it, with the other doors standing at `others` (shut, unless
 * told). It looks no further than `upTo`.
 */
export function furthest(i: number, items: PlacedItem[], others = ALL_SHUT, upTo = 180): number {
  if (upTo <= 0) return 0;
  const d = HINGED_DOORS[i];
  const inWay = [
    ...FIXED,
    ...pieces(items),
    ...HINGED_DOORS.flatMap((o, j) => (j === i ? [] : [{ poly: leafPoly(o, others[j]), y0: 0, y1: o.h * 100 }])),
  ].filter((b) => near(d, b));
  const handleY = HANDLE.y * 100;
  const blocked = (deg: number) => {
    const leaf = leafPoly(d, deg);
    const handle = handlePoly(d, deg);
    return inWay.some((b) => intersects(leaf, b.poly) || (b.y0 < handleY && b.y1 > handleY && intersects(handle, b.poly)));
  };
  for (let deg = 1; deg <= upTo; deg++) if (blocked(deg)) return deg - 1;
  return upTo;
}

/** Two stops closer than this look the same, so the furthest one stands for both. */
const SAME_DEG = 5;

/** Where a click takes a door: closed, 45, 90, then as far as it goes; then closed again. */
function nextStop(now: number, max: number): number {
  const stops = [...[45, 90].filter((s) => s < max - SAME_DEG), max];
  return stops.find((s) => s > now + 1) ?? 0;
}

/** All doors after a click on door `i`. Another door standing in its way is pushed back as far as it has to. */
export function afterClick(i: number, angles: number[], items: PlacedItem[]): number[] {
  const next = [...angles];
  next[i] = nextStop(angles[i], furthest(i, items));
  HINGED_DOORS.forEach((_, j) => {
    if (j !== i) next[j] = furthest(j, items, next, next[j]);
  });
  return next;
}
