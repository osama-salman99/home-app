import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from '../lib/dimensions';
import { restOn, type Rest } from '../lib/seating';
import { MOST_PEOPLE, TRACKER_HALF, TRACKER_REACH, alongFloor, type Place, type Posture, type SeenPerson } from '../lib/sensor';
import { useLayoutStore } from '../state/layoutStore';
import { useSensorStore } from '../state/sensorStore';
import type { PlacedItem } from '../lib/types';
import { cmToM } from '../lib/units';
import { heightOf, pieceName } from './surface';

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
 * The lights service also says whether they stand, sit or lie; sitting or lying, they are drawn on the bed or seat they
 * are at. Positions arrive up to five times a second and the figure glides between them.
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

/**
 * A figure's joints. Every length stays the same however someone is, so going from standing to sitting only turns the
 * parts at the hips and knees and lowers the hips.
 */
const SHIN = 0.41;
const THIGH = 0.42;
const TORSO = 0.46;
const NECK = 0.24;
const LEG_R = 0.085;
const BODY_R = 0.165;
const HIP_GAP = 0.09;

/** Hip height above what someone is on, and each part's turn forward from upright (radians). */
type Pose = { hips: number; torso: number; thigh: number; knee: number };
const POSES: Record<Posture, Pose> = {
  STANDING: { hips: SHIN + THIGH + LEG_R, torso: 0, thigh: 0, knee: 0 },
  SITTING: { hips: 0.12, torso: -0.12, thigh: -Math.PI / 2, knee: Math.PI / 2 },
  LYING: { hips: BODY_R, torso: -Math.PI / 2, thigh: -Math.PI / 2, knee: 0 },
};
/** What someone sits or lies on when no bed or seat stands there: a stool's height, or the floor. */
const NO_SEAT = 0.44;
/** How long a measured seat height is kept: a piece's own model can arrive after its stand-in. */
const HEIGHT_MS = 4000;
/** Someone moving faster than this (m/s) turns to face the way they go. */
const WALKING = 0.35;

const ease = (from: number, to: number, k: number) => from + (to - from) * k;
/** Turns the short way round. */
const easeTurn = (from: number, to: number, k: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

function Figure({ slot }: { slot: number }) {
  const scene = useThree((s) => s.scene);
  const group = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const legs = useRef<Array<THREE.Group | null>>([]);
  const knees = useRef<Array<THREE.Group | null>>([]);
  const ring = useRef<THREE.Mesh>(null);
  const pose = useRef<Pose>({ ...POSES.STANDING });
  const height = useRef<{ key: string; y: number; at: number } | null>(null);
  /** The chair pulled out for them, if any, and how far it has come. */
  const chair = useRef<{ id: string; x: number; z: number } | null>(null);
  const trailGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const trail = useRef<Array<{ x: number; z: number; t: number }>>([]);
  const target = useRef<SeenPerson | null>(null);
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

  /** Moves the chair they are on out from its table, and back to its place in the design once they are off it. */
  const moveChair = (rest: Rest | null, k: number) => {
    const { items, selectedId, alsoSelectedIds } = useLayoutStore.getState();
    // A chair being edited stays where the editor has it.
    const editing = (id: string) => id === selectedId || alsoSelectedIds.includes(id);
    const to = rest?.pull && !editing(rest.item.id) ? rest.pull : null;
    if (chair.current && chair.current.id !== (to ? rest!.item.id : chair.current.id)) put(chair.current.id, items, 0, 0);
    if (to && chair.current?.id !== rest!.item.id) chair.current = { id: rest!.item.id, x: 0, z: 0 };
    const c = chair.current;
    if (!c) return;
    c.x = ease(c.x, to?.x ?? 0, k);
    c.z = ease(c.z, to?.z ?? 0, k);
    const back = !to && (editing(c.id) || Math.hypot(c.x, c.z) < 0.005);
    if (!back || !editing(c.id)) put(c.id, items, back ? 0 : c.x, back ? 0 : c.z);
    if (back) chair.current = null;
  };
  const put = (id: string, items: PlacedItem[], x: number, z: number) => {
    // From the design as it is now: the chair may have been moved, or taken out, since.
    const item = items.find((o) => o.id === id);
    if (item) scene.getObjectByName(pieceName(id))?.position.set(cmToM(item.x) + x, cmToM(item.y ?? 0), cmToM(item.z) + z);
  };
  useEffect(() => () => moveChair(null, 1), []); // the layer is switched off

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
      moveChair(null, 1 - Math.exp(-dt * 8));
      return;
    }
    const who = target.current!;
    const rest = restOn(useLayoutStore.getState().items, who.x, who.z, who.posture);
    let floor = 0;
    if (rest) {
      const key = `${rest.item.id} ${rest.x.toFixed(1)} ${rest.z.toFixed(1)}`;
      if (height.current?.key !== key || now - height.current.at > HEIGHT_MS) {
        height.current = { key, y: heightOf(scene, rest.item.id, rest.x, rest.z) ?? NO_SEAT, at: now };
      }
      floor = height.current.y;
    } else if (who.posture === 'SITTING') floor = NO_SEAT;
    const to = rest ?? who;
    const goal = POSES[who.posture];
    const p = pose.current;
    // Someone just come into view is there at once, as they are; after that every change is one movement.
    const first = !g.visible;
    const k = first ? 1 : 1 - Math.exp(-dt * 8);
    const dx = to.x - g.position.x;
    const dz = to.z - g.position.z;
    const heading = rest ? rest.heading : !first && Math.hypot(dx, dz) * 8 > WALKING ? Math.atan2(dx, dz) : g.rotation.y;
    g.visible = true;
    g.position.x += dx * k;
    g.position.z += dz * k;
    g.rotation.y = easeTurn(g.rotation.y, heading, k);
    // Sitting down and lying down take a little longer than a step.
    const slow = first ? 1 : 1 - Math.exp(-dt * 5);
    p.hips = ease(p.hips, floor + goal.hips, slow);
    p.torso = ease(p.torso, goal.torso, slow);
    p.thigh = ease(p.thigh, goal.thigh, slow);
    p.knee = ease(p.knee, goal.knee, slow);
    hips.current!.position.y = p.hips;
    torso.current!.rotation.x = p.torso;
    for (const leg of legs.current) leg!.rotation.x = p.thigh;
    for (const knee of knees.current) knee!.rotation.x = p.knee;
    ring.current!.visible = who.posture === 'STANDING';
    moveChair(rest, k);
  });

  return (
    <>
      <primitive object={trailLine} />
      <group ref={group} visible={false}>
        <group ref={hips}>
          <group ref={torso}>
            <mesh position={[0, TORSO / 2, 0]} castShadow>
              <capsuleGeometry args={[BODY_R, TORSO, 6, 16]} />
              <Skin />
            </mesh>
            <mesh position={[0, TORSO + NECK, 0]} castShadow>
              <sphereGeometry args={[0.12, 20, 16]} />
              <Skin />
            </mesh>
          </group>
          {[-HIP_GAP, HIP_GAP].map((x, i) => (
            <group key={x} ref={(o) => void (legs.current[i] = o)} position={[x, 0, 0]}>
              <mesh position={[0, -THIGH / 2, 0]} castShadow>
                <capsuleGeometry args={[LEG_R, THIGH, 4, 12]} />
                <Skin />
              </mesh>
              <group ref={(o) => void (knees.current[i] = o)} position={[0, -THIGH, 0]}>
                <mesh position={[0, -SHIN / 2, 0]} castShadow>
                  <capsuleGeometry args={[LEG_R, SHIN, 4, 12]} />
                  <Skin />
                </mesh>
              </group>
            </group>
          ))}
        </group>
        <mesh ref={ring} position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.24, 0.32, 32]} />
          <meshBasicMaterial color={PERSON} transparent opacity={0.6} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}

/** Solid, so the parts read as one body where they meet. */
function Skin() {
  return <meshStandardMaterial color={PERSON} emissive={PERSON} emissiveIntensity={0.35} />;
}
