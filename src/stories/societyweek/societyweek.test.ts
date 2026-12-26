import { Ray, Vector3 } from 'three';
import { describe, expect, test, vi } from 'vitest';
import type { Session } from '../../minigames/types';
import { isPrayerPlace } from '../kit/ground';
import { badTexts, testContext } from '../kit/testing';
import { societyData } from './data';
import { craftOf, creaseOf, DART, find, fold, LONG, sheet, WIDE } from './fold';
import type { Piece } from './fold';
import { flight, glide, launch, power, SWEET } from './glide';
import { laneOf, Planes } from './planes';
import type { Poems } from './poems';
import { stageOf } from './poems';
import type { Puddles } from './puddles';
import { SocietySession } from './story';
import {
  DRAIN,
  FINISH,
  float,
  LEAVES,
  newBoat,
  pointAt,
  STONES,
  stream,
} from './stream';
import { answerTo, BEATS, Line, meets, Mood, wordsOf } from './verse';

const data = societyData();
const area = (pieces: readonly Piece[]) =>
  pieces.reduce((sum, p) => {
    let a = 0;
    p.now.forEach(([x, y], i) => {
      const [u, v] = p.now[(i + 1) % p.now.length]!;
      a += x * v - u * y;
    });
    return sum + Math.abs(a) / 2;
  }, 0);

describe('folding', () => {
  test('no paper is lost, whatever is folded', () => {
    let pieces = sheet();
    for (const step of DART) {
      const from = find(pieces, step.grab);
      // Every corner lies near where the picture says.
      expect(Math.hypot(from[0], from[1])).toBeLessThan(22);
      pieces = fold(pieces, creaseOf(from, [step.to[0] + 0.7, step.to[1]])!);
      expect(area(pieces)).toBeCloseTo(WIDE * LONG, 0);
    }
    expect(pieces.length).toBeLessThan(60);
  });
  test('clean creases fly straight, crooked ones pull to their side', () => {
    expect(craftOf([0, 0, 0, 0, 0, 0])).toEqual({ clean: 1, pull: 0 });
    expect(craftOf([2, 0, 2, 0, 0, 0]).pull).toBeLessThan(-0.5);
    expect(craftOf([0, 2, 0, 2, 0, 0]).pull).toBeGreaterThan(0.5);
    expect(craftOf([2, 2, 2, 2, 2, 2]).clean).toBeLessThan(0.1);
  });
});

describe('flying', () => {
  const good = { clean: 1, pull: 0 },
    poor = { clean: 0.2, pull: 0 };
  test('a good plane at the right power flies furthest', () => {
    const best = flight(good, SWEET, 0.12);
    expect(best).toBeGreaterThan(flight(good, 0.4, 0.12) + 5);
    expect(best).toBeGreaterThan(flight(good, 1, 0.12) + 5);
    expect(best).toBeGreaterThan(flight(poor, SWEET, 0.12) + 5);
    expect(best).toBeLessThan(laneOf(data).long);
    expect(power(0)).toBe(0);
    expect(power(1.05)).toBeCloseTo(1);
    expect(power(2.1)).toBeCloseTo(0);
  });
  test('warm air lifts, and a crooked plane turns', () => {
    const warm = { side: 0, tail: 0, warm: [{ x: 0, z: -18, r: 3, up: 2.5 }] };
    expect(flight(good, 0.7, 0.12, warm)).toBeGreaterThan(
      flight(good, 0.7, 0.12) + 2,
    );
    const p = launch(0.7, 0, 0.1, [0, 1.7, 0]);
    for (let i = 0; i < 120; i += 1)
      glide(
        p,
        { clean: 0.6, pull: 0.8 },
        { ...warm, warm: [] },
        0,
        0,
        0,
        1 / 60,
      );
    expect(p.x).toBeGreaterThan(0.5);
  });
  test('the lane is long, open and away from every place of prayer', () => {
    const lane = laneOf(data);
    expect(lane.long).toBeGreaterThan(48);
    for (let m = 0; m < lane.long; m += 4)
      for (const x of [-8, 0, 8]) {
        const [a, , c] = lane.world(x, 0, -m);
        expect(isPrayerPlace(a, c, 3)).toBe(false);
      }
  });
});

describe('verses', () => {
  test('every line has four beats, and its words come in order', () => {
    for (const poem of data.poems.poems)
      for (const line of poem.lines) {
        const words = wordsOf(line);
        expect(
          words.filter((w) => w.big),
          line,
        ).toHaveLength(BEATS);
        const at = words.map((w) => w.at);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        expect(at[0]).toBeGreaterThan(-1.5);
        expect(line.replaceAll('*', '').length).toBeLessThan(52);
        expect(badTexts(words.map((w) => w.text))).toEqual([]);
      }
  });
  test('on the beat is worth it, hammering is not', () => {
    const right = new Line(0.6);
    for (let i = 0; i < BEATS; i += 1)
      expect(right.press(i * 0.6 + 0.05)).toBe('on');
    expect(right.worth).toBe(1);
    const wild = new Line(0.6);
    for (let t = -0.5; t < 2.2; t += 0.13) wild.press(t);
    expect(answerTo(wild.worth)).toBe('paper');
    const silent = new Line(0.6);
    expect(silent.late(9)).toBe(BEATS);
    expect(silent.worth).toBe(0);
  });
  test('one can always get out of the way', () => {
    expect(meets({ x: 0, low: false }, 0, 0)).toBe(true);
    expect(meets({ x: 0, low: false }, 0, 1)).toBe(false);
    expect(meets({ x: 0, low: false }, 0.5, 0)).toBe(false);
    expect(meets({ x: 0, low: true }, 0, 1)).toBe(true);
    const mood = new Mood();
    for (let i = 0; i < 40; i += 1) mood.hear(0);
    expect(mood.now).toBeGreaterThan(0);
    expect(mood.stars).toBe(1);
  });
  test('the rows of the hall look at the speaker', () => {
    const { frame, seats } = stageOf(data);
    expect(seats.length).toBeGreaterThanOrEqual(data.poems.crowd);
    for (const seat of seats.slice(0, data.poems.crowd)) {
      const dx = frame.at[0] - seat.position[0],
        dz = frame.at[2] - seat.position[2];
      const ahead = -Math.sin(seat.yaw) * dx - Math.cos(seat.yaw) * dz;
      expect(ahead).toBeGreaterThan(1);
      expect(ahead).toBeLessThan(7);
    }
  });
});

describe('the water', () => {
  test('nothing blocks the whole way', () => {
    expect(stream.length).toBeGreaterThan(250);
    for (let m = 0; m < FINISH; m += 0.1) {
      const b = stream[Math.round(m / 0.1)]!;
      let widest = 0,
        free = 0;
      for (let side = -b.w; side <= b.w; side += 0.02) {
        const [x, z] = pointAt(m, side);
        const hit = [...STONES, LEAVES[0], LEAVES[1]].some(
          (s) => Math.hypot(s.x - x, s.z - z) < s.r,
        );
        free = hit ? 0 : free + 0.02;
        widest = Math.max(widest, free);
      }
      expect(widest, `at ${m.toFixed(1)} m`).toBeGreaterThan(0.36);
    }
  });
  test('a boat nobody blows gets there too, also past the drain', () => {
    const b = newBoat(0);
    let t = 0;
    for (; t < 400 && b.way < FINISH; t += 1 / 30)
      float(b, { x: 0, z: 0 }, 1 / 30);
    expect(b.way).toBeGreaterThanOrEqual(FINISH);
    expect(b.sinks).toBeLessThanOrEqual(2);
    expect(DRAIN.r).toBeGreaterThan(0);
  });
});

/** Runs a session; `player` acts in every frame. */
function run(
  mode: string,
  player: (session: SocietySession, dt: number) => void,
  limit = 500,
) {
  const { ctx, bodies } = testContext(`week ${mode}`);
  const session = new SocietySession(ctx, mode);
  const goals = new Set<string>(),
    texts = new Set<string>();
  for (let i = 0; i < 30; i += 1) session.whileCard(1 / 30);
  const first = (session as Session).hud().world!.state;
  let seconds = 0;
  while (!session.result() && seconds < limit) {
    player(session, 1 / 40);
    session.update(1 / 40);
    seconds += 1 / 40;
    const hud = session.hud();
    if (hud.goal) goals.add(hud.goal);
    texts.add(hud.score).add(hud.status);
    if (hud.world?.flash) texts.add(hud.world.flash.text);
  }
  const result = session.result();
  session.dispose();
  expect(bodies()).toBe(0);
  expect(ctx.scene.children).toHaveLength(0);
  expect(badTexts([...texts, ...goals])).toEqual([]);
  for (const g of goals) expect(g.length, g).toBeLessThan(72);
  return { result, seconds, goals, first };
}

/** Folds and throws; `off` is how far beside the mark (−1…1 of the picture). */
const flier = (off: number, hold: number) => {
  let wait = 0;
  return (session: SocietySession, dt: number) => {
    const club = session.club as Planes;
    if ((wait -= dt) > 0) return;
    const { mouse } = club;
    if (club.phase === 'fold') {
      const [gx, gy, tx, ty] = club
        .world()
        .state.split(' ')
        .slice(7)
        .map(Number);
      if (gx === undefined) return;
      mouse.pointer.set(gx, gy!);
      club.press(mouse.ray());
      mouse.pointer.set(tx! + off, ty!);
      club.drag(mouse.ray());
      club.release();
      wait = 0.4;
    } else if (club.phase === 'aim') {
      mouse.pointer.set(0, 0);
      const { value } = club.world().meters![0]!;
      if (value === 0) club.press(new Ray());
      else if (value >= hold) club.release();
    }
  };
};

describe('every game can be played to its end', () => {
  test('planes: a careful player wins', () => {
    const { result, seconds, goals } = run('planes', flier(0, 0.76));
    expect(result?.score.fold).toBeGreaterThan(80);
    expect(result?.score.metres).toBeGreaterThan(30);
    expect(result?.score.stars).toBeGreaterThan(1);
    expect(seconds).toBeGreaterThan(50);
    expect(goals.size).toBeGreaterThan(8);
  });
  test('planes: a careless one gets there as well', () => {
    const { result } = run('planes', flier(0.035, 0.3));
    expect(result).toBeDefined();
    expect(result!.score.fold).toBeLessThan(95);
  });

  test('poems: on the beat the whole hall stands', () => {
    const { result } = run('poems', (session) => {
      const club = session.club as Poems;
      const { line, t, beat } = club;
      if (line)
        for (let i = 0; i < BEATS; i += 1)
          if (line.said[i] === 'wait' && Math.abs(t - i * beat) < 0.03)
            club.speak();
      const { held } = club.mouse;
      held.delete('KeyS');
      if (club.balls.some((b) => b.t > 0.7)) held.add('KeyS');
    });
    expect(result?.score.stars).toBe(3);
    expect(result?.score.wahs).toBe(16);
  });
  test('poems: nobody has to say anything', () => {
    const { result } = run('poems', () => undefined);
    expect(result?.score.stars).toBe(1);
    expect(result?.score.wahs).toBe(0);
  });

  test('poems: a click in the Esc menu is no word of the poem', () => {
    const { ctx } = testContext('menu');
    const session = new SocietySession(ctx, 'poems');
    const club = session.club as Poems;
    session.whileCard(0.1);
    for (let i = 0; i < 400 && !club.line; i += 1) session.update(1 / 20);
    const heard = vi.spyOn(club.line!, 'press');
    session.whileCard(0.1);
    club.speak();
    session.whileCard(0.1);
    session.update(1 / 20);
    expect(heard).not.toHaveBeenCalled();
    club.speak();
    session.update(1 / 20);
    expect(heard).toHaveBeenCalledOnce();
    session.dispose();
  });

  test('puddles: blowing from behind wins time', () => {
    const { result } = run('puddles', (session) => {
      const club = session.club as Puddles;
      const you = club.boats[0]!;
      const [tx, tz] = pointAt(you.way + 0.7);
      const dx = tx - you.x,
        dz = tz - you.z;
      const d = Math.hypot(dx, dz) || 1;
      club.point(
        new Ray(
          new Vector3(
            ...club.frame.world(
              you.x - (dx / d) * 0.4,
              2,
              you.z - (dz / d) * 0.4,
            ),
          ),
          new Vector3(0, -1, 0),
        ),
      );
      club.blowing = !you.empty;
    });
    expect(result?.score.place).toBeGreaterThan(0);
    expect(result?.score.seconds).toBeLessThan(110);
  });
  test('puddles: without a breath the race still ends', () => {
    const { result } = run('puddles', () => undefined);
    expect(result?.score.place).toBe(4);
  });
  test('puddles: when every boat hangs somewhere the race is over in time', () => {
    const { result } = run('puddles', (session) => {
      const { boats } = session.club as Puddles;
      boats.forEach((b, i) => {
        [b.x, b.z] = pointAt(6 - i);
        b.vx = b.vz = 0;
      });
    });
    expect(result?.score.seconds).toBeGreaterThanOrEqual(240);
    expect(result?.score.seconds).toBeLessThan(242);
  });
});
