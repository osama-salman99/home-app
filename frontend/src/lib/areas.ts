import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from './dimensions';
import { APARTMENT } from './apartment';

/**
 * The areas the lights service's presence rule follows, as the apartment file draws them, in its order. What is
 * copied from the rule is how far beyond an outer wall a reading still counts, and which spots (a doorway between
 * two areas) count as in neither.
 */
export type Area = string;

export const AREAS: Record<Area, { x0: number; x1: number; z0: number; z1: number }> = Object.fromEntries(
  (APARTMENT.areas ?? []).map((a) => [a.name, { x0: a.x0, x1: a.x1, z0: a.z0, z1: a.z1 }]),
);

const GAPS = APARTMENT.areaGaps ?? [];

/** A reading up to this far beyond an outer wall is someone against that wall; further is nobody in the flat. */
const SLACK = 0.5;

/** The area a floor spot is in, or null: a gap between areas, a part of the flat in no area, or outside it. */
export function areaOf(x: number, z: number): Area | null {
  if (x < IN_X0 - SLACK || x > IN_X1 + SLACK || z < IN_Z0 - SLACK || z > IN_Z1 + SLACK) return null;
  x = Math.min(IN_X1, Math.max(IN_X0, x));
  z = Math.min(IN_Z1, Math.max(IN_Z0, z));
  if (GAPS.some((g) => x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1)) return null;
  for (const [name, a] of Object.entries(AREAS)) {
    if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return name;
  }
  return null;
}
