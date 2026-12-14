import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The phone's bottom sheet: slides up over the lower part of the view, with a grabber, a title and a close
 * button. The view above stays visible and keeps drawing, so a switch flipped in the sheet shows at once.
 * It closes on the close button, a tap anywhere above it, Escape, or a drag down on its top. Reduced motion
 * fades instead of sliding. On a phone on its side it is a panel at the right edge instead, by the thumb, put away
 * with a drag to the right.
 */
export function PhoneSheet({
  open,
  onClose,
  title,
  className = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  // Stays mounted through its closing slide, then goes.
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; by: number; id: number; side: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      setShown(true);
      setClosing(false);
    } else if (shown) {
      setClosing(true);
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const t = window.setTimeout(() => {
        setShown(false);
        setClosing(false);
      }, reduce ? 150 : 220);
      return () => window.clearTimeout(t);
    }
  }, [open, shown]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!shown) return null;

  // Drag the top of the sheet down (the side panel: to the right) to put it away: it follows the finger, and past 80px (or a quick flick)
  // it closes; short of that it springs back.
  const onDown = (e: React.PointerEvent) => {
    const side = window.innerWidth > window.innerHeight;
    drag.current = { from: side ? e.clientX : e.clientY, by: 0, id: e.pointerId, side };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sheetRef.current?.classList.add('dragging');
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.by = Math.max(0, (d.side ? e.clientX : e.clientY) - d.from);
    sheetRef.current?.style.setProperty('--drag', `${d.by}px`);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = sheetRef.current;
    el?.classList.remove('dragging');
    if (d.by > 80) {
      onClose();
    } else {
      el?.style.setProperty('--drag', '0px');
    }
  };

  return (
    <>
      <div className={`p-sheet-catch ${closing ? 'closing' : ''}`} onPointerDown={onClose} aria-hidden="true" />
      <div
        ref={sheetRef}
        className={`p-sheet ${closing ? 'closing' : ''} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="p-sheet-top" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span className="p-sheet-grab" aria-hidden="true" />
          <h2 className="p-sheet-title">{title}</h2>
          <button className="p-sheet-close" aria-label="Close" onPointerDown={(e) => e.stopPropagation()} onClick={onClose}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            </svg>
          </button>
        </div>
        <div className="p-sheet-body">{children}</div>
      </div>
    </>
  );
}
