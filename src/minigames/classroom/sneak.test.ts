import { beforeEach, describe, expect, test } from 'vitest';
import { useConductStore } from '../../state/conduct-store';
import { rng } from '../../systems/npc';
import {
  BLIND,
  KEPT,
  Mind,
  SHARP,
  newWatch,
  nerve,
  sight,
  tickWatch,
} from './mind';
import { COURSES, COURSE_SECONDS, Registration } from './courses';
import { CLASS_SECONDS, Heard, SHORT_SIGN, SneakGame, harder } from './sneak';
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
  test('nerve pays the longer the phone is out', () => {
    expect(nerve(0)).toBe(1);
    expect(nerve(60)).toBe(4);
    expect(KEPT).toBeLessThan(1);
  });
});

test('every teacher turns, the first turns always come with a sign', () => {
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

test('nobody ever looks, half turns or walks without a sound before', () => {
  for (const who of TEACHERS) {
    const calm = who.id === 'khansi',
      least = calm ? 1.15 : 0.45;
    let looks = 0;
    for (const caught of [0, 1]) {
      const random = rng(7 + caught);
      const habits = { ...harder(who.habits, caught), walk: 0.4 };
      const plan = new Heard(
        new Mind(habits, random),
        calm ? habits.lead : SHORT_SIGN,
        random,
      );
      let sign = 0;
      for (let i = 0; looks < 5000 * (caught + 1); i += 1) {
        // Now and then a phone rings.
        if (i % 97 === 96) plan.alarm();
        const s = plan.next((i % 400) / 400);
        if (s.do === 'tell') sign = s.seconds;
        else if (s.do === 'write') sign = 0;
        else {
          looks += 1;
          if (sign < least) throw new Error(`${who.id}: ${s.do} after ${sign}`);
          sign = 0;
        }
      }
    }
    expect(looks).toBe(10_000);
  }
});

describe('course registration', () => {
  const total = COURSE_SECONDS.reduce((n, s) => n + s, 0);
  test('holding saves all five, with time to spare for hiding', () => {
    const page = new Registration();
    let t = 0,
      saved = 0;
    while (!page.complete && t < 200) {
      if (page.update(DT, true) === 'saved') saved += 1;
      t += DT;
    }
    expect(saved).toBe(COURSES.length);
    expect(t).toBeCloseTo(total, 0);
    expect(total).toBeLessThan(CLASS_SECONDS * 0.45);
  });
  test('a short break costs nothing, a long one a little, a saved course stays', () => {
    const page = new Registration();
    while (page.done < 1) page.update(DT, true);
    for (let i = 0; i < 60; i += 1) page.update(DT, true);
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
});

/**
 * Somebody who watches the teacher and reacts after a while. A `human` is not
 * always as quick (0.35 to 0.6 s), and misses a sound in seven: then only the
 * body that turns tells it.
 */
function play(
  mode: string,
  seed: number,
  reaction: number,
  careless = false,
  human = false,
) {
  const luck = rng(seed * 31 + 5);
  let deaf = false;
  const ctx = roomContext('C-1-CS1', seed);
  const game = new SneakGame(ctx, mode);
  const texts = new Set<string>();
  let now = 0,
    down = false,
    danger = 0,
    calm = 0,
    scenes = 0,
    last = '';
  ctx.input.frame(now, 0);
  for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
    const [phase, , doing] = game.hud().classroom.state.split('|');
    if (phase === 'caught' && last !== phase) scenes += 1;
    last = phase!;
    const screen = game.hud();
    if (phase === 'class' && screen.classroom.keys[0]?.key !== 'E')
      texts.add(
        JSON.stringify([
          screen.goal,
          screen.help,
          screen.classroom.keys,
          screen.classroom.meters,
          screen.classroom.watched,
        ]),
      );
    const bad = doing !== 'write';
    if (human && bad && danger === 0) {
      reaction = 0.35 + 0.25 * luck();
      deaf = luck() < 1 / 7;
    }
    danger = !bad ? 0 : deaf && doing === 'tell' ? 1e-6 : danger + DT;
    calm = bad ? 0 : calm + DT;
    const want: boolean =
      phase === 'class' &&
      (careless || (down ? danger < reaction : calm > reaction + 0.3));
    if (want !== down) {
      down = want;
      if (down) ctx.input.down('Space', now);
      else ctx.input.up('Space', now);
    }
    if (game.hud().classroom.keys[0]?.key === 'E') {
      ctx.input.down('KeyE', now);
      ctx.input.up('KeyE', now);
    }
    now += DT * 1000;
    ctx.input.frame(now, DT);
    game.update(DT);
  }
  // There is always an end.
  const { score } = game.result()!;
  game.dispose();
  expect(ctx.scene.children.length).toBe(0);
  // The screen says the same before, in and after every turn.
  expect(texts.size).toBe(1);
  return { ...(score as Record<string, number>), scenes } as {
    saved: number;
    caught: number;
    won: number;
    scenes: number;
  };
}

describe("don't get caught, played by a robot", () => {
  beforeEach(() => useConductStore.setState({ notices: 0 }));
  const seeds = [1, 2, 3, 4, 5, 6];
  test.each(['day', ...TEACHERS.map((t) => t.id)])(
    '%s: careful players save everything, careless ones are sent out',
    (id) => {
      const careful = seeds.map((s) => play(id, s, 0.35));
      if (process.env.SHOW) console.log(id, JSON.stringify(careful));
      expect(careful.reduce((n, s) => n + s.won, 0)).toBeGreaterThanOrEqual(
        // Hard is hard, but it can be done.
        id === 'day' || id === 'khansi' ? 5 : 2,
      );
      expect(careful.reduce((n, s) => n + s.caught, 0)).toBeLessThanOrEqual(3);
      // Nobody gets a notice for a warning.
      expect(useConductStore.getState().notices).toBe(0);
      const careless = play(id, 1, 9, true);
      if (process.env.SHOW) console.log(id, JSON.stringify(careless));
      expect(careless).toMatchObject({ caught: 2, won: 0, scenes: 2 });
      expect(useConductStore.getState().notices).toBe(1);
    },
  );
});

test('people win against the easy teacher clearly more often than against a strict one', () => {
  const count = Number(process.env.SHOW ?? 20);
  const share = (id: string) => {
    let won = 0,
      caught = 0,
      saved = 0;
    for (let seed = 1; seed <= count; seed += 1) {
      const one = play(id, seed, 0.35, false, true);
      won += one.won / count;
      caught += one.caught / count;
      saved += one.saved / count;
    }
    if (process.env.SHOW)
      console.log('people', id, JSON.stringify({ won, caught, saved }));
    return won;
  };
  const [khansi, achanak, radar] = TEACHERS.map((t) => share(t.id));
  expect(khansi).toBeGreaterThanOrEqual(0.8);
  expect(achanak).toBeLessThan(khansi! - 0.1);
  expect(radar).toBeLessThan(achanak! - 0.05);
  expect(radar).toBeGreaterThan(0.25);
});

test('who hears every sound is not caught, also with a slow hand', () => {
  for (const { id } of TEACHERS)
    for (let seed = 1; seed <= 12; seed += 1)
      expect(play(id, seed, 0.6).caught, `${id} ${seed}`).toBe(0);
});

test('a scene that is skipped takes the black cloak away again', () => {
  const { id } = TEACHERS.find((t) => t.body === 'female')!;
  // Both first scenes have been seen: they take turns.
  play(id, 1, 9, true);
  play(id, 1, 9, true);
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
