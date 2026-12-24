import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { AttendanceRush } from './attendance';
import { Presentation } from './presentation';
import {
  beatFor,
  hang,
  newHall,
  speak,
  tickHall,
  timing,
} from './presentation-rules';
import { HONESTY } from './quiz-rules';
import { ClassStage, mateLook, onStage } from './stage';
import { SurpriseQuiz } from './surprise';
import { TOPICS } from './talks';
import { roomContext } from './testing';

// The last three classroom games, played by robots without a browser.

const DT = 1 / 30;
type Ctx = ReturnType<typeof roomContext>;
const presser = (ctx: Ctx) => (code: string) => {
  ctx.input.down(code);
  ctx.input.up(code);
};

describe('surprise quiz', () => {
  /** `knows`: share of questions the player can answer alone. */
  function play(seed: number, knows: number) {
    const ctx = roomContext('C-1-CS1', seed);
    const game = new SurpriseQuiz(ctx);
    const press = presser(ctx);
    let asked = -1;
    for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
      const [phase, , index] = game.hud().classroom.state.split('|');
      if (phase === 'intro' && i > 30) press('Space');
      if (phase === 'end') press('Digit2');
      if (phase === 'ask' && Number(index) !== asked && i % 90 === 89) {
        asked = Number(index);
        const right = game.question.answer;
        const know = ctx.random() < knows;
        press(`Digit${(know ? right : (right + 1) % 4) + 1}`);
      }
      game.update(DT);
    }
    const { score } = game.result()!;
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return score;
  }
  test('knowing it gives three stars, not knowing it none', () => {
    const good = play(1, 1),
      bad = play(2, 0);
    expect(good.correct).toBe(8);
    expect(good.stars).toBe(3);
    expect(bad.correct).toBe(0);
    expect(bad.stars).toBe(0);
  });
  test('one of each kind of neighbour sits around the player', () => {
    for (const space of ['C-1-CS1', 'D-2-EM10']) {
      const ctx = roomContext(space, 5);
      const game = new SurpriseQuiz(ctx);
      expect(game.mates.length, space).toBeGreaterThanOrEqual(2);
      const kinds = game.mates.map((m) => m.honesty);
      expect(new Set(kinds).size).toBe(kinds.length);
      if (kinds.length === 3) expect(kinds.sort()).toEqual([...HONESTY].sort());
      game.dispose();
    }
  });
});

describe('presentation', () => {
  test('beats, nerves and a class that wants to be looked at', () => {
    const r = () => 0.5;
    expect(beatFor(0, 0, r).half).toBeGreaterThan(beatFor(0, 1, r).half);
    const b = beatFor(4, 0, r);
    expect(timing(b, b.at)).toBe('great');
    expect(timing(b, b.at + b.half * 0.9)).toBe('good');
    expect(timing(b, b.at + b.half * 1.1)).toBe('off');
    const h = newHall();
    for (let i = 0; i < 300; i += 1) tickHall(h, DT, 0, false);
    expect(h.interest[0]).toBeGreaterThan(0.95);
    expect(h.interest[2]).toBeLessThan(0.3);
    expect(speak(newHall(), 'great')).toBeGreaterThan(speak(newHall(), 'good'));
  });
  test('the choices at the hung projector follow what is on the screen', () => {
    const calm = newHall();
    calm.nerves = 0.2;
    expect(hang(calm, 2)).toBe(true);
    const nervous = newHall();
    nervous.nerves = 0.8;
    expect(hang(nervous, 2)).toBe(false);
    expect(nervous.nerves).toBeGreaterThan(0.9);
  });
  test('the hard question has three different answers', () => {
    for (const t of TOPICS) {
      expect(new Set(t.question.options).size).toBe(3);
      expect(t.slides.length).toBe(5);
    }
  });

  /** `error`: how far from the middle of the window the robot speaks. */
  function play(seed: number, error: number, looks: boolean) {
    const ctx = roomContext('C-1-CS1', seed);
    const game = new Presentation(ctx);
    const press = presser(ctx);
    const view = (game as unknown as { stage: { view: { yaw: number } } }).stage
      .view;
    for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
      const phase = game.hud().classroom.state.split('|')[0];
      if (phase === 'intro' && i > 30) press('Space');
      if (phase === 'end' && i % 20 === 0) press('Digit2');
      if (phase === 'turn') press('KeyE');
      if ((phase === 'hang' || phase === 'question') && i % 30 === 0)
        press('Digit1');
      if (looks) view.yaw = [-0.45, 0, 0.45, 0][Math.floor(i / 45) % 4]!;
      const d = game.mark - game.beat.at - error * game.beat.half;
      if (phase === 'talk' && d > 0 && d < 0.03) press('Space');
      game.update(DT);
    }
    const { score } = game.result()!;
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return score;
  }
  test('good timing and eye contact win, bad timing does not', () => {
    const best = play(1, 0, true),
      fair = play(1, 0.7, true),
      blind = play(1, 0.7, false),
      bad = play(1, 1.6, false);
    if (process.env.SHOW)
      console.log(JSON.stringify({ best, fair, blind, bad }));
    expect(best.stars).toBe(3);
    expect(fair.points).toBeGreaterThan(blind.points!);
    expect(fair.stars).toBeGreaterThanOrEqual(1);
    expect(bad.stars).toBe(0);
  });
});

describe('attendance rush', () => {
  // Straight lines instead of the walking map.
  beforeAll(() => {
    walkMap.route = (a, b) => [a, b];
  });
  afterAll(() => {
    walkMap.route = undefined;
  });
  function play(seed: number, speed: number) {
    const ctx = roomContext('C-1-CS1', seed);
    const game = new AttendanceRush(ctx, 'arrows');
    const press = presser(ctx);
    let feet: [number, number, number] = [0, 0, 0];
    ctx.player.feet = () => feet;
    ctx.player.teleport = (to) => {
      feet = [to[0], to[1], to[2]];
    };
    let people = 0;
    for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
      const phase = game.hud().classroom.state.split('|')[0];
      if (phase === 'intro' && i > 30) press('Digit1');
      if (phase === 'end') press('Digit2');
      if (phase === 'run') {
        const [x, y, z] = ctx.player.feet();
        const to = [game.room.center[0], game.room.y, game.room.center[1]];
        const d = Math.hypot(to[0]! - x, to[1]! - y, to[2]! - z);
        const k = Math.min(1, (speed * DT) / Math.max(d, 1e-6));
        ctx.player.teleport([
          x + (to[0]! - x) * k,
          y + (to[1]! - y) * k,
          z + (to[2]! - z) * k,
        ]);
      }
      game.update(DT);
      people = Math.max(people, ctx.scene.children.length);
    }
    const { score } = game.result()!;
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return { present: score.present!, stars: score.stars!, people };
  }
  test('a runner arrives in time, a walker does not', () => {
    for (const seed of [1, 2, 3]) {
      const run = play(seed, 4.6);
      expect(run.present).toBe(1);
      expect(run.stars).toBeGreaterThanOrEqual(2);
      expect(run.people).toBe(2);
      expect(play(seed, 1.2).present).toBe(0);
    }
  });
  test('without the walking map there is no next class, and no error', () => {
    const ctx = roomContext('C-1-CS1', 4);
    const game = new AttendanceRush(ctx, 'arrows');
    const phase = () => game.hud().classroom.state.split('|')[0];
    const { route } = walkMap;
    try {
      game.act('go');
      const { center, y } = game.room;
      ctx.player.feet = () => [center[0], y, center[1]];
      for (let i = 0; i < 30 * 5; i += 1) game.update(DT);
      // The people of the campus are being made again.
      walkMap.route = undefined;
      expect(phase()).toBe('end');
      game.act('again');
      game.update(DT);
      expect(phase()).toBe('end');
      const other = roomContext('C-1-CS1', 5);
      expect(() => new AttendanceRush(other, 'arrows')).toThrow(/not ready/);
      expect(other.scene.children.length).toBe(0);
    } finally {
      walkMap.route = route;
    }
    game.act('again');
    expect(phase()).toBe('intro');
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
  });
});

test('a class of women and men can be dressed, always in the same way', () => {
  const ids = Array.from({ length: 40 }, (_, i) => ({ id: `seat:${i}` }));
  const looks = ids.map(mateLook);
  expect(new Set(looks.map((l) => l.body))).toEqual(
    new Set(['male', 'female']),
  );
  expect(looks).toEqual(ids.map(mateLook));
});

test('a game that fails while it starts leaves nothing behind', () => {
  const ctx = roomContext();
  expect(() =>
    onStage(() => {
      new ClassStage(ctx);
      expect(npcCurtain.current).toBeDefined();
      throw new Error('no chalk');
    }),
  ).toThrow('no chalk');
  expect(ctx.scene.children.length).toBe(0);
  expect(npcCurtain.current).toBeUndefined();
});
