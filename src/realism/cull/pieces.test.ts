import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import {
  choose,
  cutUp,
  PieceMesh,
  planesOf,
  runsFor,
  shows,
  type Pieces,
} from './pieces';
import { Skyline } from './skyline';

let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Small triangles all over a place 100 m wide. */
function scatter(n: number): THREE.BufferGeometry {
  const at: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * 100 - 50,
      y = rnd() * 6,
      z = rnd() * 100 - 50;
    for (let k = 0; k < 3; k += 1)
      at.push(x + rnd() * 0.5, y + rnd() * 0.5, z + rnd() * 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(Array.from({ length: n * 3 }, (_, i) => i));
  return g;
}
const place = new THREE.Matrix4().makeRotationY(0.7).setPosition(20, 1, -8);
const camera = (x: number, z: number, yaw: number) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 60);
  c.position.set(x, 1.7, z);
  c.rotation.y = yaw;
  c.updateMatrixWorld();
  return c;
};
const lens = (c: THREE.Camera) =>
  new THREE.Matrix4().multiplyMatrices(
    c.projectionMatrix,
    c.matrixWorldInverse,
  );
const triangles = (list: ArrayLike<number>, from = 0, to = list.length) => {
  const out: string[] = [];
  for (let i = from; i < to; i += 3)
    out.push([list[i], list[i + 1], list[i + 2]].join());
  return out;
};

describe('cutting a mesh into pieces', () => {
  const g = scatter(6000),
    before = triangles(g.index!.array),
    p = cutUp(g, place, [3000])!;
  test('every triangle stays, once, and on its side of the border', () => {
    const { array } = g.index!;
    expect(triangles(array).sort()).toEqual([...before].sort());
    expect(triangles(array, 0, 3000).sort()).toEqual(
      before.slice(0, 1000).sort(),
    );
    expect([...p.starts]).toContain(3000);
    expect(p.starts.at(-1)).toBe(18000);
  });
  test('small pieces, each with all of its triangles in its box', () => {
    const v = new THREE.Vector3(),
      position = g.getAttribute('position');
    expect(p.starts.length).toBeGreaterThan(20);
    for (let i = 0; i + 1 < p.starts.length; i += 1) {
      const b = p.boxes.subarray(i * 6, i * 6 + 6);
      for (let k = p.starts[i]!; k < p.starts[i + 1]!; k += 1) {
        v.fromBufferAttribute(position, g.index!.getX(k)).applyMatrix4(place);
        for (let a = 0; a < 3; a += 1) {
          expect(v.getComponent(a)).toBeGreaterThan(b[a]! - 1e-3);
          expect(v.getComponent(a)).toBeLessThan(b[a + 3]! + 1e-3);
        }
      }
    }
  });
  test('a mesh in one place stays whole', () => {
    expect(
      cutUp(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4()),
    ).toBeUndefined();
  });
});

describe('choosing the pieces of a picture', () => {
  const g = scatter(6000),
    p = cutUp(g, place)!,
    position = g.getAttribute('position');
  const drawn = (runs: ReturnType<typeof runsFor>) => {
    const on = new Uint8Array(g.index!.count);
    for (let i = 0; i < runs.n; i += 1)
      on.fill(1, runs.from[i], runs.from[i]! + runs.count[i]!);
    return on;
  };
  test('nothing in view is left out, much of the rest is', () => {
    for (let round = 0; round < 12; round += 1) {
      const c = camera(rnd() * 60, rnd() * 60 - 30, rnd() * 7),
        m = lens(c),
        runs = runsFor(p),
        v = new THREE.Vector3();
      choose(p, planesOf(m.elements, new Float32Array(24)), undefined, runs);
      const on = drawn(runs);
      expect(on.reduce((a, b) => a + b, 0)).toBe(runs.all);
      expect(runs.all).toBeLessThan(18000 * 0.7);
      for (let i = 0; i < on.length; i += 1) {
        v.fromBufferAttribute(position, g.index!.getX(i))
          .applyMatrix4(place)
          .applyMatrix4(m);
        if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) < 1)
          expect(on[i]).toBe(1);
      }
    }
  });
  test('the planes are those of three.js', () => {
    const m = lens(camera(3, 4, 1)),
      f = new THREE.Frustum().setFromProjectionMatrix(m),
      planes = planesOf(m.elements, new Float32Array(24));
    for (let i = 0; i < 300; i += 1) {
      const lo = new THREE.Vector3(rnd() * 80 - 40, rnd() * 9, rnd() * 80 - 40),
        hi = lo.clone().add(new THREE.Vector3(rnd() * 9, rnd() * 9, rnd() * 9));
      expect(
        shows(planes, Float32Array.from([...lo.toArray(), ...hi.toArray()]), 0),
      ).toBe(f.intersectsBox(new THREE.Box3(lo, hi)));
    }
  });
  test('a high wall hides what is behind it', () => {
    const c = camera(20, 60, 0),
      planes = planesOf(lens(c).elements, new Float32Array(24)),
      open = runsFor(p),
      shut = runsFor(p),
      line = new Skyline();
    choose(p, planes, undefined, open);
    line.look(20, 1.7, 60, [
      { of: 'A', ax: -80, az: 50, bx: 120, bz: 50, top: 12 },
    ]);
    choose(p, planes, line, shut);
    expect(shut.all).toBeLessThan(open.all / 2);
  });
});

describe('drawing them', () => {
  const setup = (multi: boolean) => {
    const g = scatter(6000),
      mesh = new THREE.Mesh(g),
      pieces: Pieces = cutUp(g, mesh.matrixWorld)!,
      c = camera(0, 20, 0),
      calls: [number, number][] = [];
    const context = {
      TRIANGLES: 4,
      UNSIGNED_SHORT: 5123,
      UNSIGNED_INT: 5125,
      drawElements: (_m: number, n: number, _t: number, at: number) =>
        calls.push([at / 2, n]),
    };
    const gl = {
      getContext: () => context,
      info: { update: () => undefined },
      extensions: {
        get: () =>
          multi
            ? {
                multiDrawElementsWEBGL: (
                  _m: number,
                  counts: Int32Array,
                  a: number,
                  _t: number,
                  at: Int32Array,
                  b: number,
                  n: number,
                ) => {
                  for (let i = 0; i < n; i += 1)
                    calls.push([at[b + i]! / 2, counts[a + i]!]);
                },
              }
            : null,
      },
    } as unknown as THREE.WebGLRenderer;
    const draw = () => {
      calls.length = 0;
      const none = undefined as never;
      mesh.onBeforeRender(gl, none, c, g, none, none);
      const { start, count } = g.drawRange;
      calls.push([start, Math.min(count, g.index!.count)]);
      mesh.onAfterRender(gl, none, c, g, none, none);
      return calls.map(([a, n]) => [a, n]);
    };
    return { g, mesh, pieces, c, draw };
  };
  test.each([true, false])(
    'the first run and then the others (%s)',
    (multi) => {
      const { g, mesh, pieces, c, draw } = setup(multi),
        one = new PieceMesh(mesh, pieces, () => false, new THREE.Matrix4()),
        runs = runsFor(pieces);
      choose(
        pieces,
        planesOf(lens(c).elements, new Float32Array(24)),
        undefined,
        runs,
      );
      expect(runs.n).toBeGreaterThan(1);
      expect(draw()).toEqual(
        Array.from({ length: runs.n }, (_, i) => [runs.from[i], runs.count[i]]),
      );
      expect(g.drawRange).toEqual({ start: 0, count: Infinity });
      // A game has put a shorter list there: drawn whole.
      g.setIndex(g.index!.clone());
      expect(draw()).toEqual([[0, 18000]]);
      one.dispose();
    },
  );
});
