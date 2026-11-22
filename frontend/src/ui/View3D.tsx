import { lazy, Suspense, useEffect, useState } from 'react';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import { frameLive, useFirstFrame } from '../lib/firstFrame';

// The 3D view (three.js, the scene, the furniture) is its own download. The page fetches its files from the start
// (the build adds them to index.html as low-priority module preloads, vite.config.ts), but they are only run once
// the opening is over: starting three.js up took the phone's main thread for ~100 ms right when the opening
// was waiting to begin.
const Scene = lazy(() => import('../three/Scene').then((m) => ({ default: m.Scene })));

/**
 * True once the home-screen opening has finished (its cover is gone), or at once when there is none (a browser
 * tab, a link inside the app). Building the 3D view is heavy enough to stall the page for a moment, and doing it
 * during the opening (or the light theme's fade up from dark) made both stutter, so it waits until they are done.
 */
function useOpeningDone(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    // The shared opening says when it is over (osmosis-start.js). A phone can still run its cached
    // older copy for one open, so without the promise it falls back to looking for the cover.
    const ended = (window as unknown as { osmosisStartDone?: Promise<void> }).osmosisStartDone;
    if (ended && typeof ended.then === 'function') {
      let live = true;
      let fired = false;
      const go = () => {
        if (!live || fired) return;
        fired = true;
        performance.mark?.('home:3d-start');
        requestAnimationFrame(() => live && setDone(true));
      };
      ended.then(go, go);
      const cap = window.setTimeout(go, 4500);
      return () => {
        live = false;
        window.clearTimeout(cap);
      };
    }
    // The shared opening's cover: a full-screen layer it puts on <html> and removes when it has lifted.
    const covered = () =>
      Array.from(document.documentElement.children).some(
        (el) => el instanceof HTMLElement && el.style.zIndex === '2147483646',
      );
    const until = performance.now() + 4000;
    let raf = 0;
    const look = () => {
      if (!covered() || performance.now() > until) {
        performance.mark?.('home:3d-start');
        raf = requestAnimationFrame(() => setDone(true));
        return;
      }
      raf = requestAnimationFrame(look);
    };
    // A timer as well: frames stop while the app is in the background.
    const late = window.setTimeout(() => setDone(true), 4500);
    look();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
    };
  }, []);
  return done;
}

/** The room's last picture, over the 3D view until the view has everything in. */
function FirstFrame() {
  const { src, phase } = useFirstFrame();
  useEffect(() => {
    if (phase !== 'shown') return;
    // A touch on the live view means it is in use: the picture would only hide what the finger moves.
    const touch = (e: PointerEvent) => {
      if (e.target instanceof HTMLCanvasElement) frameLive();
    };
    window.addEventListener('pointerdown', touch, true);
    // However long the models take, the live view takes over after a while.
    const cap = window.setTimeout(frameLive, 9000);
    return () => {
      window.removeEventListener('pointerdown', touch, true);
      window.clearTimeout(cap);
    };
  }, [phase]);
  useEffect(() => {
    if (phase !== 'leaving') return;
    const t = window.setTimeout(() => useFirstFrame.setState({ phase: 'gone', src: null }), 400);
    return () => window.clearTimeout(t);
  }, [phase]);
  if (!src || (phase !== 'shown' && phase !== 'leaving')) return null;
  return <img className={`first-frame ${phase === 'leaving' ? 'leaving' : ''}`} src={src} alt="" aria-hidden="true" draggable={false} />;
}

export function View3D({ phone }: { phone?: boolean }) {
  const open = useOpeningDone();
  return (
    <>
      {open && (
        <CanvasErrorBoundary phone={phone}>
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </CanvasErrorBoundary>
      )}
      <FirstFrame />
    </>
  );
}
