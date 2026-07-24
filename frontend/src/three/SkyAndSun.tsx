import { useMemo, useRef } from 'react';
import { Sky } from '@react-three/drei';
import * as THREE from 'three';
import { useLayoutStore } from '../state/layoutStore';
import { WIDTH, DEPTH } from '../lib/dimensions';
import { FACING_DEG, RAD, type SunPosition } from '../lib/sun';
import { useLightLevel, useSceneSun } from '../state/sunClock';

const UP = new THREE.Vector3(0, 1, 0);

// (Kept here, beside its only use, so the sun's clock maths stays free of three.js and out of the 3D bundle.)
// Unit vector toward the sun in scene coordinates. Built in the (East, −North) frame the aerial
// uses, then turned by FACING_DEG exactly as the aerial's group is.
function sunDirection({ bearingDeg, elevationDeg }: SunPosition): THREE.Vector3 {
  const b = bearingDeg * RAD;
  const el = elevationDeg * RAD;
  return new THREE.Vector3(Math.sin(b) * Math.cos(el), Math.sin(el), -Math.cos(b) * Math.cos(el))
    .applyAxisAngle(UP, FACING_DEG * RAD);
}

const CENTER = new THREE.Vector3(WIDTH / 2, 1.2, DEPTH / 2);

export function SkyAndSun({ sky = true }: { sky?: boolean }) {
  const sun = useLayoutStore((s) => s.sun);
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.copy(CENTER);
    return obj;
  }, []);

  // The real sun over the flat right now. The sky shader gets its true place, below the horizon too,
  // so dusk and night skies come out of it; the light itself is held 2° up for a sane shadow
  // direction and simply fades out as the sun goes down.
  const solar = useSceneSun();
  const { level, brightest } = useLightLevel();
  const skyDir = useMemo(() => sunDirection(solar), [solar]);
  const dir = useMemo(
    () => sunDirection({ bearingDeg: solar.bearingDeg, elevationDeg: Math.max(2, solar.elevationDeg) }),
    [solar],
  );
  const sunPos = useMemo(() => skyDir.clone().multiplyScalar(80).add(CENTER), [skyDir]);
  const lightPos = useMemo(() => dir.clone().multiplyScalar(12).add(CENTER), [dir]);

  const clear = 1 - sun.cloudiness;
  // The sun (which reaches the interior only through the window openings, casting real shadows)
  // is the dominant light; keep the flat sky fill low so the room is lit FROM the windows rather
  // than uniformly. A little fill remains so shadowed corners aren't pure black and the outdoor
  // facades stay readable.
  // After dark the flat is dark: direct sun gone, and the sky fill and the reflections (the light
  // cards in Scene) down to the Light tab's "Darkest" level.
  const sunUp = Math.min(1, Math.max(0, (solar.elevationDeg + 1) / 6));
  const sunIntensity = (1.6 + clear * 2.4) * (solar.forced ? 1 : sunUp) * brightest;
  const ambientIntensity = (0.42 + sun.cloudiness * 0.5) * level;
  const turbidity = 2 + sun.cloudiness * 14;

  return (
    <>
      {sky && <Sky sunPosition={sunPos.toArray()} turbidity={turbidity} rayleigh={1.2} mieCoefficient={0.008} mieDirectionalG={0.85} />}
      <hemisphereLight args={['#dceaf7', '#8a8272', ambientIntensity]} />
      <primitive object={target} />
      <directionalLight
        ref={lightRef}
        visible={sunIntensity > 0.001}
        position={lightPos}
        target={target}
        intensity={sunIntensity}
        color={sun.cloudiness > 0.5 ? '#dfe6ec' : '#fff2df'}
        castShadow
        shadow-mapSize-width={4096}
        shadow-mapSize-height={4096}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-camera-left={-4.6}
        shadow-camera-right={4.6}
        shadow-camera-top={5.2}
        shadow-camera-bottom={-5.2}
        shadow-bias={-0.0004}
        shadow-normalBias={0.08}
      />
    </>
  );
}
