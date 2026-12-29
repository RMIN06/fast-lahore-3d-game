import { beforeEach, describe, expect, test } from 'vitest';
import { useConductStore } from '../../state/conduct-store';
import { rng } from '../../systems/npc';
import { BLIND, Mind, SHARP, newWatch, sight, tickWatch } from './mind';
import { Blame } from './blame';
import { ASKS, COURSES, COURSE_SECONDS, Registration, WAKE } from './courses';
import { Cunning, FAIR, Rhythm, SAME } from './cunning';
import { BRIGHT, CREAK, Exposure, Watcher } from './exposure';
import { SneakGame } from './sneak';
import { CARELESS, PERFECT, playSneak } from './sneak-players';
import { STRICT, harder } from './strict';
import { TEACHERS } from './teachers';
import { roomContext } from './testing';

const DT = 1 / 30;

describe('suspicion', () => {
  test('grows only when the phone is out and somebody looks', () => {
    const w = newWatch();
    w.wanted = true;
    for (let i = 0; i < 30; i += 1)
      expect(tickWatch(w, DT, 0, 1.5)).toBe(false);
    expect(w.suspicion).toBe(0);
    let t = 0;
    while (!tickWatch(w, DT, 1, 1)) t += DT;
    expect(t).toBeGreaterThan(0.7);
    expect(t).toBeLessThan(1.3);
    w.suspicion = 0.5;
    w.wanted = false;
    for (let i = 0; i < 90; i += 1) tickWatch(w, DT, 1, 1);
    expect(w.suspicion).toBeLessThan(0.2);
  });
  test('sight is sharp ahead, weak at the side and blind behind', () => {
    expect(sight(0, 5)).toBeGreaterThan(sight((SHARP + BLIND) / 2, 5));
    expect(sight(BLIND, 1)).toBe(0);
    expect(sight(0, 2)).toBeGreaterThan(sight(0, 9));
  });
});

test('the simple plan of the paper throw: the first turns always come with a sign', () => {
  for (const who of TEACHERS) {
    const mind = new Mind(who.habits, rng(4));
    let sign = false,
      looks = 0;
    for (let i = 0; i < 400; i += 1) {
      const s = mind.next(i / 400);
      if (s.do === 'tell') sign = s.honest;
      if (s.do === 'look') {
        looks += 1;
        if (looks <= 2) expect(sign).toBe(true);
        sign = false;
      }
    }
    expect(looks).toBeGreaterThan(60);
  }
});

describe('the cunning teacher', () => {
  test('nobody ever looks, half turns or walks without a sound before, and a bluff is never followed by eyes', () => {
    for (const { nature } of Object.values(STRICT))
      for (const caught of [0, 1]) {
        const random = rng(7 + caught);
        const plan = new Cunning(harder(nature, caught), random);
        let sign = 0,
          honest = false,
          bluffs = 0,
          looks = 0;
        for (let i = 0; looks < 5000; i += 1) {
          if (i % 97 === 96) plan.alarm('call');
          if (i % 211 === 210) plan.trap(0.5 + random());
          const s = plan.next((i % 400) / 400, (i % 10) / 10);
          if (s.do === 'tell') {
            sign = s.seconds;
            honest = s.honest;
            bluffs += Number(!honest);
          } else if (s.do === 'write') sign = 0;
          else {
            looks += 1;
            if (sign < FAIR || !honest)
              throw new Error(`${s.do} after ${sign}, meant: ${honest}`);
            sign = 0;
          }
        }
        expect(bluffs).toBeGreaterThan(400);
      }
  });
  test('friends have the same teacher, however much each of them was noticed', () => {
    const plans = [0, 1].map(
      (suspicion) =>
        [new Cunning(STRICT.radar!.nature, rng(3)), suspicion] as const,
    );
    // Rounds may differ in their looks, never in the luck behind them.
    const tells = plans.map(([plan, suspicion]) => {
      const out: number[] = [];
      for (let i = 0; i < 300; i += 1) {
        const s = plan.next(0.5, suspicion);
        if (s.do === 'walk') out.push(plan.looks);
      }
      return out;
    });
    expect(tells[0]!.length).toBeGreaterThan(5);
    const both = Math.min(tells[0]!.length, tells[1]!.length);
    expect(tells[1]!.slice(0, both)).toEqual(tells[0]!.slice(0, both));
  });
  test('learns who always comes out at the same moment, and only them', () => {
    const same = new Rhythm(),
      mixed = new Rhythm();
    for (let i = 0; i < SAME; i += 1) {
      expect(same.habit).toBeUndefined();
      same.learn(0.6 + 0.05 * i);
      mixed.learn(0.3 + 0.35 * i);
    }
    expect(same.habit).toBeCloseTo(0.65, 1);
    expect(mixed.habit).toBeUndefined();
    const plan = new Cunning(STRICT.khansi!.nature, rng(1));
    plan.trap(0.65);
    const [write, sign, look] = [plan.next(0), plan.next(0), plan.next(0)];
    expect(write).toMatchObject({ do: 'write' });
    expect((write as { seconds: number }).seconds).toBeGreaterThan(0.65);
    expect(sign).toMatchObject({ do: 'tell', honest: true });
    expect(look).toMatchObject({ do: 'look', why: 'trap' });
  });
});

describe('what else gives you away', () => {
  test('the light: a whisper comes well before it is seen, and hiding helps', () => {
    for (const { light } of Object.values(STRICT)) {
      const e = new Exposure(light);
      let t = 0,
        whisper = 0;
      for (;;) {
        t += DT;
        const what = e.update(DT, true);
        if (what === 'whisper') whisper = t;
        if (what === 'light') break;
      }
      expect(whisper).toBeCloseTo(light * BRIGHT, 0);
      expect(t - whisper).toBeGreaterThan(1.3);
      for (let i = 0; i < 60; i += 1) e.update(DT, false);
      expect(e.light).toBe(0);
    }
  });
  test('one wrong arrow is not heard, two close together are', () => {
    const e = new Exposure(5);
    expect(e.clatter()).toBe(false);
    for (let i = 0; i < 30 * 20; i += 1) e.update(DT, false);
    expect(e.clatter()).toBe(false);
    expect(e.clatter()).toBe(true);
  });
  test('the CR creaks before turning, never under the eyes of the teacher, and tells only of a phone', () => {
    const cr = new Watcher([4, 8], [1, 2], rng(5));
    let creak = -1,
      rounds = 0;
    for (let t = 0; t < 600; t += DT) {
      const free = t % 10 < 6;
      const what = cr.update(DT, free, 0);
      expect(what).not.toBe('tells');
      if (what === 'creak') {
        expect(free).toBe(true);
        creak = t;
      }
      if (what === 'round') {
        rounds += 1;
        expect(t - creak).toBeGreaterThan(CREAK - 2 * DT);
      }
    }
    expect(rounds).toBeGreaterThan(20);
    let told = false;
    for (let t = 0; t < 30 && !told; t += DT)
      told = cr.update(DT, true, 1) === 'tells';
    expect(told).toBe(true);
  });
});

describe('the reason of a catch', () => {
  const blame = () => {
    const b = new Blame();
    b.now = 10;
    b.hand(true);
    b.now = 13;
    b.sign('cap');
    b.now = 13.6;
    b.look('again');
    return b;
  };
  test('too late, never, or too early: each has its own words', () => {
    const late = blame();
    late.now = 13.9;
    late.hand(false);
    late.now = 14;
    late.add('light', 0.2);
    const a = late.report('Sir Nazar');
    expect(a.short).toBe('Sir Nazar looked twice');
    expect(a.lines.join(' ')).toMatch(/clicked shut 1\.0 s before/);
    expect(a.lines.join(' ')).toMatch(/let go 0\.9 s after/);
    expect(a.lines.join(' ')).toMatch(/light of the phone/);
    const never = blame();
    never.now = 14.2;
    expect(never.report('Sir Nazar').lines.join(' ')).toMatch(/never let go/);
    const early = blame();
    early.now = 13.3;
    early.hand(false);
    early.now = 15;
    early.hand(true);
    early.now = 15.4;
    expect(early.report('Sir Nazar').short).toMatch(/not turned away/);
    // The lamp flickered, and the teacher stands somewhere else.
    for (const again of [false, true]) {
      const wall = blame();
      wall.now = 20;
      wall.sign('lamp');
      wall.now = 20.86;
      wall.look('wall');
      wall.now = 21;
      if (again) {
        wall.hand(false);
        wall.now = 21.2;
        wall.hand(true);
      }
      wall.now = 21.4;
      const { short, hint } = wall.report('Sir Nazar');
      expect(short).toBe('Sir Nazar stood at the wall');
      expect(hint).toMatch(/lamp flickers/);
    }
  });
});

describe('course registration', () => {
  const total = COURSE_SECONDS.reduce((n, s) => n + s, 0);
  /** Answers every arrow at once. */
  const save = (page: Registration, until: () => boolean) => {
    let t = 0,
      saved = 0,
      asks = 0;
    while (!until() && t < 200) {
      const what = page.update(DT, true, page.ask?.arrow);
      if (what === 'saved') saved += 1;
      if (what === 'ask') asks += 1;
      t += DT;
    }
    return { t, saved, asks };
  };
  test('holding and the arrows save all five', () => {
    const page = new Registration(1, 1.5, rng(2));
    const { t, saved, asks } = save(page, () => page.complete);
    expect(saved).toBe(COURSES.length);
    expect(asks).toBe(ASKS.reduce<number>((n, a) => n + a, 0));
    expect(Math.abs(t - total - WAKE)).toBeLessThan(1.5);
    // Even the shortest class leaves time for hiding.
    for (const { length } of Object.values(STRICT))
      expect(total).toBeLessThan(length * 0.45);
  });
  test('a held key alone saves nothing', () => {
    const page = new Registration(1, 1.2, rng(2));
    let wrong = 0;
    for (let i = 0; i < 30 * 60; i += 1)
      if (page.update(DT, true) === 'wrong') wrong += 1;
    expect(page.done).toBe(0);
    expect(wrong).toBeGreaterThan(10);
  });
  test('a wrong arrow throws the bar back to the notch before', () => {
    const page = new Registration(1, 1.5, rng(2));
    save(page, () => page.done === 1);
    save(page, () => page.part > page.notch(0) && Boolean(page.ask));
    const { arrow } = page.ask!;
    expect(page.part).toBeCloseTo(page.notch(1));
    expect(page.update(DT, true, arrow === 'up' ? 'down' : 'up')).toBe('wrong');
    expect(page.part).toBeCloseTo(0);
  });
  test('a short break costs nothing, a long one a little, a saved course stays', () => {
    const page = new Registration(1, 1.5, rng(2));
    save(page, () => page.done === 1);
    save(page, () => page.part > 0.2);
    const { part } = page;
    for (let i = 0; i < 60; i += 1) page.update(DT, false);
    expect(page.part).toBe(part);
    for (let i = 0; i < 3000; i += 1) page.update(DT, false);
    expect(page.part).toBe(0);
    expect(page.done).toBe(1);
    // Only the teacher can take it away again.
    page.lose();
    expect(page.done).toBe(0);
  });
  test('a friend saves the open course: what was typed counts for the next', () => {
    const page = new Registration(1.6, 1.5, rng(2));
    page.part = 0.5;
    page.skipTo(1);
    expect(page.done).toBe(1);
    expect(page.part).toBe(0.5);
    const { saved } = save(page, () => page.done === 2);
    expect(saved).toBe(1);
  });
});

describe("don't get caught, from the first look to the end", () => {
  beforeEach(() => useConductStore.setState({ notices: 0 }));
  test.each(['day', ...TEACHERS.map((t) => t.id)])(
    '%s: who does not listen is sent out, with a notice and a reason',
    (id) => {
      const careless = playSneak(id, 1, CARELESS);
      expect(careless).toMatchObject({ caught: 2, won: 0 });
      expect(careless.why).toHaveLength(2);
      for (const why of careless.why) expect(why.length).toBeGreaterThan(8);
      expect(useConductStore.getState().notices).toBe(1);
    },
  );

  test('who hears every sound and lets go at once is never seen by the teacher', () => {
    const sharp = {
      ...PERFECT,
      misses: 0,
      deafToCr: 0,
      wrong: 0,
      shoe: false,
    };
    for (const { id } of TEACHERS)
      for (let seed = 1; seed <= 12; seed += 1)
        expect(playSneak(id, seed, sharp).caught, `${id} ${seed}`).toBe(0);
  }, 300_000);

  test('the screen says the same before, in and after every turn; the card explains the first catch', () => {
    const ctx = roomContext('C-1-CS1', 3);
    const game = new SneakGame(ctx, 'radar');
    const texts = new Set<string>();
    let now = 0,
      card = 0;
    ctx.input.down('Space', now);
    for (let i = 0; i < 30 * 200 && !game.result(); i += 1) {
      const h = game.hud();
      const phase = h.classroom.state.split('|')[0];
      if (phase === 'class' && h.classroom.keys[0]?.key !== 'E')
        texts.add(
          JSON.stringify([
            h.goal,
            h.help,
            h.classroom.keys,
            h.classroom.meters,
            h.classroom.watched,
          ]),
        );
      if (phase === 'told') {
        card += 1;
        expect(h.classroom.card!.lines.length).toBeGreaterThanOrEqual(2);
        expect(h.classroom.card!.lines.length).toBeLessThanOrEqual(5);
      } else expect(h.classroom.card).toBeUndefined();
      now += DT * 1000;
      ctx.input.frame(now, DT);
      game.update(DT);
    }
    // Space was held the whole time: the card has gone by itself.
    expect(card).toBeGreaterThan(30);
    expect(texts.size).toBe(1);
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
  });
});

test('a scene that is skipped takes the black cloak away again', () => {
  const { id } = TEACHERS.find((t) => t.body === 'female')!;
  // Both first scenes have been seen: they take turns.
  playSneak(id, 1, CARELESS);
  playSneak(id, 1, CARELESS);
  const ctx = roomContext('C-1-CS1', 1);
  const game = new SneakGame(ctx, id);
  const { cloak } = (
    game as unknown as { fright: { cloak: { mesh: { visible: boolean } } } }
  ).fright;
  let now = 0,
    down = false,
    skipped = false;
  const space = (to: boolean) => {
    if (to === down) return;
    down = to;
    if (to) ctx.input.down('Space', now);
    else ctx.input.up('Space', now);
  };
  for (let i = 0; i < 30 * 200 && !skipped; i += 1) {
    const phase = () => game.hud().classroom.state.split('|')[0];
    const scene = phase() === 'caught';
    const black = scene && cloak.mesh.visible;
    space(scene ? black && !down : true);
    now += DT * 1000;
    ctx.input.frame(now, DT);
    game.update(DT);
    skipped = black && phase() !== 'caught' && !game.result();
  }
  expect(skipped).toBe(true);
  expect(cloak.mesh.visible).toBe(false);
  game.dispose();
});
