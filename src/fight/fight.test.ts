import { describe, expect, test } from 'vitest';
import { useConductStore } from '../state/conduct-store';
import { DOWN, moodOf, Opponent, strengthOf, UP } from './brain';
import type { Mood } from './brain';
import { REASON } from './fight';
import { behindCorner, nearestGuard } from './guards';
import type { Ring } from './mover';
import { guardAt, Square, student } from './ring-fixture';
import {
  BLOWS,
  DODGE,
  GUARD_AFTER,
  PAUSE,
  REST,
  SITS,
  STRENGTH,
  WARNING,
} from './rules';

const nameOf = (mood: Mood, not = 0) => {
  let n = not;
  for (let i = 0; ; i += 1)
    if (moodOf(`student-${i}`) === mood && n-- === 0) return `student-${i}`;
};
/** The player and one man in front of him. */
const pair = (mood: Mood, ...more: ReturnType<typeof student>[]) =>
  new Square([student(nameOf(mood), 0, -0.8), ...more]);

describe('blows of the player', () => {
  test('one punch takes 12, after 0.18 s and not before', () => {
    const s = pair('back').run(0.15, { punch: true });
    expect(s.fight.opponent).toBeUndefined();
    s.run(0.1);
    const { meter } = s.fight.opponent!;
    expect(meter.full - meter.value).toBe(12);
    expect(s.sounds).toContain('fx-fight-tup');
    s.run(1);
    expect(meter.full - meter.value).toBe(12);
  });
  test('a kick takes 22 and pushes him one step back', () => {
    const s = pair('fight').run(0.4, { kick: true });
    const o = s.fight.opponent!;
    expect(o.meter.full - o.meter.value).toBe(22);
    s.run(0.55);
    expect(o.z).toBeLessThan(-1.2);
  });
  test('no step back over an edge', () => {
    const s = pair('back');
    s.half = 0.9;
    s.run(3, { kick: true });
    expect(s.fight.opponent!.z).toBeGreaterThan(-0.9);
  });
  test('one blow hits one man, and only who is near and in front', () => {
    const s = new Square([student('a', -0.2, -0.7), student('b', 0.2, -0.75)]);
    s.run(0.3, { punch: true });
    expect(s.fight.opponent!.id).toBe('a');
    expect(s.fight.struck).toBe(1);
    const far = new Square([student('a', 0, -1.1)]).run(1, { punch: true });
    expect(far.fight.on).toBe(false);
    const behind = new Square([student('a', 0, 0.7)]).run(1, { kick: true });
    expect(behind.fight.on).toBe(false);
  });
  test('left and right in turn, with a pause between two', () => {
    const s = pair('back');
    const acts: string[] = [];
    let begun = 0;
    for (let i = 0; i < 300; i += 1) {
      const before = s.fight.swings;
      s.run(1 / 60, { punch: true });
      if (!before && s.fight.swings) {
        begun += 1;
        acts.push(s.fight.own!.act);
      }
    }
    expect(acts.slice(0, 3)).toEqual(['fight.jab', 'fight.cross', 'fight.jab']);
    expect(begun).toBeLessThanOrEqual(
      Math.ceil(5 / (BLOWS.punch.whole + PAUSE)),
    );
  });
  test('the fist does not start at women, teachers, guards, who sits or prays', () => {
    const man = student('x', 0, -0.8);
    for (const p of [
      { ...man, body: 'female' as const },
      { ...man, archetype: 'faculty' as const },
      { ...man, archetype: 'guard' as const },
      { ...man, sits: true },
      { ...man, prays: true },
    ]) {
      const s = new Square([p, student('beside', 0.3, -0.8)]);
      s.run(0.5, { punch: true });
      expect(s.fight.swings).toBe(false);
      expect(s.fight.on).toBe(false);
      expect(s.said).toHaveLength(1);
      s.run(60);
      expect(s.notices).toEqual([]);
    }
  });
  test('a woman as the own figure: the three keys do nothing', () => {
    const s = pair('fight');
    s.me.body = 'female';
    for (const k of ['punch', 'kick', 'dodge'] as const)
      s.run(1, { [k]: true });
    expect(s.fight.own).toBeUndefined();
    expect(s.fight.on).toBe(false);
    expect(s.said).toEqual([]);
  });
  test('where nobody may fight nothing happens', () => {
    const s = pair('fight');
    s.why = 'Not here. People pray here.';
    s.run(1, { kick: true });
    expect(s.fight.on).toBe(false);
    expect(s.said).toEqual([s.why]);
    expect(s.notices).toEqual([]);
  });
});

describe('dodge', () => {
  const jump = (keys: object) => {
    const s = new Square([]);
    let way = 0;
    s.run(0.6, { dodge: true, ...keys }, () => {
      way += (s.fight.own?.move?.speed ?? 0) / 60;
    });
    return way;
  };
  test('1.1 m, to the side one walks to, backwards without a direction', () => {
    expect(jump({})).toBeGreaterThan(DODGE.way - 0.08);
    expect(jump({})).toBeLessThan(DODGE.way + 0.05);
    const s = new Square([]).run(0.1, { dodge: true });
    expect(s.fight.own!.move).toMatchObject({ forward: -1, right: 0 });
    const r = new Square([]).run(0.1, { dodge: true, right: 1 });
    expect(r.fight.own).toMatchObject({ act: 'fight.dodgeR' });
    expect(r.fight.own!.move).toMatchObject({ right: 1 });
  });
  test('the next one only after 0.9 s', () => {
    const s = new Square([]).run(0.6, { dodge: true });
    s.run(0.05, { dodge: true });
    expect(s.fight.own).toBeUndefined();
    s.run(0.3).run(0.05, { dodge: true });
    expect(s.fight.own).toBeDefined();
  });
  test('inside the safe time nothing hits, a crash always does', () => {
    const s = new Square([]);
    const by = (b: 'punch' | 'kick' | 'crash') =>
      s.fight.dodges({ amount: 8, by: b });
    s.run(1 / 60, { dodge: true });
    expect(by('punch')).toBe(false);
    s.run(0.1);
    expect(by('punch')).toBe(true);
    expect(by('kick')).toBe(true);
    expect(by('crash')).toBe(false);
    s.run(0.33);
    expect(by('punch')).toBe(false);
  });
});

describe('the opponent', () => {
  test('always the same one; half step back, 35 % fight, 15 % run', () => {
    const n = 4000;
    const count = { back: 0, fight: 0, run: 0 };
    for (let i = 0; i < n; i += 1) {
      count[moodOf(`student-${i}`)] += 1;
      const full = strengthOf(`student-${i}`);
      expect(full).toBeGreaterThanOrEqual(STRENGTH[0]);
      expect(full).toBeLessThanOrEqual(STRENGTH[1]);
    }
    expect(count.back / n).toBeCloseTo(0.5, 1);
    expect(count.fight / n).toBeCloseTo(0.35, 1);
    expect(count.run / n).toBeCloseTo(0.15, 1);
    expect(moodOf('student-7')).toBe(moodOf('student-7'));
  });
  test('a fighter shows every blow 0.45 s before it', () => {
    const s = pair('fight').run(0.4, { punch: true });
    let warned = 0,
      blows = 0,
      was = '';
    s.run(5, {}, () => {
      const { phase } = s.fight.opponent!;
      if (phase === 'warn') warned = was === 'warn' ? warned + 1 / 60 : 0;
      if (phase === 'blow' && was !== 'blow') {
        blows += 1;
        expect(warned).toBeGreaterThan(WARNING - 0.04);
      }
      was = phase;
    });
    expect(blows).toBeGreaterThan(1);
    expect(s.hurts.length).toBeGreaterThan(0);
    for (const h of s.hurts) expect([8, 14]).toContain(h);
  });
  test('who jumps at the sign is not hit', () => {
    const s = pair('fight').run(0.4, { punch: true });
    s.run(0.1, {}, () => undefined);
    let jumps = 0;
    for (let i = 0; i < 60 * 5; i += 1) {
      const o = s.fight.opponent!;
      const t = (o as unknown as { t: number }).t;
      const now = o.phase === 'blow' && t < 0.04;
      if (now) jumps += 1;
      s.run(1 / 60, now ? { dodge: true } : {});
    }
    expect(jumps).toBeGreaterThan(1);
    expect(s.hurts).toEqual([]);
  });
  test('at 25 he gives up, at 0 he sits 4 s, gets up and leaves', () => {
    const s = pair('fight', guardAt(300, 300));
    const o0 = s.people[0]!;
    while (!s.fight.opponent?.out) {
      s.stand();
      s.run(0.58, { punch: true });
      const o = s.fight.opponent!;
      if (o.meter.value <= 25) expect(o.tame).toBe(true);
      expect(s.time).toBeLessThan(12);
    }
    const o = s.fight.opponent!;
    expect(o.meter.value).toBe(0);
    let sat = 0;
    s.run(DOWN + SITS + UP + 1, {}, () => {
      if (o.phase === 'down') sat += 1 / 60;
    });
    expect(sat).toBeGreaterThan(DOWN + SITS + UP - 0.6);
    expect(o.phase).toBe('leave');
    s.run(60);
    expect(o.home).toBe(true);
    expect(s.fight.person(o0.id, o0.at)).toBeUndefined();
  });
  test('who steps back keeps his hands up and never hits', () => {
    const s = pair('back').run(5.5, { punch: true });
    expect(s.hurts).toEqual([]);
    const o = s.fight.opponent!;
    expect(o.act).toBe('fight.hands');
    expect(Math.hypot(o.x - s.me.x, o.z - s.me.z)).toBeGreaterThan(2);
  });
  test('who runs away is far, then waits', () => {
    const s = pair('run').run(5.5, { punch: true });
    const o = s.fight.opponent!;
    expect(-o.z).toBeGreaterThan(15);
    expect(-o.z).toBeLessThan(22);
  });
  test('while his day goes on he walks back to where it is by now', () => {
    const ring: Ring = {
      free: () => true,
      height: () => 0,
      way: (a, b) => [a, b],
      seen: () => true,
      strike: () => undefined,
      sound: () => undefined,
    };
    const o = new Opponent('x', [0, 0, 0], 0, ring, 'back', 80);
    o.hit('punch', 0, 1);
    o.end();
    const plan: [number, number, number] = [0, 0, 0];
    let last = 0,
      jump = 0;
    for (let i = 0; i < 60 * 40 && !o.home; i += 1) {
      plan[0] += 1.3 / 60;
      const { x, z } = o;
      o.update(1 / 60, { x: 0, y: 0, z: 1 }, plan, false);
      jump = Math.max(jump, Math.hypot(o.x - x, o.z - z));
      last = i;
    }
    expect(o.home).toBe(true);
    expect(last / 60).toBeLessThan(20);
    // Nobody flies.
    expect(jump).toBeLessThan(0.08);
  });
});

describe('the guard and the notice', () => {
  test('one notice for one fight with 20 blows', () => {
    const s = pair('back', guardAt(8, 20));
    let hits = 0;
    for (let i = 0; i < 20; i += 1) {
      s.stand();
      s.run(0.6, { punch: true });
      hits = Math.max(hits, s.fight.struck);
    }
    s.run(30);
    expect(hits).toBeGreaterThan(4);
    expect(s.notices).toEqual([REASON]);
  });
  test('he sets off after six seconds, stands between the two and goes back', () => {
    const post = guardAt(20, 10);
    const s = pair('fight', post);
    s.run(GUARD_AFTER, { punch: true });
    expect(s.fight.guard).toBeUndefined();
    s.run(0.5);
    const g = s.fight.guard!;
    expect(g.id).toBe(post.id);
    expect(g.extra).toBe(false);
    let calls = 0;
    s.run(8, {}, () => {
      if (g.phase === 'between' && s.fight.on) calls += 1;
    });
    expect(calls).toBe(0);
    expect(s.notices).toEqual([REASON]);
    expect(s.said.some((t) => t.includes('Bas!'))).toBe(true);
    const hurts = s.hurts.length;
    s.run(40);
    expect(s.hurts).toHaveLength(hurts);
    expect(s.fight.guard).toBeUndefined();
    expect(s.fight.person(post.id, post.at)).toBeUndefined();
  });
  test('the guard is a man; when all are far one comes round the corner', () => {
    const woman = { ...guardAt(3, 3), body: 'female' as const };
    expect(nearestGuard([woman], 0, 0)).toBeUndefined();
    expect(nearestGuard([woman, guardAt(9, 9)], 0, 0)?.body).toBe('male');
    expect(nearestGuard([guardAt(30, 30)], 0, 0)).toBeUndefined();
    const s = pair('back', woman);
    s.run(GUARD_AFTER + 0.5, { punch: true });
    const g = s.fight.guard!;
    expect(g.extra).toBe(true);
    s.run(20);
    expect(s.notices).toEqual([REASON]);
    s.run(40);
    expect(s.fight.guard).toBeUndefined();
  });
  test('round the corner: out of the picture, not too near, not too far', () => {
    const way: [number, number, number][] = [
      [0, 0, 60],
      [0, 0, 20],
      [0, 0, 0],
    ];
    const at = (seen: (z: number) => boolean) =>
      behindCorner(way, (_x, _y, z) => seen(z))![2];
    expect(at(() => false)).toBeCloseTo(16, 0);
    expect(at((z) => z < 30)).toBeCloseTo(30, 0);
    expect(at(() => true)).toBeCloseTo(42, 0);
  });
  test('running away: no guard any more, but the notice comes all the same', () => {
    const s = pair('back', guardAt(8, 20)).run(3, { punch: true });
    s.me.z = 50;
    s.run(1);
    expect(s.fight.on).toBe(false);
    expect(s.notices).toEqual([REASON]);
    s.run(60);
    expect(s.notices).toEqual([REASON]);
  });
  test('no blow that hits, no notice', () => {
    const s = new Square([student('a', 5, 5)]);
    s.run(1, { punch: true }).run(1, { dodge: true }).run(60);
    expect(s.notices).toEqual([]);
  });
  test('then a minute without another fight', () => {
    const s = pair('back', guardAt(8, 10)).run(14, { punch: true });
    expect(s.notices).toHaveLength(1);
    s.people.push(student('other', s.me.x, s.me.z - 0.8));
    s.run(1, { punch: true });
    expect(s.fight.on).toBe(false);
    s.run(REST).run(1, { punch: true });
    expect(s.fight.on).toBe(true);
  });
  test('an accident in the fight: it is over, with one notice', () => {
    const s = pair('fight').run(3, { punch: true });
    s.fight.stop();
    expect(s.fight.on).toBe(false);
    s.run(60);
    expect(s.notices).toEqual([REASON]);
  });
  test('the notice counts once in the conduct store', () => {
    useConductStore.getState().again();
    const s = pair('back').run(3, { punch: true });
    s.me.z = 60;
    s.run(1);
    for (const n of s.notices) useConductStore.getState().notice(n);
    expect(useConductStore.getState().notices).toBe(1);
    useConductStore.getState().again();
  });
});

test('the others step back 3 m and look, and go back to their place', () => {
  const near = student('near', 1.2, -0.6),
    far = student('far', 20, 0),
    sits = { ...student('sits', 1.5, 0), sits: true };
  const s = pair('back', near, far, sits).run(4, { punch: true });
  const b = s.fight.person('near', near.at)!;
  const o = s.fight.opponent!;
  const d = Math.hypot(
    near.at[0] + b.x - (s.me.x + o.x) / 2,
    near.at[2] + b.z - (s.me.z + o.z) / 2,
  );
  expect(d).toBeGreaterThan(2.7);
  expect(s.fight.person('far', far.at)).toBeUndefined();
  expect(s.fight.person('sits', sits.at)).toBeUndefined();
  s.run(40);
  expect(s.fight.person('near', near.at)).toBeUndefined();
  expect(s.fight.busy).toBe(true);
  s.run(40);
  expect(s.fight.busy).toBe(false);
});
