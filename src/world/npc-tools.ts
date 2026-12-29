import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeldSpec } from '../realism/acts/types';
import { registerHeld } from '../realism/held';

// What cleaners and gardeners have in the hand: a long broom and a watering can.
// Own shapes, no letters; the hand closes at 0, 0, 0.

function part(shape: BufferGeometry, hex: string): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  if (flat !== shape) shape.dispose();
  flat.deleteAttribute('uv');
  const { r, g, b } = new Color(hex);
  const { count } = flat.getAttribute('position');
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
  return flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

function join(...parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return whole;
}

/** The stick runs along y, the straw is at the lower end. */
function broom(): BufferGeometry {
  const stick = new CylinderGeometry(0.012, 0.012, 1.0, 7);
  stick.translate(0, -0.12, 0);
  const tie = new CylinderGeometry(0.022, 0.028, 0.07, 8);
  tie.translate(0, -0.63, 0);
  const straw = new ConeGeometry(0.095, 0.3, 10, 1, true);
  straw.scale(1, 1, 0.45);
  straw.translate(0, -0.79, 0);
  return join(
    part(stick, '#9a7446'),
    part(tie, '#7a2f2a'),
    part(straw, '#c2a565'),
  );
}

/** Hangs from its handle. */
function can(): BufferGeometry {
  const pot = new CylinderGeometry(0.085, 0.1, 0.2, 14);
  pot.translate(0, -0.2, 0);
  const handle = new TorusGeometry(0.075, 0.009, 5, 12, Math.PI);
  handle.rotateY(Math.PI / 2);
  handle.translate(0, -0.1, 0);
  handle.scale(1, 1.25, 1);
  const spout = new CylinderGeometry(0.012, 0.022, 0.24, 8);
  spout.rotateX(-0.85);
  spout.translate(0, -0.17, -0.17);
  const rose = new CylinderGeometry(0.032, 0.014, 0.035, 10);
  rose.rotateX(-0.85);
  rose.translate(0, -0.085, -0.265);
  return join(
    part(pot, '#3f7d5c'),
    part(handle, '#2f6348'),
    part(spout, '#3f7d5c'),
    part(rose, '#c9ccc4'),
  );
}

registerHeld({ 'life.broom': broom, 'life.can': can });

/** In the right hand, hanging or leaning down to the floor before them. */
export const TOOLS: Readonly<Record<'broom' | 'can', readonly HeldSpec[]>> = {
  broom: [{ thing: 'life.broom', hand: 'r', turn: [0, 0, 123] }],
  can: [{ thing: 'life.can', hand: 'r', turn: [90, 0, 90] }],
};
