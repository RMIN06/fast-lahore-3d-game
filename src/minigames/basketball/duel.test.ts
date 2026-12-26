import { describe, expect, test } from 'vitest';
import { campus, layouts } from '../classroom/testing';
import { Robot } from '../sports/robot';
import { venueOf } from '../venue';
import { Duel } from './duel';
import type { Moment } from './moments';

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;

const VIEW = { yaw: 0, pitch: 0 };
const CODES: Record<string, string> = {
  primary: 'Mouse0',
  secondary: 'Mouse2',
  jump: 'Space',
  tackle: 'KeyF',
  sprint: 'ShiftLeft',
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
};

interface Bot {
  level: number;
  foe?: number;
  seed?: number;
  /** Spread of the timing on the bar (share), and defends or not. */
  spread?: number;
  guards?: boolean;
  fps?: number;
}
/** A player at the keys: goes to the ring, crosses over, shoots, defends. */
function play({
  level,
  foe = 0,
  seed = 1,
  spread = 0.05,
  guards = true,
  fps = 60,
}: Bot) {
  const robot = new Robot({ seed, fps });
  const game = new Duel(robot.context(venue, { seed: seed + 40 }));
  const seen: Moment[] = [];
  let unfair = 0;
  game.onMoment = (m) => {
    seen.push(m);
    // Perfect timing must go in.
    if (m.what === 'miss' && m.timing === 'perfect') unfair += 1;
  };
  game.act(`level:${level}`);
  game.act('points:1');
  game.act(`foe:${foe}`);
  game.act('go');
  const { input } = robot;
  const held = new Set<string>();
  const hold = (key: string, on: boolean) => {
    if (on === held.has(key)) return;
    if (on) held.add(key);
    else held.delete(key);
    input[on ? 'down' : 'up'](CODES[key]!, robot.now * 1000, VIEW);
  };
  const tap = (key: string) => {
    input.down(CODES[key]!, robot.now * 1000, VIEW);
    input.up(CODES[key]!, robot.now * 1000 + 1, VIEW);
  };
  let aim = 0.7,
    wait = 0,
    bad = 0,
    t = 0;
  const dice = robot.context(venue, { seed: seed + 90 }).random;
  const { result } = robot.play(
    game,
    (r, g) => {
      const dt = r.now - t;
      t = r.now;
      wait -= dt;
      const { you, them, f, hoop } = g;
      for (const m of [you, them])
        if (![m.at.x, m.at.y, m.at.z, m.who.hop].every(Number.isFinite))
          bad += 1;
      if (![f.x, f.y, f.z].every(Number.isFinite)) bad += 1;
      if (g.phase !== 'live') {
        for (const k of [...held]) hold(k, false);
        if (g.phase === 'walk') tap('primary');
        return;
      }
      const { stage } = g;
      const a = stage.a(you.at.x, you.at.z),
        b = stage.b(you.at.x, you.at.z);
      const go = (ta: number, tb: number) => {
        hold('moveForward', ta - a > 0.25);
        hold('moveBack', ta - a < -0.25);
        hold('moveRight', tb - b > 0.25);
        hold('moveLeft', tb - b < -0.25);
      };
      if (g.owner === you) {
        if (you.shot) {
          if (you.shot.t / you.bar >= aim) hold('primary', false);
          return;
        }
        hold('primary', false);
        if (!g.cleared) return go(hoop.a - 7.6, b);
        const near = Math.hypot(them.at.x - you.at.x, them.at.z - you.at.z);
        const d = Math.hypot(hoop.a - a, b);
        go(hoop.a - 0.5, Math.sin(r.now) * 2);
        hold('sprint', true);
        if (near < 1.3 && wait <= 0) {
          tap('jump');
          wait = 0.8;
        }
        if (d < 2.6 || (near > 2 && d < 6)) {
          aim = 0.7 + (dice() + dice() + dice() - 1.5) * spread * 1.6;
          hold('primary', true);
        }
      } else if (g.owner === them) {
        if (!guards) return go(a, b);
        const ta = stage.a(them.at.x, them.at.z),
          tb = stage.b(them.at.x, them.at.z);
        go(ta + (hoop.a - ta) * 0.25, tb * 0.75);
        const near = Math.hypot(them.at.x - you.at.x, them.at.z - you.at.z);
        const s = them.shot;
        if (
          s &&
          near < 1.5 &&
          s.motion.contact - them.who.t < 0.36 &&
          wait <= 0
        ) {
          tap('jump');
          wait = 1;
        }
      } else go(stage.a(f.x, f.z), stage.b(f.x, f.z));
    },
    1500,
  );
  game.dispose();
  return { result, seen, bad, unfair, time: robot.now };
}

describe('1 v 1', () => {
  test.each([0, 1, 2])(
    'level %i is played to the end',
    (level) => {
      const { result, seen, bad, time } = play({ level });
      const count: Record<string, number> = {};
      for (const m of seen) {
        const k = m.what + ('by' in m ? `:${m.by}` : '');
        count[k] = (count[k] ?? 0) + 1;
      }
      if (process.env.TELL) console.log(level, time, result?.summary, count);
      expect(bad).toBe(0);
      expect(result).toBeDefined();
    },
    60_000,
  );
  test('fair on easy, hard on hard', () => {
    let missed = 0;
    const share = (level: number) => {
      let you = 0,
        all = 0;
      for (let seed = 1; seed <= 8; seed += 1) {
        const { result, unfair } = play({
          level,
          seed,
          spread: 0.12,
          foe: seed % 4,
        });
        missed += unfair;
        const score = result!.score as Record<string, number>;
        you += score.you!;
        all += score.you! + score.them!;
      }
      return you / all;
    };
    const easy = share(0),
      normal = share(1),
      hard = share(2);
    const told = `share of the points: ${easy}, ${normal}, ${hard}`;
    if (process.env.TELL) console.log(told);
    expect(missed, 'perfect shots that did not go in').toBeLessThan(3);
    expect(easy, told).toBeGreaterThan(0.52);
    expect(hard, told).toBeLessThan(easy - 0.12);
  }, 100_000);
});
