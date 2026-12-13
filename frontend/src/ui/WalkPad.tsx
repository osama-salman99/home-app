import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useLayoutStore } from '../state/layoutStore';
import { walkInput, type WalkDir } from '../three/walkInput';

const ARROWS: Record<WalkDir, { label: string; path: string }> = {
  fwd: { label: 'Forward', path: 'M12 19V5M6 11l6-6 6 6' },
  back: { label: 'Back', path: 'M12 5v14M6 13l6 6 6-6' },
  left: { label: 'Left', path: 'M19 12H5M11 6l-6 6 6 6' },
  right: { label: 'Right', path: 'M5 12h14M13 6l6 6-6 6' },
  up: { label: 'Up', path: 'M12 20V9M7 14l5-5 5 5M5 4h14' },
  down: { label: 'Down', path: 'M12 4v11M7 10l5 5 5-5M5 20h14' },
};

function PadBtn({ dir, on }: { dir: WalkDir; on: boolean }) {
  return (
    <button className={`walkpad-btn ${on ? 'on' : ''}`} aria-label={ARROWS[dir].label} data-dir={dir}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ARROWS[dir].path} />
      </svg>
    </button>
  );
}

/**
 * On-screen movement arrows for the Walk / Free views (touch- and mouse-friendly). Toggled from the top bar.
 *
 * The pad follows each finger on it rather than each arrow listening for its own press: sliding from one arrow to
 * the next changes direction without lifting, the corners beside Forward go diagonally, and another finger can be
 * turning the camera meanwhile.
 */
export function WalkPad() {
  const viewMode = useLayoutStore((s) => s.viewMode);
  const show = useLayoutStore((s) => s.showWalkPad);
  const visible = (viewMode === 'walk' || viewMode === 'free') && show;
  const fingers = useRef(new Map<number, string>());
  const [on, setOn] = useState('');

  const apply = () => {
    const dirs = [...fingers.current.values()].join(' ').split(' ').filter(Boolean) as WalkDir[];
    for (const d of Object.keys(walkInput) as WalkDir[]) walkInput[d] = dirs.includes(d);
    setOn(dirs.join(' '));
  };
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const inPad = !!under && e.currentTarget.contains(under);
    const dir = inPad ? under.closest<HTMLElement>('[data-dir]')?.dataset.dir : '';
    // Between two arrows: keep going the way it was. Off the pad: stop, until the finger is back on it.
    if (dir === undefined || fingers.current.get(e.pointerId) === dir) return;
    fingers.current.set(e.pointerId, dir);
    apply();
  };
  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (fingers.current.delete(e.pointerId)) apply();
  };

  // Put away (another view, the arrows switched off) or the app left mid-press: no release comes, so stop here.
  useEffect(() => {
    const stop = () => {
      fingers.current.clear();
      apply();
    };
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('blur', stop);
      stop();
    };
  }, [visible, viewMode]);

  if (!visible) return null;
  const lit = on.split(' ');
  const btn = (dir: WalkDir) => <PadBtn dir={dir} on={lit.includes(dir)} />;
  return (
    <div
      className="walkpad"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        fingers.current.set(e.pointerId, '');
        follow(e);
      }}
      onPointerMove={(e) => {
        if (fingers.current.has(e.pointerId)) follow(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="walkpad-grid">
        <span data-dir="fwd left" />
        {btn('fwd')}
        <span data-dir="fwd right" />
        {btn('left')}
        {btn('back')}
        {btn('right')}
      </div>
      {viewMode === 'free' && (
        <div className="walkpad-vert">
          {btn('up')}
          {btn('down')}
        </div>
      )}
    </div>
  );
}
