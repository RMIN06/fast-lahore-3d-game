import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { FogExp2, Scene } from 'three';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../../../data/campus.json';
import { air } from '../../../realism/atmosphere';
import { gameClock } from '../../../state/clock-store';
import { walkMap } from '../../../state/npc-store';
import { pretend, skyMinutes } from '../../../state/pretend';
import { rng } from '../../../systems/npc';
import { skyAt } from '../../../systems/sky';
import { sunAt } from '../../../systems/time';
import { loadedCampus } from '../../../world/campus';
import { loadCampus } from '../../../world/campus-loader';
import { createNpcSim } from '../../../world/npc-world';
import { bareContext } from '../../board/testing';
import type { Vec3 } from '../../types';
import { ground, pointAlong, walk, wayLength } from '../routes';
import { bestView, eveningMinute, SUN_DOWN } from './evening';
import { start } from './game';

// The evening, and a robot that only follows the light at the edge.

describe('the evening', () => {
  test('the sun stands four degrees under the horizon in every season', () => {
    for (const day of [15, 105, 196, 288]) {
      const m = eveningMinute(4, day);
      expect(m).toBeGreaterThan(16 * 60);
      expect(Math.abs(sunAt(m, day).elevationDeg + 4)).toBeLessThan(0.3);
    }
  });
  test('all lamps are on in every round', () => {
    for (const down of SUN_DOWN)
      expect(skyAt(eveningMinute(down)).lamps).toBeGreaterThanOrEqual(0.95);
  });
  test('the first picture looks to where the lamps are', () => {
    const lamps = [0, 1, 2].map((i) => [10 + i * 9, 3.3, 0] as const);
    // East is a quarter turn to the right.
    expect(Math.abs(bestView(lamps, [0, 0, 0]) - Math.PI * 1.5)).toBeLessThan(
      0.5,
    );
  });
});

describe('the game', () => {
  const before = { query: walkMap.query, campus: loadedCampus.campus };
  beforeAll(async () => {
    await init();
    const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
    const { navMesh } = importNavMesh(
      new Uint8Array(
        readFileSync(
          new URL('../../../../public/navmesh/campus.bin', import.meta.url),
        ),
      ),
    );
    walkMap.query = createNpcSim(navMesh, campus).query;
    loadedCampus.campus = campus;
  }, 60_000);
  afterAll(() => {
    walkMap.query = before.query;
    loadedCampus.campus = before.campus;
  });
  function play(seed: number) {
    const ctx = bareContext(seed),
      scene = new Scene();
    scene.fog = new FogExp2(0xffffff, 0.004);
    scene.add(ctx.scene);
    const me = { feet: [3, 0, -7] as Vec3, yaw: 0.4 };
    Object.assign(ctx, {
      random: rng(seed),
      player: {
        ...ctx.player,
        feet: () => me.feet,
        yaw: () => me.yaw,
        teleport: (to: Vec3) => void (me.feet = [...to]),
        setYaw: (to: number) => void (me.yaw = to),
      },
    });
    const press = () => {
      ctx.input.down('KeyE');
      ctx.input.up('KeyE');
    };
    return { ctx, scene, me, press, game: start(ctx) };
  }
  const DT = 1 / 15;

  test('whoever walks to the light at the edge finds Zain within 70 s, always', () => {
    const slow: string[] = [],
      places = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const { game, me, press } = play(seed);
      game.update(DT);
      press();
      game.update(DT);
      expect(game['film']).toBeUndefined();
      places.add(game['callers'][0]!.who.at.map(Math.round).join());
      let way: Vec3[] | undefined,
        gone = 0,
        shown = false,
        last = me.feet,
        aside = 0;
      while (game['found'] < 1 && game['used'] < 119) {
        game.update(DT);
        const { arc } = game as unknown as {
          arc: { on: boolean; angle: number };
        };
        // A light that stays leads round a hedge: a few steps, and look again.
        const led = game['guide'] && gone > 1;
        if (arc.on && (!shown || led)) {
          // On by thirty metres to that side, around what stands there.
          // Whoever stands before a hedge goes round it, one side and then the other.
          const still =
            Math.hypot(last[0] - me.feet[0], last[2] - me.feet[2]) < 3;
          aside = still && way && !led ? (aside > 0 ? -1.1 : 1.1) : 0;
          last = me.feet;
          const a = me.yaw - arc.angle + aside;
          shown = false;
          for (let far = led ? 4 : 14; far > 1 && (!shown || !way); far -= 3) {
            const to = ground(
              walkMap.query!,
              [
                me.feet[0] - Math.sin(a) * far,
                0,
                me.feet[2] - Math.cos(a) * far,
              ],
              3,
            );
            way = to && walk(walkMap.query!, me.feet, to);
            shown = true;
          }
          gone = 0;
        }
        // So close one sees his torch.
        const his = game['callers'][0]!.who.at;
        if (Math.hypot(his[0] - me.feet[0], his[2] - me.feet[2]) < 12) {
          way = walk(walkMap.query!, me.feet, his);
          gone = 0;
        }
        if (!arc.on) shown = false;
        if (game['nearest']()) press();
        if (!way) continue;
        gone += 2.6 * DT;
        me.feet = pointAlong(way, Math.min(gone, wayLength(way))).at;
      }
      if (game['found'] < 1 || game['used'] > 70)
        slow.push(
          `${seed}: ${game['used'].toFixed(0)} s, ${game['callers'][0]!.who.at.map(Math.round).join()} from ${me.feet.map(Math.round).join()}`,
        );
      game.dispose();
    }
    expect(slow).toEqual([]);
    // And he does not always wait at the same place.
    expect(places.size).toBeGreaterThan(5);
  }, 120_000);

  test('leaving brings hour, lamps, torch and fog back', () => {
    const real = skyMinutes(),
      { game, me, scene } = play(4);
    game.update(DT);
    expect(pretend.minutes).toBeGreaterThan(16 * 60);
    // The film of the beginning: three parts of the lamps are still dark.
    expect(pretend.power.filter((p) => !p.on).length).toBeGreaterThan(2);
    expect(game.ownsCamera).toBe(true);
    game.dispose();
    expect(skyMinutes()).toBe(real);
    expect(real).toBe(gameClock.minutes);
    expect(pretend).toEqual({
      hold: false,
      empty: false,
      power: [],
      minutes: undefined,
      weather: undefined,
    });
    expect(air.uTorch.value.w).toBe(0);
    expect((scene.fog as FogExp2).density).toBe(0.004);
    expect(me.feet).toEqual([3, 0, -7]);
  });

  test('nobody is found: Zain comes, and the next round begins', () => {
    const { game, press } = play(6);
    game.update(DT);
    press();
    game.update(DT);
    game['used'] = 119.9;
    for (let t = 0; t < 3.8; t += DT) game.update(DT);
    expect(game['round']).toBe(0);
    const friend = game['callers'][0]!.who.at;
    expect(
      Math.hypot(friend[0] - game['from'][0], friend[2] - game['from'][2]),
    ).toBeLessThan(2.5);
    for (let t = 0; t < 0.6; t += DT) game.update(DT);
    expect(game['round']).toBe(1);
    game.dispose();
  });
});
