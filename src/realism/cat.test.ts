import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import data from '../../data/details/cat.json';
import type { Manifest } from './manifest';
import { CatBody } from './cat';
import {
  AWAY,
  CatGround,
  CatMind,
  dayPlan,
  HURRY,
  placesOf,
  STROLL,
} from './cat-mind';
import type { Walker } from './cat-mind';

const file = (name: string) =>
  readFileSync(new URL(`../../public/world/${name}`, import.meta.url));
const garden = JSON.parse(file('north.json').toString()) as Manifest;
const ground = new CatGround(data, [garden]);
const places = placesOf(data);
const roofs = places.filter((p) => p.shelter);

/** Only what stands along its paths, so a whole day is quick to check. */
const close = (o: { x: number; z: number }) =>
  places.some((p) => Math.hypot(p.at[0] - o.x, p.at[1] - o.z) < 9);
const solids = garden.solids.filter(close),
  shrubs = garden.plants.filter(
    (p) =>
      close(p) &&
      /hedge|ball|topiary|column|shade|mango|palm|ashoka/.test(p.kind),
  );

/** Metres from a point to the nearest solid thing or hedge, measured without the cat's own grid. */
function room(x: number, z: number): number {
  let least = Infinity;
  for (const s of solids) {
    const dx = x - s.x,
      dz = z - s.z,
      a = Math.abs(dx * Math.cos(s.r) - dz * Math.sin(s.r)) - s.w / 2,
      b = Math.abs(dx * Math.sin(s.r) + dz * Math.cos(s.r)) - s.d / 2;
    least = Math.min(
      least,
      Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)),
    );
  }
  for (const p of shrubs)
    least = Math.min(
      least,
      Math.hypot(x - p.x, z - p.z) -
        (/hedge|ball/.test(p.kind) ? 0.42 : 0.2) * (p.s ?? 1),
    );
  return least;
}
const underRoof = (x: number, z: number) =>
  roofs.some((p) => Math.hypot(p.at[0] - x, p.at[1] - z) < 0.75);

interface Run {
  from: number;
  seconds: number;
  minuteSeconds?: number;
  wet?: (t: number) => boolean;
  people?: (t: number, cat: CatMind) => Walker[];
  each?: (cat: CatMind, t: number, dt: number) => void;
}
function live({ from, seconds, minuteSeconds = 1, wet, people, each }: Run) {
  const cat = new CatMind(data, ground),
    dt = 1 / 20;
  for (let t = 0; t < seconds; t += dt) {
    const minutes = (from + t / minuteSeconds) % 1440;
    const now = { minutes, minuteSeconds, wet: wet?.(t) ?? false };
    cat.update(dt, now, people?.(t, cat) ?? [[1e9, 1e9]]);
    each?.(cat, t, dt);
  }
  return cat;
}

describe('the campus cat', () => {
  it('rests only where nothing stands; its shelters are benches', () => {
    for (const p of places) {
      if (p.shelter) {
        const bench = garden.solids.find(
          (s) => Math.hypot(s.x - p.at[0], s.z - p.at[1]) < 0.4,
        );
        expect(bench?.w, p.id).toBeGreaterThan(1.2);
      } else {
        expect(ground.free(...p.at), p.id).toBe(true);
        expect(room(...p.at), p.id).toBeGreaterThan(0.15);
      }
      expect(ground.free(...p.lane), `lane of ${p.id}`).toBe(true);
    }
    expect(roofs.length).toBeGreaterThan(0);
  });

  it('stays on free ground all day, at the pace of a cat', () => {
    let walked = 0,
      rested = 0;
    let before: [number, number] | undefined;
    live({
      from: 0,
      seconds: 1440,
      each: (cat, t, dt) => {
        const all = [
          cat.x,
          cat.z,
          cat.heading,
          cat.speed,
          cat.turn,
          cat.sit,
          cat.lie,
          cat.lookYaw,
          cat.lookPitch,
        ];
        if (!all.every(Number.isFinite))
          throw new Error(`not a number at ${t}`);
        if (!underRoof(cat.x, cat.z)) {
          if (!ground.free(cat.x, cat.z))
            throw new Error(`off its ground at ${t}`);
          if (room(cat.x, cat.z) < 0.06)
            throw new Error(`in something at ${t}`);
        }
        if (cat.speed > STROLL + 0.01) throw new Error(`too fast at ${t}`);
        if (before) {
          const step = Math.hypot(cat.x - before[0], cat.z - before[1]);
          if (step > (STROLL + 0.02) * dt) throw new Error(`jumps at ${t}`);
          if (step > 0.1 * dt) walked += dt;
        }
        if (cat.sit === 1 || cat.lie === 1) rested += dt;
        before = [cat.x, cat.z];
      },
    });
    // Strolls a good part of the day and rests the other.
    expect(walked / 1440).toBeGreaterThan(0.15);
    expect(rested / 1440).toBeGreaterThan(0.35);
  });

  it('is in the same place at the same time of day', () => {
    for (const minuteSeconds of [1, 60])
      for (const at of [300, 511, 640, 777, 900, 1010]) {
        const early = live({
            from: at - 100 / minuteSeconds,
            seconds: 100,
            minuteSeconds,
          }),
          late = live({ from: at, seconds: 0.05, minuteSeconds });
        expect(
          Math.hypot(early.x - late.x, early.z - late.z),
          `${at}`,
        ).toBeLessThan(2.5);
      }
    expect(dayPlan(10, 1)).toEqual(dayPlan(10, 1));
    // The last stay of the day is a short walk from the first.
    for (const s of [1, 60]) {
      const plan = dayPlan(10, s);
      expect(Math.abs(plan[0]! - plan[plan.length - 1]!)).toBeLessThanOrEqual(
        3,
      );
    }
  });

  it('gets away from people without running into anything', () => {
    let closest = Infinity,
      fled = false;
    live({
      from: 600,
      seconds: 400,
      // Walks straight at the cat again and again.
      people: (t, cat) => {
        const far = Math.max(0.2, 7 - (t % 14) * 1.3),
          a = Math.floor(t / 14) * 2.1;
        return [[cat.x + Math.cos(a) * far, cat.z + Math.sin(a) * far]];
      },
      each: (cat, t) => {
        fled ||= cat.doing === 'escaping';
        if (cat.speed > AWAY + 0.01) throw new Error(`too fast at ${t}`);
        if (!underRoof(cat.x, cat.z) && !ground.free(cat.x, cat.z))
          throw new Error(`off its ground at ${t}`);
        closest = Math.min(closest, room(cat.x, cat.z));
      },
    });
    expect(fled).toBe(true);
    // Somebody who only stands there is left behind.
    let start: [number, number] | undefined;
    const cat = live({
      from: 610,
      seconds: 6,
      people: (_, c) => [(start ??= [c.x + 0.8, c.z])],
    });
    expect(Math.hypot(cat.x - start![0], cat.z - start![1])).toBeGreaterThan(
      1.6,
    );
  });

  it('waits under a bench while it rains', () => {
    const cat = live({
      from: 700,
      seconds: 60,
      wet: (t) => t > 5,
      each: (c) => expect(c.speed).toBeLessThan(HURRY + 0.01),
    });
    expect(
      roofs.some((p) => Math.hypot(p.at[0] - cat.x, p.at[1] - cat.z) < 0.15),
    ).toBe(true);
    expect(cat.lie).toBe(1);
    // Also when somebody stands in front of that bench.
    const roof = roofs.find((p) => p.id === 'under-bench')!,
      dx = roof.lane[0] - roof.at[0],
      dz = roof.lane[1] - roof.at[1],
      l = Math.hypot(dx, dz),
      there: Walker = [
        roof.at[0] + (dx / l) * 2.3,
        roof.at[1] + (dz / l) * 2.3,
      ];
    const shy = live({
      from: 744,
      seconds: 40,
      wet: (t) => t > 2,
      people: () => [there],
    });
    expect(
      roofs.some((p) => Math.hypot(p.at[0] - shy.x, p.at[1] - shy.z) < 0.15),
    ).toBe(true);
  });
});

describe('the cat model', () => {
  const glb = file('cat.glb'),
    json = JSON.parse(
      glb.subarray(20, 20 + glb.readUInt32LE(12)).toString(),
    ) as {
      nodes: {
        name: string;
        translation?: number[];
        rotation?: number[];
        children?: number[];
      }[];
      skins: { joints: number[] }[];
      meshes: { primitives: { indices: number }[] }[];
      accessors: { count: number }[];
    };

  it('is small', () => {
    expect(glb.length).toBeLessThan(150_000);
    const triangles = json.meshes
      .flatMap((m) => m.primitives)
      .reduce((s, p) => s + json.accessors[p.indices]!.count / 3, 0);
    expect(triangles).toBeLessThan(6000);
  });

  it('puts its paws down without sliding', () => {
    const joints = json.skins[0]!.joints,
      all = json.nodes.map((n, i) => {
        const o = joints.includes(i) ? new THREE.Bone() : new THREE.Object3D();
        o.name = n.name;
        if (n.translation) o.position.fromArray(n.translation);
        if (n.rotation)
          o.quaternion.fromArray(
            n.rotation as [number, number, number, number],
          );
        return o;
      });
    json.nodes.forEach((n, i) =>
      n.children?.forEach((c) => all[i]!.add(all[c]!)),
    );
    const root = new THREE.Object3D();
    all.filter((o) => !o.parent).forEach((o) => root.add(o));
    root.updateMatrixWorld(true);
    const source = new THREE.SkinnedMesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial(),
    );
    root.add(source);
    source.bind(new THREE.Skeleton(joints.map((j) => all[j] as THREE.Bone)));
    const body = new CatBody(source),
      cat = new CatMind(data, ground),
      dt = 1 / 60;
    const paws = ['pawL', 'pawR', 'toeL', 'toeR'],
      at = new THREE.Vector3(),
      last = new Map<string, THREE.Vector3>();
    let still = 0,
      slid = 0,
      frames = 0;
    for (let t = 0; t < 120; t += dt) {
      cat.update(dt, { minutes: 600 + t, minuteSeconds: 1, wet: false }, [
        [1e9, 1e9],
      ]);
      body.pose(cat, dt, t);
      body.group.updateMatrixWorld(true);
      if (cat.speed < 0.4 || cat.sit + cat.lie > 0) {
        last.clear();
        continue;
      }
      frames++;
      for (const name of paws.slice(2)) {
        body.group.getObjectByName(name)!.getWorldPosition(at);
        if (!Number.isFinite(at.x + at.y + at.z))
          throw new Error('not a number');
        const low = at.y - ground.height(at.x, at.z) < 0.024,
          p = last.get(name);
        if (low && p) {
          still++;
          if (Math.hypot(at.x - p.x, at.z - p.z) > 0.002) slid++;
        }
        if (low) last.set(name, (p ?? new THREE.Vector3()).copy(at));
        else last.delete(name);
      }
    }
    expect(frames).toBeGreaterThan(300);
    expect(still / frames).toBeGreaterThan(0.9); // two paws, each more than half of the time
    expect(slid / still).toBeLessThan(0.08);
  });
});
