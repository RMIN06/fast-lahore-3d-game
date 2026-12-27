import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { installStandIns, realClips } from '../../realism/people-fixture';
import { useConductStore } from '../../state/conduct-store';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { AttendanceRush } from './attendance';
import { LabDebug } from './lab-class';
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
import { fillSeats } from './room';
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
  test('fast typing: every number is for its own question, in order', () => {
    const ctx = roomContext('C-1-CS1', 1);
    const game = new SurpriseQuiz(ctx);
    const press = presser(ctx);
    const phase = () => game.hud().classroom.state.split('|')[0];
    for (let t = 0; t < 60 && phase() !== 'write'; t += DT) {
      if (t % 1 < DT) press('KeyE');
      game.update(DT);
    }
    for (let t = 0; t < 1; t += DT) game.update(DT);
    const typed = [3, 0, 2, 1, 1, 2, 0];
    for (const n of typed) {
      press(`Digit${n + 1}`);
      for (let i = 0; i < 5; i += 1) game.update(DT);
    }
    for (let t = 0; t < 12; t += DT) game.update(DT);
    expect(phase()).toBe('write');
    expect(game.answers.tick.slice(0, 7)).toEqual(typed);
    expect(game.answers.done).toBe(7);
    game.dispose();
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
  test('without arrows the view goes up and down with the mouse, no farther', () => {
    const ctx = roomContext('C-1-CS1', 1);
    let pitch = -0.9; // looked at the floor before the game
    let yaw = 0;
    ctx.player.pitch = () => pitch;
    ctx.player.yaw = () => yaw;
    ctx.player.setYaw = (to) => {
      yaw = to;
      pitch = 0;
    };
    const game = new AttendanceRush(ctx, 'memory');
    const seen = () => (game as unknown as { pitch: number }).pitch;
    for (let i = 0; i < 300 && game.phase !== 'run'; i += 1) game.update(DT);
    expect(game.phase).toBe('run');
    const move = (by: number) => {
      pitch += by;
      for (let i = 0; i < 10; i += 1) game.update(DT);
    };
    move(0);
    expect(seen()).toBe(0);
    move(0.1);
    expect(seen()).toBeCloseTo(0.1);
    move(-0.25);
    expect(seen()).toBeCloseTo(-0.15);
    move(3);
    expect(seen()).toBeCloseTo(0.45);
    game.dispose();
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

describe('a class that comes in piece by piece', () => {
  beforeAll(() => {
    installStandIns(realClips());
    // A picture that takes every line and draws nothing.
    const pen: unknown = new Proxy(() => pen, {
      get: (_, key) => (key === 'measureText' ? () => ({ width: 1 }) : pen),
      set: () => true,
      apply: () => undefined,
    });
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => pen }),
    });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  const start = () => {
    const ctx = roomContext('C-1-CS1', 3);
    const stage = new ClassStage(ctx);
    const seats = fillSeats(stage.room, undefined, 22, 'test');
    stage.fill(seats);
    stage.bring(seats);
    return { ctx, stage, seats };
  };
  const shown = (stage: ClassStage) =>
    stage.mates.filter((m) => m.rig.group.visible).length;
  const things = (stage: ClassStage) =>
    stage.frame.getObjectByName('class-things');
  const soon = () => new Promise((r) => setTimeout(r));

  test('in the end everybody is there, on the same seat with the same look', async () => {
    const { ctx, stage, seats } = start();
    expect(stage.mates.map((m) => m.seat)).toEqual(seats);
    expect([shown(stage), stage.here]).toEqual([0, false]);
    let frames = 0,
      most = 0,
      last = 0;
    for (; !stage.here && frames < 200; frames += 1) {
      stage.update(DT);
      await soon();
      const now = shown(stage);
      // One face after the other; people with the same face share the work.
      most = Math.max(most, now - last);
      last = now;
    }
    expect(stage.here).toBe(true);
    expect(frames).toBeGreaterThan(8);
    expect(frames).toBeLessThan(40);
    expect(shown(stage)).toBe(seats.length);
    expect(most).toBeLessThan(10);
    expect(things(stage)).toBeDefined();
    for (const m of stage.mates) expect(m.body).toBe(mateLook(m.seat).body);
    stage.dispose();
    expect(ctx.scene.children.length).toBe(0);
  });
  test('only so many cast a shadow, also those who came later', async () => {
    const { stage } = start();
    for (let i = 0; i < 60 && !stage.here; i += 1) {
      stage.update(DT);
      await soon();
    }
    const count = () => {
      stage.update(DT);
      let n = 0;
      for (const m of stage.mates)
        m.rig.group.traverse((o) => {
          if (o.name.startsWith('person:') && o.castShadow) n += 1;
        });
      return n;
    };
    expect(count()).toBe(6);
    const { x, z } = stage.mates[9]!.seat;
    stage.nearest(x, z, 2, 3);
    expect(count()).toBe(3);
    expect(stage.mates[9]!.shade).toBe(true);
    expect(stage.mates.filter((m) => m.rig.minLevel === 0).length).toBe(2);
    stage.dispose();
  });
  test('nothing is drawn before its shaders are ready, unless one starts', () => {
    let ready = false;
    let builds = 0;
    const program = { currentProgram: { isReady: () => ready } };
    const renderer = {
      compile: () => ((builds += 1), new Set([{}])),
      properties: { get: () => program },
      initTexture: () => undefined,
      render: () => undefined,
      getViewport: () => undefined,
      setViewport: () => undefined,
      getRenderTarget: () => null,
      setRenderTarget: () => undefined,
    };
    const open = () => {
      const ctx = roomContext('C-1-CS1', 3);
      const stage = new ClassStage({ ...ctx, renderer } as never);
      return { ctx, stage };
    };
    const a = open().stage;
    const card = (stage: ClassStage) => {
      stage.warmOnCard(0.1);
      stage.update(DT);
    };
    card(a);
    card(a);
    expect([a.frame.visible, builds]).toEqual([false, 1]);
    ready = true;
    card(a);
    expect([a.frame.visible, builds]).toEqual([true, 1]);
    // The first picture nobody sees has everything in it, then all is as before.
    const flags = () => {
      const all: boolean[] = [];
      a.frame.traverse((o) => all.push(o.visible, o.frustumCulled));
      return all;
    };
    const before = flags();
    let drawn: boolean[] = [];
    renderer.render = () => ((drawn = flags()), undefined);
    a.warm();
    expect(before).toContain(false);
    expect(drawn.filter((_, i) => i % 2 === 0)).not.toContain(false);
    expect(flags()).toEqual(before);
    a.dispose();
    // The player starts at once; the menu later hides nothing.
    ready = false;
    const b = open().stage;
    card(b);
    expect(b.frame.visible).toBe(false);
    b.update(DT);
    expect(b.frame.visible).toBe(true);
    card(b);
    expect(b.frame.visible).toBe(true);
    b.dispose();
    // Who is away stays away.
    const c = open().stage;
    c.frame.visible = false;
    card(c);
    ready = true;
    card(c);
    expect(c.frame.visible).toBe(false);
    c.dispose();
  });
  test('leaving in the middle leaves nothing, and nothing comes later', async () => {
    const { ctx, stage } = start();
    for (let i = 0; i < 5; i += 1) {
      stage.update(DT);
      await soon();
    }
    expect(stage.here).toBe(false);
    stage.dispose();
    await soon();
    stage.arrive();
    expect(stage.mates.length).toBe(0);
    expect(things(stage)).toBeUndefined();
    expect(ctx.scene.children.length).toBe(0);
  });
});
