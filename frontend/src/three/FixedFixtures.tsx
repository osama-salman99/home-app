import { useMemo } from 'react';
import * as THREE from 'three';
import { MeshReflectorMaterial, RoundedBox } from '@react-three/drei';
import { CEILING_HEIGHT } from '../lib/dimensions';
import { APARTMENT, type Fixture } from '../lib/apartment';
import { sharedTextures } from '../lib/textures';
import { useSceneSun } from '../state/sunClock';
import { isPhoneViewport } from '../lib/device';
import {
  DISHWASHER,
  DRYER,
  KITCHEN_TOP,
  STACK_KIT,
  WASHER,
  WORKTOP_THICKNESS,
  WORKTOP_UNDERSIDE,
  kitchenRunLayout,
  laundryLayout,
} from '../lib/fixtureBlocks';

type Of<T extends Fixture['type']> = Extract<Fixture, { type: T }>;
const FIXTURES = APARTMENT.fixtures;
const LIGHTS = FIXTURES.filter((f): f is Of<'ceilingLight'> => f.type === 'ceilingLight');

/**
 * The light of the flush ceiling fittings that are not switched from outside (their fittings are drawn with the
 * fixtures below). Kept apart from them because the fixtures are built a turn after the room
 * (three/buildTurns.tsx), and a light arriving later would rebuild every material in the scene.
 */
export function BathroomCeilingLight() {
  const day = useSceneSun().day;
  return (
    <>
      {LIGHTS.map((f, i) => (
        <pointLight key={i} position={[f.x, CEILING_HEIGHT - 0.1, f.z]} intensity={3.2 * day} distance={4.6} decay={1.5} color="#fff4e2" />
      ))}
    </>
  );
}

/** The fitted fixtures, from the apartment file: kitchen, sanitary fittings, radiators. */
export function FixedFixtures() {
  return (
    <group>
      {FIXTURES.map((f, i) => {
        switch (f.type) {
          case 'kitchenRun':
            return <KitchenRun key={i} f={f} />;
          case 'shower':
            return <ShowerRecess key={i} f={f} />;
          case 'basin':
            return <Basin key={i} x={f.x} z={f.z} w={f.w} d={f.d} rimY={f.rimY ?? 0.85} />;
          case 'mirror':
            return <BathroomMirror key={i} x={f.x} y={f.y} z={f.z} w={f.w} h={f.h} />;
          case 'wc':
            return <WallHungWc key={i} x={f.x} z={f.z} />;
          case 'rollHolder':
            return <RollHolder key={i} f={f} />;
          case 'washer':
            return <Washer key={i} f={f} />;
          case 'radiator':
            return <PanelRadiator key={i} position={[f.x, f.y, f.z]} length={f.length} height={f.height} depth={f.depth ?? 0.1} facing={f.facing ?? 1} />;
          case 'ceilingLight':
            return <FlushCeilingLight key={i} f={f} />;
          default:
            return null;
        }
      })}
    </group>
  );
}

/**
 * A straight kitchen run against the wall at x1 (its back), 600 deep, the tall unit at the z2 end (lib/fixtureBlocks.ts
 * has the order). As in the photos: white slab fronts with long steel bar handles on a recessed dark plinth (a
 * 300 drawer-and-door, a 600 door under the hob, a 450 drawer-and-door, a 450 door under the sink), a black
 * worktop running on over the dishwasher to an end panel, warm grey square tiles up to wall units that run the
 * whole worktop's length, and a tall unit of fridge, built-in microwave and a top cupboard.
 */
function KitchenRun({ f }: { f: Of<'kitchenRun'> }) {
  const tex = sharedTextures();
  const x0 = f.x1;
  const x1 = f.x2;
  const counterDepth = x1 - x0;
  const counterMidX = x0 + counterDepth / 2;
  const counterTopY = WORKTOP_UNDERSIDE + WORKTOP_THICKNESS / 2;
  const L = kitchenRunLayout(f);
  const { zEnd, fridgeZ0, hobZ0, hobZ1, sinkZ0, sinkZ1, dwZ0, dwZ1, panelZ0, panelZ1 } = L;
  const hobZ = (hobZ0 + hobZ1) / 2;
  const sinkZ = (sinkZ0 + sinkZ1) / 2;
  const baseZ0 = dwZ1;
  const baseZ1 = fridgeZ0;
  const baseMidZ = (baseZ0 + baseZ1) / 2;
  const baseZLen = baseZ1 - baseZ0;
  const plinth = 0.11;
  const topZ0 = panelZ0;
  const upperUnderside = 1.62;
  const upperTop = KITCHEN_TOP;
  const upperDepth = 0.35;
  const splashMidZ = (topZ0 + fridgeZ0) / 2;
  const splashZLen = fridgeZ0 - topZ0;
  const splashH = upperUnderside - counterTopY;
  // The tile sheet is 600 mm square: repeat it to the splashback's own size so the tiles stay square.
  const splashTex = useMemo(() => {
    const t = tex.splashback?.clone();
    if (t) {
      t.repeat.set(splashZLen / 0.6, splashH / 0.6);
      t.needsUpdate = true;
    }
    return t;
  }, [tex.splashback, splashZLen, splashH]);

  // Base fronts from the tall unit outwards: [width, has a drawer on top].
  const baseFronts: [number, boolean][] = [
    [fridgeZ0 - hobZ1, true],
    [hobZ1 - hobZ0, false],
    [hobZ0 - sinkZ1, true],
    [sinkZ1 - sinkZ0, false],
  ];
  const fronts: { z0: number; z1: number; y0: number; y1: number; handleY: number }[] = [];
  {
    let z = fridgeZ0;
    for (const [w, drawer] of baseFronts) {
      if (w <= 0.01) continue;
      const z0 = z - w;
      const y0 = plinth;
      const y1 = WORKTOP_UNDERSIDE;
      if (drawer) {
        const split = y1 - 0.17;
        fronts.push({ z0, z1: z, y0: split, y1, handleY: y1 - 0.05 });
        fronts.push({ z0, z1: z, y0, y1: split, handleY: split - 0.05 });
      } else {
        fronts.push({ z0, z1: z, y0, y1, handleY: y1 - 0.05 });
      }
      z = z0;
    }
  }
  // Wall-unit doors over the same divisions, and one over the dishwasher and the end panel; handles low down.
  const upperBreaks = [fridgeZ0, hobZ1, hobZ0, sinkZ1, sinkZ0, topZ0].filter(
    (z, i, a) => i === 0 || a[i - 1] - z > 0.01,
  );
  const front = (z0: number, z1: number, y0: number, y1: number, fx: number, key: string) => (
    <mesh key={key} position={[fx, (y0 + y1) / 2, (z0 + z1) / 2]} castShadow>
      <boxGeometry args={[0.018, y1 - y0 - 0.004, z1 - z0 - 0.004]} />
      <meshStandardMaterial color="#f4f3ef" roughness={0.5} />
    </mesh>
  );
  const bar = (y: number, z: number, len: number, fx: number, key: string, vertical = false) => (
    <mesh key={key} position={[fx + 0.02, y, z]}>
      <boxGeometry args={vertical ? [0.014, len, 0.014] : [0.014, 0.014, len]} />
      <meshStandardMaterial color="#b9bcbf" metalness={0.75} roughness={0.3} />
    </mesh>
  );
  const shell = '#d8d5cd';
  const tallZ = (fridgeZ0 + zEnd) / 2;
  const tallW = zEnd - fridgeZ0;
  const fridgeTop = 1.05;
  const mwY0 = 1.07;
  const mwY1 = 1.6;
  return (
    <group>
      {/* base carcasses, a shade darker than the fronts so the joints between doors read */}
      <mesh position={[counterMidX - 0.02, (plinth + WORKTOP_UNDERSIDE) / 2, baseMidZ]} receiveShadow>
        <boxGeometry args={[counterDepth - 0.04, WORKTOP_UNDERSIDE - plinth, baseZLen]} />
        <meshStandardMaterial color={shell} roughness={0.6} />
      </mesh>
      {fronts.map((fr, i) => front(fr.z0, fr.z1, fr.y0, fr.y1, x1 - 0.031, `bf${i}`))}
      {fronts.map((fr, i) => bar(fr.handleY, (fr.z0 + fr.z1) / 2, Math.min(0.4, fr.z1 - fr.z0 - 0.08), x1 - 0.031, `bh${i}`))}
      {/* recessed dark plinth under the units */}
      <mesh position={[counterMidX - 0.03, plinth / 2, baseMidZ]}>
        <boxGeometry args={[counterDepth - 0.1, plinth, baseZLen]} />
        <meshStandardMaterial color="#232528" roughness={0.6} />
      </mesh>
      <RoundedBox
        args={[counterDepth, WORKTOP_THICKNESS, fridgeZ0 - topZ0]}
        radius={0.01}
        position={[counterMidX, counterTopY, (topZ0 + fridgeZ0) / 2]}
        castShadow
      >
        <meshStandardMaterial map={tex.countertop} roughness={0.25} metalness={0.1} />
      </RoundedBox>
      {/* The worktop's end panel down to the floor at the open end, which is how the run ends. */}
      <mesh position={[counterMidX, WORKTOP_UNDERSIDE / 2, (panelZ0 + panelZ1) / 2]} castShadow receiveShadow>
        <boxGeometry args={[counterDepth, WORKTOP_UNDERSIDE, panelZ1 - panelZ0]} />
        <meshStandardMaterial color="#f2f1ec" roughness={0.55} />
      </mesh>
      {/* the dark back and floor of the dishwasher's space, seen in the gap over the machine */}
      <mesh position={[x0 + 0.01, WORKTOP_UNDERSIDE / 2, (dwZ0 + dwZ1) / 2]}>
        <boxGeometry args={[0.02, WORKTOP_UNDERSIDE, dwZ1 - dwZ0]} />
        <meshStandardMaterial color="#2a2c2f" roughness={0.8} />
      </mesh>
      <Dishwasher front={x1} z0={dwZ0} z1={dwZ1} />
      {/* splashback: square 150 tiles, stack bond, the worktop's whole length up to the wall units */}
      <mesh position={[x0 + 0.02, counterTopY + splashH / 2, splashMidZ]}>
        <boxGeometry args={[0.03, splashH, splashZLen]} />
        <meshStandardMaterial map={splashTex} roughness={0.35} />
      </mesh>
      {/* wall units, end panel to tall unit, stopping short of the ceiling */}
      <mesh position={[x0 + upperDepth / 2, (upperUnderside + upperTop) / 2, splashMidZ]} castShadow>
        <boxGeometry args={[upperDepth - 0.02, upperTop - upperUnderside, splashZLen]} />
        <meshStandardMaterial color={shell} roughness={0.6} />
      </mesh>
      {upperBreaks.slice(1).map((z0, i) => {
        const z1 = upperBreaks[i];
        return [
          front(z0, z1, upperUnderside, upperTop, x0 + upperDepth - 0.011, `uf${i}`),
          bar(upperUnderside + 0.05, (z0 + z1) / 2, Math.min(0.4, z1 - z0 - 0.08), x0 + upperDepth - 0.011, `uh${i}`),
        ];
      })}
      {/* slim stainless extractor hood, under the wall unit over the hob */}
      <mesh position={[x0 + 0.2, upperUnderside - 0.03, hobZ]}>
        <boxGeometry args={[0.4, 0.06, 0.6]} />
        <meshStandardMaterial color="#c7c9cc" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* ---- tall unit in the corner at the run's z2 end: fridge, built-in microwave, top cupboard ---- */}
      <mesh position={[counterMidX - 0.01, upperTop / 2, tallZ]} castShadow receiveShadow>
        <boxGeometry args={[counterDepth - 0.02, upperTop, tallW]} />
        <meshStandardMaterial color={shell} roughness={0.6} />
      </mesh>
      {front(fridgeZ0, zEnd, plinth, fridgeTop, x1 - 0.011, 'fridge')}
      {bar(fridgeTop - 0.2, fridgeZ0 + 0.05, 0.3, x1 - 0.011, 'fridgeH', true)}
      <mesh position={[counterMidX - 0.03, plinth / 2, tallZ]}>
        <boxGeometry args={[counterDepth - 0.1, plinth, tallW]} />
        <meshStandardMaterial color="#232528" roughness={0.6} />
      </mesh>
      {/* microwave: stainless face, dark door glass, a control strip at the wall side */}
      <mesh position={[x1 - 0.011, (mwY0 + mwY1) / 2, tallZ]}>
        <boxGeometry args={[0.018, mwY1 - mwY0 - 0.006, tallW - 0.006]} />
        <meshStandardMaterial color="#b7babd" metalness={0.65} roughness={0.32} />
      </mesh>
      <mesh position={[x1 - 0.001, (mwY0 + mwY1) / 2 + 0.01, tallZ + 0.06]}>
        <boxGeometry args={[0.004, mwY1 - mwY0 - 0.14, tallW - 0.24]} />
        <meshStandardMaterial color="#141518" roughness={0.15} />
      </mesh>
      <mesh position={[x1 - 0.001, (mwY0 + mwY1) / 2 + 0.01, fridgeZ0 + 0.06]}>
        <boxGeometry args={[0.004, mwY1 - mwY0 - 0.14, 0.06]} />
        <meshStandardMaterial color="#26282c" roughness={0.3} />
      </mesh>
      {front(fridgeZ0, zEnd, mwY1 + 0.02, upperTop, x1 - 0.011, 'tallTop')}
      {bar(mwY1 + 0.08, tallZ, 0.36, x1 - 0.011, 'tallTopH')}
      {/* sink: single bowl with a gooseneck mixer */}
      <mesh position={[counterMidX, counterTopY + 0.025, sinkZ]}>
        <boxGeometry args={[0.4, 0.02, 0.42]} />
        <meshStandardMaterial color="#cfd2d4" metalness={0.7} roughness={0.25} />
      </mesh>
      <mesh position={[x0 + 0.09, counterTopY + 0.13, sinkZ]}>
        <cylinderGeometry args={[0.018, 0.018, 0.26, 12]} />
        <meshStandardMaterial color="#c2c6c9" metalness={0.8} roughness={0.2} />
      </mesh>
      {/* induction hob */}
      <mesh position={[counterMidX, counterTopY + 0.022, hobZ]}>
        <boxGeometry args={[0.5, 0.015, 0.56]} />
        <meshStandardMaterial color="#111214" roughness={0.2} />
      </mesh>
    </group>
  );
}

/**
 * A walk-in shower recess, walled on three sides and open on the fourth: the room's own floor tile running
 * straight into it with a flush square gully, a 12 mm step for the fall to the drain, and the fittings on its
 * x1 wall.
 */
function ShowerRecess({ f }: { f: Of<'shower'> }) {
  const tex = sharedTextures();
  const { x1: x0, x2: x1, z1: z0, z2: z1 } = f;
  return (
    <group>
      <mesh
        position={[(x0 + x1) / 2, 0.008, (z0 + z1) / 2]}
        receiveShadow
      >
        <boxGeometry args={[x1 - x0, 0.012, z1 - z0]} />
        <meshStandardMaterial map={tex.tile} color="#e7e6e2" roughness={0.35} />
      </mesh>
      {/* square stainless gully over the drain */}
      <group position={[x0 + 0.15, 0.015, z1 - 0.12]}>
        <mesh>
          <boxGeometry args={[0.1, 0.008, 0.1]} />
          <meshStandardMaterial color="#aeb2b5" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.001, 0]}>
          <boxGeometry args={[0.072, 0.009, 0.072]} />
          <meshStandardMaterial color="#8f9498" metalness={0.6} roughness={0.5} />
        </mesh>
      </group>
      <ShowerFittings x={x0} z={z1 - 0.35} />
    </group>
  );
}

/** A roll holder on a wall at x, the arm reaching along +X. */
function RollHolder({ f }: { f: Of<'rollHolder'> }) {
  return (
    <group position={[f.x, f.y, f.z]}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.008, 0.008, 0.016, 8]} />
        <meshStandardMaterial color="#c2c6c9" metalness={0.75} roughness={0.25} />
      </mesh>
      <mesh position={[0.022, 0, 0]}>
        <boxGeometry args={[0.03, 0.012, 0.14]} />
        <meshStandardMaterial color="#c2c6c9" metalness={0.75} roughness={0.25} />
      </mesh>
    </group>
  );
}

const APPLIANCE_WHITE = '#f3f3f1';
const APPLIANCE_BLACK = '#121315';

/** A round front-loader door facing −X, standing `bulge` proud of the front at `x`. */
function RoundDoor({ x, y, r, bulge, glass }: { x: number; y: number; r: number; bulge: number; glass: boolean }) {
  return (
    <group position={[x, y, 0]}>
      <mesh position={[-bulge / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[r, r, bulge, 40]} />
        <meshStandardMaterial color={APPLIANCE_BLACK} roughness={0.25} metalness={0.2} />
      </mesh>
      <mesh position={[-bulge - 0.002, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[r * 0.72, r * 0.72, 0.004, 40]} />
        {glass ? (
          <meshStandardMaterial color="#1c2024" roughness={0.08} metalness={0.4} />
        ) : (
          <meshStandardMaterial color="#1d1e21" roughness={0.45} metalness={0.1} />
        )}
      </mesh>
    </group>
  );
}

/** The control panel along the top of a machine's front: a drawer on the left, a dial, a dark display. */
function MachinePanel({ x, y, w }: { x: number; y: number; w: number }) {
  return (
    <group position={[x, y, 0]}>
      <mesh position={[-0.003, 0, -w / 2 + 0.11]}>
        <boxGeometry args={[0.006, 0.075, 0.19]} />
        <meshStandardMaterial color="#e4e4e1" roughness={0.4} />
      </mesh>
      <mesh position={[-0.012, 0, -0.02]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.03, 0.03, 0.024, 24]} />
        <meshStandardMaterial color="#d9dadb" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[-0.002, 0, w / 2 - 0.16]}>
        <boxGeometry args={[0.004, 0.05, 0.22]} />
        <meshStandardMaterial color="#1b1d20" roughness={0.2} />
      </mesh>
    </group>
  );
}

/** One white front-loader, its front facing −X: body `d` deep from `cx`, standing on `base`. */
function FrontLoader({ cx, base, h, w, d, door, glass }: { cx: number; base: number; h: number; w: number; d: number; door: number; glass: boolean }) {
  return (
    <group position={[cx, base, 0]}>
      <RoundedBox args={[d, h, w]} radius={0.012} position={[0, h / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={APPLIANCE_WHITE} roughness={0.35} metalness={0.05} />
      </RoundedBox>
      <MachinePanel x={-d / 2} y={h - 0.06} w={w} />
      <RoundDoor x={-d / 2} y={h * 0.53} r={0.245} bulge={door} glass={glass} />
    </group>
  );
}

/** The washing machine, and the dryer on it when there is one, standing on a stacking piece (lib/fixtureBlocks.ts). */
function Washer({ f }: { f: Of<'washer'> }) {
  const l = laundryLayout(f);
  return (
    <group position={[0, 0, f.z]}>
      <FrontLoader cx={l.washerX} base={0} h={WASHER.h} w={WASHER.w} d={WASHER.d} door={WASHER.door} glass />
      {f.dryer && (
        <>
          {/* the stacking piece, its pull-out shelf's front edge showing */}
          <mesh position={[l.back - STACK_KIT.d / 2, l.kitBase + STACK_KIT.h / 2, 0]} castShadow>
            <boxGeometry args={[STACK_KIT.d, STACK_KIT.h, STACK_KIT.w]} />
            <meshStandardMaterial color="#ececea" roughness={0.45} />
          </mesh>
          <mesh position={[l.back - STACK_KIT.d - 0.002, l.kitBase + STACK_KIT.h / 2, 0]}>
            <boxGeometry args={[0.004, 0.014, 0.47]} />
            <meshStandardMaterial color="#9b9d9f" roughness={0.4} />
          </mesh>
          <FrontLoader cx={l.dryerX} base={l.dryerBase} h={DRYER.h} w={DRYER.w} d={DRYER.d} door={DRYER.door} glass={false} />
        </>
      )}
    </group>
  );
}

/**
 * A freestanding stainless 60 cm dishwasher in its space under the worktop, its front flush with the run's at
 * `front` (facing +X): a dark control strip along the top of the door, a bar handle, a recessed kick plate.
 */
function Dishwasher({ front, z0, z1 }: { front: number; z0: number; z1: number }) {
  const w = Math.min(DISHWASHER.w, z1 - z0 - 0.004);
  const { h, d } = DISHWASHER;
  const kick = 0.08;
  const cx = front - d / 2;
  const z = (z0 + z1) / 2;
  return (
    <group position={[cx, 0, z]}>
      <mesh position={[0, kick + (h - kick) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[d, h - kick, w]} />
        <meshStandardMaterial color="#b9bcbe" metalness={0.75} roughness={0.32} />
      </mesh>
      <mesh position={[-0.03, kick / 2, 0]}>
        <boxGeometry args={[d - 0.06, kick, w - 0.01]} />
        <meshStandardMaterial color="#2a2c2f" roughness={0.6} />
      </mesh>
      <mesh position={[d / 2 + 0.002, h - 0.035, 0]}>
        <boxGeometry args={[0.004, 0.05, w - 0.02]} />
        <meshStandardMaterial color="#1b1d20" roughness={0.25} />
      </mesh>
      <mesh position={[d / 2 + 0.014, h - 0.1, 0]}>
        <boxGeometry args={[0.02, 0.018, 0.34]} />
        <meshStandardMaterial color="#d5d8da" metalness={0.85} roughness={0.2} />
      </mesh>
    </group>
  );
}

/**
 * A flush ceiling light, on whenever anyone is in the room. Without it a windowless room gets only the sky
 * environment, which has nothing above the room, so every upward-facing surface shades a cold grey however white
 * it is. It isn't switched from outside, so after dark it is drawn off with the rest of the flat; the light fades
 * rather than unmounting, as adding or removing a light rebuilds every material.
 */
function FlushCeilingLight({ f }: { f: Of<'ceilingLight'> }) {
  const day = useSceneSun().day;
  return (
    <group position={[f.x, CEILING_HEIGHT, f.z]}>
      <mesh position={[0, -0.022, 0]}>
        <cylinderGeometry args={[0.13, 0.14, 0.045, 24]} />
        <meshStandardMaterial color="#f6f5f2" roughness={0.4} emissive="#fff6e6" emissiveIntensity={0.45 * day} />
      </mesh>
    </group>
  );
}

/** The sanitaryware white and the chrome, shared so the three fittings cannot drift apart. */
const CERAMIC = '#fbfbfa';
const CHROME = '#c6cacd';

function Chrome({ rough = 0.22 }: { rough?: number }) {
  return <meshStandardMaterial color={CHROME} metalness={0.85} roughness={rough} />;
}

/**
 * Glazed sanitary ware. The environment map has to be held back: at ceramic's real gloss the sky
 * dominates the shading and white porcelain renders a cold grey-blue, which is exactly how the
 * basin first came out.
 */
function CeramicMat({ rough = 0.22, env = 0.4 }: { rough?: number; env?: number }) {
  return <meshStandardMaterial color={CERAMIC} roughness={rough} metalness={0.02} envMapIntensity={env} />;
}

/**
 * Plan outline of the basin: flat against the wall, straight down both sides for the first ~40 % of
 * the depth, then a broad rounded front. A plain half-ellipse (the first attempt) comes out
 * pointed, like a teardrop — no basin is that shape.
 */
function basinOutline(hw: number, d: number): THREE.Shape {
  const straight = d * 0.42;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw, straight);
  s.quadraticCurveTo(hw, d, 0, d);
  s.quadraticCurveTo(-hw, d, -hw, straight);
  s.lineTo(-hw, 0);
  return s;
}

/**
 * Wall-hung basin with a half-round front: no pedestal, no
 * cabinet, a raised tap deck at the back with a single-lever chrome mixer, a chrome grid waste, and
 * the bottle trap on show underneath. It was two white boxes.
 *
 * The plan outline is `w` × `d` (560 × 500, say), flat against the wall and a
 * half-ellipse at the front. That outline is extruded with a bevel so the rim is rounded, and it
 * carries the bowl opening as a hole, so the bevel rounds the inside of the rim as well. The bowl
 * itself is a squashed hemisphere seen from inside, with a slightly larger one outside it for the
 * belly you actually see from across the room.
 *
 * `z` is the finished face of the wall; the basin projects into the room along +Z.
 */
function Basin({ x, z, w, d, rimY }: { x: number; z: number; w: number; d: number; rimY: number }) {
  const hw = w / 2;
  // The bowl: inset from the rim all round, and pushed forward of the tap deck at the back.
  const deck = 0.1;
  const bowlZ = deck + (d - deck) / 2 - 0.01;
  const bowlRx = hw - 0.055;
  const bowlRz = (d - deck) / 2 - 0.035;

  const rim = useMemo(() => {
    const s = basinOutline(hw, d);
    const hole = new THREE.Path();
    hole.absellipse(0, bowlZ, bowlRx, bowlRz, 0, Math.PI * 2, false);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.038,
      bevelEnabled: true,
      bevelThickness: 0.011,
      bevelSize: 0.011,
      bevelSegments: 3,
      curveSegments: 28,
    });
    // Lay the outline down so it becomes the plan. It has to be +90°, not −90°: that is what sends
    // the shape's own y (the basin's depth) to world +Z, out into the room. The other way round puts
    // the whole rim inside the wall, which is exactly how it first came out.
    g.rotateX(Math.PI / 2);
    return g;
  }, [hw, d, bowlZ, bowlRx, bowlRz]);

  // The belly is the SAME outline, inset — an ellipsoid instead (the first attempt) is wider than
  // the rim halfway back and shows as two white crescents sticking out past it. A fat bevel at both
  // ends of the extrusion is what rounds the underside.
  const belly = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(basinOutline(hw - 0.032, d - 0.042), {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.032,
      bevelSegments: 5,
      curveSegments: 28,
    });
    g.rotateX(Math.PI / 2);
    return g;
  }, [hw, d]);

  const spout = useMemo(() => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.088, 0),
      new THREE.Vector3(0, 0.126, 0.012),
      new THREE.Vector3(0, 0.138, 0.048),
      new THREE.Vector3(0, 0.128, 0.082),
      new THREE.Vector3(0, 0.112, 0.096),
    ]);
    return new THREE.TubeGeometry(c, 28, 0.013, 14, false);
  }, []);

  return (
    <group position={[x, 0, z]}>
      {/* The rim's top face is horizontal, so at ceramic gloss it mirrors the sky and reads blue-grey
          however white the colour is. It needs the environment held back further than the rest. */}
      <mesh geometry={rim} position={[0, rimY, 0]} castShadow receiveShadow>
        <CeramicMat rough={0.32} env={0.14} />
      </mesh>
      {/* The belly's top is a flat plate — it has to sit low enough that the bowl below covers it,
          or you look down through the rim's opening straight onto it and the bowl reads as a flat
          white ellipse with no depth at all. */}
      <mesh geometry={belly} position={[0, rimY - 0.075, 0]} castShadow>
        <CeramicMat rough={0.26} env={0.3} />
      </mesh>
      {/* the bowl, seen from inside; a shade wider than the rim's opening so the rim hides its edge */}
      <mesh position={[0, rimY - 0.028, bowlZ]} scale={[bowlRx + 0.014, 0.12, bowlRz + 0.014]}>
        <sphereGeometry args={[1, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color="#f6f6f4" roughness={0.24} envMapIntensity={0.3} side={THREE.DoubleSide} />
      </mesh>
      {/* chrome grid waste in the bottom of the bowl */}
      <mesh position={[0, rimY - 0.142, bowlZ]}>
        <cylinderGeometry args={[0.019, 0.019, 0.006, 16]} />
        <Chrome rough={0.3} />
      </mesh>
      {/* bottle trap and the pipe back into the wall */}
      <mesh position={[0, rimY - 0.245, bowlZ]}>
        <cylinderGeometry args={[0.026, 0.026, 0.135, 14]} />
        <Chrome rough={0.28} />
      </mesh>
      <mesh position={[0, rimY - 0.215, bowlZ / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.016, 0.016, bowlZ, 12]} />
        <Chrome rough={0.28} />
      </mesh>
      {/* single-lever mixer on the tap deck: round base, slim body, cast spout arching over the bowl */}
      <group position={[0, rimY + 0.016, 0.055]}>
        <mesh>
          <cylinderGeometry args={[0.027, 0.029, 0.018, 20]} />
          <Chrome />
        </mesh>
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[0.021, 0.024, 0.082, 20]} />
          <Chrome />
        </mesh>
        <mesh geometry={spout} castShadow>
          <Chrome />
        </mesh>
        <mesh position={[0, 0.104, -0.03]} rotation={[-0.28, 0, 0]}>
          <boxGeometry args={[0.017, 0.013, 0.072]} />
          <Chrome rough={0.18} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Wall-hung WC: a rounded pan cantilevered off the wall with a closed soft-close
 * lid, and a white dual-flush plate on the wall above — two round buttons, the small one left. The
 * cistern is concealed in the duct behind, which is why there is no visible box; the model used to
 * draw one, and a 850-tall slab against the wall is what a 1990s exposed cistern looks like.
 *
 * `z` is the finished face of the duct wall; the pan hangs off it into the room along −Z.
 */
function WallHungWc({ x, z }: { x: number; z: number }) {
  const seatY = 0.4;
  const proj = 0.54;

  // Pan, seat and lid all share one plan outline: narrow where it meets the wall, widest about
  // halfway out, closing to a rounded nose. A rounded BOX (what these were) reads as a capsule for
  // the pan and, for the lid, as a 360 × 460 flat slab with square corners — nothing like a WC.
  const [pan, seat, lid] = useMemo(() => {
    const shape = (hw: number, len: number) => {
      const back = hw * 0.66;
      const s = new THREE.Shape();
      s.moveTo(-back, 0);
      s.lineTo(back, 0);
      s.quadraticCurveTo(hw, -len * 0.28, hw, -len * 0.54);
      s.quadraticCurveTo(hw, -len, 0, -len);
      s.quadraticCurveTo(-hw, -len, -hw, -len * 0.54);
      s.quadraticCurveTo(-hw, -len * 0.28, -back, 0);
      return s;
    };
    // The outline runs to −y so that laying it down (+90° about X, as with the basin) sends it to
    // world −Z: out of the duct wall and into the room, which is the way the pan hangs.
    const lay = (s: THREE.Shape, o: THREE.ExtrudeGeometryOptions) => {
      const g = new THREE.ExtrudeGeometry(s, { ...o, bevelEnabled: true, bevelSegments: 4, curveSegments: 24 });
      g.rotateX(Math.PI / 2);
      return g;
    };
    return [
      lay(shape(0.18, proj), { depth: 0.11, bevelThickness: 0.05, bevelSize: 0.042 }),
      lay(shape(0.176, proj - 0.012), { depth: 0.014, bevelThickness: 0.006, bevelSize: 0.006 }),
      lay(shape(0.178, proj - 0.008), { depth: 0.014, bevelThickness: 0.006, bevelSize: 0.006 }),
    ];
  }, [proj]);

  return (
    <group position={[x, 0, z]}>
      {/* pan, hung off the wall with its top at seat height */}
      <mesh geometry={pan} position={[0, seatY - 0.05, 0]} castShadow receiveShadow>
        <CeramicMat rough={0.22} env={0.3} />
      </mesh>
      {/* seat ring on the pan, and the closed soft-close lid on top of that */}
      <mesh geometry={seat} position={[0, seatY + 0.024, 0]} castShadow>
        <meshStandardMaterial color="#f1f1ef" roughness={0.35} envMapIntensity={0.3} />
      </mesh>
      <mesh geometry={lid} position={[0, seatY + 0.044, 0]} castShadow>
        <meshStandardMaterial color="#f8f8f7" roughness={0.28} envMapIntensity={0.3} />
      </mesh>
      {/* dual-flush plate: white, landscape, the standard 212 × 142 */}
      <group position={[0, 1.02, -0.006]}>
        <mesh>
          <boxGeometry args={[0.212, 0.142, 0.012]} />
          <meshStandardMaterial color="#fafafa" roughness={0.3} />
        </mesh>
        {/* the two buttons have to sit PROUD of the plate, on its room side (−Z): at the plate's own
            depth they are swallowed by it and the plate reads as a blank white rectangle. */}
        <mesh position={[-0.038, -0.006, -0.0155]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 0.007, 20]} />
          <meshStandardMaterial color="#f0f0ef" roughness={0.4} />
        </mesh>
        <mesh position={[0.032, -0.006, -0.0155]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.033, 0.033, 0.007, 20]} />
          <meshStandardMaterial color="#f0f0ef" roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Shower fittings: an exposed single-lever mixer at about a metre with its
 * two wall unions, a slide rail above it carrying the handset, and the metal hose looping down from
 * the mixer and back up. That is the whole shower — there is no fixed rain head, which is what the
 * model drew (a 180 disc up at 2.0 with a box below it, i.e. a thermostatic bar shower).
 *
 * `x` is the finished face of the partition it is mounted on; everything projects into the room
 * along +X, and the mixer body runs along Z, parallel to the wall.
 */
function ShowerFittings({ x, z }: { x: number; z: number }) {
  const railY0 = 1.36;
  const railY1 = 2.04;
  const mixerY = 1.06;

  // The hose: out of the underside of the mixer, down into a loop, and back up to the handset. A
  // swept tube is what makes it read as a shower rather than two chrome cylinders on a wall.
  const hose = useMemo(() => {
    const p = [
      [0.055, mixerY - 0.055, 0],
      [0.075, mixerY - 0.2, 0.045],
      [0.105, mixerY - 0.3, 0.115],
      [0.085, mixerY - 0.17, 0.16],
      [0.06, mixerY + 0.2, 0.1],
      [0.056, railY1 - 0.25, 0.035],
      [0.058, railY1 - 0.115, 0.006],
    ].map(([a, b, c]) => new THREE.Vector3(a, b, c));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 48, 0.0075, 10, false);
  }, [mixerY, railY1]);

  return (
    <group position={[x, 0, z]}>
      {/* slide rail on its two brackets */}
      <mesh position={[0.045, (railY0 + railY1) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.011, 0.011, railY1 - railY0, 12]} />
        <Chrome />
      </mesh>
      {[railY0 + 0.02, railY1 - 0.02].map((y) => (
        <mesh key={y} position={[0.022, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, 0.044, 12]} />
          <Chrome />
        </mesh>
      ))}
      {/* Handset parked in the top holder. The lean has to be a good 55°, not a token 30°: any less
          and the spray face points at the ceiling, which is not where a shower aims. */}
      {/* The group is pivoted on the handset's BUTT, not its middle: pivot it centrally and leaning it
          out swings the butt — and the hose it carries — back into the wall. */}
      <group position={[0.058, railY1 - 0.115, 0]} rotation={[0, 0, -0.95]}>
        <mesh position={[0, 0.065, 0]} castShadow>
          <cylinderGeometry args={[0.014, 0.016, 0.13, 14]} />
          <Chrome />
        </mesh>
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.05, 0.032, 0.036, 22]} />
          <Chrome rough={0.26} />
        </mesh>
        <mesh position={[0, 0.169, 0]}>
          <cylinderGeometry args={[0.049, 0.049, 0.004, 22]} />
          <meshStandardMaterial color="#e8eaeb" roughness={0.55} />
        </mesh>
      </group>
      {/* exposed single-lever mixer: body across the wall on two unions, lever out to the right */}
      <group position={[0.05, mixerY, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.028, 0.185, 20]} />
          <Chrome />
        </mesh>
        {[-0.075, 0.075].map((dz) => (
          <mesh key={dz} position={[-0.028, 0, dz]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.022, 0.022, 0.05, 14]} />
            <Chrome />
          </mesh>
        ))}
        <mesh position={[0.03, -0.02, 0.055]} rotation={[0, 0, -0.55]}>
          <cylinderGeometry args={[0.011, 0.015, 0.1, 14]} />
          <Chrome rough={0.18} />
        </mesh>
        {/* hose outlet on the underside */}
        <mesh position={[0.005, -0.03, 0]}>
          <cylinderGeometry args={[0.013, 0.013, 0.03, 12]} />
          <Chrome />
        </mesh>
      </group>
      <mesh geometry={hose} castShadow>
        <meshStandardMaterial color="#b7bcc0" metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
}

/**
 * The bathroom mirror: a plain FRAMELESS rectangle of glass fixed straight onto the tile, with a slim dark rail
 * screwed to the wall right under its bottom edge. No cabinet, no bevel, no light.
 *
 * A shiny grey box would make the same mistake as polished wardrobe doors: a
 * polished `meshStandardMaterial` reflects only the environment cards, so it reads as painted metal.
 * This is a real planar reflection of the room, so the shower wall and the doorway actually appear in
 * it. The mirror is small, so 512 is plenty of resolution — a phone
 * still gets the cheap material, since the extra render pass every frame is what phones can't carry.
 *
 * `z` is the finished face of the wall it hangs on; the glass stands 8 mm off it (the adhesive pad
 * thickness), and a dark backing plate behind gives the frameless edge something to be an edge of.
 */
function BathroomMirror({ x, y, z, w, h }: { x: number; y: number; z: number; w: number; h: number }) {
  const reflect = !isPhoneViewport();
  const railY = y - h / 2 - 0.025;

  return (
    <group>
      {/* backing plate: the sliver of dark that a frameless mirror's edge actually shows */}
      <mesh position={[x, y, z + 0.004]}>
        <boxGeometry args={[w, h, 0.008]} />
        <meshStandardMaterial color="#2a2f33" roughness={0.5} />
      </mesh>
      <mesh position={[x, y, z + 0.0085]}>
        <planeGeometry args={[w, h]} />
        {reflect ? (
          <MeshReflectorMaterial
            resolution={512}
            mirror={1}
            mixStrength={1}
            mixBlur={0}
            blur={[0, 0]}
            color="#c8d0d5"
            metalness={0.35}
            roughness={0.06}
          />
        ) : (
          <meshStandardMaterial color="#c8d0d5" metalness={0.92} roughness={0.08} />
        )}
      </mesh>
      {/* the rail under the mirror, on its two end brackets */}
      <mesh position={[x, railY, z + 0.035]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.009, 0.009, w - 0.06, 12]} />
        <meshStandardMaterial color="#33383c" roughness={0.45} metalness={0.35} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[x + s * (w / 2 - 0.03), railY, z + 0.018]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.036, 10]} />
          <meshStandardMaterial color="#33383c" roughness={0.45} metalness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * One panel radiator, every radiator in the flat built from it so they cannot drift apart.
 *
 * `depth` is the wall to the furthest point (the front ribs), as the radiator was measured. Its convector panels (a deep one, like the living room's, is three: a type 33, as in
 * the photos) stand off the wall on dark brackets, open on top so the grey fins show between the white panels.
 * The front panel carries vertical ribs every 50 with a 35 margin at each end, so a longer radiator simply gets
 * more of them. A thermostatic valve hangs off the top of the +z end, its pipes running down to the floor.
 *
 * `length` runs along Z (a radiator stands on a wall along Z), `facing` is +1 when the room is on the
 * +X side of the wall and −1 when it is on the −X side; it puts the ribs and the valve on the face
 * you can actually see.
 */
function PanelRadiator({
  position,
  length,
  height,
  depth = 0.1,
  facing = 1,
}: {
  position: [number, number, number];
  length: number;
  height: number;
  depth?: number;
  facing?: 1 | -1;
}) {
  const ribs = Math.round((length - 0.1) / 0.05) + 1;
  const ribStart = -((ribs - 1) * 0.05) / 2;
  const panels = depth >= 0.18 ? 3 : depth >= 0.12 ? 2 : 1;
  const pitch = 0.052; // one panel plus its fins
  const ribT = 0.006;
  // `depth` is measured wall to the furthest point, which is the front ribs: the panels end just behind them.
  const front = depth / 2 - ribT;
  const body = Math.min(depth - ribT - 0.02, panels * pitch);
  const back = -depth / 2; // the wall
  const bodyBack = front - body;
  const panelT = 0.018;
  // x of each panel's middle, front panel last; fins sit behind each panel
  const panelX = Array.from({ length: panels }, (_, i) => bodyBack + (i + 1) * (body / panels) - panelT / 2);
  const finW = body / panels - panelT;
  const f = facing;
  const white = <meshStandardMaterial color="#f4f4f2" roughness={0.5} metalness={0.1} />;
  const chrome = <meshStandardMaterial color="#c4c6c8" roughness={0.25} metalness={0.85} />;
  const floorY = -position[1];
  const endZ = length / 2;
  const valveY = height / 2 - 0.16;
  return (
    <group position={position}>
      {panelX.map((x, i) => (
        <mesh key={`p${i}`} position={[x * f, 0, 0]} castShadow>
          <boxGeometry args={[panelT, height, length]} />
          {white}
        </mesh>
      ))}
      {panelX.map((x, i) => (
        <mesh key={`f${i}`} position={[(x - panelT / 2 - finW / 2) * f, -0.008, 0]}>
          <boxGeometry args={[finW, height - 0.03, length - 0.02]} />
          <meshStandardMaterial color="#7f8283" roughness={0.6} metalness={0.2} />
        </mesh>
      ))}
      {Array.from({ length: ribs }, (_, i) => (
        <mesh key={i} position={[(front + ribT / 2) * f, 0, ribStart + i * 0.05]}>
          <boxGeometry args={[ribT, height - 0.04, 0.03]} />
          <meshStandardMaterial color="#eceae6" roughness={0.55} />
        </mesh>
      ))}
      {/* round end caps across the panels at the top of each end */}
      {[-1, 1].map((s) => (
        <mesh key={`c${s}`} position={[(bodyBack + body / 2) * f, height / 2 - 0.03, s * (endZ - 0.025)]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.016, 0.016, body + 0.01, 12]} />
          {white}
        </mesh>
      ))}
      {/* dark wall brackets in the gap behind */}
      {[-1, 1].map((s) => (
        <mesh key={`b${s}`} position={[((back + bodyBack) / 2) * f, 0, s * (length / 2 - 0.2)]}>
          <boxGeometry args={[bodyBack - back, height * 0.9, 0.03]} />
          <meshStandardMaterial color="#2c2d2f" roughness={0.7} />
        </mesh>
      ))}
      {/* thermostatic valve off the top of the +z end: a stub out of the end cap, an elbow down, the valve body,
          the white head pointing out along the wall, and the pipes on to the floor */}
      <mesh position={[(bodyBack + body * 0.35) * f, height / 2 - 0.03, endZ + 0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.011, 0.011, 0.04, 10]} />
        {chrome}
      </mesh>
      <mesh position={[(bodyBack + body * 0.35) * f, (height / 2 - 0.03 + valveY) / 2, endZ + 0.04]}>
        <cylinderGeometry args={[0.011, 0.011, height / 2 - 0.03 - valveY, 10]} />
        {chrome}
      </mesh>
      <mesh position={[(bodyBack + body * 0.35) * f, valveY, endZ + 0.04]}>
        <boxGeometry args={[0.03, 0.04, 0.03]} />
        {chrome}
      </mesh>
      <mesh position={[(bodyBack + body * 0.35) * f, valveY, endZ + 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.026, 0.024, 0.09, 16]} />
        {white}
      </mesh>
      <mesh position={[(bodyBack + body * 0.35) * f, (valveY + floorY) / 2, endZ + 0.04]}>
        <cylinderGeometry args={[0.009, 0.009, valveY - floorY, 8]} />
        <meshStandardMaterial color="#f0f0ee" roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[(bodyBack + body * 0.7) * f, (-height / 2 + 0.02 + floorY) / 2, endZ - 0.04]}>
        <cylinderGeometry args={[0.009, 0.009, -height / 2 + 0.02 - floorY, 8]} />
        <meshStandardMaterial color="#f0f0ee" roughness={0.4} metalness={0.2} />
      </mesh>
    </group>
  );
}
