import { describe, expect, test, vi } from 'vitest';
import type { Venue } from '../venue';
import { Robot } from '../sports/robot';
import type { Brain, RobotOptions } from '../sports/robot';
import { DEG, SIDES, wayFor } from './batting';
import { batPlane, KINDS } from './bowling';
import { FieldEditor } from './field-editor';
import { cricket } from './game';
import type { Cricket } from './game';
import { JOINED } from './joined';
import { target } from './match';
import { Play } from './play';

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
    } else if (g.phase === 'ready' && !g.taking)
      r.once('bowl', g.balls, () => {
        r.press(r.now, `Digit${1 + (g.balls % KINDS.length)}`);
        r.look(...g.viewFor(batPlane(g.ground) - 5, -0.05));
        const from = r.now + 0.7;
        r.charge(from, 1.9);
      });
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
  const counted = (seed: number, each?: (g: Cricket) => void) => {
    const robot = new Robot({ seed, fps: 30, timing: 0.05 });
    const game = cricket.start(
      robot.context(venue, { seed }),
      'match',
    ) as Cricket;
    const phases = new Set<string>();
    let wrong = 0;
    const marks = () =>
      game.match?.innings.reduce((n, i) => n + i.marks.length, 0) ?? 0;
    robot.play(game, player(1), 1500, (g) => {
      phases.add(g.phase);
      each?.(g);
      // Not yet while it flies, or while the umpire thinks; then once.
      const open = ['ready', 'runup', 'play', 'appeal'].includes(g.phase);
      if (g.match && marks() !== g.balls - Number(open)) wrong += 1;
    });
    expect(game.result()).toBeDefined();
    expect(marks()).toBe(game.balls);
    expect(wrong).toBe(0);
    game.dispose();
    return phases;
  };
  test('every ball is counted once', () => {
    for (const seed of [1, 2, 3, 4])
      expect(counted(seed).has('appeal')).toBe(false);
  }, 60_000);

  test('an appeal waits for the umpire, and still counts once', () => {
    JOINED.review = true;
    try {
      // Made by hand until `Play` tells of appeals: every ball that got by.
      const phases = counted(2, ({ play }) => {
        const { on } = play;
        if ((play as { asked?: boolean }).asked) return;
        (play as { asked?: boolean }).asked = true;
        play.on = (e) => {
          if (e.type === 'dead' && !play.stroke)
            play.done!.appeal = {
              kind: 'lbw',
              touched: false,
              pad: { at: [play.plan.bat, 0.4, play.plan.line], t: play.t },
            };
          on?.(e);
        };
      });
      expect(phases.has('appeal')).toBe(true);
    } finally {
      JOINED.review = false;
    }
  }, 60_000);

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

  test('the match stands still while the field is set; Esc keeps the old one', () => {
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
      const at = game.wait;
      go(2);
      expect(game.wait).toBe(at);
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
      JOINED.field = false;
      for (const s of spies) s.mockRestore();
    }
  }, 30_000);

  test('the light is a row of the setup once it is joined', () => {
    JOINED.light = true;
    try {
      const robot = new Robot({ seed: 1 });
      const game = cricket.start(robot.context(venue), 'batting') as Cricket;
      const row = () => game.hud().setup!.rows.find((r) => r.id === 'light')!;
      expect(row().options.length).toBeGreaterThan(1);
      game.act(`light:${row().options.length - 1}`);
      expect(row().at).toBe(row().options.length - 1);
      game.act('light:0');
      expect(row().at).toBe(0);
      game.dispose();
    } finally {
      JOINED.light = false;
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
