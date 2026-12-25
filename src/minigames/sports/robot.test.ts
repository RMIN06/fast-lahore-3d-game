import { describe, expect, test } from 'vitest';
import { Charger } from '../kit';
import { StreetSession } from '../streetcricket/game';
import type { MiniGameContext, Session } from '../types';
import type { Venue } from '../venue';
import { Robot } from './robot';
import type { RobotOptions } from './robot';

const venue: Venue = {
  id: 'lane',
  label: 'Lane',
  y: 0,
  center: [0, 0],
  u: [1, 0],
  v: [0, 1],
  length: 24.6,
  width: 6.9,
};
const RATES: RobotOptions['fps'][] = [20, 60, 144, [20, 144]];

/** A ball arrives every 1.5 s; the click is judged by its own moment. */
class Balls implements Session {
  readonly freeMovement: boolean = false;
  readonly ownsCamera = false;
  t = 0;
  n = 0;
  readonly errors: number[] = [];
  readonly aims: number[] = [];
  constructor(readonly ctx: MiniGameContext) {}
  get due() {
    return (this.n + 1) * 1.5;
  }
  update(dt: number) {
    this.t += dt;
    const press = this.ctx.input.take('primary');
    if (press) {
      this.errors.push(this.t - press.ago - this.due);
      this.aims.push(press.yaw);
    }
    if (this.t > this.due + 0.5) this.n += 1;
  }
  hud() {
    return { score: '', status: '', help: '' };
  }
  result() {
    return this.n >= 40 ? { summary: 'over', score: {} } : undefined;
  }
  dispose() {}
}

const bat = (options: RobotOptions) => {
  const robot = new Robot({ seed: 5, ...options });
  const game = new Balls(robot.context(venue));
  const played = robot.play(game, (r, g) =>
    r.once('ball', g.n, () => {
      r.look(0.4);
      r.press(r.now + (g.due - g.t));
    }),
  );
  return { game, played };
};

describe('robot', () => {
  test('a perfect robot clicks within 3 ms at every frame rate', () => {
    for (const fps of RATES) {
      const { game, played } = bat({ fps });
      expect(played.result).toBeDefined();
      expect(game.errors).toHaveLength(40);
      for (const e of game.errors) expect(Math.abs(e)).toBeLessThan(0.003);
      for (const a of game.aims) expect(a).toBe(0.4);
    }
  });

  test('the same human errors at every frame rate', () => {
    const runs = RATES.map((fps) => bat({ fps, timing: 0.05, aim: 0.1 }).game);
    const spread = (list: number[]) =>
      Math.sqrt(list.reduce((n, x) => n + x * x, 0) / list.length);
    expect(spread(runs[0]!.errors)).toBeGreaterThan(0.03);
    expect(spread(runs[0]!.errors)).toBeLessThan(0.07);
    expect(spread(runs[0]!.aims.map((a) => a - 0.4))).toBeGreaterThan(0.06);
    for (const run of runs.slice(1))
      run.errors.forEach((e, i) => {
        expect(e).toBeCloseTo(runs[0]!.errors[i]!, 6);
        expect(run.aims[i]).toBe(runs[0]!.aims[i]);
      });
    expect(bat({ seed: 6, timing: 0.05 }).game.errors[0]).not.toBeCloseTo(
      runs[0]!.errors[0]!,
      4,
    );
  });

  test('it cannot be quicker than its reaction time', () => {
    const robot = new Robot({ reaction: 0.3, fps: 20 });
    const game = new Balls(robot.context(venue));
    robot.play(
      game,
      (r, g) => {
        // Sees the ball only 0.1 s before it arrives.
        if (g.t > g.due - 0.1) r.once('ball', g.n, () => r.press(r.now));
      },
      1.9,
    );
    expect(game.errors).toHaveLength(1);
    expect(game.errors[0]).toBeGreaterThan(0.2);
  });

  test('charges a shot exactly', () => {
    for (const fps of RATES) {
      const robot = new Robot({ fps });
      const charger = new Charger(1);
      const powers: number[] = [];
      const game = new Balls(robot.context(venue));
      game.update = (dt) => {
        game.t += dt;
        const shot = charger.fire(robot.input);
        if (shot) powers.push(shot.power);
      };
      robot.play(game, (r) => r.once('a', 0, () => r.charge(0.5, 0.62)), 2);
      expect(powers).toHaveLength(1);
      expect(powers[0]).toBeCloseTo(0.62, 6);
    }
  });

  test('walks with the keys at the speed of the game', () => {
    const way = (pace: Session['pace'], sprint: boolean, free = true) => {
      const robot = new Robot({ fps: [20, 144] });
      const game = Object.assign(new Balls(robot.context(venue)), {
        freeMovement: free,
        pace,
      });
      robot.play(game, (r) => r.walk(1, 0, sprint), 2);
      const [x, , z] = robot.player.feet();
      expect(x).toBeCloseTo(0, 9);
      return -z / 2;
    };
    expect(way(undefined, false)).toBeCloseTo(1.6, 0);
    expect(way({ walk: 4.2, sprint: 5.2 }, false)).toBeCloseTo(4.2, 0);
    expect(way({ walk: 4.2, sprint: 5.2 }, true)).toBeCloseTo(5.2, 0);
    expect(way(undefined, true, false)).toBeCloseTo(0, 9);
  });

  test('plays lane cricket to the end with Space', { timeout: 60_000 }, () => {
    const robot = new Robot({ timing: 0.02, aim: 0.3, fps: 60 });
    const game = new StreetSession(robot.context(venue, { seed: 3 }));
    let balls = 0;
    const { result } = robot.play(game, (r, g) => {
      const { contact, t, swing, phase } = g.state;
      if (phase === 'round')
        r.once('round', g.round, () => r.press(r.now, 'Digit1'));
      r.once('phase', phase, () => {
        if (phase !== 'flight') return;
        balls += 1;
        g.aim = r.miss();
        r.press(r.now + contact - swing - t, 'Space');
      });
    });
    game.dispose();
    expect(result).toBeDefined();
    expect(balls).toBeGreaterThan(5);
    expect(result!.score.runs).toBeGreaterThan(8);
  });
});
