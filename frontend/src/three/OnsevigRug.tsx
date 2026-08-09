import { Suspense } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { cmToM } from '../lib/units';
import { ModelErrorBoundary } from './ModelErrorBoundary';
import { RUG_PHOTO_URL } from '../lib/apartment';

/**
 * A round low-pile rug whose pattern is a photo mapped onto its top face. A cylinder's cap maps
 * into the unit square with the circle inscribed, so a flat top-down photo with the rug filling the
 * frame lands square with no unwrapping; only its thin background margin is cropped off.
 */
export const ONSEVIG_DIMS = { w: 160, d: 160, h: 1 };

/** Served next to the catalogue, not bundled: see RUG_PHOTO_URL. */
const TEXTURE_URL = RUG_PHOTO_URL;
/** Fraction of the photo that is background on each side; a leftover sliver reads as a pale halo. */
const MARGIN = 0.026;
/** Cut pile edge and backing. */
const EDGE = '#cdc3b2';

function Face({ r, h }: { r: number; h: number }) {
  const tex = useTexture(TEXTURE_URL, (t) => {
    const one = Array.isArray(t) ? t[0] : t;
    one.colorSpace = THREE.SRGBColorSpace;
    one.repeat.set(1 - 2 * MARGIN, 1 - 2 * MARGIN);
    one.offset.set(MARGIN, MARGIN);
    // The pattern is a one-off, not a tile: clamp, or the crop's edge pixels wrap round and draw a
    // sliver of the opposite border.
    one.wrapS = THREE.ClampToEdgeWrapping;
    one.wrapT = THREE.ClampToEdgeWrapping;
    one.anisotropy = 8;
  });
  return (
    <mesh position={[0, h / 2, 0]} receiveShadow>
      <cylinderGeometry args={[r, r, h, 96, 1, false]} />
      {/* side, then the two caps — the pattern goes on the top one only */}
      <meshStandardMaterial attach="material-0" color={EDGE} roughness={1} />
      <meshStandardMaterial attach="material-1" map={tex as THREE.Texture} roughness={1} />
      <meshStandardMaterial attach="material-2" color={EDGE} roughness={1} />
    </mesh>
  );
}

/** Plain disc in the rug's ground colour, for while the photo loads or if it fails to. */
function Plain({ r, h }: { r: number; h: number }) {
  return (
    <mesh position={[0, h / 2, 0]} receiveShadow>
      <cylinderGeometry args={[r, r, h, 64, 1, false]} />
      <meshStandardMaterial color="#e6ded0" roughness={1} />
    </mesh>
  );
}

/**
 * `w`/`d`/`h` are the placed item's own, in cm, so a resized instance stretches to an oval the same
 * way every other archetype does — the rug is round at its default 160 × 160.
 */
export function OnsevigRug({ w, d, h }: { w: number; d: number; h: number }) {
  const hM = Math.max(0.004, cmToM(h));
  const plain = <Plain r={0.5} h={1} />;
  return (
    <group scale={[cmToM(w), hM, cmToM(d)]}>
      <ModelErrorBoundary fallback={plain}>
        {TEXTURE_URL ? (
          <Suspense fallback={plain}>
            <Face r={0.5} h={1} />
          </Suspense>
        ) : (
          plain
        )}
      </ModelErrorBoundary>
    </group>
  );
}
