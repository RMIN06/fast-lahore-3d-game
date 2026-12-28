import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { decide } from '../../minigames/carrom/player';
import { from, to } from '../../minigames/chess/rules';
import { placeOf } from '../../minigames/places';
import type { Session } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { rng } from '../../systems/npc';
import { loadedCampus } from '../../world/campus';
import { createNpcSim } from '../../world/npc-world';
import type { SharedContext } from '../contract';
import { hiddenFriends } from '../scene/hidden';
import { startNight } from './afterdark';
import { startBomb } from './bombfblock';
import { startCarrom } from './carrom';
import { startChess } from './chess';
import { startFog } from './fogfriend';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';
import { SharedKites } from './kites';
import { chosen, setups } from './setup/others';
import { SharedStreet, standing } from './street';
import { fair } from './turns';

// Somebody in no team looks on: the picture goes on, he has no keys, says
// nothing and decides nothing. And the options of the leader count for all.

const NAMES = ['Markhors', 'Falcons'] as const;

beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, loadedCampus.campus).query;
});

let open: { list: { game: Session }[] } | undefined;
afterEach(() => {
  open?.list.forEach((f) => f.game.dispose());
  open = undefined;
  hiddenFriends.clear();
});

function room<S extends Session>(
  id: string,
  start: (ctx: SharedContext) => S,
  more: { choices?: Record<string, number>; n?: number } = {},
) {
  const r = friendsRoom(
    more.n ?? 2,
    { id, mode: '', seed: 42, eyes: true, names: NAMES, ...more },
    start,
    { loss: 0.1 },
  );
  open = r;
  const eyes = r.list.at(-1)!;
  expect(eyes.id).toBe('eyes');
  /** Everybody plays; the hands of the one who looks on press the same keys. */
  return { ...r, eyes, first: r.list[0]! };
}
/** The end on his screen is that of the players, from no side. */
function sameEnd({
  eyes,
  first,
}: {
  eyes: Friend<Session>;
  first: Friend<Session>;
}) {
  const end = eyes.game.result(),
    said = first.game.result();
  expect(end?.score).toEqual(said?.score);
  expect(end?.details).toHaveLength(said!.details!.length);
  for (const line of end!.details!) expect(line).toMatch(/Markhors|Falcons/);
  expect(end!.summary).not.toMatch(/You/);
}

describe('at one table', () => {
  test('chess', () => {
    const random = rng(5);
    const r = room('chess', startChess);
    r.run(
      4000,
      ({ game }) => {
        if (game.phase === 'promote') return game.choose(0);
        if (!game.myTurn || random() < 0.6) return;
        const { legal, position } = game.game;
        const takes = legal.filter((m) => position.board[to(m)]);
        const list = takes.length ? takes : legal;
        const m = list[Math.floor(random() * list.length)]!;
        game.press(from(m));
        game.press(to(m), true);
      },
      () => {
        const { game } = r.eyes;
        expect(game.myTurn).toBe(false);
        if (game.turns.n !== 5) return false;
        const hud = game.hud();
        expect(hud.keys).toEqual([]);
        expect(hud.help).toMatch(/look on/);
        expect(hud.status).not.toMatch(/You play/);
        expect(hud.board!.actions.map((a) => a.id)).toEqual(['view']);
        expect(game.turnSign()?.pick).toBeUndefined();
        for (const id of ['resign', 'draw']) game.act(id);
        return false;
      },
    );
    sameEnd(r);
  });

  test('carrom', () => {
    const random = rng(6);
    const r = room('carrom', startCarrom);
    r.run(4000, ({ game, id }) => {
      if (game.phase !== 'aim' || random() < 0.8) return;
      expect(id).not.toBe('eyes');
      game.play(decide(game.board, game.discs, 'medium', random));
    });
    expect(r.eyes.game.hud().keys).toEqual([]);
    expect(r.eyes.game.turns.state).toEqual(r.first.game.turns.state);
    sameEnd(r);
  });
});

describe('outside', () => {
  test('kites: two friends, and the end in the chosen time', () => {
    const r = room('kites', (ctx) => new SharedKites(ctx), {
      choices: { time: 0, light: 1, level: 2 },
    });
    r.run(20, () => undefined);
    const { game } = r.eyes;
    expect(game.hud().status).toMatch(/^1:4\d · You look on beside p1/);
    expect(game.hud().score).toBe('Markhors 0 – 0 Falcons');
    expect(game.hud().keys).toEqual([]);
    for (const [i, f] of game.flyers.entries())
      expect(
        f.paper.at.distanceTo(r.first.game.flyers[i]!.paper.at),
      ).toBeLessThan(8);
    r.run(130, () => undefined);
    expect(r.now()).toBeLessThan(135);
    sameEnd(r);
  });

  test('street cricket: names, balls and nobody who bats for him', () => {
    const venue = placeOf('lane');
    const r = room(
      'streetcricket',
      (ctx) => {
        Object.assign(ctx, { venue });
        return new SharedStreet(ctx);
      },
      { choices: { balls: 0, level: 0 } },
    );
    const { game } = r.eyes;
    r.run(
      900,
      () => undefined,
      () => {
        expect(game['choosing']).toBe(false);
        expect(game.turns.isChief && game.turns.time > 1).toBe(false);
        return false;
      },
    );
    const { log } = r.first.game.turns;
    expect(game.turns.log).toBe(log);
    expect(standing(log, 1, 6).now).toBe(2);
    expect(standing(log, 1, 6).innings[0].balls).toBeLessThanOrEqual(6);
    expect(game.hud().score).toMatch(/^Markhors \d+ – \d+ Falcons$/);
    expect(game.hud().help).toMatch(/look on/);
    sameEnd(r);
  }, 120_000);

  test('three stories say in one line that they cannot be watched', () => {
    for (const start of [startFog, startNight, startBomb]) {
      const s = start({ watching: true } as SharedContext);
      s.update(1);
      expect(s.hud().status).toMatch(/cannot be watched/);
      expect(s.freeMovement).toBe(true);
      expect(s.result()).toBeUndefined();
      s.dispose();
    }
  });
});

describe('the options of the leader', () => {
  test('every row can be shown, and without a choice all is as before', () => {
    for (const [id, rows] of Object.entries(setups))
      for (const r of rows) {
        expect(r.id, id).toMatch(/^[a-z]+$/);
        expect(r.options[r.first]).toBeDefined();
        expect(new Set(r.options).size).toBe(r.options.length);
      }
    expect(chosen({}, 'chess', 'move')).toBe(45);
    expect(chosen({}, 'carrom', 'stroke')).toBe(30);
    expect(chosen({}, 'kites', 'time')).toBe(180);
    expect(chosen({}, 'streetcricket', 'balls')).toBe(8);
    expect(chosen({}, 'parkingpuzzle', 'time')).toBe(300);
    expect(chosen({ choice: () => 99 }, 'chess', 'move')).toBe(45);
    expect(fair(3, chosen({ choice: () => 2 }, 'streetcricket', 'balls'))).toBe(
      12,
    );
  });
  test('chess: who has white, and how long a move may take', () => {
    for (const white of [1, 2]) {
      const r = room('chess', startChess, { choices: { white, move: 0 } });
      for (const f of r.list) expect(f.game.white).toBe(white - 1);
      r.run(28, () => undefined);
      expect(r.first.game.turns.n).toBe(0);
      r.run(10, () => undefined);
      expect(r.first.game.turns.n).toBe(1);
      r.list.forEach((f) => f.game.dispose());
      open = undefined;
    }
  });
});
