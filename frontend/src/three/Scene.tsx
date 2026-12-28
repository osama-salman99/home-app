import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { brandColour } from '../lib/brand';
import { MeasureLayer } from './MeasureLayer';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  OrbitControls,
  PerspectiveCamera,
  OrthographicCamera,
  Grid,
  ContactShadows,
  Environment,
  Lightformer,
  useProgress,
} from '@react-three/drei';
import * as THREE from 'three';
import { useLayoutStore } from '../state/layoutStore';
import { useDesignsStore } from '../state/designsStore';
import { WIDTH, DEPTH, CEILING_HEIGHT, OUT_X0 } from '../lib/dimensions';
import { ApartmentShell } from './ApartmentShell';
import { LivePerson } from './LivePerson';
import { SensorSight, SIGHT_SKIN } from './SensorSight';
import { useSensorStore } from '../state/sensorStore';
import { OutdoorBackdrop } from './OutdoorBackdrop';
import { SkyAndSun } from './SkyAndSun';
import { FurnitureItem } from './FurnitureItem';
import { WalkControls } from './WalkControls';
import { DimensionLayer, RoomAreaLayer, WallDimensionLayer } from './DimensionLayer';
import { notePointerDown, wasDrag } from './pointerGesture';
import { HEIGHTS, DIM_LEGEND, WALL_LEGEND, DIM_COLOR, ROOM_AREAS, TOTAL_AREA_M2 } from '../lib/dimensionLines';
import { isPhoneViewport } from '../lib/device';
import { useLightLevel } from '../state/sunClock';
import { CeilingLights } from './CeilingLights';
import { BathroomCeilingLight } from './FixedFixtures';
import { prepareSharedTextures } from '../lib/textures';
import { frameKey, frameLive, saveFrame } from '../lib/firstFrame';
import { preloadShownModels } from './FurnitureItem';
import {
  planFrame,
  PLAN_BAR_PHONE_PX,
  PLAN_SIDE_END_PX,
  PLAN_SIDE_START_PX,
  PLATE_ABOVE_PHONE_PX,
  PLATE_SIDE_PHONE_PX,
  PLATE_STRIP_PHONE_PX,
  type ViewCover,
} from '../lib/planFit';
import { BuildTurns, buildPending, Later } from './buildTurns';
import { guardNewRenderer, onViewLost } from '../lib/gpuSafety';

// Watches for WebGL context loss (a phone running low on GPU memory drops the context, which no
// React error boundary can catch). Calling preventDefault lets the browser restore the same
// context instead of killing it for good; r3f re-renders the scene on the restore event.
// Shadows go off before the restore (lib/gpuSafety.ts): on the Tensor G5's chip they are what drops
// the view, and drawing them again after the restore only dropped it again, until Chrome gave up.
function ContextLossGuard({ onLost, onRestored }: { onLost: () => void; onRestored: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (e: Event) => {
      e.preventDefault();
      onViewLost(gl);
      onLost();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, onLost, onRestored]);
  return null;
}

// With nothing moving, the scene is drawn only when something changes, instead of 60 times a
// second: a still 3D view had the phone's graphics chip redrawing the same picture nonstop, which
// heats it up and slows everything else down. r3f already redraws on any React change and the
// camera controls ask for a frame whenever they move; this covers the rest: a touch, a key or a
// resize keeps frames coming for a moment (effects that move the camera by hand, damping that is
// still settling), and one frame a second catches anything that changed without telling anyone.
const AWAKE_MS = 1500;
function RenderOnChange() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let until = performance.now() + 3000;
    let raf = 0;
    const loop = () => {
      invalidate();
      raf = performance.now() < until ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      until = Math.max(until, performance.now() + AWAKE_MS);
      if (!raf) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const events = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend', 'resize'];
    for (const e of events) window.addEventListener(e, wake, { passive: true });
    document.addEventListener('visibilitychange', wake);
    const stores = [useLayoutStore, useDesignsStore, useSensorStore].map((st) => st.subscribe(wake));
    const beat = window.setInterval(() => invalidate(), 1000);
    return () => {
      cancelAnimationFrame(raf);
      for (const e of events) window.removeEventListener(e, wake);
      document.removeEventListener('visibilitychange', wake);
      stores.forEach((off) => off());
      window.clearInterval(beat);
    };
  }, [invalidate]);
  return null;
}

// The room's drawn pictures (oak floor, tiles, walls) are made one per task while the view starts up, instead of
// all at once inside the room's first build, which held the page for the longest single stretch.
prepareSharedTextures();

// The models start downloading the moment a design is on hand (opened, or arriving with the start answer), not
// when the 3D view first draws it.
preloadShownModels(useLayoutStore.getState().items);
useLayoutStore.subscribe((s, before) => {
  if (s.items !== before.items) preloadShownModels(s.items);
});


// Walk mode: lock the *horizontal* field of view to a natural-wide human value and derive the
// vertical fov (what three.js actually takes) from the live aspect ratio, so the horizontal view
// stays constant no matter the window shape. 110° horizontal ≈ immersive human vision without
// fisheye.
const WALK_H_FOV_DEG = 110;
// The camera controls glide to a stop by a fixed share per drawn frame, so on a 120 Hz screen the glide
// ended in half the time and a flick felt cut short. Before the controls take their step each frame,
// this sets that share from the time since the last frame, so the glide lasts as long at any frame rate.
const bases = new WeakMap<object, number>();
function SteadyDamping() {
  const controls = useThree((s) => s.controls) as unknown as { dampingFactor?: number } | null;
  useFrame((_, dt) => {
    if (!controls || typeof controls.dampingFactor !== 'number') return;
    if (!bases.has(controls)) bases.set(controls, controls.dampingFactor);
    const base = bases.get(controls)!;
    controls.dampingFactor = 1 - Math.pow(1 - base, Math.min(Math.max(dt, 1 / 240), 1 / 30) * 60);
  }, -2);
  return null;
}

function walkVerticalFov(aspect: number): number {
  const h = THREE.MathUtils.degToRad(WALK_H_FOV_DEG);
  const v = 2 * Math.atan(Math.tan(h / 2) / aspect);
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(v), 50, 100);
}

// Test-only: expose the live camera + orbit controls on window so the headless harness can drive
// arbitrary cinematic perspectives (close-ups, low/eye-level, any side). No-op in normal use.
const TEST = typeof window !== 'undefined' && window.location.search.includes('test');
function TestCamBridge() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  (window as unknown as { __cam: unknown }).__cam = { camera, controls, gl, scene };
  return null;
}

/**
 * The whole app is oriented north-up, the same way as Home Control's floor plan: the window wall
 * (z ≈ 0) along the TOP of the screen, living room on the left, bedroom on the right, the kitchen and
 * front door at the bottom. Screen up is −Z and screen right is +X. (Until 2026-12-11 every view was
 * turned 180° from this, entrance up; the owner asked for both apps to match.)
 */
const PLAN_UP: [number, number, number] = [0, 0, -1];
/** A phone on its side: the plan stays put on the glass as the phone turns, so its windows are on the screen's left.
    Screen right is +Z and screen up is +X. */
const PLAN_UP_SIDE: [number, number, number] = [1, 0, 0];

/**
 * Top-down plan.
 *
 * The framing itself lives in lib/planFit.ts — the camera and the heights/legend plate both have to
 * agree on it, and it is pure arithmetic worth testing on its own. Here the rig just applies it and
 * keeps the pan honest.
 */
/** How far, in metres, the plan may be dragged past its own edge — enough to clear a dimension label. */
const PAN_SLACK = 0.7;

/** How long the flat takes to move over when the timeline comes or goes. */
const COVER_MS = 260;

/** The part of the view the timeline takes (state/layoutStore.ts), eased, so the flat glides out of its way. */
function useViewCover(): ViewCover {
  const goal = useLayoutStore((s) => s.viewCover);
  const [cover, setCover] = useState(goal);
  const shown = useRef(goal);
  useEffect(() => {
    const from = shown.current;
    if (from.top === goal.top && from.bottom === goal.bottom) return;
    const put = (k: number) => {
      shown.current = k >= 1 ? goal : {
        top: from.top + (goal.top - from.top) * k,
        bottom: from.bottom + (goal.bottom - from.bottom) * k,
      };
      setCover(shown.current);
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      put(1);
      return;
    }
    const began = performance.now();
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / COVER_MS);
      put(1 - (1 - t) ** 3);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [goal]);
  return cover;
}

function PlanRig({ isTransforming }: { isTransforming: boolean }) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const cover = useLayoutStore((s) => s.viewCover);
  const controls = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);
  const showDimensions = useLayoutStore((s) => s.showDimensions);
  const showWallDims = useLayoutStore((s) => s.showWallDims);
  const showAreas = useLayoutStore((s) => s.showAreas);
  const setPlanPlate = useLayoutStore((s) => s.setPlanPlate);
  const cam = useRef<THREE.OrthographicCamera>(null);

  const card = showDimensions || showWallDims || showAreas;
  const phone = isPhoneViewport();
  const side = phone && size.width > size.height;
  const covered = cover.top + cover.bottom > 0;
  // With the timeline open the phone's heights strip stands on top of it.
  const under = cover.bottom + (phone && !side && card && cover.bottom > 0 ? PLATE_ABOVE_PHONE_PX : 0);
  const clearH = Math.max(1, size.height - cover.top - under);
  const frame = side ? planFrame(clearH, size.width, {
    dims: showDimensions,
    plate: false,
    topPx: PLAN_SIDE_START_PX + (card ? PLATE_SIDE_PHONE_PX : 0),
    barPx: PLAN_SIDE_END_PX,
  }) : planFrame(size.width, clearH, {
    dims: showDimensions,
    plate: card && !(phone && covered),
    // The phone's strip is taller than the desktop's and floats 66 px up, clear of the Plan/3D
    // switch — so it needs a bigger reserve, not none at all.
    stripPx: phone ? PLATE_STRIP_PHONE_PX : undefined,
    // The timeline stands above the bar, so clearing the one clears the other.
    barPx: phone && !covered ? PLAN_BAR_PHONE_PX : undefined,
  });
  const { zoom, bounds } = frame;
  // The frame is centred in the clear part of the view; the camera looks at the middle of the whole view, this many
  // pixels further down. Down the screen is +z, and −x on a phone on its side.
  const downPx = (under - cover.top) / 2;
  const focus: [number, number, number] = side
    ? [frame.focus[0] - downPx / zoom, 0, frame.focus[2]]
    : [frame.focus[0], 0, frame.focus[2] + downPx / zoom];

  // The plate reads this to place itself in whichever slack the fit actually left.
  useEffect(() => setPlanPlate(frame.plate), [frame.plate, setPlanPlate]);

  // Only where a new camera starts: after that the effect below moves it, so that a view someone zoomed or dragged
  // themselves survives the timeline coming or going.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const first = useMemo(() => ({ zoom, focus }), [side]);
  const placed = useRef<{ layout: string; zoom: number; x: number; z: number } | null>(null);
  /** On its way to a new frame, so not where someone put it. */
  const gliding = useRef(false);

  // Re-frame when the fit changes (a resize, or a layer being toggled): OrbitControls owns the target
  // once the user has dragged, so without this the view keeps the old, now-wrong centre.
  useEffect(() => {
    const c = controls.current as unknown as
      | (THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3; object: THREE.OrthographicCamera; update: () => void })
      | null;
    if (!c) return;
    const layout = [size.width, size.height, side, showDimensions, card].join();
    const was = placed.current;
    const moved = was && !gliding.current && was.layout === layout && (Math.abs(c.object.zoom - was.zoom) > 1e-3 ||
      Math.hypot(c.target.x - was.x, c.target.z - was.z) > 1e-3);
    invalidate();
    if (moved) {
      clampPan();
      return;
    }
    placed.current = { layout, zoom, x: focus[0], z: focus[2] };
    const put = (toZoom: number, x: number, z: number) => {
      c.target.set(x, 0, z);
      c.object.position.set(x, 30, z);
      c.object.zoom = toZoom;
      c.object.updateProjectionMatrix();
      c.update();
      invalidate();
    };
    // Only the timeline came or went: glide out of its way, unless a finger takes over.
    if (was && was.layout === layout && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const from = { zoom: c.object.zoom, x: c.target.x, z: c.target.z };
      const began = performance.now();
      let raf = 0;
      const step = () => {
        const t = Math.min(1, (performance.now() - began) / COVER_MS);
        const k = 1 - (1 - t) ** 3;
        gliding.current = t < 1;
        put(from.zoom + (zoom - from.zoom) * k, from.x + (focus[0] - from.x) * k, from.z + (focus[2] - from.z) * k);
        if (t < 1) raf = requestAnimationFrame(step);
      };
      const stop = () => {
        cancelAnimationFrame(raf);
        gliding.current = false;
      };
      gliding.current = true;
      raf = requestAnimationFrame(step);
      c.addEventListener('start', stop);
      return () => {
        cancelAnimationFrame(raf);
        c.removeEventListener('start', stop);
      };
    }
    gliding.current = false;
    put(zoom, focus[0], focus[2]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus[0], focus[2], zoom, side]);

  /**
   * Keep the drawing on screen without limiting how far you can travel across it.
   *
   * This used to clamp the target to ±3 m of where the plan frames itself, which is fine zoomed out
   * and wrong zoomed in: 3 m is less than half a flat's depth, so once you were close enough
   * to read a chain you could not drag either end of the flat into the middle of the screen at
   * all — the view just stopped. The limit now follows the content instead. The visible rectangle may
   * roam anywhere over the padded drawing (PAN_SLACK of overhang, so a label sitting just outside a
   * wall can still be pulled clear of the edge), which means every part of the plan is reachable at
   * any zoom, while the centre of the screen never leaves the drawing. On an axis where the drawing
   * already fits, the view stays pinned to its framed position — there is nothing to go and look at.
   *
   * Camera and target move together; moving only the target would swing the view instead of sliding it.
   */
  const clampPan = () => {
    const c = controls.current as unknown as { target: THREE.Vector3; object: THREE.OrthographicCamera } | null;
    if (!c || gliding.current) return;
    const z = c.object.zoom || zoom;
    // Screen right is +x and screen up is −z (see PLAN_UP), so width bounds x and height bounds z; on a phone on
    // its side it is the other way round (PLAN_UP_SIDE).
    const span = (lo: number, hi: number, visible: number, framed: number) => {
      const half = visible / 2 - PAN_SLACK;
      return lo + half > hi - half ? ([framed, framed] as const) : ([lo + half, hi - half] as const);
    };
    const [xLo, xHi] = span(bounds.xLo, bounds.xHi, (side ? clearH : size.width) / z, frame.focus[0]);
    const [zLo, zHi] = span(bounds.zLo, bounds.zHi, (side ? size.width : clearH) / z, frame.focus[2]);
    // What roams over the drawing is the clear part of the view, so either end can be pulled out from under the timeline.
    const downX = side ? -downPx / z : 0;
    const downZ = side ? 0 : downPx / z;
    const x = THREE.MathUtils.clamp(c.target.x, xLo + downX, xHi + downX);
    const zt = THREE.MathUtils.clamp(c.target.z, zLo + downZ, zHi + downZ);
    if (x === c.target.x && zt === c.target.z) return;
    c.object.position.x += x - c.target.x;
    c.object.position.z += zt - c.target.z;
    c.target.set(x, c.target.y, zt);
  };

  return (
    <>
      {/* key: the controls read which way is up once, when they are made. */}
      <OrthographicCamera
        key={side ? 'plan-cam-side' : 'plan-cam'}
        ref={cam}
        makeDefault
        position={[first.focus[0], 30, first.focus[2]]}
        zoom={first.zoom}
        up={side ? PLAN_UP_SIDE : PLAN_UP}
        near={0.1}
        far={100}
      />
      <OrbitControls
        key={side ? 'plan-side' : 'plan'}
        ref={controls}
        makeDefault
        target={first.focus}
        enableRotate={false}
        enabled={!isTransforming}
        // Zooming out past the fit only ever adds dead space — and because the pan clamp pins the view
        // when the drawing fits, it also left you stuck looking at a small plan you could not move. A
        // little slack under the fit is useful (it shows the whole padded drawing at once), a lot is not.
        minZoom={zoom * 0.9}
        maxZoom={Math.max(240, zoom * 6)}
        // Drag the plan to move it. Rotation is off here, so a left drag (and a one-finger drag on
        // a phone) was doing nothing at all — the only way to see past the frame edge when zoomed in
        // was to zoom back out. Right-drag keeps panning, as it always did.
        mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }}
        onChange={clampPan}
      />
    </>
  );
}

const PHONE_FOV = 58;
const PHONE_ELEV_DEG = 45; // looking down into the flat, close to the desktop view's 44°
const FLAT_MIDDLE = new THREE.Vector3(WIDTH / 2, CEILING_HEIGHT / 2, DEPTH / 2);
const FLAT_CORNERS: THREE.Vector3[] = [OUT_X0, WIDTH].flatMap((x) =>
  [0, CEILING_HEIGHT].flatMap((y) => [0, DEPTH].map((z) => new THREE.Vector3(x, y, z))),
);

/**
 * Viewing direction for the phone, turned so the flat's long axis lies along the screen's long axis:
 * nearly end-on in portrait, nearly broadside in landscape.
 *
 * Reusing the desktop's fixed 43° azimuth is the tempting shortcut, but it lays the 10 m axis
 * diagonally across the frame, which is the worst fit for either phone shape — measured against this
 * rule it costs about a third of the flat's on-screen size in portrait and nearly half in landscape.
 */
function phoneDir(aspect: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(45 + 32 * Math.log2(Math.max(0.05, aspect)), 16, 76),
  );
  const el = THREE.MathUtils.degToRad(PHONE_ELEV_DEG);
  // Positive in x and z so the phone looks over the same corner as Plan and the desktop 3D view —
  // the drawing's near (bottom) corner, by the front door.
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}

/**
 * Smallest camera distance along `dir` that still keeps all eight corners of the flat on screen.
 *
 * Fitting the flat's enclosing sphere instead is the obvious shortcut, but the flat is a long thin
 * slab: the sphere is far bigger than the shape, so a sphere fit leaves the flat small and floating
 * in the middle of the screen. Trimming the sphere to compensate then clips the corners, because the
 * guarantee is gone — which is exactly what the first cut of this did. Projecting the real corners
 * and binary-searching the distance is both tight and exact at any aspect, and it runs once per
 * orientation change rather than per frame.
 */
function fitDistance(aspect: number, dir: THREE.Vector3, fov: number, target: THREE.Vector3): number {
  const worstExtent = (d: number) => {
    const b = flatOnScreen(aspect, dir, fov, target, d);
    return Math.max(-b.left, b.right, -b.bottom, b.top);
  };
  // lo starts clear of the flat's own radius so every corner stays in front of the probe camera —
  // a corner behind it projects inverted and would poison the search.
  let lo = 8;
  let hi = 90;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    // Extent shrinks as the camera pulls back. 0.93 leaves a slim, even margin all round.
    if (worstExtent(mid) > 0.93) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Where the flat's outermost corners land on screen, −1 to 1 each way, seen from `d` metres along `dir`. */
function flatOnScreen(aspect: number, dir: THREE.Vector3, fov: number, target: THREE.Vector3, d: number) {
  const probe = new THREE.PerspectiveCamera(fov, aspect, 0.1, 400);
  probe.position.copy(dir).multiplyScalar(d).add(target);
  probe.lookAt(target);
  probe.updateMatrixWorld(true);
  const points = FLAT_CORNERS.map((c) => c.clone().project(probe));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
}

/**
 * The spot to look at and the distance that put the whole flat in the middle of the screen. Aiming at the flat's own
 * middle leaves it low and off to one side, as its near end is drawn larger than its far end.
 */
function frameFlat(aspect: number, dir: THREE.Vector3, fov: number): { target: THREE.Vector3; pos: THREE.Vector3 } {
  const target = FLAT_MIDDLE.clone();
  const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
  const nearer = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  let d = fitDistance(aspect, dir, fov, target);
  for (let i = 0; i < 12; i++) {
    const b = flatOnScreen(aspect, dir, fov, target, d);
    const half = d * Math.tan(THREE.MathUtils.degToRad(fov / 2));
    target.addScaledVector(right, ((b.left + b.right) / 2) * half * aspect);
    target.addScaledVector(nearer, (-(b.bottom + b.top) / 2) * (half / dir.y));
    d = fitDistance(aspect, dir, fov, target);
  }
  return { target, pos: dir.clone().multiplyScalar(d).add(target) };
}

/**
 * A 3D camera that starts with the whole flat in the clear part of the view (all of it, or what the timeline leaves).
 *
 * The lens is set up for the clear part and the picture carried on past it (setViewOffset), so the flat is centred
 * where it can be seen and still runs on under the timeline. It is framed again when `fitKey` changes, or when the
 * timeline comes or goes while nobody has turned the view yet; after that OrbitControls owns the camera.
 */
function useFlatCamera(fov: number, dir: THREE.Vector3, fitKey: number | boolean) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const { top, bottom } = useViewCover();
  const cam = useRef<THREE.PerspectiveCamera>(null);
  const controls = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);
  const w = Math.max(1, size.width);
  const h = Math.max(1, size.height);
  const clearH = Math.max(1, h - top - bottom);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const first = useMemo(() => frameFlat(w / clearH, dir, fov), []);
  const placed = useRef({ fitKey, top, bottom, pos: first.pos });
  useLayoutEffect(() => {
    const c = cam.current;
    if (!c) return;
    c.aspect = w / clearH;
    c.setViewOffset(w, clearH, 0, -top, w, h);
    invalidate();
    const was = placed.current;
    const untouched = c.position.distanceTo(was.pos) < 1e-3;
    if (was.fitKey === fitKey && !(untouched && (was.top !== top || was.bottom !== bottom))) return;
    const { target, pos } = frameFlat(w / clearH, dir, fov);
    placed.current = { fitKey, top, bottom, pos };
    c.position.copy(pos);
    const o = controls.current as unknown as { target: THREE.Vector3; update: () => void } | null;
    o?.target.copy(target);
    o?.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, top, bottom, fitKey]);
  return { cam, controls, first };
}

/**
 * 3D orbit rig for phones. The desktop 3D view is a single fixed pose framed for a landscape window;
 * on a phone both the direction and the distance have to follow the viewport, or the flat ends up
 * clipped down its long axis in portrait and tiny in landscape.
 */
function PhoneOrbitRig({ isTransforming }: { isTransforming: boolean }) {
  const aspect = useThree((s) => (s.size.height ? s.size.width / s.size.height : 0.5));
  // Re-framed on a real orientation/size change only.
  const { cam, controls, first } = useFlatCamera(PHONE_FOV, phoneDir(aspect), Math.round(aspect * 20));

  return (
    <>
      <PerspectiveCamera ref={cam} manual makeDefault position={first.pos} fov={PHONE_FOV} near={0.1} far={400} />
      <OrbitControls
        key="orbit-phone"
        ref={controls}
        makeDefault
        target={first.target}
        enabled={!isTransforming}
        enablePan
        screenSpacePanning
        enableDamping
        dampingFactor={0.12}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        maxPolarAngle={Math.PI / 2.4}
        minDistance={1.5}
        maxDistance={first.pos.distanceTo(first.target) * 2.2}
      />
    </>
  );
}

const ROOM_FOV = 48;
const ROOM_DIR = new THREE.Vector3(6, 8.5, 6.5).normalize();

/**
 * The 3D view on a desktop or tablet. The camera sits high on a steep-ish downward angle over the plan's near
 * corner (x ≈ WIDTH, z ≈ DEPTH, by the front door), so switching between Plan and 3D doesn't turn the flat
 * through 180°. How far back it stands follows the view's shape: from one fixed spot the flat ran off the sides of
 * anything but a wide window.
 */
function OrbitRig({ isTransforming }: { isTransforming: boolean }) {
  // Framed on opening and when a tablet is turned, never on a mere resize: opening the catalog panel must not
  // undo the turn someone gave the view.
  const upright = useThree((s) => s.size.height > 0 && s.size.width < s.size.height);
  const { cam, controls, first } = useFlatCamera(ROOM_FOV, ROOM_DIR, upright);
  return (
    <>
      <PerspectiveCamera ref={cam} manual makeDefault position={first.pos} fov={ROOM_FOV} near={0.1} far={220} />
      <OrbitControls
        key="orbit"
        ref={controls}
        makeDefault
        target={first.target}
        enabled={!isTransforming}
        enablePan
        screenSpacePanning
        maxPolarAngle={Math.PI / 2.4}
        minDistance={1.5}
        maxDistance={40}
      />
    </>
  );
}

function Rig() {
  const viewMode = useLayoutStore((s) => s.viewMode);
  const isTransforming = useLayoutStore((s) => s.isTransforming);
  const size = useThree((s) => s.size);
  const aspect = size.height ? size.width / size.height : 1.6;

  if (viewMode === 'plan') return <PlanRig isTransforming={isTransforming} />;
  if (viewMode === 'orbit' && isPhoneViewport()) return <PhoneOrbitRig isTransforming={isTransforming} />;

  // Walk (eye level, grounded) and Free (6-DOF fly) — WalkControls drives the camera in both.
  if (viewMode === 'walk' || viewMode === 'free') {
    return (
      <>
        {/* Walk = standing in the room, so a wide human field of view — its horizontal fov is
            locked to 110° (see walkVerticalFov) and the vertical follows the window aspect. Free
            keeps the tighter 72° camera-lens framing for flying around. */}
        <PerspectiveCamera
          makeDefault
          position={[WIDTH * 0.68, 1.6, DEPTH * 0.5]}
          fov={viewMode === 'walk' ? walkVerticalFov(aspect) : 72}
          near={0.03}
          far={800}
        />
        {/* key by mode so Walk and Free each re-init to their own spawn instead of Free
            inheriting Walk's last camera pose. */}
        <WalkControls key={viewMode} free={viewMode === 'free'} />
      </>
    );
  }

  // Standing inside the lounge at eye height, looking out — free to look around and move
  // (right-drag / two-finger to pan the eye position, scroll to step forward/back).
  if (viewMode === 'window') {
    return (
      <>
        <PerspectiveCamera makeDefault position={[WIDTH - 1.6, 1.55, 3.0]} fov={62} near={0.03} far={800} />
        <OrbitControls
          key="window"
          makeDefault
          target={[WIDTH - 1.62, 1.15, -4]}
          enabled={!isTransforming}
          enablePan
          screenSpacePanning
          minDistance={0.3}
          maxDistance={16}
          maxPolarAngle={Math.PI * 0.62}
        />
      </>
    );
  }

  // The ceiling is invisible from up here (see ApartmentShell: it is a downward-facing single face) and every side
  // is a solid exterior wall (this is a real enclosed floor plan, not a dollhouse cutaway), so the camera looks in
  // from above.
  return <OrbitRig isTransforming={isTransforming} />;
}

export function Scene() {
  const items = useLayoutStore((s) => s.items);
  const currentId = useDesignsStore((s) => s.currentId);
  const gridSnap = useLayoutStore((s) => s.gridSnap);
  const select = useLayoutStore((s) => s.select);
  const viewMode = useLayoutStore((s) => s.viewMode);
  const showDimensions = useLayoutStore((s) => s.showDimensions);
  const showWallDims = useLayoutStore((s) => s.showWallDims);
  const showAreas = useLayoutStore((s) => s.showAreas);
  const planPlate = useLayoutStore((s) => s.planPlate);
  const [contextLost, setContextLost] = useState(false);
  // Bumped on each restore: the light cards are drawn into the scene's reflections once, and that picture is gone
  // with the lost view on some phones, so they are drawn again rather than trusting it survived.
  const [restores, setRestores] = useState(0);

  // Phones are GPU-memory-tight, so cap the pixel ratio and skip antialiasing there. The heavy
  // outdoor backdrop (a 500 m aerial texture + the extruded buildings) is loaded only when it can
  // actually be seen: looking straight down in Plan it is invisible, so it stays off until the phone
  // switches to a 3D view, where the ground and neighbouring blocks are most of the realism.
  const phone = isPhoneViewport();
  // The aerial photo shows where the flat is, so the server only gives it to a signed-in visitor.
  const signedIn = useDesignsStore((s) => s.authenticated);
  const showPerson = useSensorStore((s) => s.showPerson);
  const showSight = useSensorStore((s) => s.showSight);
  // The sensors are drawn from where the lights service says they hang, so nothing of them shows before that answer.
  const sensorsHeard = useSensorStore((s) => s.home !== null);
  // The haze is the horizon's colour, so it goes down with the sky after sunset.
  const light = useLightLevel().level;
  const fogColour = useMemo(
    () => '#' + new THREE.Color('#0b0f18').lerp(new THREE.Color('#c4d2e0'), Math.min(1, light)).getHexString(),
    [light],
  );
  const wantsBackdrop = signedIn && (!phone || viewMode !== 'plan');

  // Capture phase on window, so the press position is recorded before any r3f handler runs — including
  // for a piece of furniture whose own handler bails out to let the camera take the gesture.
  useEffect(() => {
    window.addEventListener('pointerdown', notePointerDown, true);
    return () => window.removeEventListener('pointerdown', notePointerDown, true);
  }, []);

  return (
    <>
    <Canvas
      // Soft (PCSS) shadows are a real per-pixel cost; phones get plain PCF instead, which reads
      // near-identically at phone size and keeps the 3D view smooth under touch.
      shadows={phone ? true : 'soft'}
      dpr={phone ? [1, 1.5] : [1, 2]}
      // The live people, the sensors' sight and walking all move every frame, so they keep drawing
      // nonstop; so does the test harness, which moves the camera by hand.
      frameloop={TEST || showPerson || showSight || viewMode === 'walk' || viewMode === 'free' ? 'always' : 'demand'}
      gl={{ antialias: !phone, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.25, powerPreference: 'high-performance' }}
      // Size the drawing by the viewport's layout size, not its on-screen box: while the opening's
      // zoom (or any other transform) is under way the box is scaled, and a resize read then left
      // the 3D view drawn 13% too large and cropped until the next resize.
      resize={{ offsetSize: true }}
      onCreated={({ gl }) => guardNewRenderer(gl)}
      className="scene-canvas"
    >
      <BuildTurns />
      <Suspense fallback={null}>
        <FrameKeeper key={`${viewMode}|${currentId}`} />
        {/* Atmospheric haze: negligible on the near room, but fades the distant blocks so the
            skyline has real depth instead of every building rendering equally sharp. Colour
            matches the horizon sky. */}
        <fogExp2 attach="fog" args={[showSight ? '#000000' : fogColour, 0.0055]} />

        {/* Image-based lighting from a couple of sky/ground light cards — self-contained (no
            external HDR), gives the glass and car paint something real to reflect. Dimmed to the Light tab's
            "Darkest" level after dark through its own prop: it re-applies its settings on every render of this component, so
            setting the scene's strength from anywhere else gets reset to full the next time anything here changes. */}
        <Environment key={restores} resolution={128} frames={1} environmentIntensity={light}>
          <Lightformer intensity={1.1} position={[0, 6, -12]} scale={[30, 18, 1]} color="#e8f0f8" />
          <Lightformer intensity={0.5} position={[0, -8, 0]} rotation-x={Math.PI / 2} scale={[40, 40, 1]} color="#9a9385" />
          <Lightformer intensity={0.6} position={[-14, 4, 2]} scale={[10, 12, 1]} color="#dfe6ee" />
        </Environment>

        <Rig />
        <RenderOnChange />
        <SteadyDamping />
        {TEST && <TestCamBridge />}
        <ContextLossGuard onLost={() => setContextLost(true)} onRestored={() => { setContextLost(false); setRestores((n) => n + 1); }} />
        {/* Seen from straight above, the sky shader is a near-white sheet that blinds on a phone.
            Plan view gets a flat mid-tone warm stone instead (#e2dcd1 and #bdb5a8 were still too bright) — in both
            themes (charcoal was tried and rejected: the plan should read as a bright drawing). */}
        {/* The sensors' sight is drawn in glowing green, so it gets a black night around it in every view. */}
        {(viewMode === 'plan' || showSight) && <color attach="background" args={[showSight ? '#000000' : '#aca497']} />}
        <SkyAndSun sky={viewMode !== 'plan' && !showSight} />
        {wantsBackdrop && (
          <Later>
            <OutdoorBackdrop />
          </Later>
        )}
        {/* The room is built a turn after the lights and the sky (three/buildTurns.tsx); every light is here from the
            first frame, as one arriving later rebuilds every material. */}
        <Later>
          <ApartmentShell />
        </Later>
        <CeilingLights />
        <BathroomCeilingLight />
        {showPerson && sensorsHeard && <LivePerson />}
        {showSight && sensorsHeard && <SensorSight />}

        {/* Every mode, not just the overlay ones: standing in the room is exactly when you want to
            know how wide the wall in front of you is. The lines ignore depth, so they read as an
            x-ray of the plan from inside — and the figures carry a behind-the-camera guard, which
            only the immersive modes need. */}
        {showDimensions && <DimensionLayer />}
        {showWallDims && <WallDimensionLayer />}
        {showAreas && <RoomAreaLayer />}
        <MeasureLayer />

        {gridSnap && !showDimensions && (viewMode === 'orbit' || viewMode === 'plan') && (
          <Grid
            position={[WIDTH / 2, 0.006, DEPTH / 2]}
            args={[WIDTH, DEPTH]}
            cellSize={0.1}
            cellThickness={0.4}
            cellColor="#8a8577"
            sectionSize={1}
            sectionThickness={1}
            sectionColor={brandColour()}
            fadeDistance={20}
            fadeStrength={1}
            infiniteGrid={false}
          />
        )}

        {/* far=0.35 keeps this to near-floor furniture height — at far=3 it was also capturing
            the 2.6m walls and baking their footprint into a big diagonal smudge on the floor. */}
        {viewMode === 'orbit' && (
          <ContactShadows position={[WIDTH / 2, 0.005, DEPTH / 2]} opacity={0.35} scale={12} blur={2} far={0.35} />
        )}

        <group name={SIGHT_SKIN}>
          {items.map((item) => (
            <FurnitureItem key={item.id} item={item} />
          ))}
        </group>

        {/* click empty space to deselect — but not when the click is the end of a pan */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[WIDTH / 2, -0.01, DEPTH / 2]}
          onClick={(e) => {
            if (wasDrag(e.nativeEvent)) return;
            // A cmd/ctrl-click that misses everything is an aimed-and-missed add, not "clear the
            // group" — dropping a six-piece selection because the modifier-click landed 3 px off a
            // rug edge is the one mistake that makes multi-select not worth using.
            if (e.nativeEvent.metaKey || e.nativeEvent.ctrlKey) return;
            select(null);
          }}
          visible={false}
        >
          <planeGeometry args={[200, 200]} />
        </mesh>
      </Suspense>
    </Canvas>
    {(showDimensions || showWallDims || showAreas) && (
      /* In Plan the plate goes wherever the fitted drawing left room — see lib/planFit.ts. The other
         views are 3D: nothing is fitted to the frame there, so the plate keeps its corner. */
      /* A phone has its own strip rules keyed off the window width, and they must not be overridden. */
      <div className={`dim-heights ${viewMode === 'plan' && !phone ? `plate-${planPlate}` : ''}`}>
        {(showDimensions || showWallDims) && (
          <>
            <span className="dim-heights-head">Heights</span>
            {HEIGHTS.map((h) => (
              <span key={h.label} className="dim-heights-row">
                <span>{h.label}</span>
                <b>{h.cm}</b>
              </span>
            ))}
            {/* Forty figures in five colours is unreadable without a key, and the colours are the
                only thing distinguishing a door's width from the wall beside it. */}
            <span className="dim-legend">
              <span className="dim-heights-head">Plan figures</span>
              {[...(showDimensions ? DIM_LEGEND : []), ...(showWallDims ? WALL_LEGEND : [])].map((l) => (
                <span key={l.kind} className="dim-legend-row">
                  <i style={{ background: DIM_COLOR[l.kind] }} />
                  {l.label}
                </span>
              ))}
            </span>
          </>
        )}
        {/* The areas earn this space more than the footnote that used to sit here: it repeated what
            the figures already say. Swatches double as the key for the Room areas wash, and go pale
            while that layer is off so the card never implies colour is on the plan when it isn't. */}
        <span className={`dim-areas ${showAreas ? 'on' : ''}`}>
          <span className="dim-heights-head">
            Floor area <em>m²</em>
          </span>
          {ROOM_AREAS.map((r) => (
            <span key={r.name} className="dim-areas-row">
              <i style={{ background: r.color }} />
              <span className="dim-areas-name">{r.name}</span>
              <span className="dim-areas-short">{r.short}</span>
              <b>{r.m2.toFixed(1)}</b>
            </span>
          ))}
          <span className="dim-areas-row dim-areas-total">
            <i />
            <span className="dim-areas-name">Total clear floor</span>
            <b>{TOTAL_AREA_M2.toFixed(1)}</b>
          </span>
        </span>
      </div>
    )}
    {contextLost && (
      <div className="gl-recover">
        <div className="gl-recover-card">
          <p>Recovering the 3D view…</p>
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    )}
    </>
  );
}

/**
 * Keeps the room's picture for the next opening (lib/firstFrame.ts), and lets this opening's picture go.
 *
 * "Settled" is the first moment the view has everything in: no model or picture still loading, and a few frames
 * drawn since. Then the picture from last time fades out, and this view is kept as the next one, taken with the
 * camera exactly where a fresh opening puts it. When the app is put away with the camera still there (edits made,
 * camera untouched), the picture is taken again, so it shows the latest furniture.
 */
const LONGEST_SIDE_PX = 1400;
function FrameKeeper() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const viewMode = useLayoutStore((s) => s.viewMode);
  const drawn = useRef(0);
  useFrame(() => {
    drawn.current++;
  });
  useEffect(() => {
    if (viewMode !== 'plan' && viewMode !== 'orbit') {
      frameLive();
      return;
    }
    let settledAt: number[] | null = null;
    let settled = false;
    // Touched before it settled: the camera may have moved, so this view is not what an opening shows.
    let touched = false;
    const touch = () => {
      touched = true;
    };
    gl.domElement.addEventListener('pointerdown', touch);
    gl.domElement.addEventListener('wheel', touch, { passive: true });
    let quietSince = 0;
    let drawnThen = 0;
    const pose = () => [...camera.matrixWorld.elements, (camera as THREE.OrthographicCamera).zoom ?? 1];
    const samePose = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);
    const take = () => {
      try {
        gl.render(scene, camera); // the drawing buffer is only readable right after a draw
        const c = gl.domElement;
        const k = Math.min(1, LONGEST_SIDE_PX / Math.max(c.width, c.height));
        let url: string;
        if (k < 1) {
          const small = document.createElement('canvas');
          small.width = Math.round(c.width * k);
          small.height = Math.round(c.height * k);
          small.getContext('2d')!.drawImage(c, 0, 0, small.width, small.height);
          url = small.toDataURL('image/jpeg', 0.82);
        } else {
          url = c.toDataURL('image/jpeg', 0.82);
        }
        if (url.startsWith('data:image/jpeg')) saveFrame(frameKey(), url);
      } catch {
        /* a lost context or a blocked read: no picture this time */
      }
    };
    const start = performance.now();
    const timer = window.setInterval(() => {
      if (settled) return;
      const now = performance.now();
      // Still loading, or parts still waiting for their turn (three/buildTurns.tsx).
      if (useProgress.getState().active || buildPending()) {
        quietSince = 0;
        invalidate();
        return;
      }
      if (!quietSince) {
        quietSince = now;
        drawnThen = drawn.current;
        invalidate();
        return;
      }
      if (now - quietSince < 400 || drawn.current - drawnThen < 2) {
        invalidate();
        if (now - start < 20000) return;
      }
      settled = true;
      frameLive();
      if (touched || useProgress.getState().active || buildPending()) return;
      settledAt = pose();
      // A moment later, so the fade starts first and the picture is not taken in the same frame.
      window.setTimeout(() => {
        if (settledAt && samePose(settledAt, pose())) take();
      }, 120);
    }, 100);
    const away = () => {
      if (document.visibilityState === 'hidden' && settledAt && samePose(settledAt, pose())) take();
    };
    document.addEventListener('visibilitychange', away);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', away);
      gl.domElement.removeEventListener('pointerdown', touch);
      gl.domElement.removeEventListener('wheel', touch);
    };
  }, [gl, scene, camera, invalidate, viewMode]);
  return null;
}
