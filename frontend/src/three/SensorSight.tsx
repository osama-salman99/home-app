import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { AREAS, areaOf, type Area } from '../lib/areas';
import { IN_X0, IN_X1, IN_Z0, IN_Z1 } from '../lib/dimensions';
import type { Place } from '../lib/sensor';
import { useSensorStore } from '../state/sensorStore';

/** Groups whose contents the sight view redraws as lines: the furniture and the fixed fittings, never the walls. */
export const SIGHT_SKIN = 'sight-skin';

const GREEN = '#39ff6a';
const DIM = new THREE.Color('#1f9a45');
const BRIGHT = new THREE.Color('#c8ffd6');

/** The range radar sees about 75 degrees either side of straight ahead. */
const RANGE_HALF = (75 * Math.PI) / 180;
/** How high the fabric hangs, and how far the echo and a person may pull it down. */
const FABRIC_Y = 0.6;
const ECHO_DEPTH = 0.32;
const PERSON_DEPTH = 0.52;
const PERSON_SIGMA = 0.38;
/** One line every 12 cm: fine enough to bend smoothly, light enough for a phone (~3,700 points). */
const STEP = 0.12;


/**
 * What the sensors "see" together: the flat's furniture and fittings drawn as green dashed outlines, and a fabric of
 * lines hanging across the flat that their echoes bend. Each of a range radar's distance bands pulls the fabric down
 * by how strongly it echoes (moving things more than still ones; where two sensors reach, the stronger echo counts),
 * and every person sinks a deep well into it, drawing the lines around them in. From straight above, the wells read
 * as lines bunching together and glowing. Under the fabric, each of the three areas the lights rule follows (the
 * living room, the bedroom, the kitchen with the hall) lights up from the floor while someone stands in it.
 */
export function SensorSight() {
  return (
    <>
      <Darkness />
      <MatrixSkin />
      <Occupied />
      <Fabric />
      {/* The floor all but black, like a night-vision screen, so even the faint lines read on it. */}
      <mesh position={[(IN_X0 + IN_X1) / 2, 0.008, (IN_Z0 + IN_Z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1} raycast={() => {}}>
        <planeGeometry args={[IN_X1 - IN_X0, IN_Z1 - IN_Z0]} />
        <meshBasicMaterial color="#010d05" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

/**
 * Turns the lights almost off while the view is on, so the green lines light up against the dark. The lines
 * themselves skip the exposure (toneMapped off) and keep their full brightness; the walls keep their shape and
 * just fall into shadow. Background and fog go black in Scene.
 */
function Darkness() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const was = gl.toneMappingExposure;
    gl.toneMappingExposure = 0.22;
    return () => {
      gl.toneMappingExposure = was;
    };
  }, [gl]);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// The furniture as lines

const HIDDEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const edgeCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const dashCache = new Map<number, THREE.LineDashedMaterial>();

function edgesOf(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let e = edgeCache.get(g);
  if (!e) {
    // 30 degrees: a box keeps its twelve edges, a cushion its outline, without drawing every facet of a curve.
    e = new THREE.EdgesGeometry(g, 30);
    edgeCache.set(g, e);
  }
  return e;
}

/** Dashes measured in the mesh's own units, so a model drawn in centimetres gets the same 5 cm dash as the rest. */
function dashFor(scale: number): THREE.LineDashedMaterial {
  const key = Math.round(Math.log2(Math.max(scale, 1e-4)) * 4);
  let m = dashCache.get(key);
  if (!m) {
    const s = 2 ** (key / 4);
    m = new THREE.LineDashedMaterial({
      color: GREEN,
      dashSize: 0.05 / s,
      gapSize: 0.035 / s,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    dashCache.set(key, m);
  }
  return m;
}

type Skinned = THREE.Mesh & {
  userData: { sightWas?: THREE.Material | THREE.Material[]; sightShadow?: boolean; sightLine?: THREE.LineSegments; sightGeo?: THREE.BufferGeometry };
};

/**
 * Swaps every mesh under the {@link SIGHT_SKIN} groups for its outline while the view is on, and puts everything
 * back when it goes off. The meshes stay in place, unseen, so furniture can still be picked and moved. Models load
 * late and furniture changes, so it looks again every second rather than once.
 */
function MatrixSkin() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const skinned = new Set<Skinned>();
    const scale = new THREE.Vector3();
    const apply = () => {
      const meshes: Skinned[] = [];
      scene.traverse((o) => {
        if (o.name !== SIGHT_SKIN) return;
        o.traverse((m) => {
          const mesh = m as Skinned;
          if (mesh.isMesh && !(mesh as unknown as THREE.InstancedMesh).isInstancedMesh) meshes.push(mesh);
        });
      });
      for (const mesh of meshes) {
        if (mesh.material !== HIDDEN) {
          // New, or React handed it a fresh material since: keep that one to put back.
          mesh.userData.sightWas = mesh.material;
          mesh.material = HIDDEN;
        }
        if (mesh.userData.sightShadow === undefined) mesh.userData.sightShadow = mesh.castShadow;
        mesh.castShadow = false;
        if (mesh.userData.sightGeo !== mesh.geometry) {
          if (mesh.userData.sightLine) mesh.remove(mesh.userData.sightLine);
          mesh.getWorldScale(scale);
          const line = new THREE.LineSegments(edgesOf(mesh.geometry), dashFor(Math.max(scale.x, scale.y, scale.z)));
          line.computeLineDistances();
          line.raycast = () => {};
          mesh.add(line);
          mesh.userData.sightLine = line;
          mesh.userData.sightGeo = mesh.geometry;
        }
        skinned.add(mesh);
      }
    };
    apply();
    const timer = window.setInterval(apply, 1000);
    return () => {
      window.clearInterval(timer);
      for (const mesh of skinned) {
        if (mesh.userData.sightWas) mesh.material = mesh.userData.sightWas;
        if (mesh.userData.sightShadow !== undefined) mesh.castShadow = mesh.userData.sightShadow;
        if (mesh.userData.sightLine) mesh.remove(mesh.userData.sightLine);
        delete mesh.userData.sightWas;
        delete mesh.userData.sightShadow;
        delete mesh.userData.sightLine;
        delete mesh.userData.sightGeo;
      }
    };
  }, [scene]);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// The areas with someone in them

/** How strongly an occupied area's floor and outline show; they ease in and out over about half a second. */
const AREA_FILL = 0.2;
const AREA_EDGE = 0.75;

/** The three areas, each lit from the floor while a person any sensor sees stands in it. */
function Occupied() {
  return (
    <>
      {(Object.keys(AREAS) as Area[]).map((a) => (
        <AreaGlow key={a} area={a} />
      ))}
    </>
  );
}

function AreaGlow({ area }: { area: Area }) {
  const { x0, x1, z0, z1 } = AREAS[area];
  const fill = useRef<THREE.MeshBasicMaterial>(null);
  const outline = useMemo(() => {
    const y = 0.014;
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y, z0),
      new THREE.Vector3(x1, y, z0),
      new THREE.Vector3(x1, y, z1),
      new THREE.Vector3(x0, y, z1),
      new THREE.Vector3(x0, y, z0),
    ]);
    const line = new THREE.Line(
      g,
      new THREE.LineBasicMaterial({ color: BRIGHT, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    line.raycast = () => {};
    return line;
  }, [x0, x1, z0, z1]);
  useEffect(
    () => () => {
      outline.geometry.dispose();
      (outline.material as THREE.Material).dispose();
    },
    [outline],
  );

  useFrame((_, dt) => {
    const someone = useSensorStore.getState().home?.people.some((p) => areaOf(p.x, p.z) === area) ?? false;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 6);
    const m = fill.current;
    if (m) m.opacity += ((someone ? AREA_FILL : 0) - m.opacity) * k;
    const e = outline.material as THREE.LineBasicMaterial;
    e.opacity += ((someone ? AREA_EDGE : 0) - e.opacity) * k;
  });

  return (
    <group>
      <mesh position={[(x0 + x1) / 2, 0.012, (z0 + z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0} raycast={() => {}}>
        <planeGeometry args={[x1 - x0, z1 - z0]} />
        <meshBasicMaterial ref={fill} color={GREEN} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <primitive object={outline} renderOrder={1} />
    </group>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The fabric

/** One sensor's view of the points: straight-line distance to each, and how far inside its edge it is (0 to 1). */
type View = { number: number; reach: Float32Array; inside: Float32Array };

type Grid = {
  cols: number;
  rows: number;
  /** Each point's resting place on the floor. */
  x: Float32Array;
  z: Float32Array;
  /** Where each point sits in each sensor's range radar's view. */
  views: View[];
  /** The pull being eased towards, and where it has got to. */
  depth: Float32Array;
  pullX: Float32Array;
  pullZ: Float32Array;
  geometry: THREE.BufferGeometry;
};

/** The fabric, with no sensor looking at it yet. */
function buildGrid(): Omit<Grid, 'views'> {
  const cols = Math.ceil((IN_X1 - IN_X0) / STEP) + 1;
  const rows = Math.ceil((IN_Z1 - IN_Z0) / STEP) + 1;
  const n = cols * rows;
  const x = new Float32Array(n);
  const z = new Float32Array(n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      x[i] = Math.min(IN_X1, IN_X0 + c * STEP);
      z[i] = Math.min(IN_Z1, IN_Z0 + r * STEP);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c + 1 < cols) index.push(i, i + 1);
      if (r + 1 < rows) index.push(i, i + cols);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  // Four per point: the last is how visible the line is there, faint outside what the radar covers.
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  geometry.setIndex(index);
  return {
    cols,
    rows,
    x,
    z,
    depth: new Float32Array(n),
    pullX: new Float32Array(n),
    pullZ: new Float32Array(n),
    geometry,
  };
}

/** How far each point of the fabric is from a sensor hanging at `sensor`, and whether it can see there. */
function viewFrom(number: number, sensor: Place, { x, z }: Pick<Grid, 'x' | 'z'>): View {
  const drop = sensor.height - FABRIC_Y;
  const ahead = { x: Math.cos(sensor.facing), z: Math.sin(sensor.facing) };
  const reach = new Float32Array(x.length);
  const inside = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - sensor.x;
    const dz = z[i] - sensor.z;
    const d = Math.hypot(dx, dz);
    const angle = Math.acos(Math.max(-1, Math.min(1, (dx * ahead.x + dz * ahead.z) / (d || 1))));
    reach[i] = Math.hypot(d, drop);
    // Fades out over the last 12 degrees of the view, so the edge is soft rather than a cliff.
    inside[i] = Math.max(0, Math.min(1, (RANGE_HALF - angle) / 0.21));
  }
  return { number, reach, inside };
}

/** A gate's echo, 0 to 1, read between two gates so the bands blend into each other. */
function echoAt(r: number, gate: number, move: Array<number | null>, still: Array<number | null>): number {
  const g = r / gate - 0.5;
  if (g < -0.5 || g > move.length - 0.5) return 0;
  const lo = Math.max(0, Math.floor(g));
  const hi = Math.min(move.length - 1, lo + 1);
  const t = Math.max(0, Math.min(1, g - lo));
  // Something moving bends the fabric more than the still echo of the furniture.
  const at = (k: number) => 0.6 * ((move[k] ?? 0) / 100) + 0.4 * ((still[k] ?? 0) / 100);
  return Math.min(1, at(lo) * (1 - t) + at(hi) * t);
}

function Fabric() {
  // Each place stays the same object while its sensor hangs there, so the views are worked out again only after a move.
  const numbers = useSensorStore(useShallow((s) => s.home?.sensors.map((o) => o.number) ?? []));
  const places = useSensorStore(useShallow((s) => s.home?.sensors.map((o) => o.place) ?? []));
  const cloth = useMemo(buildGrid, []);
  const grid = useMemo<Grid>(
    () => ({ ...cloth, views: places.flatMap((p, i) => (p ? [viewFrom(numbers[i], p, cloth)] : [])) }),
    [cloth, numbers, places],
  );
  const line = useMemo(
    () =>
      new THREE.LineSegments(
        cloth.geometry,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
      ),
    [cloth],
  );
  useEffect(
    () => () => {
      cloth.geometry.dispose();
      (line.material as THREE.Material).dispose();
    },
    [cloth, line],
  );
  line.raycast = () => {};
  line.frustumCulled = false;

  const color = useMemo(() => new THREE.Color(), []);

  useFrame((_, dt) => {
    const home = useSensorStore.getState().home;
    const people = home?.people ?? [];
    // Only the sensors that answer: one that is off neither bends the fabric nor lights the floor it would cover.
    const looking = grid.views.flatMap((view) => {
      const range = home?.sensors.find((s) => s.number === view.number)?.range;
      return range ? [{ view, range }] : [];
    });
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 6);
    const pos = grid.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = grid.geometry.getAttribute('color') as THREE.BufferAttribute;
    const n = grid.x.length;
    const twoSigma2 = 2 * PERSON_SIGMA * PERSON_SIGMA;

    for (let i = 0; i < n; i++) {
      let depth = 0;
      let px = 0;
      let pz = 0;
      let inside = 0;
      let echo = 0;
      for (const { view, range } of looking) {
        const v = view.inside[i];
        if (v <= 0) continue;
        inside = Math.max(inside, v);
        echo = Math.max(echo, v * echoAt(view.reach[i], range.gate, range.moveGates, range.stillGates));
      }
      depth += ECHO_DEPTH * echo;
      for (const p of people) {
        const dx = grid.x[i] - p.x;
        const dz = grid.z[i] - p.z;
        const w = Math.exp(-(dx * dx + dz * dz) / twoSigma2);
        depth += PERSON_DEPTH * w;
        // Draw the lines in towards the person, like a weight on a sheet.
        px -= dx * 0.45 * w;
        pz -= dz * 0.45 * w;
      }
      depth = Math.min(depth, FABRIC_Y - 0.03);
      grid.depth[i] += (depth - grid.depth[i]) * k;
      grid.pullX[i] += (px - grid.pullX[i]) * k;
      grid.pullZ[i] += (pz - grid.pullZ[i]) * k;
      pos.setXYZ(i, grid.x[i] + grid.pullX[i], FABRIC_Y - grid.depth[i], grid.z[i] + grid.pullZ[i]);
      color.copy(DIM).lerp(BRIGHT, Math.min(1, grid.depth[i] / 0.3));
      // Calm where nothing echoes, so the outlines still read; bright where the fabric bends.
      col.setXYZW(i, color.r, color.g, color.b, 0.1 + 0.35 * inside + 0.55 * Math.min(1, grid.depth[i] / 0.15));
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  });

  return <primitive object={line} renderOrder={2} />;
}
