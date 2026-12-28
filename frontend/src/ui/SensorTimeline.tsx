import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDesignsStore } from '../state/designsStore';
import { useSensorStore, type SensorOutline } from '../state/sensorStore';
import { useLayoutStore } from '../state/layoutStore';
import { NO_COVER } from '../lib/planFit';
import { useLinger } from './useLinger';

/**
 * Looking back at what the sensors saw: a strip of the recorded days (darker where nobody was, in Home's colour
 * where someone was, brighter the more people), a handle to drag through it that catches on the moment someone
 * turns up when it passes close by, play to watch a moment unfold in
 * real time, and a way back to live. Shown over the 3D view while the people or the sensor sight are on.
 *
 * The strip only reaches as far back as there is recording, up to the week the lights service keeps, so it grows as
 * the days fill in rather than showing a week of nothing.
 */

const HOUR = 3_600_000;
const SPANS = [
  { label: '1 h', short: '1h', ms: HOUR },
  { label: '24 h', short: '24h', ms: 24 * HOUR },
  { label: '7 days', short: '7d', ms: 7 * 24 * HOUR },
];

/** How tall each kind of minute stands in the strip, as a share of its height. */
const HEIGHT: Record<string, number> = { '0': 0.14, s: 0.45, '1': 0.7, '2': 0.88, '3': 1 };
const RANK: Record<string, number> = { '.': 0, '0': 1, s: 2, '1': 3, '2': 4, '3': 5 };

/** A drag or tap this close (CSS pixels) to where someone turns up lands exactly there. */
const SNAP_PX = 12;
/** Kept free between the timeline and whatever is next to it. */
const GAP_PX = 8;
/** Gaps narrower than this (CSS pixels) don't show in the strip, so they don't start a new stretch either. */
const MERGE_PX = 3;

export function SensorTimeline() {
  const signedIn = useDesignsStore((s) => s.authenticated);
  const on = useSensorStore((s) => s.showPerson || s.showSight);
  const status = useSensorStore((s) => s.status);
  const { shown, leaving } = useLinger((signedIn && on && status !== 'unreachable') || null);
  if (!shown) return null;
  return <Timeline leaving={leaving} />;
}

/**
 * Tells the view which part of it the timeline takes, so the flat is framed beside it and never under it, and how far
 * the other floating parts have to step aside (`--over` in styles.css). Measured, so it holds for every screen's layout.
 */
function useMakesRoom(leaving: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const view = el?.parentElement;
    if (!el || !view || leaving) return;
    const { setViewCover } = useLayoutStore.getState();
    const measure = () => {
      const top = el.offsetTop;
      const end = top + el.offsetHeight;
      const low = top > view.clientHeight - end;
      setViewCover(low ? { top: 0, bottom: view.clientHeight - top + GAP_PX } : { top: end + GAP_PX, bottom: 0 });
      view.style.setProperty('--over', `${el.offsetHeight + GAP_PX}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(view);
    return () => {
      ro.disconnect();
      setViewCover(NO_COVER);
      view.style.removeProperty('--over');
    };
  }, [leaving]);
  return ref;
}

function Timeline({ leaving }: { leaving: boolean }) {
  const root = useMakesRoom(leaving);
  const at = useSensorStore((s) => s.at);
  const playing = useSensorStore((s) => s.playing);
  const speed = useSensorStore((s) => s.speed);
  const outline = useSensorStore((s) => s.outline);
  const { seek, goLive, setPlaying, nextSpeed, loadOutline } = useSensorStore.getState();
  const [now, setNow] = useState(Date.now());

  // The strip keeps up with the clock, and its outline with the recording, once a minute.
  useEffect(() => {
    loadOutline();
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(loadOutline, 60_000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [loadOutline]);

  const first = useMemo(() => firstRecorded(outline), [outline]);
  const recorded = first === null ? 0 : now - first;
  // Offer a span only once the recording outgrows the one before it; the widest offered shows everything.
  const offered = SPANS.filter((s, i) => i === 0 || recorded > SPANS[i - 1].ms);
  // A day by default: "earlier today" is the usual question; it shows the whole recording until there's more.
  const [spanIdx, setSpanIdx] = useState(1);
  const span = offered[Math.min(spanIdx, offered.length - 1)];
  const from = Math.max(now - span.ms, first ?? now - span.ms);
  const to = now;

  const live = at === null;
  const when = live ? null : moment(at, now);

  return (
    <div ref={root} className={`sensor-timeline ${live ? 'is-live' : 'is-past'} ${leaving ? 'leaving' : ''}`} role="group" aria-label="Sensor history">
      <div className="st-row">
        <button
          className="st-play"
          aria-label={playing ? 'Pause' : 'Play from here'}
          disabled={live}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? (
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <rect x="2" y="1.5" width="3" height="9" rx="1" />
              <rect x="7" y="1.5" width="3" height="9" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 1.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1L3.9 1.1a.6.6 0 0 0-.9.5z" />
            </svg>
          )}
        </button>
        <button
          className="st-speed"
          aria-label={`Playback speed: ${speed === 1 ? 'normal' : `${speed} times`}`}
          disabled={live}
          onClick={nextSpeed}
        >
          {speed}×
        </button>
        <span className="st-when">
          {when ? (
            <>
              {when.at}
              <span className="st-ago">{when.ago}</span>
            </>
          ) : (
            clock(now, true)
          )}
        </span>
        {offered.length > 1 && (
          <span className="st-spans" role="group" aria-label="How far back">
            {offered.map((s, i) => (
              <button
                key={s.label}
                className={s === span ? 'on' : ''}
                aria-pressed={s === span}
                aria-label={s.label}
                onClick={() => setSpanIdx(i)}
              >
                <span className="st-long">{s.label}</span>
                <span className="st-short">{s.short}</span>
              </button>
            ))}
          </span>
        )}
        <button className="st-live" onClick={goLive} disabled={live} aria-label={live ? 'Showing live' : 'Back to live'}>
          <span className="st-dot" aria-hidden="true" />
          {live ? (
            'Live'
          ) : (
            <>
              <span className="st-long">Back to live</span>
              <span className="st-short">Live</span>
            </>
          )}
        </button>
      </div>
      <Strip outline={outline} from={from} to={to} at={at} onSeek={seek} />
    </div>
  );
}

function Strip({
  outline,
  from,
  to,
  at,
  onSeek,
}: {
  outline: SensorOutline | null;
  from: number;
  to: number;
  at: number | null;
  onSeek: (t: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const draw = () => paint(c, outline, from, to);
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [outline, from, to]);

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return from + f * (to - from);
  };
  // Where a drag or tap lands: the start of a stretch with someone in it when one is near, so it opens as they arrive.
  const seekTo = (clientX: number) => {
    const t = timeAt(clientX);
    const perPx = (to - from) / Math.max(1, canvas.current!.getBoundingClientRect().width);
    onSeek(snap(outline, t, SNAP_PX * perPx, MERGE_PX * perPx, to));
  };
  const xOf = (t: number) => `${(100 * (t - from)) / Math.max(1, to - from)}%`;
  const handle = at === null ? to : Math.max(from, at);
  const said = at === null ? null : moment(at, to);

  return (
    <div className="st-strip-wrap">
      <canvas
        ref={canvas}
        className="st-strip"
        role="slider"
        tabIndex={0}
        aria-label="When"
        aria-valuemin={from}
        aria-valuemax={to}
        aria-valuenow={handle}
        aria-valuetext={said ? `${said.at}, ${said.ago}` : 'Live'}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekTo(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging.current) seekTo(e.clientX);
          if (e.pointerType === 'mouse') {
            const r = e.currentTarget.getBoundingClientRect();
            setHover({ x: e.clientX - r.left, t: timeAt(e.clientX) });
          }
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 60_000 : 10_000;
          if (e.key === 'ArrowLeft') onSeek(handle - step);
          else if (e.key === 'ArrowRight') onSeek(handle + step);
          else return;
          e.preventDefault();
        }}
      />
      <span className="st-handle" style={{ left: xOf(handle) }} aria-hidden="true" />
      {hover && (
        <span className="st-tip" style={{ left: hover.x }}>
          {clock(hover.t)}<span className="st-tip-what">{describe(levelAt(outline, hover.t))}</span>
        </span>
      )}
      <span className="st-ticks" aria-hidden="true">
        {ticks(from, to).map((t) => (
          <span key={t.at} style={{ left: xOf(t.at) }}>
            {t.label}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Draws the strip: one bar per pixel column, as tall as the busiest minute under it. */
function paint(c: HTMLCanvasElement, outline: SensorOutline | null, from: number, to: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(c.clientWidth * dpr));
  const h = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const g = c.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, w, h);
  if (!outline) return;
  const css = getComputedStyle(c);
  const quiet = css.getPropertyValue('--st-quiet').trim() || 'rgba(255,255,255,0.16)';
  const busy = css.getPropertyValue('--accent').trim() || 'rgba(255,255,255,0.5)';
  const busier = css.getPropertyValue('--accent-strong').trim() || 'rgba(255,255,255,0.8)';
  const per = (to - from) / w;
  for (let x = 0; x < w; x++) {
    const a = from + x * per;
    const b = a + per;
    let best = '.';
    const i0 = Math.max(0, Math.floor((a - outline.from) / outline.step));
    const i1 = Math.min(outline.minutes.length - 1, Math.floor((b - outline.from) / outline.step));
    for (let i = i0; i <= i1; i++) {
      const m = outline.minutes[i];
      if (RANK[m] > RANK[best]) best = m;
    }
    if (best === '.') continue;
    const bar = Math.max(dpr, HEIGHT[best] * h);
    g.fillStyle = best === '0' ? quiet : best === '2' || best === '3' ? busier : busy;
    g.globalAlpha = best === 's' ? 0.6 : 1;
    g.fillRect(x, h - bar, 1, bar);
  }
  g.globalAlpha = 1;
}

/**
 * The start of a stretch with someone in it nearest `t`, if one is within `near` (ms) and no later than `to`;
 * otherwise `t`. A stretch starts after at least `gap` (ms) with nobody, so one visible band has one start.
 */
function snap(o: SensorOutline | null, t: number, near: number, gap: number, to: number): number {
  if (!o) return t;
  const someone = (i: number) => i >= 0 && i < o.minutes.length && RANK[o.minutes[i]] >= RANK.s;
  const quiet = Math.max(1, Math.ceil(gap / o.step));
  let best = t;
  let bestD = near;
  const i0 = Math.max(0, Math.floor((t - near - o.from) / o.step));
  const i1 = Math.min(o.minutes.length - 1, Math.ceil((t + near - o.from) / o.step));
  for (let i = i0; i <= i1; i++) {
    if (!someone(i)) continue;
    let starts = true;
    for (let j = i - quiet; j < i && starts; j++) if (someone(j)) starts = false;
    if (!starts) continue;
    const at = o.from + i * o.step;
    const d = Math.abs(at - t);
    if (d <= bestD && at <= to) {
      best = at;
      bestD = d;
    }
  }
  return best;
}

function firstRecorded(o: SensorOutline | null): number | null {
  if (!o) return null;
  const i = o.minutes.search(/[^.]/);
  return i < 0 ? null : o.from + i * o.step;
}

function levelAt(o: SensorOutline | null, t: number): string {
  if (!o) return '.';
  return o.minutes[Math.floor((t - o.from) / o.step)] ?? '.';
}

function describe(level: string): string {
  switch (level) {
    case '0':
      return 'nobody';
    case 's':
      return 'someone, not placed';
    // A minute's letter is the most any one sensor saw; others may have been in another room.
    case '1':
      return 'someone';
    case '2':
    case '3':
      return `${level} or more people`;
    default:
      return 'not recorded';
  }
}

/** A 24-hour clock: "19:42", or "19:42:10" with seconds. Short enough for the phone's strip either way. */
function clock(t: number, seconds = false): string {
  return new Date(t).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(seconds ? { second: '2-digit' } : {}),
  });
}

/** "19:42:10" today or "Sat 08:15:02", and how long ago, kept apart so a narrow screen can drop the second. */
function moment(t: number, now: number): { at: string; ago: string } {
  const d = new Date(t);
  const today = new Date(now).toDateString() === d.toDateString();
  const day = today ? '' : `${d.toLocaleDateString([], { weekday: 'short' })} `;
  const ago = now - t;
  const rel =
    ago < 60_000
      ? `${Math.round(ago / 1000)} s`
      : ago < HOUR
        ? `${Math.round(ago / 60_000)} min`
        : ago < 24 * HOUR
          ? `${Math.round(ago / HOUR)} h`
          : `${Math.round(ago / (24 * HOUR))} d`;
  return { at: `${day}${clock(t, true)}`, ago: `${rel} ago` };
}

/** A few round times along the strip: quarter hours, six-hourly, or midnights. */
function ticks(from: number, to: number): Array<{ at: number; label: string }> {
  const span = to - from;
  const step = span <= 2 * HOUR ? 15 * 60_000 : span <= 36 * HOUR ? 6 * HOUR : 24 * HOUR;
  const out: Array<{ at: number; label: string }> = [];
  const start = new Date(from);
  if (step >= 24 * HOUR) start.setHours(24, 0, 0, 0);
  else if (step >= HOUR) start.setHours(Math.ceil((start.getHours() + start.getMinutes() / 60) / 6) * 6, 0, 0, 0);
  else start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
  for (let t = start.getTime(); t < to; t += step) {
    if (t <= from) continue;
    out.push({
      at: t,
      label: step >= 24 * HOUR ? new Date(t).toLocaleDateString([], { weekday: 'short' }) : clock(t),
    });
  }
  return out.slice(0, 8);
}
