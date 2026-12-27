import * as THREE from 'three';

/** What a placed piece's group is called in the scene. */
export const pieceName = (id: string) => `piece-${id}`;

const DOWN = new THREE.Vector3(0, -1, 0);
const ray = new THREE.Raycaster();
/** Higher than any seat or made bed, lower than what hangs or stands above one. */
const FROM = 1.1;

/** How high the drawn piece is at x, z (its mattress or seat cushion), or null while it isn't drawn there. */
export function heightOf(scene: THREE.Object3D, id: string, x: number, z: number): number | null {
  const piece = scene.getObjectByName(pieceName(id));
  if (!piece) return null;
  ray.set(new THREE.Vector3(x, FROM, z), DOWN);
  return ray.intersectObject(piece, true).find((h) => (h.object as THREE.Mesh).isMesh)?.point.y ?? null;
}
