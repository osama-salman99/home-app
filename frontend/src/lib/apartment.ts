/**
 * The apartment this planner draws, as data. The server hands it to the page before any of the planner's own
 * code runs (`/api/site.js`, a script in the page's head that sets `window.homeSite`), so every module that
 * reads the flat's geometry can treat it as fixed, exactly as if it were written into the code.
 *
 * The server keeps the file in its database; until one is stored it hands out a made-up sample flat
 * (src/main/resources/sample/apartment.json), which is also the best example of the format. What says where the
 * flat is (its name, exact position and facing, its neighbours) reaches only a visitor allowed to see it, through
 * `/api/site-full.js`, which runs next and replaces the neutral copy everyone else keeps.
 *
 * FRAME: metres, +X along the width, +Z along the depth, Y up; the origin is an outer corner of the envelope.
 * Walls are given on their centrelines. The scene's windows look out towards −Z, so the wall at z ≈ 0 is the
 * one the outside view is built for.
 */

export interface Rect {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface WallSegment extends Rect {
  /** Wall thickness; the partition thickness when left out. */
  t?: number;
}

export interface WindowSpec {
  /** 'x' for a window in a wall running along X (at z = `at`), 'z' for one in a wall running along Z. */
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  /** Sill height; a sill under 25 cm is a French window with a railing outside, a higher one gets a sill board. */
  sill?: number;
  /** How far the frame sits back from the wall's room face; 13 cm when left out. */
  reveal?: number;
  /** Thickness of the wall it is in, when that is not the usual outer wall. */
  t?: number;
}

export interface DoorSpec {
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  /** Height of the opening; the file's doorHead when left out. */
  head?: number;
  /** Thickness of the wall it is in, for the lintel above it; the partition thickness when left out. */
  t?: number;
  /** The front door: walk mode starts one step inside it. */
  entrance?: boolean;
  /**
   * The door leaf, drawn slightly ajar: hinge at (hx, hz), turned `rot` radians about Y. The leaf runs along its
   * own +X, so its tip lands at (hx + w·cos rot, hz − w·sin rot): that says which jamb it hangs on and which way
   * it opens (lib/doorSwing.ts). Drawn shut, it opens to the face of the wall it lies in. Without a leaf the
   * opening stays open. `color` paints both faces; off-white when left out.
   */
  leaf?: { hx: number; hz: number; rot: number; w?: number; sliding?: boolean; color?: string };
}

export interface RoomSpec {
  name: string;
  /** One word for the phone's chip row; the name when left out. */
  short?: string;
  /** A room with a colour is listed, washed and counted in the room areas. */
  color?: string;
  /** The clear floor, face to face, as one or more rectangles; a rectangle may carry its own label. */
  rects: (Rect & { name?: string })[];
  /** Where new furniture lands: 'living' and 'bedroom' pieces go to the rooms tagged so; 'kitchen' is the rest. */
  tag?: 'living' | 'bedroom' | 'kitchen';
}

export interface VoidSpec extends Rect {
  name: string;
}

export type Fixture =
  /** A straight kitchen run against the wall at x1 (its back), the fridge at the z2 end. */
  | { type: 'kitchenRun'; x1: number; x2: number; z1: number; z2: number }
  /** A walk-in shower recess: tiled floor, a floor drain and the fittings on its x1 wall. */
  | { type: 'shower'; x1: number; x2: number; z1: number; z2: number }
  /** A wall-hung basin against a wall at z, projecting along +Z. */
  | { type: 'basin'; x: number; z: number; w: number; d: number; rimY?: number }
  | { type: 'mirror'; x: number; y: number; z: number; w: number; h: number }
  /** A wall-hung toilet against a wall at z, facing −Z. */
  | { type: 'wc'; x: number; z: number }
  | { type: 'rollHolder'; x: number; y: number; z: number }
  /** A front-loading washer, its door facing −X, `x`/`z` the middle of its body; `dryer` stacks a dryer on it. */
  | { type: 'washer'; x: number; z: number; dryer?: boolean }
  /** A panel radiator on a wall along Z: `y` is its middle, `depth` how far it stands out from the wall (0.1 when left out). */
  | { type: 'radiator'; x: number; y: number; z: number; length: number; height: number; depth?: number; facing?: 1 | -1 }
  /** A flush ceiling light that is not switched from outside: on by day, off after dark. */
  | { type: 'ceilingLight'; x: number; z: number };

/** A ceiling fitting; each bulb is named as the lights service names it, so it shows what that bulb shows. */
export type Fitting =
  /** Glass globes in a row on a bar along Z, hung `drop` below the ceiling. */
  | { kind: 'globeBar'; x: number; z: number; drop: number; pitch: number; globe: number; bulbs: string[] }
  /** Wire cages on cords from one round plate. */
  | { kind: 'cageCluster'; x: number; z: number; plate: number; cages: { dx: number; drop: number; r: number; bulb: string }[] }
  /** A bare bulb on a cord under a small cup. */
  | { kind: 'bareBulb'; x: number; z: number; drop: number; cup: number; bulb: string };

export interface AreaSpec {
  /** As the lights service names the area. */
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface ApartmentFile {
  /** A short name for the flat, as the light panel says it ("the real sky over …"); "here" when left out. */
  name?: string;
  /** Outer envelope, walls included. */
  width: number;
  depth: number;
  /** Interior faces of the envelope. */
  interior: { x0: number; x1: number; z0: number; z1: number };
  ceilingHeight: number;
  exteriorWall: number;
  partition: number;
  doorHead: number;
  windowHead: number;
  windowSill: number;
  /** Straight wall runs with the door and window gaps already left out. */
  walls: WallSegment[];
  windows: WindowSpec[];
  doors: DoorSpec[];
  /** Floor inside the envelope that can be neither used nor entered (ducts, shafts): built solid to the ceiling. */
  voids: VoidSpec[];
  rooms: RoomSpec[];
  /** Tiled floor; the rest is wood. */
  tileFloors: Rect[];
  /** Room names on the plan; one per room rectangle and void, at its middle, when left out. */
  labels?: { name: string; x: number; z: number }[];
  /** What each wall carries, for the wall-label layer. */
  wallLabels?: { zone: string; wall: string; carries: string; x: number; z: number }[];
  /** Running dimension chains along the walls that carry doors: openings and the wall either side. */
  doorChains?: { axis: 'x' | 'z'; at: number; from: number; to: number; off: number }[];
  /** Where new pieces land, per tag; worked out from the tagged rooms when left out. */
  spawn?: Partial<Record<'bedroom' | 'lounge' | 'kitchen', Rect>>;
  fixtures: Fixture[];
  lights: Fitting[];
  /** The areas the lights service's presence rule follows, in order: a spot is in the first that holds it. */
  areas?: AreaSpec[];
  /** Spots in no area (a doorway between two of them). */
  areaGaps?: { x0: number; x1: number; z0: number; z1: number }[];
  /**
   * Where the flat is, for the real sun: latitude and longitude, which way its windows face (degrees from
   * north), and how far its floor is above the street.
   */
  site: { lat: number; lng: number; facingDeg: number; floorHeight: number };
  /** Neighbouring buildings: footprints in metres around the flat (east, north) and their heights. */
  buildings?: { pts: number[][]; h: number }[];
}

export interface HomeSite {
  apartment: ApartmentFile;
  /** The lights service's address (live sensor, lights), or empty when there is none. */
  homeControl: string;
  /** Where the product catalogue is read from. */
  products: string;
}

function readSite(): HomeSite {
  const site = (globalThis as unknown as { homeSite?: HomeSite }).homeSite;
  if (!site || !site.apartment) throw new Error('No apartment: /api/site.js did not load');
  return site;
}

export const SITE_CONFIG: HomeSite = readSite();
export const APARTMENT: ApartmentFile = SITE_CONFIG.apartment;
/**
 * The round rug's pattern photo: a file named onsevig-rug.jpg next to the product catalogue. With no
 * catalogue address, or no such file there, the rug is drawn as a plain disc.
 */
export const RUG_PHOTO_URL: string = (() => {
  if (!SITE_CONFIG.products) return '';
  try {
    return new URL('onsevig-rug.jpg', new URL(SITE_CONFIG.products, window.location.href)).href;
  } catch {
    return '';
  }
})();
/** The lights service's address without a trailing slash, or '' when this planner has none. */
export const HOME_CONTROL = (SITE_CONFIG.homeControl || '').replace(/\/+$/, '');
