import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CEILING_HEIGHT } from '../lib/dimensions';
import { APARTMENT, type Fitting } from '../lib/apartment';
import { useDesignsStore } from '../state/designsStore';
import { useHouseLights, type HouseLight } from '../state/houseLightsStore';

/**
 * The flat's ceiling lights, from the apartment file, lit as the lights service says they are right now. Each
 * fitting throws ONE light, from where its lit bulbs are, in their mixed colour: a light per bulb would cost every
 * surface a lighting pass each, which a phone feels. The lights stay mounted at zero when off: adding or removing
 * a light makes three.js rebuild every material's shader, a visible stall each time a scene changes.
 */

type Bulb = { name: string; x: number; y: number; z: number };

type GlobeBarSpec = Extract<Fitting, { kind: 'globeBar' }>;
type CageClusterSpec = Extract<Fitting, { kind: 'cageCluster' }>;
type BareBulbSpec = Extract<Fitting, { kind: 'bareBulb' }>;

/** Globes in a row along Z under one bar; the first bulb at the +Z end. */
function globeBulbs(f: GlobeBarSpec): Bulb[] {
  const barY = CEILING_HEIGHT - f.drop;
  const mid = (f.bulbs.length - 1) / 2;
  return f.bulbs.map((name, i) => ({ name, x: f.x, y: barY - 0.05 - f.globe, z: f.z + (mid - i) * f.pitch }));
}

/** The cages are eggs, not balls: about 15% taller than they are wide. */
const TALL = 1.15;

/** How much light one bulb at full brightness gives; tuned by eye against the furniture at night. */
const BULB_INTENSITY = 0.9;
/** Each bulb is drawn, and lights the room, in the colour it really shows (the bulb's own colour point, or its
 *  white's temperature). */
const BLACK = '#1b1b1c';

export function CeilingLights() {
  const signedIn = useDesignsStore((s) => s.authenticated);
  const connect = useHouseLights((s) => s.connect);
  const disconnect = useHouseLights((s) => s.disconnect);
  useEffect(() => {
    if (!signedIn) return;
    connect();
    return disconnect;
  }, [signedIn, connect, disconnect]);

  return (
    <>
      {APARTMENT.lights.map((f, i) =>
        f.kind === 'globeBar' ? (
          <GlobeBar key={i} f={f} />
        ) : f.kind === 'cageCluster' ? (
          <CageCluster key={i} f={f} />
        ) : (
          <BareBulb key={i} f={f} />
        ),
      )}
    </>
  );
}

function lit(l: HouseLight | undefined): number {
  return l && l.on && l.online ? Math.max(0.05, l.brightness / 254) : 0;
}

/** The bulbs' states, and the fitting's one light: summed strength at the strength-weighted middle. */
function useFitting(bulbs: Bulb[]) {
  const lights = useHouseLights((s) => s.lights);
  const states = bulbs.map((b) => lights[b.name]);
  const key = states.map((l) => (l ? `${l.on}${l.online}${l.brightness}${l.shade}` : '-')).join('|');
  const glow = useMemo(() => {
    let total = 0;
    const at = new THREE.Vector3();
    const colour = new THREE.Color(0, 0, 0);
    bulbs.forEach((b, i) => {
      const k = lit(states[i]);
      if (!k) return;
      total += k;
      at.add(new THREE.Vector3(b.x, b.y, b.z).multiplyScalar(k));
      colour.add(new THREE.Color(states[i]!.shade).multiplyScalar(k));
    });
    if (total) {
      at.divideScalar(total);
      colour.multiplyScalar(1 / total);
    } else at.set(bulbs[0].x, bulbs[0].y, bulbs[0].z);
    return { total, at, colour };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const light = (
    <pointLight position={glow.at} color={glow.colour} intensity={glow.total * BULB_INTENSITY} distance={7} decay={2} />
  );
  return { states, light };
}

/** A vertical cord or rod between two heights. */
function Cord({ x, z, y0, y1, r = 0.002 }: { x: number; z: number; y0: number; y1: number; r?: number }) {
  return (
    <mesh position={[x, (y0 + y1) / 2, z]}>
      <cylinderGeometry args={[r, r, Math.abs(y1 - y0), 6]} />
      <meshStandardMaterial color={BLACK} />
    </mesh>
  );
}

function GlobeBar({ f }: { f: GlobeBarSpec }) {
  const bulbs = useMemo(() => globeBulbs(f), [f]);
  const { states, light } = useFitting(bulbs);
  const { x, z, pitch, globe } = f;
  const barY = CEILING_HEIGHT - f.drop;
  const barLen = (bulbs.length - 1) * pitch + 0.06;
  return (
    <group>
      <mesh position={[x, CEILING_HEIGHT - 0.02, z]}>
        <boxGeometry args={[0.07, 0.04, 0.3]} />
        <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.4} />
      </mesh>
      <Cord x={x} z={z - 0.12} y0={barY} y1={CEILING_HEIGHT - 0.04} />
      <Cord x={x} z={z + 0.12} y0={barY} y1={CEILING_HEIGHT - 0.04} />
      <mesh position={[x, barY, z]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.009, 0.009, barLen, 10]} />
        <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.4} />
      </mesh>
      {bulbs.map((b, i) => (
        <group key={b.name} position={[b.x, b.y, b.z]}>
          {/* the socket cup under the bar, then the globe: smoked glass, open at the bottom */}
          <mesh position={[0, globe + 0.025, 0]}>
            <cylinderGeometry args={[0.018, 0.022, 0.05, 12]} />
            <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh>
            <sphereGeometry args={[globe, 24, 16, 0, Math.PI * 2, 0.18, Math.PI * 0.82 - 0.18]} />
            {/* lit, the smoked glass glows in the bulb's colour, as a real globe does; dark, it is plain glass */}
            <meshStandardMaterial
              color="#1f2125"
              emissive={lit(states[i]) ? states[i]!.shade : '#000000'}
              emissiveIntensity={0.45 * lit(states[i])}
              roughness={0.06}
              metalness={0.3}
              transparent
              opacity={0.62}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <BulbGlass y={-0.015} r={0.03} state={states[i]} />
        </group>
      ))}
      {light}
    </group>
  );
}

/** Vertical wires around a sphere: an alpha map of thin stripes, repeated round it, so each wire converges at
 *  the top and bottom as a real cage's do. Made once and shared by every cage. */
let wires: THREE.Texture | null = null;
function wireTexture(): THREE.Texture {
  if (wires) return wires;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 4;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 32, 4);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 5, 4);
  wires = new THREE.CanvasTexture(c);
  wires.wrapS = THREE.RepeatWrapping;
  wires.repeat.set(26, 1);
  return wires;
}

function CageCluster({ f }: { f: CageClusterSpec }) {
  const bulbs = useMemo<Bulb[]>(
    () => f.cages.map((c) => ({ name: c.bulb, x: f.x + c.dx, y: CEILING_HEIGHT - c.drop, z: f.z })),
    [f],
  );
  const { states, light } = useFitting(bulbs);
  const alphaMap = useMemo(wireTexture, []);
  return (
    <group>
      <mesh position={[f.x, CEILING_HEIGHT - 0.015, f.z]}>
        <cylinderGeometry args={[f.plate, f.plate, 0.03, 32]} />
        <meshStandardMaterial color={BLACK} roughness={0.5} metalness={0.3} />
      </mesh>
      {bulbs.map((b, i) => {
        const r = f.cages[i].r;
        const h = r * TALL;
        return (
          <group key={b.name}>
            <Cord x={b.x} z={b.z} y0={b.y + h} y1={CEILING_HEIGHT - 0.03} />
            <group position={[b.x, b.y, b.z]}>
              {/* collar the cage hangs from, then the cage itself, open at both poles */}
              <mesh position={[0, h - 0.01, 0]}>
                <cylinderGeometry args={[0.03, 0.03, 0.02, 14]} />
                <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.5} />
              </mesh>
              <mesh scale={[1, TALL, 1]}>
                <sphereGeometry args={[r, 32, 20, 0, Math.PI * 2, 0.1, Math.PI - 0.2]} />
                <meshStandardMaterial
                  color={BLACK}
                  roughness={0.4}
                  metalness={0.5}
                  alphaMap={alphaMap}
                  transparent
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[0, h * 0.45, 0]}>
                <cylinderGeometry args={[0.016, 0.02, 0.05, 12]} />
                <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.4} />
              </mesh>
              <BulbGlass y={h * 0.45 - 0.055} r={0.03} state={states[i]} />
            </group>
          </group>
        );
      })}
      {light}
    </group>
  );
}

function BareBulb({ f }: { f: BareBulbSpec }) {
  const bulbs = useMemo<Bulb[]>(() => [{ name: f.bulb, x: f.x, y: CEILING_HEIGHT - f.drop, z: f.z }], [f]);
  const { states, light } = useFitting(bulbs);
  const b = bulbs[0];
  const { cup } = f;
  return (
    <group>
      {/* the dome cup over the outlet, rounded side down */}
      <mesh position={[b.x, CEILING_HEIGHT, b.z]} scale={[1, 0.8, 1]}>
        <sphereGeometry args={[cup, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color={BLACK} roughness={0.5} metalness={0.2} side={THREE.DoubleSide} />
      </mesh>
      <Cord x={b.x} z={b.z} y0={b.y + 0.07} y1={CEILING_HEIGHT - cup * 0.8} r={0.0025} />
      <group position={[b.x, b.y, b.z]}>
        {/* socket, the bulb's neck, then the bare bulb */}
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.014, 0.017, 0.035, 12]} />
          <meshStandardMaterial color={BLACK} roughness={0.45} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.014, 0.022, 0.025, 12]} />
          <meshStandardMaterial color="#d9d6cf" roughness={0.3} />
        </mesh>
        <BulbGlass y={0} r={0.03} state={states[0]} />
      </group>
      {light}
    </group>
  );
}

function BulbGlass({ y, r, state }: { y: number; r: number; state: HouseLight | undefined }) {
  const k = lit(state);
  // Lit, the bulb shows only its own light: no room light on it, and the glow kept at or under full so no channel
  // clips (a clipped channel turns a deep colour pale). Dimmer bulbs glow less, never below about half.
  const shade = k ? state!.shade : '#000000';
  return (
    <mesh position={[0, y, 0]}>
      <sphereGeometry args={[r, 18, 12]} />
      <meshStandardMaterial
        color={k ? '#000000' : '#d9d6cf'}
        emissive={shade}
        emissiveIntensity={k ? 0.55 + 0.45 * k : 0}
        roughness={0.2}
        toneMapped={!k}
      />
    </mesh>
  );
}
