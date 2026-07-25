import { useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Later, MODEL_SHARE } from './buildTurns';

// The Draco decoder the models need, served by this app (it used to come from Google's servers).
import { DRACO_PATH } from '../lib/shownModels';
export { DRACO_PATH };

const asked = new Set<string>();
/**
 * Start loading these models now, before the 3D view draws them: the view later picks up the same load (useGLTF
 * shares one per address). Their files (and the decoder's) were already fetched while the app opened
 * (lib/shownModels.ts), so this reads them from the browser's cache.
 */
export function preloadModels(urls: string[]) {
  for (const url of urls) {
    if (asked.has(url)) continue;
    asked.add(url);
    useGLTF.preload(url, DRACO_PATH);
  }
}

// Renders a real IKEA glTF model (DRACO-compressed) at its native real-world scale. The model's
// origin sits on the floor, so the enclosing FurnitureItem group's position/rotation place it in
// the room directly. Cloned per instance so the same product can be placed multiple times.
//
// A model that has arrived waits for a turn of its own before it replaces its stand-in (three/buildTurns.tsx):
// its first frame compiles its materials and sends its pictures to the graphics chip, and several models arriving
// together held the page for seconds. Only reached once useGLTF has the model, so a load still under way takes
// no turn.
export function GltfModel({ url, stand }: { url: string; stand: ReactNode }) {
  const { scene } = useGLTF(url, DRACO_PATH);
  const object = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Lift the real product's PBR materials off the scene's image-based lighting so fabric,
        // wood and especially metal/chrome read with proper reflections even under the room's
        // deliberately soft window light — without touching the global lighting balance.
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && 'envMapIntensity' in std) std.envMapIntensity = 1.35;
        }
      }
    });
    return clone;
  }, [scene]);
  return (
    <Later weight={MODEL_SHARE} always fallback={stand}>
      <primitive object={object} />
    </Later>
  );
}
