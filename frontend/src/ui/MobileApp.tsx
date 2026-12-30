import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { View3D } from './View3D';
import { useLayoutStore } from '../state/layoutStore';
import { retrySave, useDesignsStore } from '../state/designsStore';
import { SelectionLock } from './SelectionLock';
import { UndoButton } from './UndoButton';
import { PieceChip } from './PieceChip';
import { SensorTimeline } from './SensorTimeline';
import { LayersSheet } from './LayersSheet';
import { DesignsSheet } from './DesignsSheet';
import { useMeasureStore, lengthCm } from '../state/measureStore';
import { useLinger } from './useLinger';

// Phone experience: full-bleed viewer with two cameras — the top-down Plan (the measuring tool) and
// a 3D orbit of the flat. Still deliberately stripped of the desktop editing chrome (library,
// inspector, walk/free modes): on a phone this is something you look at, not something you build in.
export function MobileApp() {
  const viewMode = useLayoutStore((s) => s.viewMode);
  const setViewMode = useLayoutStore((s) => s.setViewMode);
  const select = useLayoutStore((s) => s.select);

  // Open on Plan, and pin anything that isn't one of the phone's two cameras back to it (a saved
  // layout can carry walk/free/window, none of which has touch controls).
  useEffect(() => {
    if (viewMode !== 'plan' && viewMode !== 'orbit') setViewMode('plan');
  }, [viewMode, setViewMode]);

  const is3D = viewMode === 'orbit';

  // Plan and 3D are two screens side by side (Plan on the left), so switching uses the shared screen switch:
  // the old view's picture slides 24px away and fades out, the new one slides in from its own side. Only the
  // pictures move; the bar, the buttons over the view and the version badge get their own still layers
  // (.vt-view in styles.css), named only while it runs so their glass blurs the drawing the rest of the time.
  // That is the iPhone's way. Elsewhere a view transition blanks the page for a frame as it starts, so there the view changes at
  // once and the drawing, which has a layer of its own, slides in from its side, never from invisible.
  // Reduced motion, or a browser without view transitions: the plain cut.
  const switchView = (to: 'plan' | 'orbit', after?: () => void) => {
    const go = () => { setViewMode(to); after?.(); };
    const canvas = document.querySelector<HTMLCanvasElement>('.m-viewport canvas');
    const dir = to === 'orbit' ? 1 : -1, root = document.documentElement;
    if (to === viewMode || !canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }
    if (!CSS.supports('-webkit-touch-callout', 'none')) {
      flushSync(go);
      canvas.animate([{ transform: `translateX(${dir * 16}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }],
        { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
      return;
    }
    if (!('startViewTransition' in document)) { go(); return; }
    root.style.setProperty('--tx-out', `${-dir * 24}px`);
    root.style.setProperty('--tx-in', `${dir * 24}px`);
    root.classList.add('vt-view');
    canvas.style.viewTransitionName = 'tx-page';
    const done = () => { root.classList.remove('vt-view'); canvas.style.viewTransitionName = ''; };
    try {
      // flushSync: the new camera is in place before the browser takes the new picture.
      document.startViewTransition(() => flushSync(go)).finished.finally(done);
    } catch {
      done(); go();
    }
  };
  // Shown once per mount when 3D is first opened — the gesture set isn't guessable on a phone.
  const [hintSeen, setHintSeen] = useState(false);

  // Designs, read-only: the open design's name is the title, and tapping it lists the others in a sheet.
  // Reading designs is public, so it works signed in or not, as soon as the list has loaded.
  const designs = useDesignsStore((s) => s.designs);
  const currentId = useDesignsStore((s) => s.currentId);
  const canPickDesign = useDesignsStore((s) => s.ready);
  const signedIn = useDesignsStore((s) => s.authenticated);
  const place = useDesignsStore((s) => s.place);
  const saveStatus = useDesignsStore((s) => s.saveStatus);
  const offline = useDesignsStore((s) => s.offline);
  const lostSession = useDesignsStore((s) => s.lostSession);
  const notice = useDesignsStore((s) => s.notice);
  const openingId = useDesignsStore((s) => s.openingId);
  const opening = openingId ? designs.find((d) => d.id === openingId) : undefined;
  const currentName = opening?.name ?? designs.find((d) => d.id === currentId)?.name ?? 'Empty';
  // One sheet at a time.
  const [sheet, setSheet] = useState<'none' | 'layers' | 'designs'>('none');
  const closeSheet = useCallback(() => setSheet('none'), []);

  // The tape: while it is out, taps on the floor place its two ends and furniture can't be picked up.
  const measuring = useMeasureStore((s) => s.active);
  const setMeasuring = useMeasureStore((s) => s.setActive);
  const mA = useMeasureStore((s) => s.a);
  const mB = useMeasureStore((s) => s.b);
  // What the chips over the view say, held for the moment each takes to leave.
  const noticeChip = useLinger(notice || null);
  const hintChip = useLinger((is3D && !hintSeen && !notice) || null);
  const tapeChip = useLinger(measuring ? { a: mA, b: mB } : null);
  const toggleMeasure = () => {
    if (!measuring) select(null);
    setSheet('none');
    setMeasuring(!measuring);
  };

  return (
    <div className="mobile-app">
      <header className="m-header">
        {/* The title is the design on screen; tapping it lists the others. Under it, the address, which only
            reaches a signed-in visitor; everyone else reads what the app is. */}
        <button
          className="m-title"
          disabled={!canPickDesign}
          aria-haspopup="dialog"
          aria-expanded={sheet === 'designs'}
          onClick={() => setSheet('designs')}
        >
          <span className="m-title-name">
            <span>{currentName}</span>
            <svg className="m-title-chev" viewBox="0 0 12 8" aria-hidden="true">
              <path d="M1.5 1.75 6 6.25l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {opening ? (
            <span className="m-title-sub m-title-opening" role="status">Opening…</span>
          ) : place ? (
            <span className="m-title-sub">
              <b>{place.unit}</b>
              <span className="m-title-street">{place.street}</span>
              <span>{place.postcode}</span>
            </span>
          ) : (
            <span className="m-title-sub">3D apartment planner</span>
          )}
        </button>
        {/* Home is public, so nothing sends a signed-out visitor to the login: this is the way in. When the
            session ran out mid-edit it says why it is there: nothing more is being saved. */}
        {canPickDesign && !signedIn && (
          <a className="m-signin" href="/sign-in">
            {lostSession ? 'Sign in to save' : 'Sign in'}
          </a>
        )}
        {/* A save that did not land, shown only while it is true; a tap tries again (it also retries by itself). */}
        {signedIn && saveStatus === 'error' && (
          <button className="m-unsaved" onClick={retrySave} aria-label={`${offline ? 'No connection' : 'Not saved'}. Try again`}>
            <span className="m-unsaved-dot" aria-hidden="true" />
            {offline ? 'No connection' : 'Not saved'}
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M14.6 2.8v3.6H11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </header>

      <div className="m-viewport" data-view={viewMode}>
        <View3D phone />

        {/* A design action that did not work (opening one, mostly): one line, gone after a few seconds. */}
        {noticeChip.shown && (
          <div className={`m-notice ${noticeChip.leaving ? 'leaving' : ''}`} role="alert">
            {noticeChip.shown}
          </div>
        )}

        {hintChip.shown && (
          <div className={`m-hint ${hintChip.leaving ? 'leaving' : ''}`} role="status"><span>Drag to turn</span><span>Pinch to zoom</span><span>Two fingers to pan</span></div>
        )}

        <PieceChip />

        {tapeChip.shown && (
          <div className={`m-measure-chip ${tapeChip.leaving ? 'leaving' : ''}`} role="status" aria-live="polite">
            {tapeChip.shown.a && tapeChip.shown.b ? (
              <>
                <b>{lengthCm(tapeChip.shown.a, tapeChip.shown.b)} cm</b>
                <span>Drag an end to adjust</span>
              </>
            ) : tapeChip.shown.a ? (
              'Tap where it ends'
            ) : (
              'Tap where it starts'
            )}
          </div>
        )}

        <UndoButton />
        <SensorTimeline />

        {/* The bottom row, in thumb reach: the lock, the two views, and the Layers sheet. */}
        <div className="m-dock">
          <SelectionLock />
          <div className="m-viewtoggle" role="group" aria-label="View">
            <button
              className={!is3D ? 'active' : ''}
              aria-pressed={!is3D}
              onClick={() => switchView('plan')}
            >
              Plan
            </button>
            <button
              className={is3D ? 'active' : ''}
              aria-pressed={is3D}
              onClick={() => switchView('orbit', () => {
                setHintSeen(false);
                window.setTimeout(() => setHintSeen(true), 3600);
              })}
            >
              3D
            </button>
          </div>
          {/* The tape measure: lit while it is out; a second tap puts it away. */}
          <button
            className={`m-round m-measure ${measuring ? 'on' : ''}`}
            aria-label={measuring ? 'Stop measuring' : 'Measure'}
            aria-pressed={measuring}
            onClick={toggleMeasure}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.2 15.6 15.6 3.2l5.2 5.2L8.4 20.8z" />
              <path d="M7.4 11.4l1.9 1.9M10 8.8l1.3 1.3M12.6 6.2l1.9 1.9M9.4 14l1.3 1.3" />
            </svg>
          </button>
          <button
            className={`m-round m-layers ${sheet === 'layers' ? 'open' : ''}`}
            aria-label="Layers"
            aria-haspopup="dialog"
            aria-expanded={sheet === 'layers'}
            onClick={() => setSheet((v) => (v === 'layers' ? 'none' : 'layers'))}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3.5l8.5 4.6-8.5 4.6-8.5-4.6z" />
              <path d="M3.5 12.2l8.5 4.6 8.5-4.6M3.5 16.3l8.5 4.6 8.5-4.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <LayersSheet open={sheet === 'layers'} onClose={closeSheet} />
      <DesignsSheet open={sheet === 'designs'} onClose={closeSheet} />
    </div>
  );
}
