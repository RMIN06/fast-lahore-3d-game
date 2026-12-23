import { ConeGeometry } from 'three';

// Furniture and doors are Blender models now: see src/realism/furniture.ts.

/** Floating marker over a task target. */
export const markerGeometry = () =>
  new ConeGeometry(0.16, 0.32, 4).rotateX(Math.PI);
