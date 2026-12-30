import { readFileSync } from 'node:fs';
import { Fog, Group, Scene } from 'three';
import type { Object3D } from 'three';
import { importNavMesh, init } from 'recast-navigation';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import campusJson from '../../../data/campus.json';
import type { Vec3 } from '../../minigames/types';
import { useConductStore } from '../../state/conduct-store';
import { walkMap } from '../../state/npc-store';
import { initRapier } from '../../systems/physics';
import type { Rapier } from '../../systems/physics';
import { loadedCampus } from '../../world/campus';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { placeToSeek, TURN } from './bomb-seeker';
import type { FriendSeeker } from './bomb-seeker';
import { LISTENS, SharedBomb } from './bombfblock';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// The whole mission between computers that are only simulated.

/** The fall is worked out in a worker of the browser; here it is simply there. */
vi.mock('../../minigames/bombfblock/wreck/show', () => ({
  Show: class {
    root = new Group();
    film = { hits: [] };
    failed = false;
    ready = true;
    share = 1;
    constructor(parent: Object3D) {
      parent.add(this.root);
    }
    begin() {}
    set() {}
    dispose() {}
  },
}));

vi.mock('../../minigames/bombfblock/ruins', () => ({
  openRuins: () => () => undefined,
  cupPlace: (): Vec3 => [5, 0, 5],
}));

const before = { query: walkMap.query, campus: loadedCampus.campus };
let R: Rapier;
beforeAll(async () => {
  R = await initRapier();
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, campus).query;
  loadedCampus.campus = campus;
});
afterAll(() => {
  walkMap.query = before.query;
  loadedCampus.campus = before.campus;
});

type F = Friend<SharedBomb>;
type Room = ReturnType<typeof friendsRoom<SharedBomb>>;
let last: Room | undefined;
afterEach(() => {
  last?.list.forEach((f) => f.game.dispose());
  last = undefined;
});

function room(n: number, loss = 0.1): Room {
  const r = friendsRoom<SharedBomb>(
    n,
    { id: 'bombfblock', mode: 'boom' },
    (ctx) => {
      const scene = new Scene();
      scene.fog = new Fog(0xffffff);
      scene.add(ctx.scene);
      let feet: Vec3 = [3, 0, -7],
        yaw = 0;
      Object.assign(ctx, {
        R,
        world: new R.World({ x: 0, y: -9.81, z: 0 }),
        luck: (name: string) => {
          let x = name.length / 100;
          return () => (x = (x * 7.13 + 0.17) % 1);
        },
        player: {
          ...ctx.player,
          feet: () => feet,
          yaw: () => yaw,
          teleport: (to: Vec3) => void (feet = [...to]),
          setYaw: (to: number) => void (yaw = to),
        },
      });
      return new SharedBomb(ctx);
    },
    { loss },
  );
  return (last = r);
}
const press = (f: F) => {
  f.ctx.input.up('KeyE');
  f.ctx.input.down('KeyE');
};
const stand = (f: F, [x, y, z]: readonly number[]) =>
  f.ctx.player.teleport([x!, y!, z!]);
const inside = (f: F) => f.game as unknown as Inside;
interface Inside {
  at: { corners: { at: Vec3; yaw: number }[]; line: Vec3 };
  hidden: { at: Vec3 }[];
  placed: unknown[];
  guards: {
    at: Vec3;
    mode: string;
    tired: number;
    sure: number;
    post?: unknown;
  }[];
  mine: { talk: number; caught: number };
  cup?: { at: Vec3 };
  table(): Vec3;
}
/** All four boxes, each friend one after the other. */
function find(r: Room) {
  for (let n = 0; n < 4; n += 1) {
    const f = r.list[n % r.list.length]!;
    r.run(1.5, () => {});
    stand(f, inside(f).hidden[0]!.at);
    press(f);
    r.run(0.4, () => {});
    f.ctx.input.up('KeyE');
  }
  r.run(4, () => {});
}

test('one mission for all: boxes, corners, button and cup of one count for every friend', () => {
  const progress = { missions: [], points: 0, bombs: 3 };
  useConductStore.setState({ won: undefined, progress });
  const r = room(2);
  const [a, b] = r.list as [F, F];
  const spots = r.list.map((f) => inside(f).hidden.map((h) => h.at));
  expect(spots[0]).toHaveLength(4);
  expect(spots[1]).toEqual(spots[0]);
  find(r);
  for (const f of r.list) {
    expect(f.game.step).toBe('plant');
    expect(f.game.have).toBe(4);
    expect(inside(f).guards).toHaveLength(3);
  }

  // Three corners by one of them, while no torch is near.
  const { corners } = inside(a).at;
  const mind = (f: F) => inside(f).guards.forEach((g) => (g.sure = 0));
  for (const i of [0, 1, 2]) {
    const f = r.list[i % 2]!;
    stand(f, corners[i]!.at);
    press(f);
    r.run(20, mind, () => Boolean(inside(f).placed[i]));
    f.ctx.input.up('KeyE');
    r.run(1.5, mind);
    for (const o of r.list) expect(Boolean(inside(o).placed[i])).toBe(true);
    stand(f, [0, 0, 0]);
  }
  expect(a.game.have).toBe(1);

  // At the last one a guard stands, and he does not go away.
  const lastOne = corners[3]!.at;
  const near = (f: F) => {
    const g = inside(f).guards[2]!;
    return Math.hypot(g.at[0] - lastOne[0], g.at[2] - lastOne[2]);
  };
  r.run(120, mind, () => near(a) < 4.5 && near(b) < 4.5);
  r.run(20, mind);
  expect(near(a)).toBeLessThan(4.5);
  expect(near(b)).toBeLessThan(4.5);
  // Nobody can put a box there under his eyes.
  stand(b, lastOne);
  press(b);
  r.run(4, () => {});
  b.ctx.input.up('KeyE');
  expect(inside(b).mine.caught).toBe(1);
  expect(inside(b).placed[3]).toBeFalsy();
  r.run(8, () => {});
  r.run(120, mind, () => near(a) < 4.5 && near(b) < 4.5);

  // One talks to him, the other one puts it behind his back.
  const g = inside(a).guards[2]!;
  stand(a, [
    g.at[0] + (g.at[0] - lastOne[0]),
    0,
    g.at[2] + (g.at[2] - lastOne[2]),
  ]);
  press(a);
  r.run(1.5, () => {});
  a.ctx.input.up('KeyE');
  expect(inside(a).mine.talk).toBe(2);
  expect(inside(b).guards[2]!.mode).toBe('t');
  stand(b, lastOne);
  press(b);
  // The two others are on their round and may come by: not in this test.
  const calm = (f: F) =>
    inside(f).guards.forEach((o, i) => i < 2 && (o.sure = 0));
  r.run(LISTENS - 3, calm, () => b.game.step !== 'plant');
  b.ctx.input.up('KeyE');
  r.run(3, () => {});
  for (const f of r.list) expect(f.game.step).toBe('dark');
  expect(inside(b).mine.caught).toBe(1);

  // The next day: nobody presses before all are at the line, one press is enough.
  r.run(
    60,
    (f) => f === a && f.game.step === 'out' && stand(f, inside(f).at.line),
    () => false,
  );
  expect(a.game.step).toBe('out');
  stand(b, inside(b).at.line);
  r.run(
    10,
    () => {},
    () => r.list.every((f) => f.game.step === 'button'),
  );
  stand(b, inside(b).table());
  r.run(1.5, () => {});
  press(b);
  r.run(4, () => {});
  b.ctx.input.up('KeyE');
  expect(a.game.step).toBe('count');
  r.run(
    90,
    () => {},
    () => Boolean(inside(a).cup && inside(b).cup),
  );
  r.run(3, () => {});
  stand(a, inside(a).cup!.at);
  press(a);
  r.run(30, () => {});
  for (const f of r.list) {
    expect(f.game.result()?.summary).toContain('did it together');
    expect(f.game.result()?.score).toEqual({ points: 50, caught: 1 });
  }
  // The bombs of the own bag are still there.
  expect(useConductStore.getState().progress.bombs).toBe(3);
}, 120_000);

test('the host leaves: another computer moves the guards, and alone nobody guards a corner', () => {
  const r = room(3, 0);
  find(r);
  const [, b, c] = r.list as [F, F, F];
  r.run(5, () => {});
  r.leave('p1');
  const was = inside(c).guards[0]!.at;
  r.run(8, () => {});
  const now = inside(c).guards[0]!.at;
  expect(Math.hypot(now[0] - was[0], now[2] - was[2])).toBeGreaterThan(3);
  const g = inside(b).guards[0]!.at;
  expect(Math.hypot(now[0] - g[0], now[2] - g[2])).toBeLessThan(2.5);
  expect(inside(b).guards[2]!.post).toBeDefined();
  r.leave('p3');
  r.run(2, () => {});
  expect(inside(b).guards[2]!.post).toBeUndefined();
}, 60_000);

test('words without sense change nothing', () => {
  const r = room(2, 0);
  const [, b] = r.list as [F, F];
  r.tell('p1', 'p2', 'hello');
  r.tell('p1', 'p2', { k: 'me', f: ['nowhere'] });
  r.tell('p9', 'p2', { k: 'guards', g: [] });
  expect(inside(b).hidden).toHaveLength(4);
  expect(b.game.have).toBe(0);
});

test('one clock for all: the host says what it shows, and it ends the evening for everybody', () => {
  const r = room(2, 0.1);
  const [a, b] = r.list as [F, F];
  const fuse = (f: F) =>
    (f.game as unknown as { fuse?: { left: number } }).fuse!;
  expect(fuse(b).left).toBeCloseTo(fuse(a).left, 0);
  // His computer was slow for a while.
  fuse(b).left -= 30;
  r.run(4, () => {});
  expect(Math.abs(fuse(b).left - fuse(a).left)).toBeLessThan(1);
  fuse(a).left = 1.5;
  r.run(5, () => {});
  for (const f of r.list) expect(f.game.step).toBe('lost');
  r.run(8, () => {});
  for (const f of r.list) {
    expect(f.game.result()?.summary).toBe('Time is up. F Block still stands.');
    expect(f.game.result()?.score.points).toBe(0);
  }
}, 60_000);

describe('the guard who looks for the boxes', () => {
  interface Looks {
    seeker?: FriendSeeker;
    boxes: Set<string>;
    chasing: number;
    mine: { caught: number };
  }
  const looks = (f: F) => f.game as unknown as Looks;
  /** One box is found; the guard comes at the gate. */
  function begun(n: number, loss = 0.1) {
    const r = room(n, loss);
    const [a] = r.list as [F];
    expect(looks(a).seeker).toBeUndefined();
    stand(a, inside(a).hidden[0]!.at);
    press(a);
    r.run(0.4, () => {});
    a.ctx.input.up('KeyE');
    r.list.forEach((f, i) => stand(f, [900 + i * 90, 0, 900]));
    r.run(5, () => {});
    return r;
  }
  /** Stands in his light until he runs. */
  const inLight = (f: F) => {
    const s = looks(f).seeker!;
    if (!s.hunts)
      stand(f, [
        s.at[0] - Math.sin(s.yaw) * 4,
        s.at[1],
        s.at[2] - Math.cos(s.yaw) * 4,
      ]);
  };

  test('comes with the first find, the same one on every screen', () => {
    const r = begun(3);
    const at = r.list.map((f) => looks(f).seeker!.at);
    for (const p of at)
      expect(Math.hypot(p[0] - at[0]![0], p[2] - at[0]![2])).toBeLessThan(2);
  });

  test('runs after the one in his light; the others are free, and one catch costs only his way', () => {
    const r = begun(3);
    const [a, b, c] = r.list as [F, F, F];
    r.run(
      20,
      (f) => f === b && inLight(f),
      () => r.list.every((f) => looks(f).seeker!.hunts),
    );
    for (const f of r.list) expect(looks(f).seeker!.who).toBe('p2');
    expect(r.list.map((f) => looks(f).seeker!.runs)).toEqual([
      false,
      true,
      false,
    ]);
    // Somebody else right beside him: he has no eyes for him now.
    stand(c, looks(c).seeker!.at);
    r.run(0.5, () => {});
    expect(looks(c).mine.caught).toBe(0);
    stand(c, [900, 0, 900]);
    // He stands still: the guard has him.
    r.run(
      15,
      () => {},
      () => looks(b).mine.caught > 0,
    );
    expect(looks(b).mine.caught).toBe(1);
    r.run(1.5, () => {});
    for (const f of r.list) expect(looks(f).seeker!.hunts).toBe(false);
    r.run(4, () => {});
    expect(looks(b).chasing).toBe(0);
    expect(looks(b).mine.caught).toBe(1);
    expect(r.list.every((f) => f.game.step === 'find')).toBe(true);
    expect(looks(a).mine.caught + looks(c).mine.caught).toBe(0);
  }, 60_000);

  test('whoever is after somebody gives up when that one has left, also with a new host', () => {
    const r = begun(3, 0);
    const [a, b, c] = r.list as [F, F, F];
    r.run(
      20,
      (f) => f === a && inLight(f),
      () => looks(c).seeker!.who === 'p1',
    );
    expect(looks(b).seeker!.who).toBe('p1');
    r.leave('p1');
    r.run(3, () => {});
    expect(looks(b).seeker!.hunts).toBe(false);
    expect(looks(c).seeker!.hunts).toBe(false);
    const was = looks(c).seeker!.at;
    r.run(25, () => {});
    const now = looks(c).seeker!.at;
    expect(Math.hypot(now[0] - was[0], now[2] - was[2])).toBeGreaterThan(1);
  }, 60_000);

  test('looks near one friend after the other', () => {
    const boxes: Vec3[] = [
      [0, 0, 0],
      [100, 0, 0],
    ];
    const friends = [{ at: [90, 0, 0] }, { at: [5, 0, 0] }];
    expect(placeToSeek(boxes, friends, 1)).toEqual([100, 0, 0]);
    expect(placeToSeek(boxes, friends, TURN + 1)).toEqual([0, 0, 0]);
    expect(placeToSeek(boxes, [], 3)).toEqual([0, 0, 0]);
  });
});
