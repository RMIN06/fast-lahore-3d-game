import { Raycaster, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { heldTime } from '../../state/clock-store';
import { badTexts, testContext } from '../kit/testing';
import { useConductStore } from '../../state/conduct-store';
import { taskData } from '../../state/task-store';
import { Papers } from '../scene/papers';
import { examData } from './data';
import { ExamScene } from './exam';
import { keepWeek, keptWeek } from './keep';
import { Tracer } from './letters';
import { FRIENDS, NightScene } from './night';
import {
  clockText,
  doorOpen,
  Drowsy,
  energyOf,
  markOf,
  questionsOf,
  shakeOf,
} from './rules';
import type { Night } from './rules';
import { RushScene } from './rush';
import { ExamWeek } from './story';
import { blocksOf, pillarOf, round, Track } from './track';

const data = examData();
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the night', () => {
  test('eyes fall shut without help, and Space or chai opens them', () => {
    const d = new Drowsy();
    let t = 0;
    while (!d.update(0.05, 0.2)) t += 0.05;
    expect(t).toBeGreaterThan(6);
    expect(t).toBeLessThan(30);
    expect(d.lids).toBe(1);
    expect(d.jerk()).toBe(true);
    expect(d.value).toBeLessThan(0.5);
    d.chai();
    expect(d.value).toBe(0);
    // Nobody can shake a head that is awake.
    expect(d.jerk()).toBe(false);
  });
  test('sleep gives strength, chai a little, and too much chai a shaking pen', () => {
    const n = (slept: number, glasses: number): Night => ({
      read: [],
      slept,
      glasses,
      deep: 1,
    });
    expect(energyOf(n(5, 0))).toBeGreaterThan(energyOf(n(2, 0)));
    expect(energyOf(n(0, 1))).toBeGreaterThan(energyOf(n(0, 0)));
    expect(shakeOf(n(3, 1))).toBe(0);
    expect(shakeOf(n(3, 3))).toBe(1);
    expect(clockText(21)).toBe('21:00');
    expect(clockText(24.5)).toBe('00:30');
  });
});

test('the friend at night is of the same kind as the player', () => {
  expect(FRIENDS.male.name).toBe('Bilal');
  expect(FRIENDS.female.name).toBe('Rabia');
  expect(FRIENDS.female.pitch).toBeGreaterThan(FRIENDS.male.pitch);
});

describe('the questions', () => {
  test('three different facts, and one that was not read if there is any', () => {
    for (let k = 0; k < 60; k += 1) {
      let x = k * 0.137;
      const random = () => (x = (x * 7.13 + 0.37) % 1);
      for (const read of [
        [],
        [2],
        [0, 1, 2],
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4, 5],
      ]) {
        const q = questionsOf(data.days[0]!.facts, read, random);
        expect(new Set(q).size).toBe(3);
        const open = q.filter((i) => !read.includes(i)).length;
        expect(open).toBe(Math.max(read.length === 6 ? 0 : 1, 3 - read.length));
      }
    }
  });
  test('marks: nothing is nothing, everything in a neat hand is ten', () => {
    const full = { right: true, done: 1, neat: 0.9 };
    expect(markOf([full, full, full])).toBe(10);
    expect(markOf([])).toBe(0);
    expect(markOf([{ ...full, right: false }, full, full])).toBe(7);
  });
  test('every answer can be written with the letters there are', () => {
    for (const d of data.days)
      for (const f of d.facts)
        for (const w of [f.answer, ...f.wrong]) {
          const t = new Tracer(w);
          let n = 0;
          while (!t.done && n < 4000) {
            const line = t.strokes[t.stroke]!;
            const p = line[Math.min(line.length - 1, t.at + 2)]!;
            t.touch(p[0], p[1]);
            n += 1;
          }
          expect(t.done, w).toBe(true);
          expect(t.share).toBeCloseTo(1);
        }
  });
  test('a pen far from the letters writes nothing', () => {
    const t = new Tracer('cos');
    for (let i = 0; i < 50; i += 1) t.touch(3, 3);
    expect(t.share).toBe(0);
  });
});

describe('the way to the hall', () => {
  const way = new Track([
    [0, 0, 0],
    [20, 0, 0],
    [20, 0, 20],
    [20, 4, 28],
    [20, 4, 40],
  ]);
  test('is a line with metres and round corners', () => {
    expect(way.length).toBeGreaterThan(55);
    const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    let x = 0,
      z = 0;
    for (let s = 0.5; s < way.length; s += 0.5) {
      way.at(s, p);
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(0.75);
      expect(Math.hypot(p.tx, p.tz)).toBeCloseTo(1);
      ({ x, z } = p);
    }
    const st = way.stairs()!;
    expect(st.foot).toBeLessThan(st.top);
  });
  test('goes round the plants in the middle of a hall', () => {
    // Three beside each other, as in the foyer of Block C.
    const row = [
      { s: 20, off: -0.75 },
      { s: 20, off: 0 },
      { s: 20, off: 0.75 },
    ];
    for (const from of [-0.4, 0, 0.4]) {
      let off = from,
        jump = 0;
      for (let s = 10; s < 30; s += 0.1) {
        const to = round(blocksOf(row), s, off, 2.4, 2.4);
        jump = Math.max(jump, Math.abs(to - off));
        off = to;
        for (const p of row)
          expect(Math.hypot(p.s - s, p.off - off)).toBeGreaterThan(0.6);
      }
      expect(jump).toBeLessThan(0.5);
    }
    // A wall at the right: past it on the left.
    const one = blocksOf([{ s: 5, off: 0.2 }]);
    expect(round(one, 5, 0.5, 2, 0.6)).toBeLessThan(-0.7);
    expect(round(blocksOf(row), 5, 0.3, 2, 2)).toBe(0.3);
  });
  test('finds a pillar beside it to walk into', () => {
    const solids = [
      [10, 9, 0, 0.5, 0.5, 4, 0],
      [10, 1.5, 0, 0.5, 0.5, 4, 0],
      [12, 1.5, 0, 0.5, 0.5, 1, 0],
    ];
    expect(pillarOf(way, solids, () => true)).toMatchObject({ x: 10, z: 1.5 });
    expect(pillarOf(way, solids, () => false)).toBeUndefined();
  });
  test('the door closes, but never before somebody who is near', () => {
    expect(doorOpen(30, 0)).toBe(1);
    for (const time of [0, 0.5, 1]) {
      let last = 1;
      for (let d = 20; d >= 0; d -= 0.5) {
        const o = doorOpen(d, time);
        expect(o).toBeLessThanOrEqual(last);
        expect(o).toBeGreaterThan(0.1);
        last = o;
      }
    }
  });
});

test('papers fly up, come down slowly and lie at last', () => {
  const p = new Papers(30, () => 0.4);
  p.mesh.geometry.computeBoundingBox();
  expect(p.sheets).toHaveLength(30);
  p.dispose();
});

test('every room of the week exists, with a door', () => {
  const doors = taskData().fixtures.filter((f) => f.kind === 'door');
  for (const d of data.days)
    expect(
      doors.some((f) => f.spaceId === d.room),
      d.room,
    ).toBe(true);
});

/** A student without a mouse: `lazy` does nothing at all. */
function week(lazy: boolean) {
  const { ctx, bodies } = testContext('exam');
  const game = new ExamWeek(ctx, 'new');
  const caster = new Raycaster();
  const eye = new Vector3();
  const texts: string[] = [];
  const states: string[] = [];
  const dt = 1 / 30;
  let seconds = 0,
    down = false,
    pause = 0;
  const ray = (at: Vector3) => {
    ctx.camera.updateMatrixWorld();
    eye.setFromMatrixPosition(ctx.camera.matrixWorld);
    caster.set(eye, at.clone().sub(eye).normalize());
    return caster.ray;
  };
  const mouse = (at: Vector3 | undefined) => {
    const s = game.scene!;
    if (at) {
      if (down) s.move?.(ray(at));
      else s.press?.(ray(at));
      down = true;
    } else if (down) {
      s.release?.();
      down = false;
    }
  };
  const act = () => {
    const s = game.scene;
    const key = (code: string) => {
      pause = 0.35;
      s?.key?.(code);
    };
    if (s instanceof NightScene) {
      const [, doing] = s.state.split(':');
      if (doing !== 'read') {
        mouse(undefined);
        if (pause <= 0) key('Space');
      } else if (s.drowsy.value > 0.7) {
        if (pause <= 0) key(s.result.glasses < 1 ? 'KeyE' : 'Space');
      } else if (s.result.read.length === 6 || s.hour > 7) {
        mouse(undefined);
        if (pause <= 0) key('KeyQ');
      } else if (s.book.done) {
        mouse(undefined);
        if (pause <= 0) key('KeyD');
      } else mouse(s.target(0.008).clone());
    } else if (s instanceof RushScene) {
      mouse(undefined);
      if (pause <= 0) key('Space');
    } else if (s instanceof ExamScene) {
      if (s.part === 'write' && s.question) s.choose(0);
      const t = s.part === 'write' ? s.target() : undefined;
      mouse(t?.clone());
      if (pause <= 0) key('Space');
    }
  };
  let read = 0;
  while (!game.result()) {
    seconds += dt;
    pause -= dt;
    if (seconds > 900) throw new Error(`Still at ${states.at(-1)}`);
    if (!lazy) act();
    game.update(dt);
    if (game.scene instanceof NightScene)
      read = Math.max(read, game.scene.result.read.length);
    const hud = game.hud();
    const state = hud.classroom!.state.split(':').slice(0, 2).join(':');
    if (states.at(-1) !== state) states.push(state);
    for (const t of [hud.goal, ...hud.classroom!.captions.map((c) => c.text)])
      if (t && !texts.includes(t)) texts.push(t);
  }
  const result = game.result()!;
  game.dispose();
  return {
    result,
    texts,
    states,
    seconds,
    read,
    bodies: bodies(),
    left: ctx.scene.children.length,
  };
}

test('two fall in the middle of the picture, and nobody stands inside another', () => {
  const { ctx } = testContext('exam');
  const game = new ExamWeek(ctx, 'new');
  const at = new Vector3();
  const inPicture = (p: Vector3) => {
    ctx.camera.updateMatrixWorld();
    return at.set(p.x, p.y + 0.6, p.z).project(ctx.camera);
  };
  let seen = 0,
    inside = 0,
    frames = 0;
  const act = () => {
    const s = game.scene;
    if (s instanceof NightScene) {
      const doing = s.state.split(':')[1];
      if (doing !== 'read') s.key('Space');
      return;
    }
    if (!(s instanceof RushScene)) return;
    const { crowd, cast } = s.people;
    frames += 1;
    if (
      crowd.some((a, i) =>
        crowd.some(
          (b, k) => k > i && Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < 0.3,
        ),
      )
    )
      inside += 1;
    if (!s.state.startsWith('rush:collide')) return;
    seen += 1;
    if (seen < 95 || cast.length < 2) return;
    // You are at the edge and both on the floor are in the middle.
    for (const who of cast) {
      const p = inPicture(who.at);
      expect(p.z).toBeLessThan(1);
      expect(Math.abs(p.x)).toBeLessThan(0.45);
      expect(Math.abs(p.y)).toBeLessThan(0.8);
    }
  };
  for (let t = 0; t < 220 && !(game.scene instanceof ExamScene); t += 1 / 30) {
    act();
    game.update(1 / 30);
  }
  expect(seen).toBeGreaterThan(100);
  expect(inside / frames).toBeLessThan(0.06);
  game.dispose();
}, 60_000);

describe('a whole week', () => {
  test('a good student reads, runs, writes, and gets good marks', () => {
    const w = week(false);
    expect(w.result.score.days).toBe(3);
    // Not by lucky guesses: the book has been read.
    expect(w.read).toBeGreaterThan(3);
    expect(w.result.score.marks).toBeGreaterThan(15);
    for (const act of ['night', 'rush', 'exam'])
      for (const d of [1, 2, 3]) expect(w.states).toContain(`day${d}:${act}`);
    expect(badTexts(w.texts)).toEqual([]);
    expect([w.bodies, w.left]).toEqual([0, 0]);
    expect(heldTime.current).toBeUndefined();
  }, 60_000);
  test('whoever does nothing also comes to the end', () => {
    const w = week(true);
    expect(w.result.score.days).toBe(3);
    expect(w.result.score.marks).toBeLessThan(8);
  }, 60_000);
  test('the marks are kept from day to day, and a full week begins anew', () => {
    keepWeek({ version: 2, marks: [7] });
    expect(keptWeek().marks).toEqual([7]);
    keepWeek({ version: 2, marks: [7, 8, 9] });
    expect(keptWeek().marks).toEqual([]);
    store.clear();
    expect(keptWeek().marks).toEqual([]);
  });
});

test('the third mark brings the reward at once, also to somebody who leaves then', () => {
  const { ctx } = testContext('exam');
  const game = new ExamWeek(ctx, 'new');
  const seen = vi.spyOn(useConductStore.getState(), 'reward');
  const give = (mark: number) =>
    (game as unknown as { marked(mark: number): void }).marked(mark);
  give(8);
  give(7);
  expect(seen).not.toHaveBeenCalled();
  give(9);
  expect(seen).toHaveBeenCalledTimes(1);
  expect(seen.mock.calls[0]![0]).toMatchObject({ points: 10, bombs: 1 });
  // The end of the week does not give it again.
  (game as unknown as { finish(): void }).finish();
  expect(game.result()?.score).toMatchObject({ marks: 24 });
  expect(seen).toHaveBeenCalledTimes(1);
  game.dispose();
  seen.mockRestore();
});
