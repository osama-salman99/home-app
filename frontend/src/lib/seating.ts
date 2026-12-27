import type { Posture } from './sensor';
import type { PlacedItem } from './types';
import { WOONSPOT_BEDS } from './woonspotBeds';
import { WOONSPOT_SOFAS } from './woonspotSofas';

/**
 * Where someone who sits or lies is drawn. The sensors put them within half a metre or so of where they are, so a
 * figure left there would lie half beside its bed: it goes on the nearest bed or seat of the design on screen instead.
 * Metres, in the flat's own frame; `heading` is a rotation around Y, 0 facing +Z like the furniture's own.
 */
export type Rest = {
  x: number;
  z: number;
  heading: number;
  /** What they are on. */
  item: PlacedItem;
  /** How far that piece is pulled back from where it stands in the design: a chair tucked under a table. */
  pull: { x: number; z: number } | null;
};

const BEDS = new Set<string>(['bed', 'bedding', 'beddingMadeUp', ...WOONSPOT_BEDS.map((b) => b.id)]);
const SOFAS = new Set<string>(['sofa', 'trentinoU', 'solidaOrdered', ...WOONSPOT_SOFAS.map((s) => s.id)]);
const CHAIRS = new Set<string>(['chair', 'diningChair', 'armchair']);
const TABLES = new Set<string>(['diningTable', 'desk']);

/** A sighting this far from a bed or seat can still be someone on it; further off they are drawn where they were seen. */
const NEAR = 0.7;
/** Hips this far in front of a sofa's rear face: its back and cushions, then someone leaning on them. */
const SOFA_HIPS = 0.65;
/** And from the end of a sofa, clear of its arm. */
const SOFA_END = 0.45;
/** Lying, the hips are this far from the head end of a bed, and this far from either end of someone on a sofa. */
const BED_HIPS = 1.05;
const LYING_HALF = 0.95;
/** The nearest to a bed's long edge that someone lies, and how far in from an edge someone sits on it. */
const BED_SIDE = 0.35;
const BED_SEAT = 0.2;

/** A chair is pulled out this far to sit on it, when a table would otherwise be where the body goes. */
const PULL = 0.3;
/** From the hips to just in front of the chest. */
const CHEST = 0.2;

const clamp = (v: number, reach: number) => Math.max(-Math.max(0, reach), Math.min(Math.max(0, reach), v));

/** The bed or seat someone at x, z is on, and where on it. Null when nothing that suits stands near enough. */
export function restOn(items: PlacedItem[], x: number, z: number, posture: Posture): Rest | null {
  if (posture === 'STANDING') return null;
  let best: { d: number; rest: Rest } | null = null;
  for (const item of items) {
    const bed = BEDS.has(item.shape);
    const sofa = SOFAS.has(item.shape);
    if (!bed && !sofa && !(CHAIRS.has(item.shape) && posture === 'SITTING')) continue;
    const turn = (item.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const { lx, lz } = within(item, x, z);
    const w = item.w / 200;
    const d = item.d / 200;
    const off = outside(item, x, z);
    if (off > NEAR || (best && off >= best.d)) continue;
    const at = bed
      ? posture === 'LYING'
        ? { x: clamp(lx, w - BED_SIDE), z: BED_HIPS - d, turn: 0 }
        : bedEdge(lx, lz, w, d)
      : sofa
        ? posture === 'LYING'
          ? { x: clamp(lx, w - LYING_HALF - SOFA_END / 2), z: SOFA_HIPS - d, turn: Math.PI / 2 }
          : { x: clamp(lx, w - SOFA_END), z: SOFA_HIPS - d, turn: 0 }
        : { x: 0, z: 0, turn: 0 };
    best = {
      d: off,
      rest: {
        x: item.x / 100 + at.x * cos + at.z * sin,
        z: item.z / 100 - at.x * sin + at.z * cos,
        heading: turn + at.turn,
        item,
        pull: null,
      },
    };
  }
  return best && CHAIRS.has(best.rest.item.shape) ? pulledOut(best.rest, items) : (best?.rest ?? null);
}

function pulledOut(rest: Rest, items: PlacedItem[]): Rest {
  const ahead = { x: Math.sin(rest.heading), z: Math.cos(rest.heading) };
  const chest = { x: rest.x + ahead.x * CHEST, z: rest.z + ahead.z * CHEST };
  if (!items.some((t) => TABLES.has(t.shape) && outside(t, chest.x, chest.z) === 0)) return rest;
  const pull = { x: -ahead.x * PULL, z: -ahead.z * PULL };
  return { ...rest, x: rest.x + pull.x, z: rest.z + pull.z, pull };
}

/** A spot in a piece's own frame: its back at -Z, its front at +Z. */
function within(item: PlacedItem, x: number, z: number): { lx: number; lz: number } {
  const turn = (item.rotationDeg * Math.PI) / 180;
  const dx = x - item.x / 100;
  const dz = z - item.z / 100;
  return { lx: dx * Math.cos(turn) - dz * Math.sin(turn), lz: dx * Math.sin(turn) + dz * Math.cos(turn) };
}

/** How far a spot is from a piece's footprint; 0 on it. */
function outside(item: PlacedItem, x: number, z: number): number {
  const { lx, lz } = within(item, x, z);
  return Math.hypot(Math.max(0, Math.abs(lx) - item.w / 200), Math.max(0, Math.abs(lz) - item.d / 200));
}

/** Sitting on a bed: on whichever of its open edges is nearest, legs over it. The head end has the headboard. */
function bedEdge(lx: number, lz: number, w: number, d: number): { x: number; z: number; turn: number } {
  if (d - lz < w - Math.abs(lx)) return { x: clamp(lx, w - BED_SIDE), z: d - BED_SEAT, turn: 0 };
  const side = lx < 0 ? -1 : 1;
  return { x: side * (w - BED_SEAT), z: clamp(lz, d - BED_SIDE), turn: (side * Math.PI) / 2 };
}
