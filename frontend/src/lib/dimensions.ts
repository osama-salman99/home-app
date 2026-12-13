/**
 * The apartment's geometry, read from the apartment file (lib/apartment.ts) and shaped the way the rest of the
 * planner draws it. Metres, wall centrelines; +X along the width, +Z along the depth, Y up.
 */
import { APARTMENT as A, type DoorSpec, type Rect, type WallSegment } from './apartment';

export type { WallSegment };

export const CEILING_HEIGHT = A.ceilingHeight;

/** Outer walls. */
export const EXTERIOR_WALL = A.exteriorWall;
/** Internal partitions. */
export const PARTITION = A.partition;
/** Default for anything that doesn't name its own thickness. */
export const WALL_THICKNESS = PARTITION;

/** The outer envelope, walls included. */
export const WIDTH = A.width;
export const DEPTH = A.depth;

/** Interior faces of the envelope: the numbers you actually measure a sofa against. */
export const IN_X0 = A.interior.x0;
export const IN_X1 = A.interior.x1;
export const IN_Z0 = A.interior.z0;
export const IN_Z1 = A.interior.z1;

/** Straight wall runs with door/window gaps already cut out. Centrelines, metres. */
export const WALLS: WallSegment[] = A.walls;

const OPENINGS = [...A.doors, ...A.windows];

/**
 * The solid box a wall segment fills, in metres. An end that runs into another wall is carried on by half the
 * wall's thickness so corners and T-junctions close; the jamb of a window or a door stops where the segment says,
 * even with another wall right beside it, so the opening keeps its real width.
 */
export function wallBox(seg: WallSegment, walls: WallSegment[] = WALLS) {
  const t = seg.t ?? PARTITION;
  const along = Math.abs(seg.x1 - seg.x2) < 1e-6 ? 'z' : 'x';
  const meetsWall = (x: number, z: number) =>
    walls.some((o) => {
      if (o === seg) return false;
      const h = (o.t ?? PARTITION) / 2 + 0.01;
      return (
        x >= Math.min(o.x1, o.x2) - h && x <= Math.max(o.x1, o.x2) + h &&
        z >= Math.min(o.z1, o.z2) - h && z <= Math.max(o.z1, o.z2) + h
      );
    });
  const [lo, hi] = along === 'x' ? [Math.min(seg.x1, seg.x2), Math.max(seg.x1, seg.x2)] : [Math.min(seg.z1, seg.z2), Math.max(seg.z1, seg.z2)];
  const at = along === 'x' ? seg.z1 : seg.x1;
  const pt = (v: number): [number, number] => (along === 'x' ? [v, at] : [at, v]);
  const isJamb = (v: number) =>
    OPENINGS.some((o) => o.axis === along && Math.abs(o.at - at) < 0.01 && (Math.abs(o.from - v) < 0.001 || Math.abs(o.to - v) < 0.001));
  const carriesOn = (v: number) => !isJamb(v) && meetsWall(...pt(v));
  const a = lo - (carriesOn(lo) ? t / 2 : 0);
  const b = hi + (carriesOn(hi) ? t / 2 : 0);
  return along === 'x'
    ? { x1: a, x2: b, z1: at - t / 2, z2: at + t / 2 }
    : { x1: at - t / 2, x2: at + t / 2, z1: a, z2: b };
}

/**
 * The outermost line of the wall at x ≈ 0: 0 unless that wall is thicker than the usual outer wall, when it
 * stands out past it. Floor, ceiling and the building below reach to here.
 */
export const OUT_X0 = Math.min(0, ...WALLS.filter((w) => w.x1 === w.x2).map((w) => w.x1 - (w.t ?? PARTITION) / 2));

export const DOOR_HEAD = A.doorHead;
export const GLAZED_DOOR_HEIGHT = A.windowHead;
export const WINDOW_SILL = A.windowSill;

export interface GlazedWindow {
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  sill: number;
  reveal: number;
  t: number;
}
/** How far a window's frame sits back from the wall's room face, unless the apartment file says otherwise. */
const WINDOW_REVEAL = 0.13;
export const GLAZED_WINDOWS: GlazedWindow[] = A.windows.map((w) => ({
  axis: w.axis,
  at: w.at,
  from: w.from,
  to: w.to,
  sill: w.sill ?? WINDOW_SILL,
  reveal: w.reveal ?? WINDOW_REVEAL,
  t: w.t ?? EXTERIOR_WALL,
}));

/**
 * Door leaves. `hx`/`hz` is the HINGE and `rot` orients the leaf, which extends along the group's local +X: a
 * leaf tip therefore lands at `(hx + w·cos rot, hz − w·sin rot)`. Closed means the tip sits on the opening's
 * other jamb, so `rot` must be within ±90° of that direction; get the sign wrong and the leaf is drawn on the
 * far side of the hinge, across the wall it is supposed to fill.
 */
export interface DoorLeaf {
  hx: number;
  hz: number;
  w: number;
  rot: number;
  sliding?: boolean;
}
export const DOORS: DoorLeaf[] = A.doors
  .filter((d): d is DoorSpec & { leaf: NonNullable<DoorSpec['leaf']> } => !!d.leaf)
  .map((d) => ({
    hx: d.leaf.hx,
    hz: d.leaf.hz,
    w: d.leaf.w ?? d.to - d.from,
    rot: d.leaf.rot,
    sliding: d.leaf.sliding,
  }));

export interface Opening {
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  headY: number;
  t?: number;
}
export const DOOR_OPENINGS: Opening[] = A.doors.map((d) => ({
  axis: d.axis,
  at: d.at,
  from: d.from,
  to: d.to,
  headY: d.head ?? DOOR_HEAD,
  t: d.t,
}));
export const WINDOW_OPENINGS: Opening[] = GLAZED_WINDOWS.map((w) => ({
  axis: w.axis,
  at: w.at,
  from: w.from,
  to: w.to,
  headY: GLAZED_DOOR_HEIGHT,
  t: w.t,
}));

/**
 * VOIDS: floor area inside the envelope that you can neither use nor enter, built as solid poché to the
 * ceiling rather than as floor with walls round it. Clear rectangles, between the faces of the walls.
 */
export interface Void {
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}
export const SOLID_VOIDS: Void[] = A.voids;

export interface RoomLabel {
  name: string;
  x: number;
  z: number;
}

const middle = (r: Rect) => ({ x: (r.x1 + r.x2) / 2, z: (r.z1 + r.z2) / 2 });

/** Room names on the plan: as the file places them, else one per room rectangle and void, at its middle. */
export const ROOM_LABELS: RoomLabel[] =
  A.labels ??
  [
    ...A.rooms.flatMap((room) => room.rects.map((r) => ({ name: r.name ?? room.name, ...middle(r) }))),
    ...A.voids.map((v) => ({ name: v.name, ...middle(v) })),
  ];

/**
 * The walls you can actually put something against, one label each: zone, which wall, what it carries. They
 * draw as two lines ("Living façade" over "window 206"), so the labels can be compared down the plan.
 */
export interface WallLabel {
  zone: string;
  wall: string;
  carries: string;
  x: number;
  z: number;
}
export const WALL_LABELS: WallLabel[] = A.wallLabels ?? [];

/** Tiled floor; everything else is wood. */
export const TILE_FLOORS: Rect[] = A.tileFloors;

/**
 * Furniture-placement rectangles, inset from the finished faces so a spawned piece starts clear of the walls:
 * the bedroom, the living room ("lounge") and the kitchen end. Taken from the file, or from the rooms tagged so.
 */
const INSET = 0.05;
function spawnFor(tag: 'living' | 'bedroom' | 'kitchen'): Rect {
  const room = A.rooms.find((r) => r.tag === tag) ?? A.rooms[0];
  const r = room.rects[0];
  return { x1: r.x1 + INSET, z1: r.z1 + INSET, x2: r.x2 - INSET, z2: r.z2 - INSET };
}
export const ROOM_BOUNDS: Record<'bedroom' | 'lounge' | 'kitchen', Rect> = {
  bedroom: A.spawn?.bedroom ?? spawnFor('bedroom'),
  lounge: A.spawn?.lounge ?? spawnFor('living'),
  kitchen: A.spawn?.kitchen ?? spawnFor('kitchen'),
};

/**
 * Where Walk starts: one step inside the front door, on its centre line, facing into the flat. `yaw` follows
 * the walk camera's convention: it looks along (sin yaw, 0, cos yaw).
 */
export const ENTRY = entryPose();
function entryPose(): { x: number; z: number; yaw: number } {
  const door = A.doors.find((d) => d.entrance);
  const STEP = 0.7;
  if (!door) return { x: (IN_X0 + IN_X1) / 2, z: IN_Z1 - STEP, yaw: Math.PI };
  const mid = (door.from + door.to) / 2;
  if (door.axis === 'x') {
    return door.at > (IN_Z0 + IN_Z1) / 2
      ? { x: mid, z: IN_Z1 - STEP, yaw: Math.PI }
      : { x: mid, z: IN_Z0 + STEP, yaw: 0 };
  }
  return door.at > (IN_X0 + IN_X1) / 2
    ? { x: IN_X1 - STEP, z: mid, yaw: -Math.PI / 2 }
    : { x: IN_X0 + STEP, z: mid, yaw: Math.PI / 2 };
}
