import { create } from 'zustand';
import {
  EMPTY_ID,
  EMPTY_NAME,
  Unauthorised,
  HttpError,
  createDesign,
  deleteDesign,
  fetchSession,
  fetchPlace,
  type Place,
  startAnswer,
  listDesigns,
  loadDesign,
  renameDesign,
  saveDesign,
  setDefaultDesign,
  type DesignMeta,
  type DesignPayload,
  type StartAnswer,
} from '../api/designsApi';
import { useLayoutStore } from './layoutStore';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'readonly';

/**
 * Which design is open, what else exists, and keeping the open one saved.
 *
 * Two rules shape the whole thing:
 *
 *  1. **Empty is not a row.** It is a fixed entry with a reserved id, so there is nothing on the
 *     server to rename, overwrite or delete, and a first-run (or wiped) database still opens on a
 *     bare apartment. Editing while Empty is open saves nothing anywhere and creates nothing: a new
 *     design only ever comes from the + or duplicate button. Duplicate copies what is on screen, so
 *     work started on Empty can still be kept — but only when the user says so.
 *  2. **Signed out is a supported state, not an error.** The planner is public on purpose, and
 *     so is every saved design: without a session you can still list them, open them and walk around
 *     inside them. What a session buys is the right to *change* things — create, save, rename, delete,
 *     set the default. Signed out the planner opens on Empty and nothing you do is written down.
 */

const AUTOSAVE_MS = 600;

const EMPTY_META: DesignMeta = { id: EMPTY_ID, name: EMPTY_NAME };

interface DesignsState {
  ready: boolean;
  authenticated: boolean;
  /** The flat's address, or null when signed out: it says where someone lives. */
  place: Place | null;
  designs: DesignMeta[];
  defaultId: string;
  currentId: string;
  saveStatus: SaveStatus;
  /** Set when a write is rejected because the session expired mid-session. */
  lostSession: boolean;
  /** With saveStatus 'error': true when the save never reached the server (no connection). */
  offline: boolean;
  /** A one-line message about a design action that did not work (open, create, rename, delete). Clears itself. */
  notice: string | null;
  /** The design being fetched after a pick, so the title can say so before it arrives. */
  openingId: string | null;

  init: () => Promise<void>;
  open: (id: string) => Promise<void>;
  createNew: () => Promise<void>;
  duplicateCurrent: () => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  makeDefault: (id: string) => Promise<void>;
  onLayoutChanged: () => void;
}

/** The layout store's half of a design — the part that is actually the user's work. */
function payload(): DesignPayload {
  const s = useLayoutStore.getState();
  // Snap is deliberately NOT in here: it is a drafting aid belonging to the session, not to the
  // design (see DesignPayload.gridSnap).
  return { items: s.items, sun: s.sun };
}

function hydrate(data: DesignPayload | null) {
  useLayoutStore.getState().hydrate({
    items: data?.items ?? [],
    sun: data?.sun,
  });
}

function nextDesignName(existing: DesignMeta[]) {
  const taken = new Set(existing.map((d) => d.name));
  let n = 1;
  while (taken.has(`Design ${n}`)) n++;
  return `Design ${n}`;
}

/** Suppresses the autosave subscription while we are the ones writing into the layout store. */
let loading = false;
let timer: number | undefined;
/** Edits on screen that have not been sent yet (the debounce is still running, or a send failed). */
let dirty = false;
/**
 * Saves go out one at a time, in order. Two PUTs of the same design in flight at once can land out
 * of order, and then the older layout is the one that stays.
 */
let chain: Promise<boolean> = Promise.resolve(true);

/**
 * Send the open design's unsaved edits now, instead of waiting for the debounce.
 *
 * Switching design, starting a new one or duplicating used to cancel the pending timer, so whatever
 * was done in the last 600 ms before the switch was silently thrown away; closing or hiding the app
 * in that window lost it too. Everything that leaves the current design calls this first.
 * Resolves true once everything on screen is on the server.
 */
export function flushSave(keepalive = false): Promise<boolean> {
  window.clearTimeout(timer);
  timer = undefined;
  if (!dirty) return chain;
  const { currentId: id, authenticated } = useDesignsStore.getState();
  if (id === EMPTY_ID || !authenticated) {
    dirty = false;
    return chain;
  }
  dirty = false;
  const data = payload();
  chain = chain.then(() =>
    saveDesign(id, data, keepalive).then(
      (meta) => {
        useDesignsStore.setState((s) => ({
          // Still 'saving' when more edits came in meanwhile: they are on their way too.
          saveStatus: dirty ? 'saving' : 'saved',
          offline: false,
          designs: s.designs.map((d) => (d.id === meta.id ? { ...d, ...meta } : d)),
        }));
        return true;
      },
      (e) => {
        if (e instanceof Unauthorised) {
          // Nothing can be saved until they sign in again (a page load), and the panel says so.
          // Not marked unsaved, so switching to look at another design still works.
          useDesignsStore.setState({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
        } else {
          if (e instanceof HttpError && e.status === 404) {
            // Deleted on another device: retrying can never work, so say so instead of trying every minute.
            useDesignsStore.setState({ saveStatus: 'error', offline: false });
            say('This design was deleted on another device, so changes here are not saved.');
            return false;
          }
          // Keep the work marked unsaved, so a retry, the next edit or leaving the design sends it again.
          if (useDesignsStore.getState().currentId === id) dirty = true;
          // fetch rejects (a TypeError) only when the request never got an answer.
          useDesignsStore.setState({ saveStatus: 'error', offline: e instanceof TypeError || !navigator.onLine });
          scheduleRetry();
        }
        return false;
      },
    ),
  );
  return chain;
}

let noticeTimer: number | undefined;
/** Show a one-line message for 6 s. */
function say(notice: string) {
  window.clearTimeout(noticeTimer);
  useDesignsStore.setState({ notice });
  noticeTimer = window.setTimeout(() => useDesignsStore.setState({ notice: null }), 6000);
}
/** The words for a design action that failed, by why it failed. */
function failure(e: unknown, what: string) {
  if (e instanceof TypeError || !navigator.onLine) return `No connection: couldn't ${what}.`;
  if (e instanceof HttpError && e.status === 404) return `Couldn't ${what}: it was deleted elsewhere.`;
  return `Couldn't ${what}. Try again in a moment.`;
}
const tooMany = (e: unknown) =>
  e instanceof HttpError && e.status === 409 ? 'There are 100 designs, the most it keeps. Delete one first.' : null;
/** Bumped by every open, so a slow answer for an earlier pick can't replace a later one. */
let openSeq = 0;

/** Away for longer than this, coming back fetches the list and the open design again. */
const AWAY_MS = 30_000;

/**
 * Bring the list and the open design up to date after time away: new names and designs from other
 * devices, and the open design itself when it was changed elsewhere and nothing here is unsaved.
 */
export async function refreshFromServer() {
  if (!useDesignsStore.getState().ready) return;
  await chain; // our own save in flight lands first, so its newer time is the one compared
  let list: Awaited<ReturnType<typeof listDesigns>>;
  try {
    list = await listDesigns();
  } catch {
    return; // still offline or the server is down: keep what is on screen
  }
  const seq = openSeq;
  const { currentId: id, designs: had } = useDesignsStore.getState();
  const before = had.find((d) => d.id === id);
  useDesignsStore.setState({ designs: [EMPTY_META, ...list.designs], defaultId: list.defaultId });
  if (id === EMPTY_ID) return;
  const now = list.designs.find((d) => d.id === id);
  if (!now) {
    useDesignsStore.setState({ designs: [EMPTY_META, ...list.designs, ...(before ? [before] : [])] });
    say('This design was deleted on another device, so changes here are not saved.');
    return;
  }
  if (dirty || !now.updatedAt || now.updatedAt === before?.updatedAt) return;
  try {
    const design = await loadDesign(id);
    if (seq !== openSeq || dirty || useDesignsStore.getState().currentId !== id) return;
    loading = true;
    hydrate(design.data);
    loading = false;
  } catch {
    loading = false;
  }
}

/** True while there are edits on screen that the server does not have. */
export const hasUnsavedEdits = () => dirty;

/**
 * A failed save tries again by itself: at once when the connection comes back or the app is opened
 * again, otherwise after 15 s, 30 s, then every minute. Before this, the work stayed unsaved until
 * the next edit, and nothing on the phone said so.
 */
let retryTimer: number | undefined;
let retryDelay = 15_000;
function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined;
    retryDelay = Math.min(retryDelay * 2, 60_000);
    void flushSave();
  }, retryDelay);
}
/** Try a failed save again now (the retry button, coming back online). */
export function retrySave() {
  window.clearTimeout(retryTimer);
  retryTimer = undefined;
  if (!dirty) return;
  useDesignsStore.setState({ saveStatus: 'saving' });
  void flushSave().then((ok) => {
    if (ok) retryDelay = 15_000;
  });
}

/**
 * The last start answer, kept on the phone by the shared opening script (osmosisSnap, osmosis-start.js), so a
 * reopen draws the owner's design at once instead of a round trip later. Only as the home-screen app, only the
 * owner's answer (it holds their design and address), at most a day old. Signed out, nothing is kept.
 */
interface Snap {
  get(name: string, maxAgeMs?: number): string | null;
  keep(name: string, text: string): void;
  forget(): void;
}
const snap = () => (typeof window === 'undefined' ? undefined : (window as unknown as { osmosisSnap?: Snap }).osmosisSnap);
const SNAP_NAME = 'start';
const ownerAnswer = (a: StartAnswer | null | undefined): a is StartAnswer & { design: NonNullable<StartAnswer['design']> } =>
  !!a && a.authenticated === true && Array.isArray(a.designs) && !!a.design && a.design.id === a.defaultId;

function keptStart(): { text: string; answer: StartAnswer & { design: NonNullable<StartAnswer['design']> } } | null {
  try {
    const text = snap()?.get(SNAP_NAME, 86_400_000);
    if (!text) return null;
    const answer = JSON.parse(text) as StartAnswer;
    return ownerAnswer(answer) ? { text, answer } : null;
  } catch {
    return null;
  }
}

function keepStart(a: StartAnswer) {
  const s = snap();
  if (!s) return;
  if (ownerAnswer(a)) s.keep(SNAP_NAME, JSON.stringify(a));
  else s.forget();
}

/** Resolves once the opening's movement is over, so a fresher answer never swaps the room mid-move. */
function openingOver(): Promise<void> {
  const done = (window as unknown as { osmosisStartDone?: Promise<unknown> }).osmosisStartDone;
  return done && typeof done.then === 'function' ? done.then(() => {}, () => {}) : Promise.resolve();
}

export const useDesignsStore = create<DesignsState>((set, get) => ({
  ready: false,
  authenticated: false,
  place: null,
  designs: [EMPTY_META],
  defaultId: EMPTY_ID,
  currentId: EMPTY_ID,
  saveStatus: 'readonly',
  lostSession: false,
  offline: false,
  notice: null,
  openingId: null,

  init: async () => {
    // The answer kept from last time goes on screen straight away; the fresh one still comes (below).
    const kept = keptStart();
    let keptSeq = 0;
    if (kept) {
      const k = kept.answer;
      set({ authenticated: true, place: k.place ?? null, designs: [EMPTY_META, ...k.designs], defaultId: k.defaultId });
      keptSeq = ++openSeq;
      loading = true;
      hydrate(k.design.data);
      loading = false;
      set({ currentId: k.design.id, openingId: null, saveStatus: 'saved', ready: true });
    }
    // One answer from the server: who this is, the list, and (for the owner) the default design itself.
    let start: Awaited<ReturnType<typeof startAnswer>> | null = null;
    try {
      start = await startAnswer();
    } catch {
      start = null;
    }
    if (kept) {
      // No answer (offline, a server hiccup): the kept design stays; coming back to the app later asks again.
      if (!start) return;
      const fresh = JSON.stringify(start);
      keepStart(start);
      if (fresh === kept.text) return;
      // Something changed elsewhere (or the session ended): show it, but only once the opening has moved.
      await openingOver();
      if (!start.authenticated) {
        set({ authenticated: false, place: null, designs: [EMPTY_META, ...start.designs], defaultId: start.defaultId });
        await get().open(EMPTY_ID);
        return;
      }
      set({ place: start.place ?? null, designs: [EMPTY_META, ...start.designs], defaultId: start.defaultId });
      // Edits made since, or another design picked: what is on screen stays.
      if (dirty || openSeq !== keptSeq || !start.design || start.design.id !== start.defaultId) return;
      if (JSON.stringify(start.design) === JSON.stringify(kept.answer.design)) return;
      ++openSeq;
      loading = true;
      hydrate(start.design.data);
      loading = false;
      set({ currentId: start.design.id, openingId: null, saveStatus: 'saved' });
      return;
    }
    if (start) keepStart(start);
    if (!start) {
      // That one call failed: fall back to asking step by step.
      const authenticated = await fetchSession();
      set({ authenticated });
      if (authenticated) void fetchPlace().then((place) => set({ place }));
      try {
        const { designs, defaultId } = await listDesigns();
        set({ designs: [EMPTY_META, ...designs], defaultId });
        await get().open(authenticated ? defaultId : EMPTY_ID);
      } catch {
        // The list failed (server hiccup, or a wall we didn't expect) — open Empty rather than a blank
        // screen, and leave the list as just Empty.
        loading = true;
        hydrate(null);
        loading = false;
        set({ currentId: EMPTY_ID, saveStatus: 'readonly' });
      }
      set({ ready: true });
      return;
    }
    const { authenticated, designs, defaultId, design } = start;
    set({ authenticated, place: start.place ?? null, designs: [EMPTY_META, ...designs], defaultId });
    if (authenticated && design && design.id === defaultId) {
      // The design came with the answer: draw it straight away, as open() would once it had fetched it.
      ++openSeq;
      loading = true;
      hydrate(design.data);
      loading = false;
      set({ currentId: design.id, openingId: null, saveStatus: 'saved' });
    } else {
      // Signed out we always open Empty: nothing gets saved, so landing on someone's work-in-progress
      // and quietly editing it in the tab would be misleading. The list is right there to pick from.
      await get().open(authenticated ? defaultId : EMPTY_ID);
    }
    set({ ready: true });
  },

  open: async (id) => {
    // Unsaved edits go out first; if they can't, stay put rather than throw the work away.
    const seq = ++openSeq;
    if (!(await flushSave()) && dirty) {
      say("Couldn't save your last change, so this design stays open.");
      return;
    }
    if (seq !== openSeq) return;
    if (id === EMPTY_ID) {
      set({ openingId: null });
      loading = true;
      hydrate(null);
      loading = false;
      set({ currentId: EMPTY_ID, saveStatus: 'readonly' });
      return;
    }
    set({ openingId: id });
    try {
      const design = await loadDesign(id);
      if (seq !== openSeq) return;
      loading = true;
      hydrate(design.data);
      loading = false;
      // Signed out the design is on screen but nothing goes back: 'readonly' is what the top bar and
      // the panel both key off to say so.
      set({ currentId: id, openingId: null, saveStatus: get().authenticated ? 'saved' : 'readonly' });
    } catch (e) {
      loading = false;
      if (seq !== openSeq) return;
      set({ openingId: null });
      // The design on screen is unchanged and still saved, so this is not a save failure: say what failed.
      if (e instanceof Unauthorised) set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
      const name = get().designs.find((d) => d.id === id)?.name ?? 'that design';
      say(failure(e, `open “${name}”`));
    }
  },

  createNew: async () => {
    if (!get().authenticated) return;
    if (!(await flushSave()) && dirty) {
      say("Couldn't save your last change, so no new design was started.");
      return;
    }
    try {
      const meta = await createDesign(nextDesignName(get().designs), { items: [] });
      loading = true;
      hydrate(null);
      loading = false;
      set((s) => ({ designs: [...s.designs, meta], currentId: meta.id, saveStatus: 'saved' }));
    } catch (e) {
      if (e instanceof Unauthorised) set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
      else say(tooMany(e) ?? failure(e, 'start a new design'));
    }
  },

  duplicateCurrent: async () => {
    if (!get().authenticated) return;
    // The copy is made from the screen either way; this keeps the original's own last edits too.
    await flushSave();
    const from = get().designs.find((d) => d.id === get().currentId);
    const name = from && from.id !== EMPTY_ID ? `${from.name} copy` : nextDesignName(get().designs);
    try {
      // The copy is taken from what is on screen, so it includes edits the debounce hasn't flushed.
      const meta = await createDesign(name, payload());
      set((s) => ({ designs: [...s.designs, meta], currentId: meta.id, saveStatus: 'saved' }));
    } catch (e) {
      if (e instanceof Unauthorised) set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
      else say(tooMany(e) ?? failure(e, 'duplicate the design'));
    }
  },

  rename: async (id, name) => {
    if (id === EMPTY_ID || !get().authenticated) return;
    const clean = name.trim();
    if (!clean) return;
    const before = get().designs.find((d) => d.id === id)?.name;
    if (before === undefined || before === clean) return;
    // Optimistic: the row shows the typed name at once, and goes back to the old one if the server refuses.
    const setName = (name: string) => set((s) => ({ designs: s.designs.map((d) => (d.id === id ? { ...d, name } : d)) }));
    setName(clean);
    try {
      await renameDesign(id, clean);
    } catch (e) {
      setName(before);
      if (e instanceof Unauthorised) set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
      else say(failure(e, `rename “${before}”`));
    }
  },

  remove: async (id) => {
    if (id === EMPTY_ID || !get().authenticated) return;
    try {
      await deleteDesign(id);
    } catch (e) {
      if (e instanceof Unauthorised) {
        set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
        return;
      }
      // Gone already (deleted on another device) is what was asked for; anything else keeps the row.
      if (!(e instanceof HttpError && e.status === 404)) {
        const name = get().designs.find((d) => d.id === id)?.name ?? 'the design';
        say(failure(e, `delete “${name}”`));
        return;
      }
    }
    const wasDefault = get().defaultId === id;
    set((s) => ({
      designs: s.designs.filter((d) => d.id !== id),
      defaultId: wasDefault ? EMPTY_ID : s.defaultId,
    }));
    if (get().currentId === id) await get().open(EMPTY_ID);
  },

  makeDefault: async (id) => {
    if (!get().authenticated) return;
    const previous = get().defaultId;
    set({ defaultId: id });
    try {
      await setDefaultDesign(id);
    } catch (e) {
      set({ defaultId: previous });
      if (e instanceof Unauthorised) set({ authenticated: false, lostSession: true, saveStatus: 'readonly' });
      else say(failure(e, 'change which design opens first'));
    }
  },

  onLayoutChanged: () => {
    const { authenticated, currentId } = get();
    if (!authenticated) return; // signed out: the edit lives in the tab, which the panel says plainly
    // Empty is a scratch pad, not a design. Editing it deliberately creates nothing: a new design
    // comes from the + or duplicate button and nowhere else, so nothing appears in the list that the
    // user didn't ask for. Duplicate copies what is on screen, which is the way to keep this work.
    if (currentId === EMPTY_ID) return;

    dirty = true;
    set({ saveStatus: 'saving' });
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flushSave(), AUTOSAVE_MS);
  },
}));

/**
 * Autosave trigger. Watches the two slices of the layout store a design actually contains, so
 * camera moves, selections and display toggles don't write to the server. Snapshots are replaced
 * wholesale rather than mutated, so identity comparison is enough.
 */
useLayoutStore.subscribe((s, prev) => {
  if (loading) return;
  if (s.items === prev.items && s.sun === prev.sun) return;
  useDesignsStore.getState().onLayoutChanged();
});

// Leaving the page (closing the tab, swiping the home-screen app away, switching apps) sends what is
// still waiting for the debounce. keepalive lets the request outlive the page.
if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      void flushSave(true);
      return;
    }
    if (useDesignsStore.getState().saveStatus === 'error') retrySave();
    // iOS keeps a home-screen app's page for hours and sends no page-restored event, so the
    // design on screen can be one another device has changed since; saving over it would undo that.
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) void refreshFromServer();
    hiddenAt = 0;
  });
  window.addEventListener('pagehide', () => void flushSave(true));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void refreshFromServer();
  });
  window.addEventListener('online', () => {
    if (useDesignsStore.getState().saveStatus === 'error') retrySave();
  });
}
