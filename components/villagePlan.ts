import * as THREE from 'three';
import { TREE_CONFIG } from '../constants';

// Where the buildings stand and how the elves get in and out of them.
export const VILLAGE_SCALE = 1.9;
export const GROUND_Y = -TREE_CONFIG.HEIGHT / 2;

export type Building = 'workshop' | 'cabin' | 'bakery' | 'stable';
// angle around the tree (0 = toward the camera), distance from it, and depth of the house
export const BUILDINGS: Record<Building, { angle: number; distance: number; depth: number }> = {
  workshop: { angle: -2.4, distance: TREE_CONFIG.RADIUS_BOTTOM + 17, depth: 3.5 },
  cabin: { angle: 2.4, distance: TREE_CONFIG.RADIUS_BOTTOM + 17, depth: 3.3 },
  bakery: { angle: -1.95, distance: TREE_CONFIG.RADIUS_BOTTOM + 21, depth: 3.2 },
  stable: { angle: 1.95, distance: TREE_CONFIG.RADIUS_BOTTOM + 21, depth: 3.3 },
};
export const facing = (id: Building) => (BUILDINGS[id].angle > 0 ? -0.5 : 0.5);

/** From a building's own coordinates to the scene. */
export const fromBuilding = (id: Building, x: number, y: number, z: number) => {
  const { angle, distance } = BUILDINGS[id];
  return new THREE.Vector3(x, y, z)
    .multiplyScalar(VILLAGE_SCALE)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), facing(id))
    .add(new THREE.Vector3(Math.sin(angle) * distance, GROUND_Y, Math.cos(angle) * distance));
};

/** Through the door, across the porch, down the step and onto the snow. */
export const wayOut = (id: Building, lane: number) => {
  const front = BUILDINGS[id].depth / 2;
  return [
    fromBuilding(id, 0, 0.3, front - 0.35),
    fromBuilding(id, 0, 0.3, front + 0.35),
    fromBuilding(id, lane * 0.4, 0.3, front + 0.95),
    fromBuilding(id, lane * 0.6, 0, front + 1.35),
    fromBuilding(id, lane, 0, front + 1.8),
  ];
};

// The moment an elf last stood in each doorway; the door stays open while it is recent
export const doorway: Record<Building, number> = { workshop: -9, cabin: -9, bakery: -9, stable: -9 };
