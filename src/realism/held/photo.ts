import { BoxGeometry, Color, Float32BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeldRecord } from './types';

const paint = (geometry: BufferGeometry, color: string): BufferGeometry => {
  const { r, g, b } = new Color(color);
  const n = geometry.getAttribute('position').count;
  geometry.setAttribute(
    'color',
    new Float32BufferAttribute(
      Array.from({ length: n * 3 }, (_, i) => [r, g, b][i % 3]!),
      3,
    ),
  );
  geometry.deleteAttribute('uv');
  return geometry;
};

/** A phone of no brand, the screen toward +z. */
function phone(): BufferGeometry {
  const body = paint(new BoxGeometry(0.075, 0.156, 0.009), '#20242c');
  const glass = paint(
    new BoxGeometry(0.069, 0.148, 0.001).translate(0, 0, 0.005),
    '#0b1420',
  );
  const lens = [0, 1].map((i) =>
    paint(
      new BoxGeometry(0.014, 0.014, 0.003).translate(
        0.022,
        0.058 - i * 0.02,
        -0.0055,
      ),
      '#5b6470',
    ),
  );
  return mergeGeometries([body, glass, ...lens]);
}

/** Things that the acts of `photo` hold. Owned by the branch of that pack. */
export const PHOTO_HELD: HeldRecord<'photo'> = { 'photo.phone': phone };
