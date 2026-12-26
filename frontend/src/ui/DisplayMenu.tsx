import { useEffect, useRef, useState } from 'react';
import { useDisplayOptions } from './displayOptions';
import { Segments } from './LayersSheet';
import { useLinger } from './useLinger';

/**
 * Everything that changes what you *see* (and the one thing that changes how dragging behaves),
 * behind a single trigger in the top bar.
 *
 * It used to be seven native checkboxes strung across the bar. Three problems, all fixed here:
 * the browser's checkbox is the only control in the app that isn't drawn by us; the labels mixed
 * "show this" with "hide that" so a tick meant the opposite thing on different pills; and seven
 * pills ate ~700px, which squeezed the view switcher and the save readout into two lines. One
 * trigger costs ~90px and the rows can be as wordy as they need to be.
 *
 * Toggling stays one click because the panel does NOT close on select — flipping Room dimensions
 * and Wall thicknesses together is the common move, and that's now two clicks in the same spot
 * instead of two hunts across the bar.
 */
export function DisplayMenu() {
  const [open, setOpen] = useState(false);
  const { shown, leaving } = useLinger(open || null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { groups: overlays, editing } = useDisplayOptions();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onCount =
    overlays.flatMap((g) => g.rows).filter((r) => r.on).length +
    overlays.filter((g) => g.choice && g.choice.value !== g.choice.options[0].value).length;

  return (
    <div className="display-menu" ref={wrapRef}>
      <button
        className={`display-trigger ${open ? 'open' : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        {onCount > 0 && <span className="display-count">{onCount}</span>}
        Display
        <svg className="display-chevron" width="8" height="5" viewBox="0 0 8 5" aria-hidden="true">
          <path d="M0.5 0.5 L4 4 L7.5 0.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>

      {shown && (
        <div className={`display-panel ${leaving ? 'leaving' : ''}`} role="group" aria-label="Display options">
          {overlays.map((g) => (
            <div className="display-group" key={g.group}>
              <div className="display-group-title">{g.group}</div>
              {g.rows.map((r) => (
                <ToggleRow key={r.key} label={r.label} hint={r.hint} on={r.on} set={r.set} />
              ))}
              {g.choice && (
                <div className="display-choice">
                  <Segments choice={g.choice} small />
                  <span className="display-row-hint">{g.choice.options.find((o) => o.value === g.choice!.value)?.hint}</span>
                </div>
              )}
            </div>
          ))}

          {/* Not a visibility toggle, so it sits below a rule rather than pretending to be one. */}
          <div className="display-group">
            <div className="display-group-title">Editing</div>
            <ToggleRow label={editing.label} hint={editing.hint} on={editing.on} set={editing.set} />
          </div>
        </div>
      )}
    </div>
  );
}

function ToggleRow({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button className={`display-row ${on ? 'on' : ''}`} role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="display-tick" aria-hidden="true">
        <svg width="10" height="8" viewBox="0 0 10 8">
          <path d="M1 4 L3.6 6.6 L9 1.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
      <span className="display-row-text">
        <span className="display-row-label">{label}</span>
        {hint && <span className="display-row-hint">{hint}</span>}
      </span>
    </button>
  );
}
