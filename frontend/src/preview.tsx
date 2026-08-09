import { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { Bounds, ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import { FurnitureMesh } from './three/FurnitureMeshes';
import { cmToM } from './lib/units';
import type { FurnitureShape, MaterialFamily } from './lib/types';

// Standalone single-element product shot. Two modes:
//   ?glb=/models/x.glb                          → render the REAL IKEA glTF model (photoreal)
//   ?shape=sofa&w=200&d=90&h=80&color=%23..      → render the procedural archetype (fallback)
// Studio lighting + a 3/4 camera, auto-framed to the piece. Used to show individual pieces and to
// iterate on realism.
const p = new URLSearchParams(location.search);
const glb = p.get('glb');
const shape = (p.get('shape') || 'sofa') as FurnitureShape;
const w = +(p.get('w') || 200);
const d = +(p.get('d') || 90);
const h = +(p.get('h') || 80);
const color = p.get('color') || '#b0724a';
const material = (p.get('material') || undefined) as MaterialFamily | undefined;
// Some archetypes vary by product name (a TV bench vs a "combi" storage wall) — pass it through.
const itemName = p.get('name') || undefined;

function GlbModel({ url }: { url: string }) {
  // Real IKEA models are DRACO-compressed (glb_draco) — enable the draco decoder.
  const { scene } = useGLTF(url, true);
  return <primitive object={scene} />;
}

function Piece() {
  if (glb) return <GlbModel url={glb} />;
  return <FurnitureMesh shape={shape} w={w} d={d} h={h} color={color} material={material} name={itemName} />;
}

// Rough scene scale for lighting/shadow sizing (real GLBs are ~1-2.5m; procedural uses its dims).
const size = glb ? 1.6 : Math.max(cmToM(w), cmToM(d), cmToM(h));

function Scene() {
  return (
    <>
      <color attach="background" args={['#eceae5']} />
      <hemisphereLight intensity={0.5} groundColor={'#bdb8ad'} color={'#ffffff'} />
      <directionalLight
        position={[size * 2, size * 3, size * 1.5]}
        intensity={2.0}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
      >
        <orthographicCamera attach="shadow-camera" args={[-size * 2, size * 2, size * 2, -size * 2, 0.1, size * 12]} />
      </directionalLight>
      <directionalLight position={[-size * 2, size * 1.5, -size * 1.5]} intensity={0.45} />
      <Suspense fallback={null}>
        {/* Soft image-based lighting makes real materials read correctly; preset is fetched once. */}
        {glb && <Environment preset="apartment" />}
        <Bounds fit clip observe margin={1.15}>
          <Piece />
        </Bounds>
      </Suspense>
      <ContactShadows position={[0, 0.002, 0]} opacity={0.45} scale={size * 4} blur={2.4} far={size * 2.2} resolution={1024} />
      <OrbitControls makeDefault enablePan={false} />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <Canvas shadows camera={{ position: [size * 1.4, size * 1.1, size * 1.9], fov: 32 }} style={{ position: 'fixed', inset: 0 }}>
    <Scene />
  </Canvas>,
);
