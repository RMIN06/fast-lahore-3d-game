import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { AttendanceRush } from './attendance';
import { Presentation } from './presentation';
import {
  FRONT,
  TOO_MANY,
  breathe,
  choicesOf,
  fogOf,
  lost,
  newNerves,
  sayRight,
  sayWrong,
  starsOf,
  stretch,
  walkFear,
} from './presentation-rules';
import { drawingsOf } from './slide-art';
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
  test('fear makes the room long and the words hard to read', () => {
    expect(walkFear(1)).toBeCloseTo(FRONT);
    expect(walkFear(0.5)).toBeGreaterThan(walkFear(0));
    expect(stretch(0.9).fov).toBeGreaterThan(stretch(0.1).fov + 25);
    expect(fogOf(0.2, 1, 0)).toBe(0);
    expect(fogOf(0.9, 1, 0)).toBeGreaterThan(0.6);
    // A breath brings nearly every word back, even in the worst moment.
    expect(fogOf(1, 1, 1)).toBeLessThan(0.1);
  });
  test('right sentences calm down, wrong ones do the opposite', () => {
    const n = newNerves();
    n.fear = FRONT;
    for (let i = 0; i < 5; i += 1) sayRight(n);
    expect(n.fear).toBeLessThan(0.1);
    expect(starsOf(n)).toBe(3);
    sayWrong(n);
    expect(starsOf(n)).toBe(2);
    expect(lost(n)).toBe(false);
    for (let i = 1; i < TOO_MANY; i += 1) sayWrong(n);
    expect(lost(n)).toBe(true);
    const calm = newNerves();
    calm.fear = 0.9;
    for (let i = 0; i < 300; i += 1) breathe(calm, DT, 0.55);
    expect(calm.fear).toBeCloseTo(0.55);
  });
  test('every slide has a drawing and three different sentences', () => {
    for (const t of TOPICS) {
      expect(new Set(t.question.options).size).toBe(3);
      expect(t.slides.length).toBe(5);
      expect(drawingsOf(t.id)).toBe(5);
      for (const s of t.slides) {
        const c = choicesOf(s, () => 0.3);
        expect(new Set(c.map((x) => x.text)).size).toBe(3);
        expect(c.filter((x) => x.right).length).toBe(1);
        // Short enough for one button.
        for (const x of c) expect(x.text.length).toBeLessThan(84);
      }
    }
  });

  /** `wrong`: so many wrong sentences first; `wake`: key against the sleeper. */
  function play(seed: number, wrong: number, wake: string, space = 'C-1-CS1') {
    const ctx = roomContext(space, seed);
    const game = new Presentation(ctx);
    const press = presser(ctx);
    const seen = new Set<string>();
    let slips = wrong;
    ctx.input.down('KeyW');
    ctx.input.down('Space');
    for (let i = 0; i < 30 * 300 && !game.result(); i += 1) {
      const { classroom } = game.hud();
      const [phase, , right] = classroom.state.split('|');
      seen.add(phase!);
      if (i % 40 === 39) {
        if (phase === 'end') press('Digit2');
        if (phase === 'sleeper') press(wake);
        if (phase === 'choose' || phase === 'question') {
          let n = Number(right);
          if (slips > 0 && phase === 'choose') {
            slips -= 1;
            const struck = classroom.question!.struck!;
            n = [1, 2, 3].find((x) => x !== n && !struck.includes(x - 1)) ?? n;
          }
          press(`Digit${n}`);
        }
      }
      game.update(DT);
    }
    const { score } = game.result()!;
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return { stars: score.stars, mistakes: score.mistakes, seen };
  }
  test('the right sentences end with everybody on their feet', () => {
    for (const wake of ['Digit2', 'KeyE']) {
      const won = play(1, 0, wake);
      expect(won.stars).toBe(3);
      expect(won.seen).toContain('ovation');
      expect(won.seen).not.toContain('flop');
    }
    const slip = play(2, 1, 'KeyE');
    expect(slip.stars).toBe(2);
    expect(slip.mistakes).toBe(1);
  });
  test('too many wrong ones end with a paper ball, never in a dead end', () => {
    const bad = play(3, 9, 'KeyE');
    expect(bad.stars).toBe(0);
    expect(bad.seen).toContain('flop');
  });
  test('it can be held in other rooms too', () => {
    for (const space of ['D-2-EM10', 'F-2-NB201'])
      expect(play(4, 0, 'KeyE', space).stars, space).toBe(3);
  });
  test('nobody speaks: the silence counts, and there is still an end', () => {
    const ctx = roomContext('C-1-CS1', 6);
    const game = new Presentation(ctx);
    ctx.input.down('KeyW');
    ctx.input.down('Space');
    let i = 0;
    for (; i < 30 * 300 && game.phase !== 'end'; i += 1) {
      if (game.phase === 'choose') ctx.input.up('Space');
      game.update(DT);
    }
    expect(game.phase).toBe('end');
    expect(lost(game.nerves)).toBe(true);
    game.act('again');
    expect(game.phase).toBe('called');
    expect(game.nerves.fear).toBeLessThan(0.3);
    game.dispose();
  });
});

describe('attendance rush', () => {
  // Straight lines instead of the walking map; the real one: rush.test.ts.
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
    const phases = new Set<string>();
    for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
      const { phase } = game;
      phases.add(phase);
      if (phase === 'end') press('Digit2');
      if (phase === 'in') press('Space');
      if (phase === 'run') {
        const [x, y, z] = feet;
        const to = [game.room.center[0], game.room.y, game.room.center[1]];
        const d = Math.hypot(to[0]! - x, to[1]! - y, to[2]! - z);
        const k = Math.min(1, (speed * DT) / Math.max(d, 1e-6));
        feet = [
          x + (to[0]! - x) * k,
          y + (to[1]! - y) * k,
          z + (to[2]! - z) * k,
        ];
      }
      game.update(DT);
    }
    const { score } = game.result()!;
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    expect(npcCurtain.current).toBeUndefined();
    return { present: score.present!, stars: score.stars!, phases };
  }
  test('a runner arrives in time, a walker does not', () => {
    for (const seed of [1, 2, 3]) {
      const run = play(seed, 5.2);
      expect(run.present).toBe(1);
      expect(run.stars).toBeGreaterThanOrEqual(1);
      for (const p of ['run', 'dive', 'in', 'said', 'end'])
        expect(run.phases).toContain(p);
      const slow = play(seed, 1.2);
      expect(slow.present).toBe(0);
      expect(slow.phases).toContain('lost');
    }
  });
  test('without the walking map there is no next class, and no error', () => {
    const ctx = roomContext('C-1-CS1', 4);
    const game = new AttendanceRush(ctx, 'arrows');
    const { route } = walkMap;
    try {
      game.update(DT);
      game.update(0.2);
      const { center, y } = game.room;
      let feet: [number, number, number] = [center[0], y, center[1]];
      ctx.player.feet = () => feet;
      ctx.player.teleport = (to) => {
        feet = [to[0], to[1], to[2]];
      };
      for (let i = 0; i < 30 * 20 && game.phase !== 'end'; i += 1)
        game.update(DT);
      // The people of the campus are being made again.
      walkMap.route = undefined;
      expect(game.phase).toBe('end');
      game.act('again');
      game.update(DT);
      expect(game.phase).toBe('end');
      const other = roomContext('C-1-CS1', 5);
      expect(() => new AttendanceRush(other, 'arrows')).toThrow(/not ready/);
      expect(other.scene.children.length).toBe(0);
    } finally {
      walkMap.route = route;
    }
    game.act('again');
    expect(game.phase).toBe('ready');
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
