import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { cmToM } from '../lib/units';

/** Both are built at their real size, front towards +Z, and scaled to whatever size the placed piece has. */
const fit = (w: number, d: number, h: number, real: { w: number; d: number; h: number }) =>
  [w / real.w, h / real.h, d / real.d] as [number, number, number];

/** Roborock Q7 BF, white, parked on its charging dock: the shop's 32.5 × 38.33 × 10.1 cm includes the dock. */
export const ROBOT_VACUUM_DIMS = { w: 32.5, d: 38.33, h: 10.1 };
const ROBOT_R = 32.5 / 2;
/** Top of the body; the round laser tower stands on it. */
const ROBOT_TOP = 7.9;
const TOWER_R = 4.7;

export function RobotVacuum({ w, d, h }: { w: number; d: number; h: number }) {
  const geo = useMemo(() => {
    const v = (r: number, y: number) => new THREE.Vector2(cmToM(r), cmToM(y));
    return {
      // Turned on a lathe: a dark underside, a straight side, and an edge that rolls over into the flat top.
      base: new THREE.LatheGeometry([v(0, 0.6), v(ROBOT_R - 1.4, 0.6), v(ROBOT_R - 0.5, 1.6), v(ROBOT_R - 0.5, 2)], 72),
      body: new THREE.LatheGeometry(
        [
          v(ROBOT_R - 0.6, 1.7),
          v(ROBOT_R, 2),
          v(ROBOT_R, ROBOT_TOP - 1),
          v(ROBOT_R - 0.25, ROBOT_TOP - 0.35),
          v(ROBOT_R - 0.9, ROBOT_TOP),
          v(0, ROBOT_TOP),
        ],
        72,
      ),
      tower: new THREE.LatheGeometry(
        [v(TOWER_R, 0), v(TOWER_R, 1.75), v(TOWER_R - 0.35, 2.2), v(0, 2.2)],
        48,
      ),
      // The bumper's seam and the dark sensor window both hug the front half.
      seam: new THREE.CylinderGeometry(cmToM(ROBOT_R + 0.04), cmToM(ROBOT_R + 0.04), cmToM(0.18), 64, 1, true, -Math.PI / 2, Math.PI),
      eye: new THREE.CylinderGeometry(cmToM(ROBOT_R + 0.06), cmToM(ROBOT_R + 0.06), cmToM(2.2), 32, 1, true, -0.42, 0.84),
    };
  }, []);
  const z = cmToM(ROBOT_VACUUM_DIMS.d / 2 - ROBOT_R);
  const dockZ = -cmToM(ROBOT_VACUUM_DIMS.d / 2);
  const white = <meshStandardMaterial color="#f2f2f0" roughness={0.32} />;
  return (
    <group scale={fit(w, d, h, ROBOT_VACUUM_DIMS)}>
      {/* The dock: a low block against the wall with a thin tongue under the robot. */}
      <RoundedBox args={[cmToM(15), cmToM(9.4), cmToM(5)]} radius={cmToM(1)} position={[0, cmToM(4.7), dockZ + cmToM(2.5)]} castShadow receiveShadow>
        <meshStandardMaterial color="#1b1c1f" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, cmToM(0.25), dockZ + cmToM(8)]} receiveShadow>
        <boxGeometry args={[cmToM(15), cmToM(0.5), cmToM(14)]} />
        <meshStandardMaterial color="#1b1c1f" roughness={0.6} />
      </mesh>
      <group position={[0, 0, z]}>
        <mesh geometry={geo.base} castShadow>
          <meshStandardMaterial color="#232427" roughness={0.7} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geo.body} castShadow receiveShadow>
          {white}
        </mesh>
        <mesh geometry={geo.seam} position={[0, cmToM(ROBOT_TOP - 1.3), 0]}>
          <meshStandardMaterial color="#9b9c9d" roughness={0.6} />
        </mesh>
        <mesh geometry={geo.eye} position={[0, cmToM(4.2), 0]}>
          <meshStandardMaterial color="#111215" roughness={0.15} metalness={0.2} />
        </mesh>
        {/* The laser tower, with the dark slot it looks out of. */}
        <group position={[0, cmToM(ROBOT_TOP), cmToM(-5)]}>
          <mesh geometry={geo.tower} castShadow>
            {white}
          </mesh>
          <mesh position={[0, cmToM(0.75), 0]}>
            <cylinderGeometry args={[cmToM(TOWER_R + 0.05), cmToM(TOWER_R + 0.05), cmToM(0.8), 48, 1, true]} />
            <meshStandardMaterial color="#1a1b1e" roughness={0.3} />
          </mesh>
        </group>
        {/* The two buttons in front of it. */}
        {[-1.6, 1.6].map((x) => (
          <mesh key={x} position={[cmToM(x), cmToM(ROBOT_TOP + 0.05), cmToM(4)]}>
            <cylinderGeometry args={[cmToM(1), cmToM(1), cmToM(0.12), 24]} />
            <meshStandardMaterial color="#d9dadb" roughness={0.4} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** EKO EcoCasa pedal bin, 30 + 15 litres: one matt steel body, two lids and a pedal for each. */
export const PEDAL_BIN_DIMS = { w: 60.5, d: 32.1, h: 49.2 };
const BIN_BODY_D = 28.6;
const BIN_BASE_H = 2.6;
const BIN_RIM_H = 2.6;
const BIN_LID_H = 1.8;

export function PedalBin({ w, d, h }: { w: number; d: number; h: number }) {
  const { w: W, d: D, h: H } = PEDAL_BIN_DIMS;
  // The pedals stick out at the front; the body stands against the back.
  const z = cmToM(-D / 2 + BIN_BODY_D / 2);
  const bodyH = H - BIN_BASE_H - BIN_RIM_H - BIN_LID_H;
  const rimY = BIN_BASE_H + bodyH + BIN_RIM_H / 2;
  const lidW = W - 1.6;
  // Two thirds for the 30 litres, one for the 15, with a narrow gap between the lids.
  const wide = (lidW - 0.5) * (2 / 3);
  const narrow = (lidW - 0.5) / 3;
  const lids = [
    { x: -lidW / 2 + wide / 2, w: wide },
    { x: lidW / 2 - narrow / 2, w: narrow },
  ];
  const steel = <meshStandardMaterial color="#b3b4b4" metalness={0.45} roughness={0.42} />;
  const black = <meshStandardMaterial color="#1c1d1f" roughness={0.55} />;
  return (
    <group scale={fit(w, d, h, PEDAL_BIN_DIMS)}>
      <RoundedBox args={[cmToM(W - 0.6), cmToM(BIN_BASE_H), cmToM(BIN_BODY_D - 0.6)]} radius={cmToM(1.2)} position={[0, cmToM(BIN_BASE_H / 2), z]} castShadow>
        {black}
      </RoundedBox>
      <RoundedBox args={[cmToM(W - 0.4), cmToM(bodyH + 2), cmToM(BIN_BODY_D - 0.4)]} radius={cmToM(2.4)} smoothness={5} position={[0, cmToM(BIN_BASE_H + bodyH / 2), z]} castShadow receiveShadow>
        {steel}
      </RoundedBox>
      <RoundedBox args={[cmToM(W), cmToM(BIN_RIM_H), cmToM(BIN_BODY_D)]} radius={cmToM(1.25)} smoothness={4} position={[0, cmToM(rimY), z]} castShadow>
        {black}
      </RoundedBox>
      {lids.map((l, i) => (
        <group key={i}>
          <RoundedBox args={[cmToM(l.w), cmToM(BIN_LID_H + 0.8), cmToM(BIN_BODY_D - 1.6)]} radius={cmToM(0.9)} smoothness={4} position={[cmToM(l.x), cmToM(H - (BIN_LID_H + 0.8) / 2), z]} castShadow receiveShadow>
            {steel}
          </RoundedBox>
          <RoundedBox args={[cmToM(9), cmToM(1), cmToM(6)]} radius={cmToM(0.45)} position={[cmToM(l.x), cmToM(1.9), cmToM(D / 2 - 3)]} castShadow>
            {black}
          </RoundedBox>
        </group>
      ))}
    </group>
  );
}
