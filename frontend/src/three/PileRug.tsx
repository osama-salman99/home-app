import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { makePileTexture } from '../lib/textures';
import { cmToM } from '../lib/units';

/** The pile sheet covers this much rug, in metres. */
const SHEET = 0.8;

/** Lifts the sheet's own light grey back out, so the rug comes out in the colour it was given. */
const LIFT = 1.5;

/** A lying surface sees mostly sky in the room's environment map, which turns a neutral grey blue. */
const SKY = 0.3;

/** One pair of sheets for every rug; each rug only scales them to its own size. */
let sheets: ReturnType<typeof makePileTexture> | null = null;

function sheetsFor(w: number, d: number) {
  sheets ??= makePileTexture();
  const fit = (t: THREE.Texture) => {
    const own = t.clone();
    own.repeat.set(w / SHEET, d / SHEET);
    return own;
  };
  return { map: fit(sheets.color), bumpMap: fit(sheets.bump) };
}

/** A plain rectangular rug with a cut pile: a soft-edged slab of its real thickness. */
export function PileRug({ w, d, h, color }: { w: number; d: number; h: number; color: string }) {
  const [wM, dM, hM] = [cmToM(w), cmToM(d), Math.max(0.006, cmToM(h))];
  const { map, bumpMap } = useMemo(() => sheetsFor(wM, dM), [wM, dM]);
  return (
    <group>
      <RoundedBox
        args={[wM, hM, dM]}
        radius={Math.min(0.006, hM * 0.45)}
        smoothness={3}
        position={[0, hM / 2, 0]}
        castShadow
        receiveShadow
      >
        {/* The cut edge sits in its own shade. */}
        <meshStandardMaterial color={new THREE.Color(color).multiplyScalar(0.62)} roughness={1} envMapIntensity={SKY} />
      </RoundedBox>
      <mesh position={[0, hM + 0.0006, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[wM - 0.008, dM - 0.008]} />
        <meshStandardMaterial color={new THREE.Color(color).multiplyScalar(LIFT)} map={map} bumpMap={bumpMap} bumpScale={2.5} roughness={1} envMapIntensity={SKY} />
      </mesh>
    </group>
  );
}
