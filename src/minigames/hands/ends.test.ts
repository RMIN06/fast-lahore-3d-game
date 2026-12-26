import { BufferAttribute, CylinderGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PersonAsset } from '../../realism/people';
import { cutLimbs } from './limbs';

// A sleeve is a tube, cut open at the shoulder: it gets a closed, round end.
const NAMES = [
  'upperarm_l',
  'lowerarm_l',
  'upperarm_r',
  'lowerarm_r',
  'thigh_l',
  'calf_l',
  'thigh_r',
  'calf_r',
];
const JOINTS = NAMES.flatMap((n) => [
  n.endsWith('l') ? -0.3 : 0.3,
  /upper/.test(n) ? 1.4 : /lower/.test(n) ? 1.1 : /thigh/.test(n) ? 0.9 : 0.5,
  0,
]);

function sleeve() {
  const g = new CylinderGeometry(0.05, 0.05, 0.3, 12, 2, true);
  g.translate(0.3, 1.25, 0);
  const n = g.getAttribute('position').count;
  const si = new Uint8Array(n * 4),
    sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    si[i * 4] = 2;
    sw[i * 4] = 1;
  }
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  g.setAttribute('mask', new BufferAttribute(new Float32Array(n * 4), 4));
  return g;
}

describe('the ends of the own arms', () => {
  const g = sleeve();
  const asset = {
    geometry: g,
    ranges: [{ start: 0, count: g.index!.count }],
    joints: new Float32Array(JOINTS),
  } as unknown as PersonAsset;
  const out = cutLimbs(asset, NAMES);
  const at = out.getAttribute('position');
  const corner = (i: number) => new Vector3(at.getX(i), at.getY(i), at.getZ(i));

  it('go on past the shoulder and are closed there', () => {
    const open = new Map<string, number>();
    const key = (i: number) =>
      corner(i)
        .toArray()
        .map((x) => Math.round(x * 5000))
        .join();
    const index = out.index!;
    for (let i = 0; i < index.count; i += 3)
      for (let k = 0; k < 3; k += 1) {
        const u = key(index.getX(i + k)),
          v = key(index.getX(i + ((k + 1) % 3)));
        const back = `${v}|${u}`;
        if (open.has(back)) open.delete(back);
        else open.set(`${u}|${v}`, corner(index.getX(i + k)).y);
      }
    // Only the cuff at the wrist stays open.
    expect(open.size).toBe(12);
    for (const y of open.values()) expect(y).toBeCloseTo(1.1);
    out.computeBoundingBox();
    expect(out.boundingBox!.max.y).toBeGreaterThan(1.7);
  });

  it('show their outer side', () => {
    const index = out.index!;
    const middle = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => corner(index.getX(i + k)));
      const face = b!.clone().sub(a!).cross(c!.clone().sub(a!));
      if (face.length() < 1e-9) continue;
      middle.copy(a!).add(b!).add(c!).divideScalar(3);
      const away = middle
        .clone()
        .sub(new Vector3(0.3, Math.min(middle.y, 1.6), 0));
      expect(face.dot(away)).toBeGreaterThan(0);
    }
  });
});
