import type * as THREE from 'three';

/**
 * Shadows off where they bring the graphics chip down.
 *
 * The Imagination PowerVR chip in Google's Tensor G5 phones drops the whole 3D view ("context lost") a few frames
 * after it starts drawing with real-time shadows, in Chrome and Firefox alike, and again after every restore, until
 * the browser gives up on 3D for the site. Others met the same with three.js on that chip in 2026 and found shadow
 * maps to be the trigger. So: on that chip the view draws without shadows from its very first frame, and on any
 * other device that loses the view, the restore and the next 30 days' visits draw without them too. A phone
 * that only lost it once for another reason just sees softer light for a while; one that keeps losing it gets a
 * working view instead of a black one.
 */
const KEY = 'home-app.no-shadows-until';
const DAYS = 30;

export function shadowsBlocked(): boolean {
  try {
    return Number(window.localStorage.getItem(KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

function remember() {
  try {
    window.localStorage.setItem(KEY, String(Date.now() + DAYS * 86_400_000));
  } catch {
    /* blocked storage: this visit is still covered, the next one finds out again */
  }
}

/** The chip's own name where the browser gives it, else the general one. */
export function gpuName(ctx: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const info = ctx.getExtension('WEBGL_debug_renderer_info');
    return String((info && ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)) || ctx.getParameter(ctx.RENDERER) || '');
  } catch {
    return '';
  }
}

export const isFragileGpu = (name: string) => /powervr|imagination|\bimg\b/i.test(name);

/**
 * Keeps this renderer's shadows off for good. React Three Fiber sets `shadowMap.enabled` from the Canvas's props on
 * every update, so a plain `false` would be switched back on by the next one; the setter is made to ignore it.
 */
export function lockShadowsOff(gl: THREE.WebGLRenderer) {
  gl.shadowMap.needsUpdate = false;
  Object.defineProperty(gl.shadowMap, 'enabled', { get: () => false, set: () => {}, configurable: true });
}

/** For a renderer just made: off from the first frame on a chip known to fail. */
export function guardNewRenderer(gl: THREE.WebGLRenderer) {
  if (shadowsBlocked()) {
    lockShadowsOff(gl);
  } else if (isFragileGpu(gpuName(gl.getContext()))) {
    remember();
    lockShadowsOff(gl);
  }
}

/** The view was lost: what is drawn after the restore, and on the next visits, has no shadows. */
export function onViewLost(gl: THREE.WebGLRenderer) {
  remember();
  lockShadowsOff(gl);
}
