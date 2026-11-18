import { useRef } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useMeasureStore, lengthCm, type Pt } from '../state/measureStore';
import { useLayoutStore } from '../state/layoutStore';
import { WIDTH, DEPTH } from '../lib/dimensions';
import { brandColour } from '../lib/brand';
import { wasDrag } from './pointerGesture';
import { projectAhead } from './DimensionLayer';

const Y = 0.04; // just over the dimension lines; depthTest is off, so furniture never hides it
const LINE = 0.02;
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** One end of the tape: a dot to see, and a wider disc to grab and drag. */
function End({ p, i }: { p: Pt; i: 0 | 1 }) {
  const moveEnd = useMeasureStore((s) => s.moveEnd);
  const setIsTransforming = useLayoutStore((s) => s.setIsTransforming);
  const dragging = useRef(false);
  const hit = new THREE.Vector3();
  return (
    <group position={[p[0], Y, p[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={950}>
        <circleGeometry args={[0.07, 24]} />
        <meshBasicMaterial color={brandColour()} depthTest={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={949}>
        <ringGeometry args={[0.07, 0.1, 24]} />
        <meshBasicMaterial color="#0b1824" depthTest={false} toneMapped={false} transparent opacity={0.55} />
      </mesh>
      {/* The grab area: about a fingertip on a phone's plan. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setIsTransforming(true); // the drag moves the end, not the camera
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          if (!dragging.current) return;
          e.stopPropagation();
          if (e.ray.intersectPlane(GROUND, hit)) moveEnd(i, [hit.x, hit.z]);
        }}
        onPointerUp={(e: ThreeEvent<PointerEvent>) => {
          if (!dragging.current) return;
          e.stopPropagation();
          dragging.current = false;
          (e.target as Element).releasePointerCapture?.(e.pointerId);
          setIsTransforming(false);
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => e.stopPropagation()}
      >
        <circleGeometry args={[0.24, 16]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}

/**
 * The measuring tape: while measuring, a tap on the floor sets the start and the next the end; the length shows
 * on the line in centimetres. Ends snap to wall faces near them and to straight across from each other, and can
 * be dragged to fine-tune. Taps go through the furniture to the floor (FurnitureItem lets them pass).
 */
export function MeasureLayer() {
  const active = useMeasureStore((s) => s.active);
  const a = useMeasureStore((s) => s.a);
  const b = useMeasureStore((s) => s.b);
  const tap = useMeasureStore((s) => s.tap);
  if (!active) return null;

  const colour = brandColour();
  let line: React.ReactNode = null;
  if (a && b) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(-dz, dx);
    line = (
      <>
        <mesh position={[(a[0] + b[0]) / 2, Y, (a[1] + b[1]) / 2]} rotation={[0, angle, 0]} renderOrder={948}>
          <boxGeometry args={[len, LINE, LINE * 1.5]} />
          <meshBasicMaterial color={colour} depthTest={false} toneMapped={false} />
        </mesh>
        <Html
          position={[(a[0] + b[0]) / 2, Y, (a[1] + b[1]) / 2]}
          center
          transform={false}
          occlude={false}
          zIndexRange={[45, 0]}
          calculatePosition={projectAhead}
        >
          <span className="measure-figure">{lengthCm(a, b)} cm</span>
        </Html>
      </>
    );
  }

  return (
    <group>
      {/* The floor that takes the taps: the whole flat and a margin round it. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[WIDTH / 2, 0.02, DEPTH / 2]}
        visible={false}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (wasDrag(e.nativeEvent)) return;
          tap([e.point.x, e.point.z]);
        }}
      >
        <planeGeometry args={[WIDTH + 2, DEPTH + 2]} />
        <meshBasicMaterial />
      </mesh>
      {line}
      {a && <End p={a} i={0} />}
      {b && <End p={b} i={1} />}
    </group>
  );
}
