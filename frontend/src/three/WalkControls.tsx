import { useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WIDTH, DEPTH, ENTRY } from '../lib/dimensions';
import { walkInput } from './walkInput';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// Radians per pixel of a one-finger (or mouse) drag; metres per pixel of two fingers spreading and sliding.
const LOOK = 0.005;
const PINCH = 0.012;
const SLIDE = 0.008;

// Eye height of a standing adult.
const EYE_HEIGHT = 1.6;

/**
 * Where Walk starts: one step inside the front door, on its centre line, looking into the flat the way you see it
 * when you come in (lib/dimensions.ts, ENTRY).
 *
 * WalkControls is keyed on the view mode in Scene, so it remounts on every entry into Walk and this
 * is the pose each time: leaving Walk and coming back puts you at the door again rather than
 * wherever you happened to stop.
 */
const ENTRY_POSE: [number, number, number] = [ENTRY.x, EYE_HEIGHT, ENTRY.z];

/**
 * First-person controller. `free=false` (Walk): move at eye height on the floor plane, clamped to
 * the apartment footprint. `free=true` (Free): the same horizontal movement, but unclamped and with
 * height under your control — W/S/A/D travel on the plan, Space rises and C descends (E/Q are
 * aliases), no bounds, any perspective. (Interior walls aren't solid yet, so you can pass through them.)
 *
 * Looking around is a left-drag or one finger, in both. Two fingers move you: spread them to go forward,
 * pinch to go back, slide them to go sideways (and, in Free, up and down).
 */
export function WalkControls({ free = false }: { free?: boolean }) {
  const { camera, gl } = useThree();
  const yaw = useRef(free ? Math.PI : ENTRY.yaw); // Free starts facing -Z, toward the windows
  const pitch = useRef(free ? -0.35 : -0.03);
  const pos = useRef(
    free ? new THREE.Vector3(WIDTH / 2, 3.2, DEPTH + 3) : new THREE.Vector3(...ENTRY_POSE),
  );
  const keys = useRef<Record<string, boolean>>({});
  // Every finger (or the pressed mouse) on the view, where it was last seen.
  const held = useRef(new Map<number, { x: number; y: number }>());
  // Free looks anywhere — straight down at the plan, straight up at the ceiling — so the pitch stops
  // just short of vertical. It stops SHORT rather than at exactly ±90° because lookAt degenerates
  // when the view direction is parallel to the camera's up vector, which snaps the roll at the pole.
  // Walk keeps a neck-shaped limit; it is meant to feel like standing in the room.
  const PITCH_LIMIT = free ? Math.PI / 2 - 0.01 : 1.2;

  useEffect(() => {
    const dom = gl.domElement;
    const typing = () => {
      const el = document.activeElement;
      return el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    };
    const MOVE = /^(Key[WASDQCE]|Arrow(Up|Down|Left|Right)|Space)$/;
    const kd = (e: KeyboardEvent) => {
      if (typing()) return;
      keys.current[e.code] = true;
      if (MOVE.test(e.code)) e.preventDefault(); // stop Space/arrows scrolling the page
    };
    const ku = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    // Pointer events, not mouse events: a finger dragged over the page sends no mouse moves at all, so the
    // camera could not be turned on a touch screen.
    const fingers = held.current;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const dx = e.clientX - was.x;
      const dy = e.clientY - was.y;
      if (fingers.size === 1) {
        // Yaw is unbounded, so the view turns through a full 360° either way.
        yaw.current -= dx * LOOK;
        // Standard (non-inverted) vertical look in both modes: drag up = look up.
        pitch.current = clamp(pitch.current - dy * LOOK, -PITCH_LIMIT, PITCH_LIMIT);
      } else if (fingers.size === 2) {
        const other = [...fingers].find(([id]) => id !== e.pointerId)![1];
        const spread =
          Math.hypot(e.clientX - other.x, e.clientY - other.y) - Math.hypot(was.x - other.x, was.y - other.y);
        // Free goes where it looks; Walk stays on the floor. Both clamps are in the frame loop.
        const flat = free ? Math.cos(pitch.current) : 1;
        pos.current.x += Math.sin(yaw.current) * flat * spread * PINCH;
        pos.current.z += Math.cos(yaw.current) * flat * spread * PINCH;
        if (free) pos.current.y += Math.sin(pitch.current) * spread * PINCH;
        // The room follows the fingers. Each finger carries half of the slide.
        pos.current.x += Math.cos(yaw.current) * (dx / 2) * SLIDE;
        pos.current.z -= Math.sin(yaw.current) * (dx / 2) * SLIDE;
        if (free) pos.current.y += (dy / 2) * SLIDE;
      }
      was.x = e.clientX;
      was.y = e.clientY;
    };
    // Leaving the page mid-press never sends the release: let go of everything, or it keeps moving.
    const letGo = () => {
      fingers.clear();
      keys.current = {};
    };
    // The orbit controls of the view before this one hand the canvas back with touch scrolling allowed,
    // and the browser then takes the finger away after a few pixels.
    dom.style.touchAction = 'none';
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    dom.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', letGo);
    window.addEventListener('pointermove', move);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      dom.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', letGo);
      window.removeEventListener('pointermove', move);
      letGo();
    };
  }, [gl, free, PITCH_LIMIT]);

  useFrame((_, dt) => {
    const k = keys.current;
    const boost = k['ShiftLeft'] || k['ShiftRight'] ? 2.5 : 1;
    const step = (free ? 4 : 2.4) * boost * Math.min(dt, 0.05);
    const cp = Math.cos(pitch.current);
    // Forward is horizontal in BOTH modes: looking down and pressing W should not sink you through
    // the floor. Height is Space/C's job alone, which keeps "where am I" and "what am I looking at"
    // independent — the same split as a CAD orbit or a creative-mode flyer. Pitch still steers the
    // view, it just no longer steers the movement.
    const fwd = new THREE.Vector3(Math.sin(yaw.current), 0, Math.cos(yaw.current));
    // Camera's true right axis (Y × -forward). Must be (-cos, 0, sin), not (cos, 0, -sin), or
    // left/right strafing — keyboard, arrows, and the on-screen pad alike — comes out mirrored.
    const right = new THREE.Vector3(-Math.cos(yaw.current), 0, Math.sin(yaw.current));
    if (k['KeyW'] || k['ArrowUp'] || walkInput.fwd) pos.current.addScaledVector(fwd, step);
    if (k['KeyS'] || k['ArrowDown'] || walkInput.back) pos.current.addScaledVector(fwd, -step);
    if (k['KeyD'] || k['ArrowRight'] || walkInput.right) pos.current.addScaledVector(right, step);
    if (k['KeyA'] || k['ArrowLeft'] || walkInput.left) pos.current.addScaledVector(right, -step);
    if (free) {
      if (k['KeyE'] || k['Space'] || walkInput.up) pos.current.y += step;
      if (k['KeyQ'] || k['KeyC'] || walkInput.down) pos.current.y -= step;
    } else {
      pos.current.x = clamp(pos.current.x, 0.2, WIDTH - 0.2);
      pos.current.z = clamp(pos.current.z, 0.2, DEPTH - 0.2);
      pos.current.y = EYE_HEIGHT;
    }
    camera.position.copy(pos.current);
    camera.lookAt(
      pos.current.x + Math.sin(yaw.current) * cp,
      pos.current.y + Math.sin(pitch.current),
      pos.current.z + Math.cos(yaw.current) * cp,
    );
  });

  return null;
}
