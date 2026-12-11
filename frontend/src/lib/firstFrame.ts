import { create } from 'zustand';
import { useDesignsStore } from '../state/designsStore';
import { useLayoutStore } from '../state/layoutStore';
import { markFirstFrame } from './startHold';

/**
 * The room's picture from the last visit, shown the moment the app opens while the 3D view is built behind it.
 *
 * Building the 3D view (WebGL, the shaders, the furniture models) is the slow part of opening: the app used to
 * hold its opening until it was done, and every visit began with an empty or half-furnished room. Now each visit
 * keeps one still of the room as a fresh opening draws it (same design, same view, same window size, the camera
 * where the view puts it), and the next opening shows that still at once. When the live view has everything in,
 * the still fades away; with the camera untouched the two are the same picture, so nothing seems to change.
 *
 * Kept in this browser's own storage: one picture, of the planner only, never sent anywhere.
 */
const STORE = 'home-app.first-frame';

export type FramePhase = 'none' | 'shown' | 'leaving' | 'gone';

export const useFirstFrame = create<{ src: string | null; phase: FramePhase }>(() => ({ src: null, phase: 'none' }));

/** What the picture must match: the design, the view, the window's size and whether the private parts are drawn. */
export function frameKey(): string {
  const d = useDesignsStore.getState();
  const l = useLayoutStore.getState();
  // 'n' = north-up: pictures kept before the view turned (2026-12-11) no longer match.
  return ['n', d.currentId, l.viewMode, `${window.innerWidth}x${window.innerHeight}`, d.authenticated ? 1 : 0].join('|');
}

function read(key: string): string | null {
  try {
    const raw = window.localStorage.getItem(STORE);
    const v = raw ? (JSON.parse(raw) as { k?: string; u?: string }) : null;
    return v && v.k === key && typeof v.u === 'string' && v.u.startsWith('data:image/') ? v.u : null;
  } catch {
    return null;
  }
}

export function saveFrame(key: string, url: string) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify({ k: key, u: url }));
  } catch {
    // Storage full or blocked: drop the old picture rather than keep one that no longer matches.
    try {
      window.localStorage.removeItem(STORE);
    } catch {
      /* nothing to do: the next opening simply has no picture */
    }
  }
}

/** The live view now shows everything (or is being touched): let the picture go. */
export function frameLive() {
  // Marks on the page's own timeline, so an opening can be timed from outside (the probe scripts read them).
  performance.mark?.('home:3d-live');
  if (useFirstFrame.getState().phase === 'shown') useFirstFrame.setState({ phase: 'leaving' });
}

let started = false;
/** Once the design is known, put its picture up (decoded first, so it appears whole) and release the opening. */
export function startFirstFrame() {
  if (started) return;
  started = true;
  const go = () => {
    const url = read(frameKey());
    if (!url) return markFirstFrame();
    const img = new Image();
    img.src = url;
    const show = () => {
      performance.mark?.('home:picture');
      useFirstFrame.setState({ src: url, phase: 'shown' });
      markFirstFrame();
    };
    (img.decode ? img.decode() : Promise.resolve()).then(show, () => markFirstFrame());
  };
  if (useDesignsStore.getState().ready) return go();
  const stop = useDesignsStore.subscribe((s) => {
    if (s.ready) {
      stop();
      go();
    }
  });
}
