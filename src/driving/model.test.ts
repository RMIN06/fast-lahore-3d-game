import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Points,
  ShaderLib,
} from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import type { Object3D } from 'three';
import type { VehicleKind } from '../realism/manifest';
import { WHOLE } from './damage';
import { DriveEffects } from './effects';
import { Garage } from './model';
import type { Look } from './model';
import { Motion } from './motion';
import { SPECS } from './specs';

// Every car has dents of its own although all of a kind share their corners.

vi.mock('./dash', () => ({
  catchesDash: <T>(m: T) => m,
  Dials: class {
    group = new Group();
    dispose() {}
    set() {}
    shine() {}
  },
}));
/** One triangle each for the skin, a head lamp and the rear window. */
function tiny(): BufferGeometry {
  const g = new BufferGeometry();
  const tri = (x: number, y: number, z: number) =>
    [x, y, z, x + 0.05, y, z, x, y + 0.05, z] as const;
  const at = [
    ...tri(0, 0.5, 0.1),
    ...tri(2.2, 0.6, 0.6),
    ...tri(2.2, 0.6, -0.6),
    ...tri(-1.2, 1.2, 0),
  ];
  const colour = [
    [0.8, 0.8, 0.8],
    [0.9, 0.9, 0.9],
    [0.9, 0.9, 0.9],
    [0.05, 0.05, 0.05],
  ];
  const metal = [0.1, 0.75, 0.75, 0.9];
  const put = (name: string, data: number[], size: number) =>
    g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  const three = [0, 1, 2];
  put('position', at, 3);
  put(
    'normal',
    metal.flatMap(() => three.flatMap(() => [0, 0, 1])),
    3,
  );
  put(
    'color',
    colour.flatMap((c) => three.flatMap(() => [...c, 1])),
    4,
  );
  put(
    'aLook',
    metal.flatMap((m) => three.flatMap(() => [0.5, m, 1])),
    3,
  );
  g.setIndex(Array.from({ length: 12 }, (_, i) => i));
  return g;
}
vi.mock('../realism/vehicles', () => ({
  loadVehicle: () =>
    Promise.resolve({
      geometry: tiny(),
      material: new MeshStandardMaterial({ vertexColors: true }),
    }),
}));

const HIT: Look = {
  dents: [
    { x: 2.29, y: 0.58, z: 0.2, depth: 0.1, side: false },
    { x: 0.5, y: 0.58, z: -0.89, depth: 0.05, side: true },
  ],
  glass: ['cracked', 'whole', 'whole', 'whole'],
  burnt: false,
  dark: true,
};
let garage: Garage;
afterEach(() => garage.dispose());

const make = async (kind: VehicleKind) => (await garage.make(kind, 0xffffff))!;
const skin = (o: Group) => {
  let found: InstancedMesh | undefined;
  o.traverse((c) => {
    if (c instanceof InstancedMesh) found ??= c;
  });
  return found!;
};
const pane = (o: Group) => {
  const list: Mesh[] = [];
  o.traverse((c) => {
    if (
      c instanceof Mesh &&
      (c.material as MeshStandardMaterial).name === 'car-glass'
    )
      list.push(c);
  });
  return list[0]!;
};
const dent = (m: InstancedMesh, i: number) =>
  Array.from(m.geometry.getAttribute(`aDent${i}`).array).map(
    (v) => Math.round(v * 100) / 100,
  );

test('two cars of a kind: only the one that was hit has dents', async () => {
  garage = new Garage();
  const a = await make('sedan'),
    b = await make('sedan');
  a.look(HIT);
  const [s, t] = [skin(a.group), skin(b.group)];
  expect(s.geometry.getAttribute('position')).toBe(
    t.geometry.getAttribute('position'),
  );
  expect(dent(s, 0)).toEqual([2.29, 0.58, 0.2, 0.1]);
  // Negative: in a side.
  expect(dent(s, 1)).toEqual([0.5, 0.58, -0.89, -0.05]);
  expect(dent(t, 0)).toEqual([0, 0, 0, 0]);
  expect(pane(a.group).material).not.toBe(pane(b.group).material);
  expect(a.lenses[0]!.y).toBeLessThan(-100);
  expect(b.lenses[0]!.y).toBeGreaterThan(0);

  a.look({
    dents: [],
    glass: ['gone', 'gone', 'gone', 'gone'],
    burnt: true,
    dark: true,
  });
  expect(pane(a.group)?.visible).toBe(false);
  expect(dent(s, 0)[3]).toBe(1);

  a.look({ dents: [], glass: WHOLE, burnt: false, dark: false });
  expect(pane(a.group).visible).toBe(true);
  expect(pane(a.group).material).toBe(pane(b.group).material);
  expect(a.lenses[0]!.y).toBeGreaterThan(0);
});

test('no window is broken before something has hit it', async () => {
  garage = new Garage();
  const a = await make('sedan'),
    b = await make('sedan');
  /** Front, back, right, left as the shader gets them. */
  const panes = (o: Group) => {
    const s = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
      uniforms: {} as Record<string, { value: { toArray(): number[] } }>,
    };
    (pane(o).material as MeshStandardMaterial).onBeforeCompile(
      s as never,
      undefined as never,
    );
    return s.uniforms.uPanes!.value.toArray();
  };
  expect(panes(a.group)).toEqual([0, 0, 0, 0]);
  a.look({ ...HIT, glass: ['whole', 'whole', 'whole', 'gone'] });
  expect(panes(a.group)).toEqual([0, 0, 0, 2]);
  expect(panes(b.group)).toEqual([0, 0, 0, 0]);
  a.look({ dents: [], glass: WHOLE, burnt: false, dark: false });
  expect(panes(a.group)).toEqual([0, 0, 0, 0]);
});

test('the pieces of a car that is gone are used again, without its dents', async () => {
  garage = new Garage();
  const a = await make('sedan');
  a.look(HIT);
  const { geometry } = skin(a.group);
  a.dispose();
  const b = await make('sedan');
  expect(skin(b.group).geometry).toBe(geometry);
  expect(dent(skin(b.group), 0)).toEqual([0, 0, 0, 0]);
});

test('a motorbike has its dents at its place in the one mesh of all', async () => {
  garage = new Garage();
  await make('bike');
  const b = await make('bike');
  b.look(HIT);
  const all = dent(skin(garage.root), 0);
  expect(all.slice(0, 4)).toEqual([0, 0, 0, 0]);
  expect(all.slice(4, 8)).toEqual([2.29, 0.58, 0.2, 0.1]);
  b.dispose();
  expect(dent(skin(garage.root), 0).slice(4, 8)).toEqual([0, 0, 0, 0]);
});

test('the paint knows dents from the start, so the first one builds nothing', async () => {
  garage = new Garage();
  const a = await make('sedan');
  const paint = skin(a.group).material as MeshStandardMaterial;
  const key = paint.customProgramCacheKey();
  const s = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
  paint.onBeforeCompile(s as never, undefined as never);
  for (let i = 0; i < 4; i += 1) {
    expect(s.vertexShader).toContain(`dentIn(aDent${i}, position`);
    expect(s.vertexShader).toContain(`dentTurn(aDent${i}, position`);
  }
  expect(s.vertexShader).toContain('vWear.x = min(1.0, worn);');
  expect(s.fragmentShader).toContain('vWear.y > 0.5');
  a.look(HIT);
  expect(skin(a.group).material).toBe(paint);
  expect(paint.customProgramCacheKey()).toBe(key);
});

/** Every buffer of a tree, and how often it was sent to the graphics chip. */
const sent = (o: Object3D) => {
  const all = new Map<BufferAttribute, number>();
  o.traverse((c) => {
    if (!(c instanceof Mesh || c instanceof Points)) return;
    const list = Object.values((c.geometry as BufferGeometry).attributes);
    if (c instanceof InstancedMesh) list.push(c.instanceMatrix);
    for (const a of list)
      all.set(a as BufferAttribute, (a as BufferAttribute).version);
  });
  return all;
};

test.each(['sedan', 'bike'] as const)(
  'a %s that drives writes no buffer: that made the graphics chip wait',
  async (kind) => {
    garage = new Garage();
    const model = await make(kind),
      effects = new DriveEffects(),
      m = new Motion(SPECS[kind]);
    const drive = () => {
      m.x += 1;
      m.roll += 1;
      model.set(m, { head: 1, tail: 1, brake: 1, back: 0, blink: 0 }, 0, 0);
      effects.begin(0.016);
      effects.under(m);
      effects.lamp(m.x, 1, 0, 1, 1, 1);
      effects.end(0.016);
    };
    drive();
    const before = [sent(garage.root), sent(effects.root)];
    drive();
    expect(model.group.position.x).toBe(2);
    expect([sent(garage.root), sent(effects.root)]).toEqual(before);
    effects.dispose();
  },
);
