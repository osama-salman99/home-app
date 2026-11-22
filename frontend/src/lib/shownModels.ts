import type { PlacedItem } from './types';
import { cmToM } from './units';
import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from './dimensions';
import { isPhoneViewport } from './device';
import { useLayoutStore } from '../state/layoutStore';
import { RUG_PHOTO_URL } from './apartment';

// Which pieces get their real model, and fetching those models early. No three.js in here: this runs in the
// first file the page loads, while the 3D view's own code waits until the opening is over (ui/View3D.tsx).

// The real GLB models are the memory hog that used to crash a phone tab while flipping through
// designs, so phones drew the procedural archetype and nothing else. That also meant a piece placed
// from the catalog looked nothing like the product on the very device the flat gets planned on — a
// SKÅLSTA table came out as a generic slab-and-legs.
//
// So the block is a budget rather than a ban: a phone loads the real models while the design is
// small enough for it to be safe, and falls back to the archetype above that. The presets that
// crashed were 20-40 items; a hand-built layout is a dozen. Desktops and tablets are unrestricted.
export const PHONE_MODEL_BUDGET = 18;

// On top of that, on every platform: a piece only gets its real model once it is actually IN the
// flat. Something parked outside its walls — staged there while you decide,
// or shoved aside to try a layout without it — is not part of the plan you are looking at, so it
// stays a coloured box and costs nothing to draw. Bringing it inside loads the model.
//
// The test is the item's origin (the centre of its footprint) against the interior faces, so a piece
// pushed hard against a wall, or deliberately half through one, still counts as in.
export function insideFlat(x: number, z: number): boolean {
  const xm = cmToM(x);
  const zm = cmToM(z);
  return xm >= IN_X0 && xm <= IN_X1 && zm >= IN_Z0 && zm <= IN_Z1;
}

/** The models these pieces will show. */
export function shownModelUrls(items: PlacedItem[]): string[] {
  if (isPhoneViewport() && items.length > PHONE_MODEL_BUDGET) return [];
  return items.filter((it) => it.modelUrl && insideFlat(it.x, it.z)).map((it) => it.modelUrl!);
}

/**
 * The models' Draco decoder, in a folder named after the three.js release it came with (copied there by the
 * build, vite.config.ts), so the phone keeps it for a year and a library update brings a new address.
 */
export const DRACO_PATH = `/draco/r${__THREE_REVISION__}/`;

const fetched = new Set<string>();
function warm(url: string) {
  if (fetched.has(url)) return;
  fetched.add(url);
  // Read to the end, so the whole file lands in the browser's cache, where the 3D view's loader finds it.
  // Low priority: the page's own files and the design come first.
  void fetch(url, { priority: 'low' } as RequestInit)
    .then((r) => r.arrayBuffer())
    .catch(() => fetched.delete(url));
}

/**
 * Fetch the shown models (and the decoder they need) the moment the design is known, and again whenever pieces
 * change. The models' files are kept by the phone for a year, so when the 3D view starts after the opening, its
 * loader reads them from the cache instead of starting the downloads only then.
 */
export function startModelDownloads() {
  const go = (items: PlacedItem[]) => {
    // The ONSEVIG rug has no model but a 350 KB photo, and the whole view waits for it like for a model. Left to the
    // rug itself, it only started once the 3D code had loaded and run, and was the last file in, a second after the
    // models.
    if (RUG_PHOTO_URL && items.some((it) => it.shape === 'onsevigRug' && insideFlat(it.x, it.z))) warm(RUG_PHOTO_URL);
    const urls = shownModelUrls(items);
    if (!urls.length) return;
    warm(DRACO_PATH + 'draco_wasm_wrapper.js');
    warm(DRACO_PATH + 'draco_decoder.wasm');
    urls.forEach(warm);
  };
  go(useLayoutStore.getState().items);
  useLayoutStore.subscribe((s, before) => {
    if (s.items !== before.items) go(s.items);
  });
}
