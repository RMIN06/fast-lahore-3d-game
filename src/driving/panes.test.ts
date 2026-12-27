import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { builtCampus } from '../minigames/world/rain/roofs-fixture';
import { BrokenGlass, MOST_SHARDS } from '../realism/broken-glass';
import type { Damage, Pane } from '../realism/broken-glass';
import { ROOM_STYLES } from '../realism/rooms-style';
import { raze } from '../state/razed';
import { entranceDoors, EntranceSwing } from '../systems/entrance-doors';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { driveEvents } from './events';
import type { Crash } from './events';
import {
  BLAST_PANES,
  BLAST_REACH,
  BrokenPanes,
  holyPlaces,
  leafAt,
  onSheet,
  paneOnRay,
  panes,
  sheetsOf,
  WHOLE_AFTER,
} from './panes';
import type { Sheet } from './panes';
import type { DrivePart, DriveView } from './parts';

// Glass of the real blocks (the finished models), without a browser.

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
let world: THREE.Group;
beforeAll(async () => {
  world = await builtCampus();
  world.updateMatrixWorld(true);
  // As in the game: the full models are shown, light ones are not in this group.
}, 120_000);

const glassOf = (part: string): Sheet[] => {
  const out: Sheet[] = [];
  world.getObjectByName(`part:${part}`)!.traverse((o) => {
    if (o instanceof THREE.Mesh && /^glass/.test(o.material.name as string))
      out.push(...sheetsOf(o as THREE.Mesh, part));
  });
  return out;
};

/** Places along the outer line of a block, with the direction out of it. */
function* along(id: string) {
  const p = campus.buildings.find((b) => b.id === id)!.footprint!;
  let area = 0;
  p.forEach((q, k) => {
    const r = p[(k + 1) % p.length]!;
    area += q[0] * r[1] - r[0] * q[1];
  });
  for (let i = 0; i < p.length; i += 1) {
    const a = p[i]!,
      b = p[(i + 1) % p.length]!,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      s = Math.sign(area);
    for (let t = 0.5; t < l; t += 1)
      yield {
        x: a[0] + ((b[0] - a[0]) * t) / l,
        z: a[1] + ((b[1] - a[1]) * t) / l,
        nx: (s * (b[1] - a[1])) / l,
        nz: (-s * (b[0] - a[0])) / l,
      };
  }
}
type Place = { x: number; z: number; nx: number; nz: number };

let part: DrivePart | undefined, shown: ReturnType<typeof vi.spyOn> | undefined;
let list: Damage[] = [];
/** The part of driving as drive.ts makes it. */
function start() {
  const scene = new THREE.Scene(),
    effects = new THREE.Group(),
    camera = new THREE.PerspectiveCamera();
  scene.add(world, effects);
  camera.position.set(500, 2, 500);
  camera.updateMatrixWorld(true);
  shown = vi
    .spyOn(BrokenGlass.prototype, 'show')
    .mockImplementation((l) => void (list = [...l]));
  list = [];
  const d = { car: undefined, effects: { root: effects }, camera, people: [] };
  part = panes(d as unknown as DriveView);
  return {
    camera,
    run(seconds: number) {
      for (let t = 0; t < seconds; t += 0.1)
        part!.update(0.1, d as unknown as DriveView);
    },
  };
}
afterEach(() => {
  part?.dispose();
  part = undefined;
  shown?.mockRestore();
});
const crash = (p: Place, speed: number, more: Partial<Crash> = {}) =>
  driveEvents.crash({
    vehicle: 'yard:1',
    driven: true,
    speed,
    y: 0,
    what: 'wall',
    ...p,
    ...more,
  });
/** A place of block C right before a window. */
const window_ = (id = 'C'): Place => {
  const glass = glassOf(`block-${id}`);
  for (const p of along(id))
    if (
      paneOnRay(glass, p.x + p.nx * 0.4, 1.2, p.z + p.nz * 0.4, -p.nx, -p.nz, 1)
    )
      return p;
  throw new Error('no window');
};

describe('finding the pane', () => {
  test('every block has glass a car can break, and all of the overlay is on glass', () => {
    for (const id of ['A', 'B', 'C', 'D', 'E', 'F']) {
      const glass = glassOf(`block-${id}`);
      let found = 0;
      for (const p of along(id))
        for (const y of [0.5, 1.2, 2.1]) {
          const pane = paneOnRay(
            glass,
            p.x + p.nx * 0.4,
            y,
            p.z + p.nz * 0.4,
            -p.nx,
            -p.nz,
            1.7,
          );
          if (!pane) continue;
          found += 1;
          expect(pane.w).toBeLessThanOrEqual(1.5);
          expect(pane.h).toBeLessThanOrEqual(2);
          expect(Math.abs(pane.u)).toBeLessThanOrEqual(pane.w / 2 + 1e-6);
          expect(Math.abs(pane.v)).toBeLessThanOrEqual(pane.h / 2 + 1e-6);
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as const) {
            const across =
                pane.x * pane.nz - pane.z * pane.nx + (a * pane.w * 0.98) / 2,
              up = pane.y + (b * pane.h * 0.98) / 2;
            expect(
              glass.some(
                (s) =>
                  Math.abs(s.nx - pane.nx) + Math.abs(s.nz - pane.nz) < 0.01 &&
                  onSheet(s, across, up),
              ),
            ).toBe(true);
          }
        }
      expect(found, id).toBeGreaterThan(10);
    }
  });

  test('bars of tall glazing bound the pane', () => {
    // Two triangles, 4 m wide and 3 m high; panes of 1 m by 1.5 m, counted downwards.
    const g = new THREE.PlaneGeometry(4, 3);
    g.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0, 0, 4, 0, 0, 2, 4, 2], 2),
    );
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ name: 'glass_green' }),
    );
    const sheets = sheetsOf(mesh, 'block-F');
    expect(sheets).toHaveLength(1);
    const pane = paneOnRay(sheets, 0.3, 0.4, 1, 0, -1, 2)!;
    expect(pane.x).toBeCloseTo(0.5);
    expect(pane.y).toBeCloseTo(0.75);
    expect(pane.w).toBeCloseTo(0.95);
    expect(pane.h).toBeCloseTo(1.44);
    expect(paneOnRay(sheets, 0.3, 0.4, 1, 0, -1, 0.5)).toBeUndefined();
    expect(paneOnRay(sheets, 0.3, 0.4, -1, 0, 1, 2)).toBeUndefined();
  });
});

describe('a crash', () => {
  test('below 5 m/s nothing, then cracks, above 9 m/s a hole', () => {
    const { run } = start(),
      p = window_();
    crash(p, 4.9);
    run(0.1);
    expect(list).toHaveLength(0);
    crash(p, 6);
    run(0.1);
    expect(list.map((b) => b.hole)).toEqual([false]);
    crash(p, 12);
    run(0.1);
    expect(list.map((b) => b.hole)).toEqual([true]);
  });

  test('only walls count, and brick stays brick', () => {
    const { run } = start();
    crash(window_(), 12, { what: 'vehicle' });
    crash(window_(), 12, { what: 'bush' });
    const glass = glassOf('block-B');
    const bare = [...along('B')].find((p) =>
      [-1, -0.5, 0, 0.5, 1].every((s) =>
        [0.5, 1.2, 2.1].every(
          (y) =>
            !paneOnRay(
              glass,
              p.x + p.nx * 0.4 + p.nz * s,
              y,
              p.z + p.nz * 0.4 - p.nx * s,
              -p.nx,
              -p.nz,
              2,
            ),
        ),
      ),
    )!;
    expect(bare).toBeDefined();
    crash(bare, 12);
    run(0.1);
    expect(list).toHaveLength(0);
  });

  test('the same crash gives the same crack', () => {
    const once = () => {
      const { run } = start();
      crash(window_(), 6);
      run(0.1);
      part!.dispose();
      return list[0]!;
    };
    const a = once(),
      b = once();
    expect(b.pane).toEqual(a.pane);
    expect(b.seed).toBe(a.seed);
  });

  test('whole again after 60 s, but not while somebody near looks', () => {
    const { run, camera } = start(),
      p = window_();
    crash(p, 12);
    camera.position.set(p.x + p.nx * 5, 1.6, p.z + p.nz * 5);
    camera.lookAt(p.x, 1.6, p.z);
    camera.updateMatrixWorld(true);
    run(WHOLE_AFTER + 20);
    expect(list).toHaveLength(1);
    camera.position.set(p.x + p.nx * 30, 1.6, p.z + p.nz * 30);
    camera.updateMatrixWorld(true);
    run(2);
    expect(list).toHaveLength(0);
  });

  test('at once with home(), but not for a single vehicle', () => {
    const { run } = start();
    crash(window_(), 12);
    run(0.1);
    const root = part!;
    root.home('yard:1');
    crash(window_('D'), 12);
    run(0.1);
    expect(list).toHaveLength(2);
    root.home();
    crash(window_('D'), 6);
    run(0.1);
    expect(list.map((b) => b.hole)).toEqual([false]);
  });

  test('a block that a game takes away loses its damage', () => {
    const { run } = start();
    crash(window_('C'), 12);
    crash(window_('D'), 12);
    const back = raze(
      'C',
      campus.buildings.find((b) => b.id === 'C')!.footprint!,
    );
    run(0.1);
    back();
    expect(list.map((b) => b.pane.part)).toEqual(['block-D']);
  });
});

test('a blast breaks up to 8 panes within 14 m', () => {
  const { run } = start(),
    p = window_('D');
  const at = { x: p.x + p.nx * 4, y: 0, z: p.z + p.nz * 4 };
  driveEvents.blast({ ...at, radius: 8, vehicle: 'yard:1' });
  run(0.1);
  expect(list).toHaveLength(BLAST_PANES);
  for (const { pane } of list)
    expect(
      Math.hypot(pane.x - at.x, pane.y - 1, pane.z - at.z),
    ).toBeLessThanOrEqual(BLAST_REACH + 1);
});

test('never more than 24 at once, the oldest is whole first', () => {
  const broken = new BrokenPanes();
  const pane = (i: number): Pane => ({
    part: 'block-C',
    x: i * 2,
    y: 1,
    z: 0,
    nx: 0,
    nz: 1,
    w: 1,
    h: 1,
    u: 0,
    v: 0,
  });
  for (let i = 0; i < 40; i += 1) {
    broken.hit(pane(i), i % 2 > 0);
    broken.update(
      0.1,
      () => true,
      () => false,
    );
  }
  expect(broken.list).toHaveLength(24);
  expect(broken.list[0]!.pane.x).toBe(32);
});

test('no pane before a place of prayer', () => {
  const holy = holyPlaces(campus, layouts);
  for (const a of campus.areas.filter((k) => /masjid|prayer/.test(k.kind)))
    for (const [x, z] of a.polygon!) expect(holy(x, 1.2, z)).toBe(true);
  let rooms = 0;
  for (const l of layouts)
    for (const f of l.floors)
      for (const r of f.rooms) {
        if (r.kind !== 'prayer_room') continue;
        rooms += 1;
        const u = (r.rect.u0 + r.rect.u1) / 2,
          v = (r.rect.v0 + r.rect.v1) / 2,
          { origin: o, u: a, v: b } = l.frame;
        const x = o[0] + a[0] * u + b[0] * v,
          z = o[1] + a[1] * u + b[1] * v;
        expect(holy(x, f.base + 1.2, z)).toBe(true);
      }
  expect(rooms).toBeGreaterThan(0);
  const p = window_('C');
  expect(holy(p.x - p.nx, 1.2, p.z - p.nz)).toBe(false);
});

test('a main door only cracks, on the leaf that was hit', () => {
  const door = entranceDoors(layouts, ROOM_STYLES.swingDoors.blocks)[0]!;
  const [x, y, z] = door.position,
    cos = Math.cos(door.yaw),
    sin = Math.sin(door.yaw);
  for (const side of [-1, 1]) {
    const leaf = leafAt(
      door,
      x + cos * side * 0.5,
      y + 1.2,
      z - sin * side * 0.5,
    )!;
    expect((leaf.x - x) * cos - (leaf.z - z) * sin).toBeCloseTo(side * 0.6);
    // To the right as seen from outside is `nz, -nx`: the mark lies where it was hit.
    const hx = leaf.x + leaf.nz * leaf.u,
      hz = leaf.z - leaf.nx * leaf.u;
    expect((hx - x) * cos - (hz - z) * sin).toBeCloseTo(side * 0.5);
    const broken = new BrokenPanes();
    expect(broken.hit(leaf, true, new EntranceSwing([door]))).toBe('cracks');
  }
  expect(leafAt(door, x + cos * 3, y + 1.2, z - sin * 3)).toBeUndefined();
});

test('shards fall, lie for six seconds and are gone; never more than 160', () => {
  const glass = new BrokenGlass();
  const pane: Pane = {
    part: 'block-C',
    x: 0,
    y: 1.5,
    z: 0,
    nx: 0,
    nz: 1,
    w: 1,
    h: 1.6,
    u: 0,
    v: 0,
  };
  for (let i = 0; i < 8; i += 1) glass.shatter(pane, 34, 0, 1);
  expect(glass.falling).toBe(MOST_SHARDS);
  for (let t = 0; t < 5; t += 1 / 60) glass.update(1 / 60);
  expect(glass.falling).toBe(MOST_SHARDS);
  for (let t = 0; t < 4; t += 1 / 60) glass.update(1 / 60);
  expect(glass.falling).toBe(0);
  expect(glass.shards.visible).toBe(false);
  glass.dispose();
});
