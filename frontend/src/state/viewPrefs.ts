import { useLayoutStore } from './layoutStore';
import { useSensorStore } from './sensorStore';
import { useSunClock, type LightMode } from './sunClock';
import { useDesignsStore } from './designsStore';
import type { ViewMode } from '../lib/types';

/**
 * What this phone (or browser) last showed: Plan or 3D and every layer switch, kept in this browser's own storage
 * so the app opens the way it was left, also after iOS has thrown the page away in the background. It is a
 * convenience of this one device, nothing is sent anywhere, and a blocked storage just means the defaults.
 * The furniture lock is left out on purpose: the app always opens locked.
 */
const KEY = 'home-app.view';

interface Prefs {
  viewMode?: ViewMode;
  showDimensions?: boolean;
  showWallDims?: boolean;
  showAreas?: boolean;
  showLabels?: boolean;
  showWallLabels?: boolean;
  hideWalls?: boolean;
  showCeiling?: boolean;
  gridSnap?: boolean;
  lightMode?: LightMode;
  /** Before the light had three settings: true meant what is now 'day'. */
  forceDaylight?: boolean;
  showPerson?: boolean;
  showSight?: boolean;
}

const LAYER_KEYS = ['showDimensions', 'showWallDims', 'showAreas', 'showLabels', 'showWallLabels', 'hideWalls', 'showCeiling', 'gridSnap'] as const;

function read(): Prefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? (v as Prefs) : {};
  } catch {
    return {};
  }
}

function write(p: Prefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode or blocked storage: the app still works, it just opens with the defaults */
  }
}

function current(): Prefs {
  const l = useLayoutStore.getState();
  const s = useSensorStore.getState();
  const p: Prefs = { lightMode: useSunClock.getState().lightMode, showPerson: s.showPerson, showSight: s.showSight };
  // Only the two views every screen has; walking and flying start fresh.
  if (l.viewMode === 'plan' || l.viewMode === 'orbit') p.viewMode = l.viewMode;
  for (const k of LAYER_KEYS) p[k] = l[k];
  return p;
}

let started = false;

/** Puts back what was last shown, then keeps it up to date. Call once at start-up. */
export function rememberView() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const saved = read();

  const layout: Record<string, unknown> = {};
  if (saved.viewMode === 'plan' || saved.viewMode === 'orbit') layout.viewMode = saved.viewMode;
  for (const k of LAYER_KEYS) if (typeof saved[k] === 'boolean') layout[k] = saved[k];
  if (Object.keys(layout).length) useLayoutStore.setState(layout);
  const mode = saved.lightMode ?? (saved.forceDaylight ? 'day' : undefined);
  if (mode === 'now' || mode === 'day' || mode === 'night') useSunClock.getState().setLightMode(mode);

  // The live views are offered only to a signed-in visitor, so they come back once the sign-in is known.
  let liveRestored = !(saved.showPerson || saved.showSight);
  const restoreLive = () => {
    if (liveRestored || !useDesignsStore.getState().authenticated) return;
    liveRestored = true;
    if (saved.showPerson) useSensorStore.getState().setShowPerson(true);
    if (saved.showSight) useSensorStore.getState().setShowSight(true);
  };
  restoreLive();
  useDesignsStore.subscribe(restoreLive);

  let last = JSON.stringify(current());
  const save = () => {
    // Signed out the live views are never on; don't let that wipe what a signed-in visit chose.
    const now = current();
    if (!liveRestored) {
      now.showPerson = saved.showPerson;
      now.showSight = saved.showSight;
    }
    const text = JSON.stringify(now);
    if (text === last) return;
    last = text;
    write(now);
  };
  useLayoutStore.subscribe(save);
  useSensorStore.subscribe(save);
  useSunClock.subscribe(save);
}
