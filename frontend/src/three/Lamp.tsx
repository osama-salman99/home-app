import * as THREE from 'three';
import type { PlacedItem } from '../lib/types';
import { cmToM } from '../lib/units';
import { CEILING_HEIGHT } from '../lib/dimensions';

// A lamp is drawn but never lit: the flat's only real lights are the two ceiling pendants, which
// CeilingLights switches as the lights service says. A planned lamp would be light that isn't there.
export function Lamp({ item }: { item: PlacedItem }) {
  const kind = lampKind(item);
  const h = cmToM(item.h);
  const shadeColor = item.colorHex || '#e8dcc0';
  const shadeR = Math.max(0.09, cmToM(Math.max(item.w, item.d)) / 2);

  if (kind === 'pendant') {
    const y = CEILING_HEIGHT - 0.5;
    return (
      <group>
        <mesh position={[0, (CEILING_HEIGHT + y) / 2, 0]}>
          <cylinderGeometry args={[0.006, 0.006, CEILING_HEIGHT - y, 6]} />
          <meshStandardMaterial color="#333" />
        </mesh>
        <mesh position={[0, y, 0]} castShadow>
          <coneGeometry args={[shadeR, shadeR * 0.95, 24, 1, true]} />
          <meshStandardMaterial
            color={shadeColor}
            side={THREE.DoubleSide}
            roughness={0.5}
          />
        </mesh>
      </group>
    );
  }

  // floor / table lamp: base + pole + glowing shade at the top
  const shadeH = Math.min(0.24, h * 0.42);
  const shadeY = h - shadeH / 2;
  const poleR = kind === 'floor' ? 0.02 : 0.014;
  return (
    <group>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[shadeR * 0.55, shadeR * 0.7, 0.02, 16]} />
        <meshStandardMaterial color="#4a4a4a" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, (h - shadeH) / 2, 0]}>
        <cylinderGeometry args={[poleR, poleR, Math.max(0.02, h - shadeH), 8]} />
        <meshStandardMaterial color="#555" metalness={0.4} roughness={0.4} />
      </mesh>
      <mesh position={[0, shadeY, 0]} castShadow>
        <cylinderGeometry args={[shadeR * 0.8, shadeR, shadeH, 24, 1, true]} />
        <meshStandardMaterial
          color={shadeColor}
          side={THREE.DoubleSide}
          roughness={0.5}
        />
      </mesh>
    </group>
  );
}

function lampKind(item: PlacedItem): 'floor' | 'table' | 'pendant' {
  const lt = (item as { lightType?: string }).lightType;
  if (lt === 'pendant' || lt === 'ceiling') return 'pendant';
  if (lt === 'floorLamp') return 'floor';
  if (lt === 'tableLamp' || lt === 'wallLamp') return 'table';
  return item.h >= 90 ? 'floor' : 'table';
}
