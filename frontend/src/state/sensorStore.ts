import { create } from 'zustand';
import { HOME_CONTROL } from '../lib/apartment';
import { nextMoment, nothingSeen, sensorsOff, type HomeMoment, type SentMoment } from '../lib/sensor';

/**
 * The home's sensors together, read from the lights service (HOME_CONTROL) with the visitor's login cookie, which every
 * site under the same domain shares. The stream is open only while something on screen uses it, and someone who isn't
 * signed in gets nothing: the service answers them with its login wall, which the browser refuses to hand to this
 * page. A planner without the service never opens it.
 */
const BASE = `${HOME_CONTROL}/api/planner/sensors`;
const LIVE_URL = `${BASE}/live`;

export type SensorStatus = 'off' | 'connecting' | 'live' | 'unreachable';

/**
 * The recorded week, one letter a minute: `.` nothing recorded, `0` nobody, `s` someone still, `1`-`3` people. Each is
 * the most any one sensor saw, so people in different rooms can be more than it says.
 */
export type SensorOutline = { from: number; step: number; minutes: string };

/** How much is fetched at once while playing, and when the next stretch is asked for. */
const CHUNK_S = 30;
const FRAME_MS = 200;
/** Playback speeds, stepped through by the speed button. */
const SPEEDS = [1, 2, 4, 8];

type SensorState = {
  showPerson: boolean;
  /** The flat as the sensors' echoes see it: everything in green lines over a fabric the echoes bend. */
  showSight: boolean;
  status: SensorStatus;
  /** What the views show: what the sensors see now, or saw at {@link at}. Null until they are first heard. */
  home: HomeMoment | null;
  /** The moment being played back (ms since 1970), or null while showing live. */
  at: number | null;
  /** Which sensors don't answer now, in words; null while all do. */
  off: string | null;
  playing: boolean;
  /** How many times faster than real time playback runs. */
  speed: number;
  /** Goes up whenever the shown time jumps, so a trail doesn't draw a line across the jump. */
  jumps: number;
  outline: SensorOutline | null;
  setShowPerson: (v: boolean) => void;
  setShowSight: (v: boolean) => void;
  seek: (at: number) => void;
  goLive: () => void;
  setPlaying: (v: boolean) => void;
  /** 1× → 2× → 4× → 8× → 1×; mid-play it carries on from where it is at the new speed. */
  nextSpeed: () => void;
  loadOutline: () => void;
};

type Set = (s: Partial<SensorState>) => void;
type Get = () => SensorState;

let source: EventSource | null = null;
/** The latest live moment, kept while looking back, so going back to live shows it at once. */
let latest: HomeMoment | null = null;

function connect(set: Set, get: Get) {
  if (source || !HOME_CONTROL) return;
  set({ status: 'connecting' });
  const es = new EventSource(LIVE_URL, { withCredentials: true });
  source = es;
  es.addEventListener('home', (e) => {
    try {
      latest = nextMoment(JSON.parse((e as MessageEvent).data) as SentMoment, latest, latest);
      const off = sensorsOff(latest);
      // Kept flowing while looking back, so going back to live is instant; it just isn't shown.
      set(get().at === null ? { home: latest, off, status: 'live' } : { off, status: 'live' });
    } catch {
      /* a garbled moment: the next one comes within a fifth of a second */
    }
  });
  // A dropped connection is retried by the browser on its own; a refused one (signed out, or the login wall's
  // redirect) closes the stream for good, and only then is it worth saying so.
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED) set({ status: 'unreachable' });
    else set({ status: 'connecting' });
  };
}

function disconnect(set: Set) {
  source?.close();
  source = null;
  latest = null;
  stopPlayback();
  set({ status: 'off', home: null, off: null, at: null, playing: false });
}

/* ---------- playing the recorded week back ---------- */

async function fetchFrames(at: number, seconds: number): Promise<SentMoment[]> {
  const r = await fetch(`${BASE}/frames?at=${Math.round(at)}&seconds=${seconds}`, { credentials: 'include' });
  if (!r.ok) throw new Error(`frames ${r.status}`);
  return r.json();
}

/** Asked-for moments while dragging: one request at a time, and only the latest is worth asking for next. */
let wanted: number | null = null;
let asking = false;

async function showMoment(set: Set, get: Get) {
  if (asking) return;
  asking = true;
  try {
    while (wanted !== null) {
      const t = wanted;
      wanted = null;
      try {
        const [f] = await fetchFrames(t, 0);
        const { at, playing, home } = get();
        // Each moment picked by hand stands alone: who is who carries over only while time runs on.
        if (at !== null && !playing) set({ home: f ? nextMoment(f, null, home) : home && nothingSeen(home, t) });
      } catch {
        /* the next drag asks again */
      }
    }
  } finally {
    asking = false;
  }
}

let timer: number | null = null;
let buffer: SentMoment[] = [];
let fetching = false;
// Where playback started, and when: the moment due now is from + time since began × speed.
let from = 0;
let began = 0;

function stopPlayback() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  buffer = [];
}

/** Plays forward in real time from the current moment, fetching the next half-minute before the last runs out. */
function startPlayback(set: Set, get: Get) {
  stopPlayback();
  const at = get().at;
  if (at === null) return;
  from = at;
  const more = async (t: number) => {
    if (fetching) return;
    fetching = true;
    try {
      const frames = await fetchFrames(t, CHUNK_S);
      if (get().playing) buffer.push(...frames.filter((f) => !buffer.length || f.at > buffer[buffer.length - 1].at));
    } catch {
      set({ playing: false });
      stopPlayback();
    } finally {
      fetching = false;
    }
  };
  void more(from);
  // Paced by the clock, not by counting ticks: a busy phone that runs the timer late skips frames, never slows down.
  began = performance.now();
  timer = window.setInterval(() => {
    const s = get();
    if (!s.playing || s.at === null) return;
    const due = from + (performance.now() - began) * s.speed;
    // Caught up with now: carry on live rather than stall a step behind it.
    if (due >= Date.now() - 1000) {
      get().goLive();
      return;
    }
    let f: SentMoment | undefined;
    while (buffer.length && buffer[0].at <= due) f = buffer.shift();
    if (!f) return; // still loading
    set({ at: f.at, home: nextMoment(f, s.home, s.home) });
    const last = buffer[buffer.length - 1];
    // The same few seconds' warning at any speed, so a fast playback never runs out of fetched frames.
    if (!last || last.at - f.at < ((CHUNK_S * 1000) / 3) * s.speed) void more((last?.at ?? f.at) + FRAME_MS);
  }, FRAME_MS);
}

export const useSensorStore = create<SensorState>((set, get) => {
  // One stream for both views: open while either is on, closed once neither is.
  const follow = () => {
    if (get().showPerson || get().showSight) connect(set, get);
    else disconnect(set);
  };
  return {
    showPerson: false,
    showSight: false,
    status: 'off',
    home: null,
    off: null,
    at: null,
    playing: false,
    speed: 1,
    jumps: 0,
    outline: null,
    setShowPerson: (v) => {
      set({ showPerson: v });
      follow();
    },
    setShowSight: (v) => {
      set({ showSight: v });
      follow();
    },
    seek: (at) => {
      const t = Math.min(Math.round(at), Date.now());
      set({ at: t, jumps: get().jumps + 1 });
      if (get().playing) startPlayback(set, get);
      else {
        wanted = t;
        void showMoment(set, get);
      }
    },
    goLive: () => {
      stopPlayback();
      wanted = null;
      set({ at: null, playing: false, home: latest, jumps: get().jumps + 1 });
    },
    setPlaying: (v) => {
      if (v && get().at === null) return;
      set({ playing: v });
      if (v) startPlayback(set, get);
      else stopPlayback();
    },
    nextSpeed: () => {
      const speed = get().speed;
      if (get().playing) {
        from += (performance.now() - began) * speed;
        began = performance.now();
      }
      set({ speed: SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] });
    },
    loadOutline: () => {
      fetch(`${BASE}/history`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((outline: SensorOutline | null) => outline && set({ outline }))
        .catch(() => {
          /* signed out or unreachable: the strip stays as it was */
        });
    },
  };
});
