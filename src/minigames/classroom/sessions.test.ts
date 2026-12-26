import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { useConductStore } from '../../state/conduct-store';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { AttendanceRush } from './attendance';
import { LabDebug } from './lab-class';
import { Presentation } from './presentation';
import {
  beatFor,
  hang,
  newHall,
  speak,
  tickHall,
  timing,
} from './presentation-rules';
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
  /** `knows`: right answers. */
  function play(seed: number, knows: number, idle = false) {
    const ctx = roomContext(seed % 2 ? 'C-1-CS1' : 'D-2-EM10', seed);
    const game = new SurpriseQuiz(ctx);
    const press = presser(ctx);
    const phases = new Set<string>(),
      goals = new Set<string>();
    let t = 0;
    for (; t < 420 && !game.result(); t += DT) {
      const [phase, , at] = game.hud().classroom.state.split('|');
      phases.add(phase!);
      goals.add(game.hud().goal);
      expect(game.hud().goal.length).toBeGreaterThan(5);
      if (!idle && t % 1 < DT) {
        if (phase === 'write' && !game.answers.full) {
          const q = Number(at),
            { answer } = game.answers.questions[q]!;
          press(`Digit${((q < knows ? answer : answer + 1) % 4) + 1}`);
        } else press('KeyE');
      } else if (idle && phase === 'back') press('KeyE');
      game.update(DT);
    }
    const result = game.result();
    expect(
      result,
      `${[...phases].join(' ')} after ${t.toFixed(0)} s`,
    ).toBeDefined();
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return { ...result!.score, phases, goals, t };
  }
  test('ten right: three stars, a bomb, and home in under two minutes', () => {
    useConductStore.getState().again();
    const good = play(1, 10);
    expect(good).toMatchObject({ correct: 10, stars: 3, caught: 0 });
    expect(good.t).toBeLessThan(120);
    expect([...good.phases]).toEqual([
      'books',
      'deal',
      'count',
      'write',
      'collect',
      'mark',
      'back',
    ]);
    expect(useConductStore.getState().progress.bombs).toBe(1);
    // The own paper is taken and handed in by the player.
    expect(good.goals).toContain('Take one paper and pass the rest on: E');
    expect(good.goals).toContain('Put your paper on the bundle: E');
  });
  test('five are enough, four are not', () => {
    expect(play(3, 5)).toMatchObject({ correct: 5, stars: 1 });
    expect(play(2, 4)).toMatchObject({ correct: 4, stars: 0 });
  });
  test('leaning over all the time: seen, seen again, and one letter only', () => {
    useConductStore.getState().again();
    const ctx = roomContext('C-1-CS1', 7);
    const game = new SurpriseQuiz(ctx);
    const press = presser(ctx);
    const { stage } = game as unknown as { stage: ClassStage };
    let hints = 0;
    const phase = () => game.hud().classroom.state.split('|')[0];
    stage.held = (...codes) => phase() === 'write' && codes.includes('KeyA');
    for (let t = 0; t < 400 && !game.result(); t += DT) {
      if (t % 1 < DT && phase() !== 'write') press('KeyE');
      game.update(DT);
      hints = Math.max(hints, game.answers.ruled.flat().length);
    }
    expect(hints).toBeGreaterThan(0);
    expect(game.result()!.score.caught).toBeGreaterThanOrEqual(2);
    expect(useConductStore.getState().notices).toBe(1);
    game.dispose();
    useConductStore.getState().again();
  });
  test('who touches no key gets an empty paper back, not a dead end', () => {
    expect(play(5, 0, true)).toMatchObject({ correct: 0, caught: 0 });
  });
});

describe('CS lab debugging', () => {
  /** `knows`: programs that get the right repair; the others burn. */
  function play(seed: number, knows: number, idle = false) {
    const ctx = roomContext(seed % 2 ? 'A-G-CSLAB1' : 'F-3-CSLAB13', seed);
    const game = new LabDebug(ctx);
    const press = presser(ctx);
    const phases = new Set<string>();
    let t = 0;
    for (; t < 500 && !game.result(); t += DT) {
      const [phase, index, line, right] = game.hud().classroom.state.split('|');
      phases.add(phase!);
      expect(game.hud().goal.length).toBeGreaterThan(5);
      if (t % 1 < DT && (!idle || phase === 'end')) {
        if (phase === 'find') press(`Digit${line}`);
        else if (phase === 'fix' && game.puzzle.picked === undefined)
          press(
            `Digit${Number(index) < knows ? right : (Number(right) % 3) + 1}`,
          );
        else press('KeyE');
      }
      game.update(DT);
    }
    const result = game.result();
    expect(
      result,
      `${[...phases].join(' ')} after ${t.toFixed(0)} s`,
    ).toBeDefined();
    game.dispose();
    expect(ctx.scene.children.length).toBe(0);
    return { ...result!.score, phases };
  }
  test('all right: five run, three stars, a bomb', () => {
    useConductStore.getState().again();
    const { bombs } = useConductStore.getState().progress;
    const good = play(1, 5);
    expect(good).toMatchObject({ fixed: 5, crashed: 0, stars: 3 });
    expect(useConductStore.getState().progress.bombs).toBe(bombs + 1);
  });
  test('wrong repairs burn, and it still goes on to the end', () => {
    const { bombs } = useConductStore.getState().progress;
    expect(play(2, 2)).toMatchObject({ fixed: 2, crashed: 3, stars: 0 });
    expect(useConductStore.getState().progress.bombs).toBe(bombs);
    // A wrong repair is an honest mistake, not a case for the office.
    expect(useConductStore.getState().notices).toBe(0);
  });
  test('who touches nothing sees the lab close', () => {
    const none = play(3, 0, true);
    expect(none).toMatchObject({ fixed: 0, crashed: 0 });
    expect([...none.phases]).toEqual(['start', 'find', 'end']);
  });
  test('a good line costs time, never the program', () => {
    const ctx = roomContext('A-G-CSLAB1', 9);
    const game = new LabDebug(ctx);
    for (let i = 0; i < 90; i += 1) game.update(DT);
    const { line, code } = game.puzzle.program;
    const left = () => game.hud().classroom.clock!.left;
    const before = left();
    game.touch((line % code.length) + 1);
    expect(left()).toBe(before - 10);
    game.touch(line);
    expect(game.hud().classroom.state).toMatch(/^fix/);
    game.dispose();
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
