import { Box3, Group, Vector3 } from 'three';
import type { Thing } from './models';

/** Puts a thing in the middle, about one unit large. */
export function framed(thing: Thing, flat: boolean): Group {
  const holder = new Group();
  if (flat) thing.group.rotation.x = 1.15;
  thing.group.updateMatrixWorld(true);
  const box = new Box3().setFromObject(thing.group),
    size = box.getSize(new Vector3()),
    middle = box.getCenter(new Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z);
  thing.group.position.sub(middle);
  holder.add(thing.group);
  holder.scale.setScalar(k);
  return holder;
}
