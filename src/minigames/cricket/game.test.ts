import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Venue } from '../venue';
import { Robot } from '../sports/robot';
import type { Brain, RobotOptions } from '../sports/robot';
import { DEG, SIDES, wayFor } from './batting';
import { batPlane, delivery, KINDS } from './bowling';
import type { Delivery } from './bowling';
import { FieldEditor } from './field-editor';
import { saveOwn, spotsOf } from './fields';
import { cricket } from './game';
import type { Cricket } from './game';
import { JOINED } from './joined';
import { target } from './match';
import { Play } from './play';
import { judge } from './review';
import { LIMITS } from './time-limit';
import type { ReviewReason } from './review';

const joined = { ...JOINED };
afterEach(() => void Object.assign(JOINED, joined));

const venue = { id: 'x', label: 'x', y: 0, center: [0, 0] } as unknown as Venue;

/** Somebody who has read the help: aims at a gap, clicks, runs when called. */
const player =
  (smart: number, level = 1): Brain<Cricket> =>
  (r, g) => {
    if (g.phase === 'menu') {
      g.act(`level:${level - 1}`);
      g.act('go');
      return;
    }
    if (g.phase === 'toss') {
      r.once('ask', g.hud().question?.text, () =>
        r.press(r.now + 0.3, 'Digit1'),
      );
      return;
    }
    if (g.batting) {
      if (g.phase !== 'play') return;
      const { plan, moment } = g.play;
      // Sees where the ball goes and turns the arrow; a beginner leaves it.
      r.once('aim', g.balls, () => {
        const [from, to] = SIDES[wayFor(plan)];
        r.look(g.yawFor(((from + to) / 2) * DEG * smart));
      });
      r.once('hit', g.balls, () =>
        r.press(
          r.now + moment - g.clock,
          smart && g.balls % 2 ? 'Mouse2' : 'Mouse0',
        ),
      );
      if (g.play.phase === 'live' && !g.play.running && g.play.spare() > 0.35)
        r.once('run', `${g.balls}:${g.play.legs}`, () =>
          r.press(r.now, 'KeyW'),
        );
    } else if (g.phase === 'ready' && !g.taking) {
      r.once('choose', g.balls, () => {
        r.press(r.now, `Digit${1 + (g.balls % KINDS.length)}`);
        r.look(...g.viewFor(batPlane(g.ground) - 5, -0.05));
      });
      // Like a person he looks whether the field stands before he holds.
      if (g['wait'] < -0.4 && !g['holdsUp']())
        r.once('bowl', g.balls, () => r.charge(r.now, 1.9));
    }
  };

const run = (
  mode: string,
  seed: number,
  o: RobotOptions = {},
  smart = 1,
  level = 1,
) => {
  const robot = new Robot({ seed, fps: 60, ...o });
  const game = cricket.start(robot.context(venue, { seed }), mode) as Cricket;
  const played = robot.play(game, player(smart, level), 1500);
  game.dispose();
  return { game, ...played };
};

describe('a cricket match from the first question to the last ball', () => {
  test('every mode ends, with sums that fit', () => {
    for (const mode of ['batting', 'bowling', 'match'])
      for (const seed of [1, 2, 3]) {
        const { result, game } = run(mode, seed, { timing: 0.04, fps: 30 });
        expect(result, `${mode} ${seed}`).toBeDefined();
        for (const i of game.match!.innings) {
          const off = i.batters.reduce((n, b) => n + b.runs, 0);
          expect(off + i.extras).toBe(i.runs);
        }
      }
  }, 180_000);

  /** Every ball of a match must be counted exactly once. */
  const counted = (
    seed: number,
    each?: (g: Cricket) => void,
    more?: Brain<Cricket>,
  ) => {
    const robot = new Robot({ seed, fps: 30, timing: 0.05 });
    const game = cricket.start(
      robot.context(venue, { seed }),
      'match',
    ) as Cricket;
    const phases = new Set<string>();
    let wrong = 0;
    const marks = () =>
      game.match?.innings.reduce((n, i) => n + i.marks.length, 0) ?? 0;
    const hands = player(1);
    const brain: Brain<Cricket> = (r, g) => {
      hands(r, g);
      more?.(r, g);
    };
    robot.play(game, brain, 1500, (g) => {
      phases.add(g.phase);
      each?.(g);
      // Not yet while it flies, or while the umpire thinks; then once.
      const open = ['ready', 'runup', 'play', 'appeal', 'review'].includes(
        g.phase,
      );
      if (g.match && marks() !== g.balls - Number(open)) wrong += 1;
    });
    expect(game.result()).toBeDefined();
    expect(marks()).toBe(game.balls);
    expect(wrong).toBe(0);
    game.dispose();
    return phases;
  };
  test('every ball is counted once', () => {
    // Without the review, as it can be switched off.
    JOINED.review = false;
    for (const seed of [1, 2, 3, 4])
      expect(counted(seed).has('appeal')).toBe(false);
  }, 60_000);

  /** A match with the review, played by somebody who always or never asks. */
  const asked = (seed: number, always: boolean) => {
    const steps = new Map<string, number>();
    let ball = 0,
      was = '';
    const phases = counted(
      seed,
      (g) => {
        const step = g.phase === 'result' ? 'done' : g.asking.step;
        if (g.balls !== ball) was = '';
        ball = g.balls;
        if (step !== was) steps.set(step, (steps.get(step) ?? 0) + 1);
        was = step;
        for (const n of Object.values(g.asking.left)) {
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(1);
        }
      },
      always
        ? (r, g) => {
            if (g.asking.step === 'ask')
              r.once('ask', g.balls, () => r.press(r.now + 0.4, 'KeyE'));
          }
        : undefined,
    );
    return { phases, steps };
  };
  test('an appeal waits for the umpire, a review for the pictures; one count', () => {
    JOINED.review = true;
    try {
      let shows = 0,
        questions = 0;
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const { steps } = asked(seed, seed % 2 === 1);
        shows += steps.get('show') ?? 0;
        questions += steps.get('ask') ?? 0;
        console.info(seed, JSON.stringify([...steps]));
      }
      expect(questions).toBeGreaterThan(0);
      expect(shows).toBeGreaterThan(0);
    } finally {
      JOINED.review = joined.review;
    }
  }, 120_000);

  /** A ball on the pads that the pictures call `reason`. */
  const onPads = (g: Cricket, reason: ReviewReason) => {
    for (const kind of ['fast', 'offspin', 'legspin', 'swing'] as const)
      for (let back = 2; back < 7; back += 0.5)
        for (let z = -0.6; z < 0.6; z += 0.02) {
          const x = batPlane(g.ground) - back;
          const ball = delivery(g.ground, kind, x, z);
          const play = new Play({ ...g.play.setup, delivery: ball });
          play.until(3);
          const a = play.done?.appeal;
          if (a?.pad && judge(a, play.plan, true).reason === reason)
            return ball;
        }
    throw new Error(`no ball: ${reason}`);
  };
  test.each([
    ['asked', 'missing', 0],
    ['let go', 'missing', 1],
    ['asked in vain', 'hitting', 1],
    ['paused, then asked', 'missing', 0],
  ] as const)(
    'given out leg before, %s: %s',
    (way, reason, out) => {
      JOINED.review = true;
      try {
        const robot = new Robot({ seed: 3, fps: 30, timing: 0 });
        const game = cricket.start(
          robot.context(venue, { seed: 3 }),
          'batting',
        ) as Cricket;
        const inner = game as unknown as {
          next: Delivery;
          newPlay: () => Play;
        };
        const start = player(1);
        let forced = 0,
          still = 0,
          wickets = -1,
          left = -1;
        const seen = new Set<string>();
        robot.play(
          game,
          (r, g) => {
            if (!g.match) return start(r, g);
            if (g.phase === 'runup' && !forced) {
              forced = g.balls;
              inner.next = onPads(g, reason);
              g.play = inner.newPlay();
            }
            if (g.asking.step !== 'ask') return;
            if (way.startsWith('paused'))
              r.once('esc', 1, () => {
                g.escape();
                const { clock } = g;
                for (let i = 0; i < 300; i += 1) g.update(1 / 30);
                expect(g.clock).toBe(clock);
                expect(g.asking.step).toBe('ask');
                still += 1;
                g.escape();
              });
            r.once('answer', g.balls, () =>
              r.press(r.now + 2, way === 'let go' ? 'Mouse0' : 'KeyE'),
            );
          },
          60,
          (g) => {
            if (!forced || g.balls !== forced) return;
            seen.add(g.phase);
            if (g.asking.step === 'think') g.asking.onField = true;
            if (g.phase !== 'result' || wickets >= 0) return;
            wickets = g.match!.innings[0]!.wickets;
            left = g.asking.left.you;
          },
        );
        expect(wickets).toBe(out);
        expect(left).toBe(way === 'asked in vain' ? 0 : 1);
        expect(still).toBe(Number(way.startsWith('paused')));
        // The pictures of a review are enough: no replay after them.
        expect(seen.has('review')).toBe(way !== 'let go');
        expect(seen.has('replay')).toBe(way === 'let go');
        game.dispose();
      } finally {
        JOINED.review = joined.review;
      }
    },
    60_000,
  );

  test('the foot and the special stroke go into the replay', () => {
    const { game } = run('batting', 1, { fps: 30 });
    const play = new Play(game.play.setup);
    play.swing(0.4, 0, 'ground', { foot: 'back', special: true });
    play.swing(0.5, 0, 'ground');
    expect(play.inputs).toEqual([
      {
        at: 0.4,
        do: 'swing',
        aim: 0,
        how: 'ground',
        foot: 'back',
        special: true,
      },
      { at: 0.5, do: 'swing', aim: 0, how: 'ground' },
    ]);
  }, 30_000);

  test('the ball waits while the field is set; Esc keeps the old one', () => {
    JOINED.field = true;
    let answer: 'open' | 'saved' | 'left' = 'open';
    const spies = [
      vi.spyOn(FieldEditor.prototype, 'start').mockImplementation(function (
        this: FieldEditor,
      ) {
        this.open = true;
        answer = 'open';
      }),
      vi.spyOn(FieldEditor.prototype, 'leave').mockImplementation(() => {
        answer = 'left';
      }),
      vi.spyOn(FieldEditor.prototype, 'update').mockImplementation(function (
        this: FieldEditor,
      ) {
        this.open = answer === 'open';
        return answer;
      }),
    ];
    try {
      const robot = new Robot({ seed: 3, fps: 60, timing: 0, reaction: 0 });
      const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
      const inner = game as unknown as { editor: FieldEditor; field: string };
      const go = (seconds: number, brain: Brain<Cricket> = () => {}) =>
        robot.play(game, brain, seconds);
      game.act('go');
      go(20);
      expect(game.phase).toBe('ready');
      const open = (n: number) =>
        go(0.3, (r) => r.once('field', n, () => r.press(r.now, 'KeyF')));
      open(1);
      expect(inner.editor.open).toBe(true);
      const at = game.wait,
        { left } = game.limit;
      go(2);
      expect(game.wait).toBe(at);
      // Only the time for it goes on.
      expect(game.limit.left).toBeCloseTo(left - 2, 1);
      expect(game.escape()).toBe(true);
      go(2);
      expect([inner.editor.open, inner.field]).toEqual([false, 'normal']);
      expect(game.hud().question).toBeUndefined();
      open(2);
      answer = 'saved';
      go(2);
      expect([inner.editor.open, inner.field]).toEqual([false, 'own']);
      expect(game.phase).toBe('ready');
      game.escape();
      expect(game.hud().question?.options).toContain('Set the field');
      game.dispose();
    } finally {
      JOINED.field = joined.field;
      for (const s of spies) s.mockRestore();
    }
  }, 30_000);

  test('the light is a row of the setup; the voices praise only lamps that are on', () => {
    JOINED.light = true;
    try {
      const robot = new Robot({ seed: 1 });
      const game = cricket.start(robot.context(venue), 'batting') as Cricket;
      const row = () => game.hud().setup!.rows.find((r) => r.id === 'light')!;
      expect(row().options.length).toBeGreaterThan(1);
      game.act(`light:${row().options.length - 1}`);
      expect(row().at).toBe(row().options.length - 1);
      expect(game.talk.lamps).toBe(true);
      game.act('light:0');
      expect(row().at).toBe(0);
      expect(game.talk.lamps).toBe(false);
      game.dispose();
    } finally {
      JOINED.light = joined.light;
    }
  });

  test('the same hands play the same match at 20, 60 and uneven pictures', () => {
    const marks = ([20, 60, [20, 144]] as const).map((fps) => {
      const { game } = run('batting', 4, { timing: 0, fps });
      return game.match!.innings[0]!.marks[0];
    });
    expect(marks[1]).toBe(marks[0]);
    expect(marks[2]).toBe(marks[0]);
  }, 180_000);

  test('after the last replay the ball comes down before the break is over', () => {
    let ends = 0;
    for (const seed of [1, 2, 3, 5]) {
      const robot = new Robot({ seed, fps: 30, timing: 0.04 });
      const game = cricket.start(
        robot.context(venue, { seed }),
        'match',
      ) as Cricket;
      let phase = game.phase,
        flies = false;
      robot.play(game, player(1), 1500, (g) => {
        if (phase === 'break' && g.phase !== 'break') {
          ends += 1;
          expect(flies).toBe(false);
        }
        phase = g.phase;
        flies = g.play.phase !== 'dead';
      });
      game.dispose();
    }
    expect(ends).toBe(4);
  }, 60_000);

  test('after a click the next ball comes within 2.5 seconds', () => {
    const waits: number[] = [];
    for (const seed of [1, 2]) {
      const robot = new Robot({ seed, fps: 30, timing: 0.05 });
      const game = cricket.start(
        robot.context(venue, { seed }),
        'batting',
      ) as Cricket;
      const bats = player(1);
      let clicked: number | undefined,
        ball = 0;
      robot.play(
        game,
        (r, g) => {
          bats(r, g);
          if (g.phase !== 'result') return;
          r.once('skip', g.balls, () => {
            clicked = r.now + 0.4;
            ball = g.balls;
            r.press(clicked, 'Mouse0');
          });
        },
        1500,
        (g) => {
          if (clicked === undefined || g.balls === ball || g.taking) return;
          if (g.phase !== 'play') return;
          waits.push(robot.now - clicked);
          clicked = undefined;
        },
      );
      expect(game.result()).toBeDefined();
      game.dispose();
    }
    expect(waits.length).toBeGreaterThan(5);
    expect(Math.max(...waits)).toBeLessThan(2.5);
  }, 60_000);

  test('a run that is lost is called at once, and then it is out', () => {
    let early = 0,
      outs = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const robot = new Robot({ seed, fps: 30, timing: 0.1 });
      const game = cricket.start(
        robot.context(venue, { seed }),
        'batting',
      ) as Cricket;
      const bats = player(1);
      let called = 0;
      robot.play(
        game,
        (r, g) => {
          bats(r, g);
          // Runs whatever the partner says.
          if (g.phase === 'play' && g.play.phase === 'live' && !g.play.running)
            r.once('greedy', `${g.balls}:${g.play.legs}`, () =>
              r.press(r.now + 0.3, 'KeyW'),
            );
        },
        1500,
        (g) => {
          if (g.phase === 'play' && g.hud().status.includes('RUN OUT'))
            called = g.balls;
          if (g.phase !== 'result' || g.last?.word === undefined) return;
          if (called === g.balls) {
            expect(g.last.word).toBe('RUN OUT!');
            early += 1;
            called = 0;
          }
          if (g.last.word === 'RUN OUT!') outs += 1;
        },
      );
      game.dispose();
    }
    console.info(`called early: ${early}`);
    expect(outs).toBeGreaterThan(0);
    expect(early).toBeGreaterThan(0);
  }, 90_000);

  test('a beginner scores on the easy level, an expert has to fight on the hard one', () => {
    let first = 0,
      won = 0;
    const N = 24;
    for (let seed = 1; seed <= N; seed += 1) {
      first += run('batting', seed, { timing: 0.085, aim: 0.3, fps: 30 }, 0)
        .result!.score.runs!;
      won += run('batting', seed, { timing: 0.045, aim: 0.05, fps: 30 }, 1, 3)
        .result!.score.won!;
    }
    console.info(`beginner ${first / N} runs, expert ${won} of ${N}`);
    expect(first / N).toBeGreaterThan(4);
    expect(won).toBeGreaterThan(N / 2);
    expect(won).toBeLessThan(N);
  }, 300_000);

  test('Esc waits: go on, once more, or leave', () => {
    const robot = new Robot({ seed: 2, fps: 60, timing: 0, reaction: 0 });
    const game = cricket.start(robot.context(venue), 'batting') as Cricket;
    const go = (seconds: number, brain: Brain<Cricket> = () => {}) =>
      robot.play(game, brain, seconds);
    // Easy, two overs, 24 runs.
    expect(game.hud().setup?.rows.map((r) => r.id)).toEqual([
      'level',
      'overs',
      'goal',
      'light',
      'voice',
      'style',
    ]);
    ['level:0', 'overs:0', 'goal:3'].forEach((choice) => game.act(choice));
    expect(game.hud().setup?.rows[2]!.options[3]).toBe('24');
    go(0.3);
    expect(game.phase).toBe('menu');
    game.act('go');
    // The teams walk in first, then the match is there.
    expect(game.phase).toBe('walk');
    go(9);
    expect(game.match).toBeDefined();
    const goal = target(game.match!);
    expect(goal).toBe(24);
    go(4);
    expect(game.escape()).toBe(true);
    const at = [game.clock, game.balls, game.phase];
    expect(game.hud().question?.options).toEqual([
      'Resume',
      'Restart',
      expect.stringMatching(/^Commentary: /),
      expect.stringMatching(/^Voices: /),
      'Leave match',
    ]);
    go(2);
    expect([game.clock, game.balls, game.phase]).toEqual(at);
    expect(game.escape()).toBe(true);
    go(8);
    expect(game.hud().question).toBeUndefined();
    expect(game.balls).toBeGreaterThan(1);
    const old = game.match;
    game.escape();
    go(0.4, (r) => r.once('again', 1, () => r.press(r.now + 0.1, 'Digit2')));
    expect(game.match).not.toBe(old);
    expect(target(game.match!)).toBe(24);
    game.escape();
    go(0.4, (r) => r.once('leave', 1, () => r.press(r.now + 0.1, 'Digit5')));
    expect(game.quit).toBe(true);
    game.dispose();
  });

  test('a button held a moment too early starts the run, a tap does not', () => {
    for (const hold of [2, 0.05]) {
      const robot = new Robot({ seed: 3, fps: 60, timing: 0, reaction: 0 });
      const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
      let since = -1;
      let ran = false;
      robot.play(
        game,
        (r) => {
          if (game.phase === 'menu') game.act('go');
          // In the short pause before he may run in.
          const { wait } = game as unknown as { wait: number };
          if (game.phase !== 'ready' || wait < 0.15 || since >= 0) return;
          since = r.now;
          r.charge(r.now + 0.03, hold);
        },
        12,
        (g) => {
          if (since >= 0 && robot.now < since + 1.5)
            ran ||= g.phase === 'runup';
        },
      );
      game.dispose();
      expect(since).toBeGreaterThan(0);
      expect(ran).toBe(hold > 1);
    }
  });

  test('W pressed twice in the hurry is one run, later once more is two', () => {
    const wanted = (gap: number) => {
      const robot = new Robot({ seed: 3, fps: 60, timing: 0, reaction: 0 });
      const game = cricket.start(robot.context(venue), 'batting') as Cricket;
      let ran: number | undefined;
      robot.play(
        game,
        (r) => {
          if (game.phase === 'menu') game.act('go');
          const { play, phase } = game;
          if (phase !== 'play') return;
          if (play.phase === 'flight' && !play.stroke)
            r.once('hit', game.balls, () =>
              r.press(r.now + play.moment - play.t + 0.1),
            );
          if (play.phase !== 'live' || play.stroke?.sure) return;
          r.once('run', 1, () => {
            r.press(r.now + 0.02, 'KeyW');
            r.press(r.now + 0.02 + gap, 'KeyW');
          });
        },
        60,
        (g) => {
          const runs = g.play.inputs.filter((i) => i.do === 'run').length;
          if (g.phase === 'play' && runs) ran = Math.max(ran ?? 0, runs);
        },
      );
      game.dispose();
      return ran;
    };
    expect(wanted(0.25)).toBe(1);
    expect(wanted(0.95)).toBe(2);
  }, 60_000);

  test('W and S are the feet before the hit and the legs after it', () => {
    for (const [key, foot] of [
      ['KeyW', 'front'],
      ['KeyS', 'back'],
    ] as const) {
      const robot = new Robot({ seed: 1, fps: 60, timing: 0 });
      const game = cricket.start(
        robot.context(venue, { seed: 1 }),
        'batting',
      ) as Cricket;
      const start = player(1);
      let ran = false,
        used: string | undefined;
      robot.play(
        game,
        (r, g) => {
          if (!g.match) return start(r, g);
          if (g.balls !== 1 || g.phase !== 'play') return;
          const { moment } = g.play;
          r.once('ball', 1, () => {
            const hit = r.now + moment - g.clock;
            // Held over the hit: that alone does not send him off.
            r.press(hit - 0.3, key, 0.8);
            r.press(hit, 'Mouse0');
          });
        },
        20,
        (g) => {
          if (g.balls !== 1 || g.phase !== 'play') return;
          used ??= g.play.stroke?.foot;
          ran ||= g.play.running;
        },
      );
      expect(used).toBe(foot);
      expect(ran).toBe(false);
      game.dispose();
    }
  }, 30_000);

  test('a cricket ball let go on time lands on the mark', () => {
    const robot = new Robot({ seed: 2 });
    const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
    const errors: number[] = [];
    let seen = 0;
    robot.play(game, player(1), 90, (g) => {
      if (g.phase !== 'play' || seen === g.balls) return;
      seen = g.balls;
      const { land } = g.play.plan;
      errors.push(Math.hypot(land!.x - g.mark.x, land!.z - g.mark.z));
    });
    game.dispose();
    expect(errors.length).toBeGreaterThan(4);
    for (const e of errors) expect(e).toBeLessThan(0.25);
  }, 30_000);
});

/** A match in which you bowl, just before the first ball. */
const bowls = (seed = 3) => {
  const robot = new Robot({ seed, fps: 60, timing: 0, reaction: 0 });
  const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
  game.act('go');
  const go = (seconds: number, brain: Brain<Cricket> = () => {}) =>
    robot.play(game, brain, seconds);
  /** Until the first ball can be bowled. */
  for (let i = 0; i < 200 && !(game.phase === 'ready' && !game.taking); i += 1)
    go(0.1);
  go(0.4);
  return { robot, game, go };
};

describe('the field is locked before the run-up', () => {
  const men = (g: Cricket) => g.play.men.map((m) => [...m.home]);

  test('he waits at his mark until everybody stands, then nothing moves', () => {
    const { game, go } = bowls();
    let from: number[][] | undefined,
      waited = 0;
    const before = men(game);
    robot(game, go);
    function robot(g: Cricket, play: typeof go) {
      play(14, (r) => {
        r.once('nine', 1, () => {
          r.press(r.now, 'Digit9');
          // Holds the button at once, and tries to change it on the way.
          r.charge(r.now + 0.1, 9);
        });
        if (g.phase === 'ready' && !from) waited += 1;
        if (g.phase === 'runup' || g.phase === 'play') {
          if (!from) {
            from = men(g);
            expect(g.bodies.settled).toBe(true);
            expect(g.locked).toBe(true);
          }
          r.once('late', g.phase, () => {
            r.press(r.now, 'Digit9');
            r.press(r.now, 'KeyF');
          });
          expect(men(g)).toEqual(from);
          expect(g['editor'].open).toBe(false);
        }
      });
    }
    expect(from).toBeDefined();
    expect(from).not.toEqual(before);
    expect(waited).toBeGreaterThan(30);
    game.dispose();
  }, 30_000);

  test('the pause in the run-up offers no field', () => {
    JOINED.field = true;
    const { game, go } = bowls();
    const offers = () => {
      game.escape();
      const { options } = game.hud().question!;
      game.escape();
      return options.includes('Set the field');
    };
    expect(offers()).toBe(true);
    go(4, (r, g) => {
      r.once('go', 1, () => r.charge(r.now, 1.9));
      if (g.phase === 'play')
        r.once('stop', 1, () => expect(offers()).toBe(false));
    });
    game.dispose();
  }, 30_000);

  test('nobody clicks: at zero he runs in and bowls a fair ball; the pause stops the clock', () => {
    const { game, go } = bowls();
    expect(game.limit.limit).toBe(LIMITS.over);
    const { left } = game.limit;
    game.escape();
    go(60);
    expect(game.limit.left).toBe(left);
    game.escape();
    go(left + 0.5);
    expect(['ready', 'runup']).toContain(game.phase);
    go(5);
    expect(game.limit.over).toBe(true);
    expect(game.play.setup.delivery.noball).toBe(false);
    expect(['play', 'result', 'replay', 'appeal', 'review']).toContain(
      game.phase,
    );
    // Every ball after it, too, and soon.
    const { balls } = game;
    go(60);
    expect(game.balls).toBeGreaterThan(balls + 2);
    game.dispose();
  }, 30_000);
});

// Last in this file: the field stays kept for all matches after it.
test('a field of his own stands from the first ball, when he bowls', () => {
  const fieldOf = (mode: string) => {
    const robot = new Robot({ seed: 3, fps: 60, timing: 0, reaction: 0 });
    const game = cricket.start(robot.context(venue), mode) as Cricket;
    game.act('go');
    robot.play(game, () => {}, 20);
    const { field } = game as unknown as { field: string };
    const men = [...spotsOf('own', game.ground)];
    game.dispose();
    return { field, men };
  };
  const { field, men } = fieldOf('bowling');
  expect(field).toBe('normal');
  saveOwn(men);
  expect(fieldOf('bowling').field).toBe('own');
  // When he bats, their captain chooses.
  expect(fieldOf('batting').field).not.toBe('own');
}, 30_000);

test('the time is up while the plan is open: the field stands as it is', () => {
  JOINED.field = true;
  const { game, go } = bowls();
  const inner = game as unknown as { editor: FieldEditor; field: string };
  go(0.4, (r) => r.once('field', 1, () => r.press(r.now, 'KeyF')));
  expect(inner.editor.open).toBe(true);
  inner.editor.take(3);
  const want = JSON.stringify(inner.editor.field);
  go(LIMITS.plan + 1);
  expect(inner.editor.open).toBe(false);
  expect(inner.field).toBe('own');
  expect(JSON.stringify(spotsOf('own', game.ground))).toBe(want);
  go(9);
  expect(game.phase).not.toBe('ready');
  game.dispose();
}, 30_000);
