import { useDesignsStore } from '../state/designsStore';

// Opening from the home screen (the fleet's shared osmosis-start.js): the page's parts settle into
// place once the page is ready. The 3D room is drawn by WebGL, which the script cannot see, so it
// would spring in an empty viewport and the room would pop in a moment later. The page holds the
// opening until the room has been drawn with its design (the script gives up waiting after 1.8 s).
let drawn: () => void = () => {};
const sceneDrawn = new Promise<void>((resolve) => {
  drawn = resolve;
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
  Promise.all([sceneDrawn, designReady]).then(twoFrames);

/** Called once the scene's contents have mounted. */
export function markSceneDrawn() {
  drawn();
}
