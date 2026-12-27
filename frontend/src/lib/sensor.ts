import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from './dimensions';

/**
 * What the home's presence sensors see together, in the flat's own frame (metres, +X along the width, +Z along the
 * depth, Y up). The lights service knows where each sensor hangs, puts what they all see on the one floor and counts
 * someone two sensors see once, live and for the recorded days alike; this app only draws what it says
 * (`/api/planner/sensors/*`).
 */
export type Place = {
  x: number;
  z: number;
  height: number;
  /** The way it faces, as an angle from +X towards +Z (so negative is north of east), in radians. */
  facing: number;
};

/** The range radar's echo at each distance band ("gate") of `gate` metres, nearest first, in percent. */
export type RangeEcho = { gate: number; moveGates: Array<number | null>; stillGates: Array<number | null> };

export type SeenSensor = {
  number: number;
  /** The room it hangs in, as the lights service names it ("LIVING_ROOM"), or null. */
  room: string | null;
  online: boolean;
  /** Where it hung at that moment; null when that is not known. The same object for as long as it hangs there. */
  place: Place | null;
  range: RangeEcho | null;
};

export type Posture = 'STANDING' | 'SITTING' | 'LYING';

/**
 * Someone on the floor. `n` stays theirs from one moment to the next, so a figure can follow them. The lights service
 * says how they are; where it can't tell, they stand.
 */
export type SeenPerson = { n: number; x: number; z: number; posture: Posture };

/** Everything the sensors saw at one moment. */
export type HomeMoment = { at: number; people: SeenPerson[]; sensors: SeenSensor[] };

/** As the lights service sends it: facing in degrees, and people without a number. */
export type SentMoment = {
  at: number;
  people: Array<{ x: number; z: number; posture?: Posture | null }>;
  sensors: Array<Omit<SeenSensor, 'place'> & { place: Place | null }>;
};

/** The most people drawn at once: every sensor's tracker follows up to three. */
export const MOST_PEOPLE = 9;

/** A spot up to this far beyond an outer wall is someone against that wall; further is nobody in the flat. */
export const SLACK = 0.5;

/**
 * The nearest to the inner faces of the walls at x ≈ 0 and z ≈ 0 that anyone is drawn. Someone near those is pulled
 * onto them by the tracker: their echo and the wall's reflection of it merge, and they land on the wall however far
 * from it they stand.
 */
const WALL_GAP = 0.6;
/** At the other walls: half a body, which cannot be in a wall. */
const BODY = 0.2;

function onFloor(p: { x: number; z: number }): { x: number; z: number } | null {
  if (p.x < IN_X0 - SLACK || p.x > IN_X1 + SLACK || p.z < IN_Z0 - SLACK || p.z > IN_Z1 + SLACK) return null;
  return {
    x: Math.min(IN_X1 - BODY, Math.max(IN_X0 + WALL_GAP, p.x)),
    z: Math.min(IN_Z1 - BODY, Math.max(IN_Z0 + WALL_GAP, p.z)),
  };
}

/** Between two moments someone may have gone this far: a step's worth of jitter, plus a brisk walk (m/s). */
const JITTER = 0.9;
const BRISK = 2;

/**
 * The next moment, with each person given the number of the nearest one before who can have come that far, closest
 * pairs first; anyone else gets a free number. `before` null starts over, after a jump in time.
 */
export function nextMoment(sent: SentMoment, before: HomeMoment | null, last: HomeMoment | null): HomeMoment {
  const spots = sent.people
    .flatMap((p) => {
      const at = onFloor(p);
      return at ? [{ ...at, posture: p.posture ?? ('STANDING' as const) }] : [];
    })
    .slice(0, MOST_PEOPLE);
  const reach = before ? JITTER + (BRISK * Math.min(5000, Math.abs(sent.at - before.at))) / 1000 : 0;
  const pairs = spots
    .flatMap((p, i) => (before?.people ?? []).map((q) => ({ i, n: q.n, d: Math.hypot(p.x - q.x, p.z - q.z) })))
    .filter((p) => p.d <= reach)
    .sort((a, b) => a.d - b.d);
  const given = new Map<number, number>();
  const used = new Set<number>();
  for (const { i, n } of pairs) {
    if (given.has(i) || used.has(n)) continue;
    given.set(i, n);
    used.add(n);
  }
  const people = spots.map((p, i) => {
    let n = given.get(i);
    if (n === undefined) {
      n = 1;
      while (used.has(n)) n++;
      used.add(n);
    }
    return { n, ...p };
  });
  const sensors = sent.sensors.map((s) => {
    const place = s.place && { x: s.place.x, z: s.place.z, height: s.place.height, facing: (s.place.facing * Math.PI) / 180 };
    const was = last?.sensors.find((o) => o.number === s.number)?.place;
    return { ...s, place: place && was && samePlace(place, was) ? was : place };
  });
  return { at: sent.at, people, sensors };
}

function samePlace(a: Place, b: Place): boolean {
  return a.x === b.x && a.z === b.z && a.height === b.height && a.facing === b.facing;
}

/** Where the sensors hang, with nobody seen: for a moment nothing was recorded at. */
export function nothingSeen(m: HomeMoment, at: number): HomeMoment {
  return { at, people: [], sensors: m.sensors.map((s) => ({ ...s, online: false, range: null })) };
}

/** The tracker sees 60 degrees either side and about 6 m out. */
export const TRACKER_HALF = Math.PI / 3;
export const TRACKER_REACH = 6;

/** A point ahead of the sensor at `angle` from straight ahead (positive to its right) and `dist` along the floor. */
export function alongFloor(angle: number, dist: number, p: Place): { x: number; z: number } {
  const a = p.facing + angle;
  return { x: p.x + Math.cos(a) * dist, z: p.z + Math.sin(a) * dist };
}

/** "Kitchen sensor off", "2 sensors off", or null while every sensor answers. */
export function sensorsOff(m: HomeMoment | null): string | null {
  const off = m?.sensors.filter((s) => !s.online) ?? [];
  if (!off.length) return null;
  if (off.length > 1) return `${off.length} sensors off`;
  const room = off[0].room?.toLowerCase().replace(/_/g, ' ');
  return room ? `${room[0].toUpperCase()}${room.slice(1)} sensor off` : `Sensor ${off[0].number} off`;
}
