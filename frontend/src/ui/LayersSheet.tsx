import type { ReactNode } from 'react';
import { PhoneSheet } from './PhoneSheet';
import { useDisplayOptions, liveHint, type DisplayChoice, type DisplayIcon, type DisplayRow } from './displayOptions';

/** One stroke family for the tiles: 24-unit box, 1.7 strokes, round ends. */
const ICONS: Record<DisplayIcon, ReactNode> = {
  person: (
    <>
      <circle cx="12" cy="7.5" r="3.2" />
      <path d="M5.5 20c.6-3.9 3.2-6 6.5-6s5.9 2.1 6.5 6" />
    </>
  ),
  sight: (
    <>
      <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
      <path d="M8.2 15.2a5.4 5.4 0 0 1 7.6 0M5.2 12.2a9.6 9.6 0 0 1 13.6 0M2.6 9.2a13.4 13.4 0 0 1 18.8 0" />
    </>
  ),
  dims: <path d="M4 12h16M4 8v8M20 8v8M7 10l-3 2 3 2M17 10l3 2-3 2" />,
  wallDims: (
    <>
      <rect x="9" y="4" width="6" height="16" rx="1" />
      <path d="M2.5 12H7M17 12h4.5M5 10l2 2-2 2M19 10l-2 2 2 2" />
    </>
  ),
  areas: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12l8-8M4 18l14-14M10 20l10-10M16 20l4-4" />
    </>
  ),
  names: (
    <>
      <path d="M3.5 12.6V5.5a2 2 0 0 1 2-2h7.1l8 8-9.1 9.1z" />
      <circle cx="8.3" cy="8.3" r="1.5" />
    </>
  ),
  wallLabels: <path d="M4 3.5v17M8.5 8h11M8.5 12h8M8.5 16h10" />,
  walls: <path d="M10 20H4V4h16v16h-6M4 11h7" />,
  ceiling: (
    <>
      <path d="M3 4.5h18M12 4.5v5" />
      <path d="M8 13.5a4 4 0 0 1 8 0z" />
      <path d="M10.5 17.2l-1 2M13.5 17.2l1 2" />
    </>
  ),
  daylight: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
    </>
  ),
  now: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  night: <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1z" />,
  snap: <path d="M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />,
  pad: <path d="M12 4l3 3H9zM12 20l3-3H9zM4 12l3-3v6zM20 12l-3-3v6z" />,
};

export function TileIcon({ name }: { name: DisplayIcon }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

/** Settings that exclude each other (the light: now, day or night) as one bar of segments, the chosen one lit. */
export function Segments({ choice, small }: { choice: DisplayChoice; small?: boolean }) {
  return (
    <div className={small ? 'seg seg-small' : 'seg'} role="radiogroup" aria-label={choice.label}>
      {choice.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={choice.value === o.value}
          className={choice.value === o.value ? 'seg-opt on' : 'seg-opt'}
          title={o.hint}
          onClick={() => choice.set(o.value)}
        >
          <TileIcon name={o.icon} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function Tile({ row, warn }: { row: DisplayRow; warn?: boolean }) {
  return (
    <button
      className={`l-tile ${row.on ? 'on' : ''}`}
      role="switch"
      aria-checked={row.on}
      aria-label={row.label}
      title={row.hint}
      onClick={() => row.set(!row.on)}
    >
      <span className="l-tile-icon">
        <TileIcon name={row.icon} />
      </span>
      <span className="l-tile-label">{row.short}</span>
      {warn && <span className="l-tile-warn" aria-hidden="true" />}
    </button>
  );
}

/**
 * The phone's Layers: every switch that changes what the view shows, as one grid of tiles in a sheet from the
 * bottom (thumb reach), all on screen at once. Each tile is a picture and a two-word name, lit in Home's colour
 * while it is on. The view stays visible above the sheet, so a flip shows at once.
 */
export function LayersSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { groups, editing, sensorStatus, sensorsOff } = useDisplayOptions();
  const rows = [...groups.flatMap((g) => g.rows), editing];
  const choices = groups.flatMap((g) => (g.choice ? [g.choice] : []));
  const live = groups.find((g) => g.group === 'Live');
  // A problem appears only while it applies: a live tile is on, but the lights service can't be reached or a sensor is off.
  const liveOn = !!live && live.rows.some((r) => r.on);
  const liveDown = liveOn && sensorStatus === 'unreachable';
  const problem = liveDown ? liveHint(sensorStatus, null) : liveOn ? sensorsOff : null;

  return (
    <PhoneSheet open={open} onClose={onClose} title="Layers" className="l-sheet">
      {problem && (
        <p className="l-note" role="status">
          <span className="l-note-dot" aria-hidden="true" />
          {problem}
        </p>
      )}
      {choices.map((c) => (
        <Segments key={c.key} choice={c} />
      ))}
      <div className="l-grid">
        {rows.map((r) => (
          <Tile key={r.key} row={r} warn={liveDown && (r.key === 'person' || r.key === 'sight') && r.on} />
        ))}
      </div>
    </PhoneSheet>
  );
}
