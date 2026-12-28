import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import outdoor from '../../../data/details/outdoor.json';
import { inside } from '../../minigames/basketball/hoop';
import { campus, layouts } from '../../minigames/classroom/testing';
import { venueOf } from '../../minigames/venue';
import { SharedShooting, startBasketball } from './basketball';
import type { SharedDuel } from './basketball-duel';
import { duelPlayer } from './basketball-testing';
import { friendsRoom } from './friends-room';

// Every camera of basketball with friends, for whoever plays, waits and
// watches: no tree, no fence and nobody before it, and the game in the picture.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
type Game = SharedDuel | SharedShooting;
let list: { game: Game }[] = [];

beforeAll(() => {
  vi.stubGlobal('window', {});
});
afterEach(() => {
  for (const f of list) f.game.dispose();
});

for (const mode of ['duel', 'freethrows', 'shootout'] as const)
  test(`${mode}: every camera sees the game, and nothing stands before it`, () => {
    const looks = new Map<string, number>();
    const r = friendsRoom<Game>(
      4,
      { id: 'basketball', mode, eyes: true },
      (ctx) => {
        const { you } = ctx;
        Object.assign(ctx, {
          venue,
          player: {
            ...ctx.player,
            yaw: () => looks.get(you) ?? 0,
            setYaw: (yaw: number) => looks.set(you, yaw),
          },
        });
        return startBasketball(ctx) as Game;
      },
    );
    ({ list } = r);
    const hands = duelPlayer(r.now);
    const all = new Map<
      string,
      {
        n: number;
        seen: number;
        tree: number;
        fence: number;
        man: number;
        ring: number;
        low: number;
        high: number;
      }
    >();
    const p = new Vector3(),
      q = new Vector3();
    const inView = (c: PerspectiveCamera, x: number, y: number, z: number) => {
      p.set(x, y, z).project(c);
      return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
    };
    const look = () => {
      for (const f of r.list) {
        const g = f.game;
        const shooting = g instanceof SharedShooting;
        const phase = g['phase'];
        if (phase !== (shooting ? 'play' : 'live')) continue;
        const { stage } = g;
        const { hoop } = shooting ? { hoop: g['hoop'] } : g;
        const camera = f.ctx.camera as PerspectiveCamera;
        camera.updateMatrixWorld();
        const eye = camera.position;
        const plays = shooting ? g['mine'] : g.active;
        const { at } = shooting ? g['you'] : g.you;
        const men = shooting
          ? g['men'].flat().map((m) => m.who.at)
          : g['lines'].flat().map((m) => m.at);
        const key = f.id === 'eyes' ? 'watches' : plays ? 'plays' : 'waits';
        let s = all.get(key);
        if (!s)
          all.set(
            key,
            (s = {
              n: 0,
              seen: 0,
              tree: 99,
              fence: 0,
              man: 99,
              ring: 99,
              low: 99,
              high: 0,
            }),
          );
        s.n += 1;
        const y = stage.court.y;
        const [rx, ry, rz] = hoop.rim;
        const f0 = shooting ? undefined : g.f;
        if (
          (plays && !shooting) ||
          (inView(camera, rx, ry, rz) &&
            inView(camera, at.x, y + 1.2, at.z) &&
            (!f0 || inView(camera, f0.x, f0.y, f0.z)))
        )
          s.seen += 1;
        for (const [x, z] of outdoor.trunks)
          s.tree = Math.min(s.tree, Math.hypot(eye.x - x!, eye.z - z!));
        q.copy(eye);
        inside(stage.court, q, 0.25);
        s.fence = Math.max(s.fence, q.distanceTo(eye));
        for (const m of men)
          s.man = Math.min(s.man, Math.hypot(eye.x - m.x, eye.z - m.z));
        s.ring = Math.min(s.ring, Math.hypot(eye.x - rx, eye.z - rz));
        s.low = Math.min(s.low, eye.y - y);
        s.high = Math.max(s.high, eye.y - y);
      }
    };
    r.run(
      mode === 'duel' ? 120 : 260,
      (f) => {
        if (mode === 'duel') hands(f as never);
        else
          f.ctx.input.frame(r.now() * 1000, 1 / 15, {
            yaw: looks.get(f.id) ?? 0,
            pitch: 0,
          });
      },
      () => {
        look();
        return false;
      },
    );
    if (process.env.TELL) console.log(mode, Object.fromEntries(all));
    expect([...all.keys()].sort()).toEqual(['plays', 'waits', 'watches']);
    for (const [who, s] of all) {
      expect(s.seen / s.n, `${who}: the game in the picture`).toBeGreaterThan(
        0.95,
      );
      // The widest crown of a mango tree is not 6 m.
      expect(s.tree, `${who}: metres to a tree`).toBeGreaterThan(8);
      expect(s.fence, `${who}: behind the fence`).toBeLessThan(0.01);
      expect(s.ring, `${who}: metres to the ring`).toBeGreaterThan(2);
      // Over the heads, or not close to anybody.
      expect(s.low > 2 || s.man > 1, `${who}: somebody before it`).toBe(true);
    }
  }, 120_000);
