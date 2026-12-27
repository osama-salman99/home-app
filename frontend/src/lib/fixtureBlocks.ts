/**
 * The fitted fixtures as solid blocks: their sizes, shared by the 3D view (three/FixedFixtures.tsx) and the
 * spacing check (lib/clearance.ts), so a piece of furniture is told it clashes with exactly what is drawn.
 * Metres, apartment space. No three.js in here.
 */
import { APARTMENT, type Fixture } from './apartment';

type Of<T extends Fixture['type']> = Extract<Fixture, { type: T }>;

/** Worktop: the underside is the height of the space under it (the dishwasher's), the top 40 mm thick on that. */
export const WORKTOP_UNDERSIDE = 0.92;
export const WORKTOP_THICKNESS = 0.04;
export const WORKTOP_TOP = WORKTOP_UNDERSIDE + WORKTOP_THICKNESS;
/** Wall units and the fridge tower stop here. */
export const KITCHEN_TOP = 2.2;
/** The tall unit (fridge, oven, top cupboard) is this wide. */
export const TALL_UNIT = 0.59;
/** The space for a 600 dishwasher under the worktop. */
export const DISHWASHER_SPACE = 0.6;

/**
 * A freestanding 60 cm dishwasher (the Whirlpool W7F HS41 X: 850 high, 600 wide, 590 deep), stood in its space
 * under the worktop.
 */
export const DISHWASHER = { h: 0.85, w: 0.598, d: 0.59 };

/**
 * The washing machine and, stacked on it with a stacking piece, the dryer. Sizes from the makers' sheets: the
 * Samsung WW90CGC04AAE (850 × 600, body 550 deep, the door 80 more) and DV80DG52B0AEEN (850 × 600, body 600
 * deep, the door 50 more); the stacking piece is 625 × 612 and about 45 high.
 */
export const WASHER = { h: 0.85, w: 0.6, d: 0.55, door: 0.08 };
export const DRYER = { h: 0.85, w: 0.6, d: 0.6, door: 0.05 };
export const STACK_KIT = { h: 0.045, w: 0.625, d: 0.612 };

/**
 * The kitchen run read from its fridge end: fridge 590 | filler 300 | hob 600 | cabinet 460 | sink 450, then the
 * dishwasher's space, then the worktop's end panel down to the floor at the open end, taking what is left.
 */
export function kitchenRunLayout(f: Of<'kitchenRun'>) {
  const zEnd = f.z2;
  const fridgeZ0 = zEnd - TALL_UNIT;
  const hobZ1 = fridgeZ0 - 0.3;
  const hobZ0 = hobZ1 - 0.6;
  const sinkZ1 = hobZ0 - 0.46;
  const sinkZ0 = sinkZ1 - 0.45;
  const dwZ1 = sinkZ0;
  // A run too short for the full space gives the dishwasher what there is, keeping a 20 mm end panel.
  const dwZ0 = Math.max(f.z1 + 0.02, dwZ1 - DISHWASHER_SPACE);
  return { zEnd, fridgeZ0, hobZ0, hobZ1, sinkZ0, sinkZ1, dwZ0, dwZ1, panelZ0: f.z1, panelZ1: dwZ0 };
}

/**
 * The laundry stack, its door facing −X: `x`, `z` is the middle of the washer's body, and the dryer's back lines
 * up with the washer's (both stand against the wall behind them).
 */
export function laundryLayout(f: Of<'washer'>) {
  const back = f.x + WASHER.d / 2;
  const washerX = f.x;
  const dryerX = back - DRYER.d / 2;
  const kitBase = WASHER.h;
  const dryerBase = WASHER.h + STACK_KIT.h;
  const front = Math.min(washerX - WASHER.d / 2 - WASHER.door, f.dryer ? dryerX - DRYER.d / 2 - DRYER.door : Infinity);
  const top = f.dryer ? dryerBase + DRYER.h : WASHER.h;
  const halfW = (f.dryer ? STACK_KIT.w : WASHER.w) / 2;
  return { back, washerX, dryerX, kitBase, dryerBase, front, top, halfW };
}

export interface FixtureBlock {
  name: string;
  x1: number;
  x2: number;
  z1: number;
  z2: number;
  /** Height of its top: anything standing higher (a shelf over a radiator) clears it. */
  top: number;
}

/** The fixtures furniture can bump into, as boxes. */
export function fixtureBlocks(fixtures: Fixture[] = APARTMENT.fixtures): FixtureBlock[] {
  const out: FixtureBlock[] = [];
  for (const f of fixtures) {
    if (f.type === 'radiator') {
      const d = f.depth ?? 0.1;
      out.push({ name: 'Radiator', x1: f.x - d / 2, x2: f.x + d / 2, z1: f.z - f.length / 2, z2: f.z + f.length / 2, top: f.y + f.height / 2 });
    } else if (f.type === 'kitchenRun') {
      out.push({ name: 'Kitchen', x1: f.x1, x2: f.x2, z1: f.z1, z2: f.z2, top: KITCHEN_TOP });
    } else if (f.type === 'washer') {
      const l = laundryLayout(f);
      out.push({ name: f.dryer ? 'Washer and dryer' : 'Washer', x1: l.front, x2: l.back, z1: f.z - l.halfW, z2: f.z + l.halfW, top: l.top });
    }
  }
  return out;
}
