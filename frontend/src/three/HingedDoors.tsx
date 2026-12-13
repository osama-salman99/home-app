import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { isPhoneViewport } from '../lib/device';
import { CEILING_HEIGHT, WALLS, wallBox } from '../lib/dimensions';
import { afterClick, furthest, HANDLE, HINGED_DOORS, LEAF_T, rotAt, type HingedDoor } from '../lib/doorSwing';
import { useDoorsStore } from '../state/doorsStore';
import { useLayoutStore } from '../state/layoutStore';
import { useMeasureStore } from '../state/measureStore';
import { wasDrag } from './pointerGesture';

const IS_PHONE = isPhoneViewport();
const TURN_MS = 350;
/** Marks what is drawn of a door, for telling a click on it from one just beside it. */
const LEAF = { leaf: true };

const WALL_BOXES = WALLS.map((w) => {
  const b = wallBox(w);
  return new THREE.Box3(new THREE.Vector3(b.x1, 0, b.z1), new THREE.Vector3(b.x2, CEILING_HEIGHT, b.z2));
});

/** Only what answers to clicks is tested for one, and walls don't, so a door behind a wall would take it. */
function behindWall(e: { ray: THREE.Ray; distance: number }): boolean {
  const at = new THREE.Vector3();
  return WALL_BOXES.some((b) => e.ray.intersectBox(b, at) && at.distanceTo(e.ray.origin) < e.distance - 0.01);
}

function Door({ door, index, deg, shown }: { door: HingedDoor; index: number; deg: number; shown: number[] }) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const plan = useLayoutStore((s) => s.viewMode === 'plan');
  const now = useRef(deg);
  const move = useRef<{ from: number; to: number; t0: number } | null>(null);

  useEffect(() => {
    if (now.current === deg) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    move.current = { from: now.current, to: deg, t0: performance.now() - (still ? TURN_MS : 0) };
    invalidate();
  }, [deg, invalidate]);

  useFrame(() => {
    const m = move.current;
    if (!m || !group.current) return;
    const p = Math.min(1, Math.max(0, (performance.now() - m.t0) / TURN_MS));
    now.current = p === 1 ? m.to : m.from + (m.to - m.from) * (1 - (1 - p) ** 3);
    group.current.rotation.y = rotAt(door, now.current);
    if (p === 1) move.current = null;
    else invalidate();
  });

  // The leaf hangs behind the face its pin is on.
  const mid = (door.dir * LEAF_T) / 2;
  // Seen from above a door is a 4 cm line, so it takes clicks a little to either side as well.
  const reach = plan ? (IS_PHONE ? 0.44 : 0.24) : IS_PHONE ? 0.24 : 0.1;

  /** A click just beside the leaf belongs to the piece standing there, if there is one. */
  const onPiece = (e: ThreeEvent<MouseEvent>) => {
    if (!group.current) return false;
    const off = Math.abs(group.current.worldToLocal(e.point.clone()).z - mid);
    const own = e.intersections.some((h) => h.eventObject === e.eventObject && h.object.userData.leaf);
    return !own && off > LEAF_T && e.intersections.some((h) => h.eventObject.userData.piece);
  };

  return (
    <group
      ref={group}
      position={[door.px, 0, door.pz]}
      // Set once: from here on the turn above moves it.
      rotation={useMemo(() => [0, rotAt(door, now.current), 0] as const, [door])}
      onClick={(e) => {
        if (useMeasureStore.getState().active || behindWall(e) || onPiece(e)) return;
        e.stopPropagation();
        if (wasDrag(e.nativeEvent)) return;
        useDoorsStore.getState().setAngles(afterClick(index, shown, useLayoutStore.getState().items));
      }}
      onPointerOver={(e) => {
        if (!useMeasureStore.getState().active && !behindWall(e)) document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (document.body.style.cursor === 'pointer') document.body.style.cursor = '';
      }}
    >
      <mesh name="door-leaf" position={[door.w / 2, door.h / 2, mid]} castShadow receiveShadow userData={LEAF}>
        <boxGeometry args={[door.w - 0.006, door.h, LEAF_T]} />
        <meshStandardMaterial color={door.color} roughness={0.55} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[door.w - HANDLE.fromEdge, HANDLE.y, mid + side * (LEAF_T / 2)]}>
          <mesh position={[0, 0, side * (HANDLE.out - 0.013)]} castShadow userData={LEAF}>
            <boxGeometry args={[HANDLE.length, 0.026, 0.026]} />
            <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[HANDLE.length / 2 - 0.013, 0, (side * HANDLE.out) / 2]} userData={LEAF}>
            <boxGeometry args={[0.024, 0.024, HANDLE.out]} />
            <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
          </mesh>
          {door.entrance && (
            <mesh position={[0.04, -0.06, side * 0.004]} userData={LEAF}>
              <boxGeometry args={[0.045, 0.25, 0.008]} />
              <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
            </mesh>
          )}
        </group>
      ))}
      {door.entrance && (
        <mesh position={[door.w / 2, 1.57, mid]} rotation={[Math.PI / 2, 0, 0]} userData={LEAF}>
          <cylinderGeometry args={[0.011, 0.011, LEAF_T + 0.008, 20]} />
          <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
        </mesh>
      )}
      <mesh position={[door.w / 2, door.h / 2, mid]} visible={false}>
        <boxGeometry args={[door.w - 0.02, door.h, reach]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}

/** The flat's hinged doors. A click turns one on: closed, 45°, 90°, as far as it goes, closed (lib/doorSwing.ts). */
export function HingedDoors() {
  const items = useLayoutStore((s) => s.items);
  const angles = useDoorsStore((s) => s.angles);
  // Furniture put where a door stands pushes it back, as far as it has to.
  const shown = useMemo(() => angles.map((deg, i) => Math.min(deg, furthest(i, items, undefined, deg))), [angles, items]);
  return (
    <>
      {HINGED_DOORS.map((d, i) => (
        <Door key={i} door={d} index={i} deg={shown[i]} shown={shown} />
      ))}
    </>
  );
}
