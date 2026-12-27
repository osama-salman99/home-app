import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from '../lib/dimensions';
import { MOST_PEOPLE, TRACKER_HALF, TRACKER_REACH, alongFloor, type Place } from '../lib/sensor';
import { useSensorStore } from '../state/sensorStore';

const PERSON = '#ff7a45';
const FAN = '#ffb38f';
const SLOTS = Array.from({ length: MOST_PEOPLE }, (_, i) => i + 1);
const NONE: number[] = [];
const TRAIL_MS = 8000;
const TRAIL_POINTS = 60;

/**
 * Where the sensors put people right now, standing in the real flat: a figure per person, however many sensors see
 * them, the floor they crossed in the last eight seconds, and each sensor itself with the floor it can see.
 *
 * A tracker only follows someone who moves a little; a person sitting perfectly still drops out after a few
 * seconds. Positions arrive up to five times a second and the figure glides between them.
 */
export function LivePerson() {
  // Compared by their numbers, so the marks are not set up again five times a second.
  const numbers = useSensorStore(useShallow((s) => s.home?.sensors.map((o) => o.number) ?? NONE));
  return (
    <group>
      {numbers.map((n) => (
        <SensorMark key={n} number={n} />
      ))}
      {SLOTS.map((n) => (
        <Figure key={n} slot={n} />
      ))}
    </group>
  );
}

/** How far along the floor from the sensor, heading `dir`, to the flat's inner walls. */
function toWall(dir: number, sensor: Place): number {
  const dx = Math.cos(dir);
  const dz = Math.sin(dir);
  const tx = dx > 0 ? (IN_X1 - sensor.x) / dx : dx < 0 ? (IN_X0 - sensor.x) / dx : Infinity;
  const tz = dz > 0 ? (IN_Z1 - sensor.z) / dz : dz < 0 ? (IN_Z0 - sensor.z) / dz : Infinity;
  return Math.min(tx, tz);
}

function SensorMark({ number }: { number: number }) {
  // Where it hung at the moment shown: a moment from before it was moved is drawn from where it was then.
  const place = useSensorStore((s) => s.home?.sensors.find((o) => o.number === number)?.place ?? null);
  const online = useSensorStore((s) => s.home?.sensors.find((o) => o.number === number)?.online ?? false);
  return place && <Mark sensor={place} online={online} />;
}

/** The sensor on its wall. One that is off stands grey, without the floor it would cover: it sees nobody there. */
function Mark({ sensor, online }: { sensor: Place; online: boolean }) {
  // The floor the tracker covers, as a faint fan: worth seeing, because nobody outside every fan can show up.
  const fan = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(sensor.x, sensor.z);
    // Stopped at the flat's inner walls: the radar doesn't see through the outer walls.
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const a = -TRACKER_HALF + (2 * TRACKER_HALF * i) / steps;
      const p = alongFloor(a, Math.min(TRACKER_REACH, toWall(sensor.facing + a, sensor)), sensor);
      shape.lineTo(p.x, p.z);
    }
    shape.lineTo(sensor.x, sensor.z);
    const g = new THREE.ShapeGeometry(shape);
    // The shape is drawn in x/y; lay it on the floor so its y becomes the flat's z.
    g.rotateX(Math.PI / 2);
    return g;
  }, [sensor]);
  useEffect(() => () => fan.dispose(), [fan]);

  return (
    <group>
      {online && (
        <mesh geometry={fan} position={[0, 0.012, 0]} renderOrder={1}>
          <meshBasicMaterial color={FAN} transparent opacity={0.13} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {/* A white box with a small light in front, as on the wall; it glows just enough to be found at night. */}
      <group position={[sensor.x, sensor.height, sensor.z]} rotation={[0, -sensor.facing, 0]}>
        <mesh>
          <boxGeometry args={[0.04, 0.09, 0.09]} />
          <meshStandardMaterial color={online ? '#f4f4f4' : '#8a8f98'} emissive="#ffffff" emissiveIntensity={online ? 0.22 : 0} />
        </mesh>
        {online && (
          <mesh position={[0.021, 0.022, 0]} rotation={[0, Math.PI / 2, 0]}>
            <circleGeometry args={[0.009, 16]} />
            <meshBasicMaterial color={PERSON} toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

function Figure({ slot }: { slot: number }) {
  const group = useRef<THREE.Group>(null);
  const trailGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const trail = useRef<Array<{ x: number; z: number; t: number }>>([]);
  const target = useRef<{ x: number; z: number } | null>(null);
  const seenAt = useRef(0);
  const jumpsSeen = useRef(0);

  const trailLine = useMemo(
    () =>
      new THREE.Line(
        trailGeo,
        new THREE.LineBasicMaterial({ color: PERSON, transparent: true, opacity: 0.7, depthWrite: false }),
      ),
    [trailGeo],
  );

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const now = performance.now();
    const { home, jumps } = useSensorStore.getState();
    // The shown time jumped (a drag on the timeline, or back to live): the old trail belongs to another moment.
    if (jumps !== jumpsSeen.current) {
      jumpsSeen.current = jumps;
      trail.current = [];
      g.visible = false;
    }
    const t = home?.people.find((p) => p.n === slot);
    if (t && home && (home.at !== seenAt.current || !target.current)) {
      // This number was someone else's until just now: their trail is not this person's.
      if (!target.current) trail.current = [];
      seenAt.current = home.at;
      target.current = t;
      trail.current.push({ x: t.x, z: t.z, t: now });
    }
    trail.current = trail.current.filter((p) => now - p.t < TRAIL_MS).slice(-TRAIL_POINTS);
    const pos = trailGeo.getAttribute('position') as THREE.BufferAttribute;
    trail.current.forEach((p, i) => pos.setXYZ(i, p.x, 0.02, p.z));
    pos.needsUpdate = true;
    trailGeo.setDrawRange(0, trail.current.length);

    // Someone standing still keeps their figure for as long as the latest moment still lists them.
    if (!t) {
      g.visible = false;
      target.current = null;
      return;
    }
    const to = target.current!;
    if (!g.visible) g.position.set(to.x, 0, to.z);
    g.visible = true;
    const k = 1 - Math.exp(-dt * 8);
    g.position.x += (to.x - g.position.x) * k;
    g.position.z += (to.z - g.position.z) * k;
  });

  return (
    <>
      <primitive object={trailLine} />
      <group ref={group} visible={false}>
        <mesh position={[0, 0.82, 0]} castShadow>
          <capsuleGeometry args={[0.17, 1.0, 6, 16]} />
          <meshStandardMaterial color={PERSON} emissive={PERSON} emissiveIntensity={0.35} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0, 1.6, 0]} castShadow>
          <sphereGeometry args={[0.12, 20, 16]} />
          <meshStandardMaterial color={PERSON} emissive={PERSON} emissiveIntensity={0.35} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.24, 0.32, 32]} />
          <meshBasicMaterial color={PERSON} transparent opacity={0.6} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}
