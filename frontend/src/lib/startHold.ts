import { useDesignsStore } from '../state/designsStore';

// Opening from the home screen (the fleet's shared osmosis-start.js): the page's parts settle into
// place once the page is ready. The page holds the opening until its design is known and the room's
// first picture is on screen: the last picture of this view kept on this device (lib/firstFrame.ts),
// or none on a first visit. The 3D view itself is built only after the opening (ui/View3D.tsx), so the
// opening no longer waits for WebGL; the script gives up waiting after 1.8 s whatever happens.
let shown: () => void = () => {};
const firstFrame = new Promise<void>((resolve) => {
  shown = resolve;
});

const designReady = new Promise<void>((resolve) => {
  if (useDesignsStore.getState().ready) return resolve();
  const stop = useDesignsStore.subscribe((s) => {
    if (s.ready) {
      stop();
      resolve();
    }
  });
});

const twoFrames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

(window as unknown as { osmosisStartHold?: Promise<unknown> }).osmosisStartHold =
  Promise.all([firstFrame, designReady]).then(twoFrames).then(() => {
    performance.mark?.('home:ready');
  });

/** Called once the room's first picture is on screen, or it is known there is none. */
export function markFirstFrame() {
  shown();
}
