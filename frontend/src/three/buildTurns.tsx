import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Building the 3D view a few parts at a time instead of all in one go.
 *
 * Built in one go, the room, its fixtures and every piece of furniture were made in a single step and then drawn
 * for the first time in one frame, which compiled every material's shader and sent every picture to the graphics
 * chip at once. With the phone's processor slowed to a quarter that held the page for ~2-3 s at a time, several
 * times over, right after the opening, so the first taps and scrolls went nowhere.
 *
 * Now the heavy parts wait their turn. A turn adds a few parts, hidden; their shaders are handed to the graphics
 * chip to compile in the background and their pictures are sent to it; only a frame or more later are they shown,
 * when drawing them no longer has to wait for any of that. Between turns the page gets a moment for a tap. The
 * room's picture from the last visit covers the view until every part is in (lib/firstFrame.ts), so nothing is
 * seen building up.
 *
 * Lights never wait for a turn: adding a light rebuilds every material in the scene, so they are all there from
 * the first frame (the bathroom's ceiling light lives outside its fixtures for that reason).
 *
 * Parts that ask after the first build (a piece added later, the street outside on switching to 3D) appear at
 * once, as before. A model that arrives (`always`) waits its turn at any time, showing its stand-in meanwhile:
 * each brings new materials and pictures, and several arriving together held the page the same way.
 */

/**
 * How much one turn adds: a big fixed part (the room, its fixtures, the street) is a whole turn, a model half of one,
 * a piece of furniture a sixth. Fewer, bigger turns finish sooner (each waits for the graphics chip once); smaller
 * ones hold the page for less at a time.
 */
export const TURN = 6;
export const MODEL_SHARE = 3;

/**
 * Turns cost a frame or two each, which is nothing on a phone's graphics chip. Where drawing a frame is slow (no
 * graphics chip, or a weak one), many turns would leave the view incomplete for much longer than one big build did:
 * once a frame has taken longer than SLOW_FRAME_MS, or the turns have run for HURRY_AFTER_MS, everything still
 * waiting is put in at once, as it used to be.
 */
const HURRY_AFTER_MS = 1500;
const SLOW_FRAME_MS = 150;
let slowChip = false;

let nextId = 0;
const waiting: { id: number; weight: number }[] = [];
const groups = new Map<number, THREE.Object3D>();
let firstBuildOver = false;
let running = false;
let wake: () => void = () => {};

/** Parts up to `ready` are mounted (hidden, being prepared); parts up to `shown` are drawn. */
const useTurns = create<{ ready: number; shown: number }>(() => ({ ready: -1, shown: -1 }));

function take(weight: number): number {
  const id = nextId++;
  waiting.push({ id, weight });
  // After this render, so the pump's own state change never lands inside another component's render.
  queueMicrotask(() => wake());
  return id;
}

/**
 * Its children once their turn has come; `fallback` (if any) until then. `weight` is the part's share of a turn,
 * `always` keeps it waiting for a turn after the first build too.
 */
export function Later({
  weight = TURN,
  always = false,
  fallback = null,
  children,
}: {
  weight?: number;
  always?: boolean;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const [id] = useState(() => (firstBuildOver && !always ? -1 : take(weight)));
  const ready = useTurns((s) => s.ready >= id);
  const shown = useTurns((s) => s.shown >= id);
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (!ready || shown || !ref.current) return;
    groups.set(id, ref.current);
    return () => {
      groups.delete(id);
    };
  }, [id, ready, shown]);
  if (!ready) return <>{fallback}</>;
  return (
    <>
      {!shown && fallback}
      <group ref={ref} visible={shown}>
        {children}
      </group>
    </>
  );
}

/** Parts still waiting for their turn or being prepared: the view is not complete yet. */
export function buildPending(): boolean {
  return running || waiting.length > 0;
}

/** Every picture the meshes under `root` use. */
function texturesUnder(root: THREE.Object3D): THREE.Texture[] {
  const found = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !(v as THREE.CubeTexture).isCubeTexture) found.add(v);
    }
  });
  return [...found];
}

/** Gives out the turns. Goes inside the Canvas, outside any Suspense, so it runs whatever else is loading. */
export function BuildTurns() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const drawn = useRef(0);
  useFrame(() => {
    drawn.current++;
  });
  useLayoutEffect(() => {
    let live = true;
    const frame = () =>
      new Promise<void>((resolve) => {
        const from = drawn.current;
        const look = () => {
          if (!live || drawn.current > from) return resolve();
          invalidate();
          requestAnimationFrame(look);
        };
        invalidate();
        requestAnimationFrame(look);
      });
    // A macrotask, so a tap or a scroll that came in meanwhile is handled before the next step.
    const breathe = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    // Until the graphics chip has done everything asked of it so far (the shaders above all), looked at once a
    // frame without waiting on it, so the first draw of the parts does not stand still while it finishes. A fence
    // is the one way WebGL offers to ask that without blocking; capped, so a chip that never answers only costs time.
    const gpuCaughtUp = () =>
      new Promise<void>((resolve) => {
        const ctx = gl.getContext();
        if (!(typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext)) return resolve();
        const fence = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!fence) return resolve();
        ctx.flush();
        const until = performance.now() + 600;
        const look = () => {
          if (live && performance.now() < until && ctx.getSyncParameter(fence, ctx.SYNC_STATUS) !== ctx.SIGNALED) {
            requestAnimationFrame(look);
            return;
          }
          ctx.deleteSync(fence);
          resolve();
        };
        requestAnimationFrame(look);
      });
    const run = async () => {
      if (running) return;
      running = true;
      // Parts a view taken down meanwhile left mounted but hidden are shown first.
      const { ready, shown } = useTurns.getState();
      if (ready > shown) useTurns.setState({ shown: ready });
      const since = performance.now();
      while (live && waiting.length) {
        const hurry = slowChip || performance.now() - since > HURRY_AFTER_MS;
        let weight = 0;
        let upTo = useTurns.getState().ready;
        while (waiting.length && (hurry || weight === 0 || weight + waiting[0].weight <= TURN)) {
          const next = waiting.shift()!;
          weight += next.weight;
          upTo = next.id;
        }
        // Mount the turn's parts, hidden. React commits this right away; the layout effects list their groups.
        useTurns.setState({ ready: upTo });
        await breathe();
        if (!live) break;
        const parts = [...groups.entries()].filter(([id]) => id <= upTo).map(([, g]) => g);
        try {
          // Hand their shaders over (compiled in the background where the browser can, otherwise at least started
          // a frame before they are needed), then send their pictures, a step each.
          const camera = get().camera;
          await Promise.all(parts.map((g) => gl.compileAsync(g, camera, scene)));
          for (const tex of parts.flatMap(texturesUnder)) {
            if (!live) break;
            // Pictures still loading are sent when they arrive; a render target's picture belongs to its target.
            if (tex.image && !(tex as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) {
              gl.initTexture(tex);
              await breathe();
            }
          }
          if (!hurry) await gpuCaughtUp();
        } catch {
          /* a lost context: the parts are simply shown, and drawn the ordinary way */
        }
        if (!live) break;
        useTurns.setState({ shown: upTo });
        const drawStart = performance.now();
        await frame();
        if (performance.now() - drawStart > SLOW_FRAME_MS) slowChip = true;
        await breathe();
      }
      // A view taken down meanwhile has handed the turns to its successor: leave the shared state alone.
      if (!live) return;
      running = false;
      if (!firstBuildOver) performance.mark?.('home:3d-built');
      firstBuildOver = true;
    };
    wake = () => void run();
    void run();
    return () => {
      live = false;
      running = false;
      wake = () => {};
    };
  }, [gl, scene, get, invalidate]);
  return null;
}
