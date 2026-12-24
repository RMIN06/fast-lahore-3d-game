import { beforeAll, describe, expect, test } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import campusJson from '../../data/campus.json';
import minigamesJson from '../../data/minigames.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier } from '../systems/physics';
import { InputState } from '../systems/input-map';
import { PlayerController } from '../systems/player-controller';
import { campusFixtures } from '../systems/fixtures';
import { hash, rng } from '../systems/npc';
import { validateMinigames } from './data';
import { MINIGAMES } from './registry';
import { MiniGameRunner } from './runner';
import { venueOf } from './venue';
import type { Vec3 } from './types';
import {
  goal,
  newMatch,
  penaltyOutcome,
  shootoutWinner,
  tick,
} from './futsal/rules';
import type { Shootout } from './futsal/rules';
import {
  BADMINTON,
  TABLE_TENNIS,
  newRally,
  point,
  stroke,
  winnerOf,
} from './rally';
import { futsalCourt, within } from './sports/courts';
import { battingOutcome, inningsOver, newInnings, play } from './cricket/rules';
import {
  launchVelocity,
  newShooting,
  recordShot,
  throughHoop,
  tickShooting,
} from './basketball/rules';
import {
  answer,
  newHunt,
  newRounds,
  search,
  tickHunt,
  tickRounds,
} from './rounds';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const data = validateMinigames(campus, layouts, minigamesJson);

describe('data/minigames.json', () => {
  test('validates: venues resolve, banks are well formed', () => {
    expect(data.issues).toEqual([]);
    expect(Object.keys(MINIGAMES).sort()).toEqual(
      data.data!.games.map((g) => g.id).sort(),
    );
  });
  test('reports a venue that does not exist', () => {
    const broken = structuredClone(minigamesJson);
    broken.games[0]!.venue = { area: 'moon' } as never;
    expect(
      validateMinigames(campus, layouts, broken).issues[0]?.message,
    ).toMatch(/Unknown area "moon"/);
  });
});

describe('futsal rules', () => {
  test('halves, goals, kick-offs, full time', () => {
    const m = newMatch(10);
    expect(goal(m, 0)).toBe(true);
    expect(m.score).toEqual([1, 0]);
    expect(m.kickoff).toBe(1);
    expect(goal(m, 1)).toBe(false); // paused after a goal
    expect(tick(m, 3)).toBe('kickoff');
    expect(tick(m, 10)).toBe('halftime');
    expect(m.half).toBe(2);
    tick(m, 5);
    expect(tick(m, 10)).toBe('over');
    expect(m.phase).toBe('over');
  });
  test('shootout: best of five, early finish, sudden death', () => {
    const s: Shootout = { kicks: [] };
    const kick = (team: 0 | 1, scored: boolean) =>
      s.kicks.push({ team, scored });
    // 3–0 after three each: they can't catch up with two left.
    for (let i = 0; i < 3; i += 1) {
      kick(0, true);
      kick(1, false);
    }
    expect(shootoutWinner(s)).toBe(0);
    const t: Shootout = { kicks: [] };
    for (let i = 0; i < 5; i += 1) {
      t.kicks.push({ team: 0, scored: true }, { team: 1, scored: true });
    }
    expect(shootoutWinner(t)).toBeUndefined();
    t.kicks.push({ team: 0, scored: false }, { team: 1, scored: true });
    expect(shootoutWinner(t)).toBe(1);
  });
  test('penalties: keeper reach, wide shots', () => {
    expect(penaltyOutcome(0.9, -0.5)).toBe('goal');
    expect(penaltyOutcome(0.3, 0.5)).toBe('saved');
    expect(penaltyOutcome(1.2, 0)).toBe('wide');
  });
});

describe('rally rules (badminton, table tennis)', () => {
  test('badminton: 21 win by two, cap at 30, winner serves', () => {
    const r = newRally();
    for (let i = 0; i < 20; i += 1) point(r, BADMINTON, 0);
    for (let i = 0; i < 20; i += 1) point(r, BADMINTON, 1);
    expect(r.server).toBe(1);
    point(r, BADMINTON, 0);
    expect(r.over).toBe(false); // 21–20
    point(r, BADMINTON, 0);
    expect(winnerOf(r, BADMINTON)).toBe(0);
    const capped = {
      score: [29, 29] as [number, number],
      server: 0 as const,
      over: false,
    };
    point(capped, BADMINTON, 1);
    expect(winnerOf(capped, BADMINTON)).toBe(1); // 30–29
  });
  test('table tennis: 11, serve every two points, alternate at deuce', () => {
    const r = newRally();
    point(r, TABLE_TENNIS, 0);
    expect(r.server).toBe(0);
    point(r, TABLE_TENNIS, 1);
    expect(r.server).toBe(1);
    r.score = [10, 9];
    point(r, TABLE_TENNIS, 1); // 10–10
    const s = r.server;
    point(r, TABLE_TENNIS, 0); // 11–10
    expect(r.server).not.toBe(s);
    expect(r.over).toBe(false);
    point(r, TABLE_TENNIS, 0);
    expect(winnerOf(r, TABLE_TENNIS)).toBe(0);
  });
  test('strokes: timing window, net and long, pressure', () => {
    expect(stroke(undefined, 0, 0.3).fault).toBe('miss');
    expect(stroke(0.27, 0, 0.3).fault).toBe('net');
    expect(stroke(-0.27, 0, 0.3).fault).toBe('out');
    expect(stroke(0, 0.8, 0.3)).toMatchObject({ inPlay: true });
    expect(stroke(0, 0.8, 0.3).pressure).toBeGreaterThan(
      stroke(0, 0, 0.3).pressure,
    );
  });
});

describe('cricket rules', () => {
  test('timing decides the shot; two overs or three wickets', () => {
    const r = rng(1);
    expect([4, 6]).toContain(battingOutcome(0.01, r).runs);
    expect(battingOutcome(0.5, () => 0.1).out).toBe('bowled');
    const i = newInnings();
    for (let b = 0; b < 12; b += 1) play(i, { runs: 1, label: 'Single' });
    expect(inningsOver(i)).toBe(true);
    expect(i.runs).toBe(12);
    const j = newInnings();
    for (let b = 0; b < 3; b += 1)
      play(j, { runs: 0, out: 'bowled', label: 'Bowled' });
    expect(inningsOver(j)).toBe(true);
  });
});

describe('basketball rules', () => {
  test('through the hoop only downward and inside the rim', () => {
    const rim: Vec3 = [0, 3.05, 0];
    expect(throughHoop([0, 3.2, 0], [0.02, 2.9, 0], rim)).toBe(true);
    expect(throughHoop([0, 2.9, 0], [0, 3.2, 0], rim)).toBe(false);
    expect(throughHoop([0.4, 3.2, 0], [0.4, 2.9, 0], rim)).toBe(false);
    const v = launchVelocity(1, 0, 0);
    expect(v[1]).toBeGreaterThan(0);
    expect(v[2]).toBeLessThan(0); // yaw 0 shoots toward -Z
  });
  test('free throws end after ten; shootout after 60 s', () => {
    const f = newShooting('freethrows');
    for (let i = 0; i < 10; i += 1) recordShot(f, i % 2 === 0, 4.2);
    expect(f).toMatchObject({ over: true, made: 5, points: 5 });
    const s = newShooting('shootout');
    recordShot(s, true, 7);
    expect(s.points).toBe(3);
    tickShooting(s, 61);
    expect(s.over).toBe(true);
  });
});

describe('quiz, lab puzzle and book hunt rounds', () => {
  test('answers, time-outs and scores', () => {
    const r = newRounds(data.data!.quiz.slice(0, 3), 10);
    answer(r, r.questions[0]!.answer);
    answer(r, (r.questions[1]!.answer + 1) % r.questions[1]!.options.length);
    tickRounds(r, 11);
    expect(r).toMatchObject({ over: true, correct: 1 });
  });
  test('book hunt: right shelf advances, wrong shelf costs time', () => {
    const h = newHunt(['A1', 'B2', 'C3', 'D4'], 2, 60, rng(3));
    expect(search(h, 'Z9')).toBe('wrong');
    expect(h.clock).toBe(55);
    expect(search(h, h.targets[0]!.shelf)).toBe('found');
    search(h, h.targets[1]!.shelf);
    expect(h.over).toBe(true);
    const slow = newHunt(['A1'], 1, 10, rng(4));
    tickHunt(slow, 11);
    expect(slow).toMatchObject({ over: true, found: 0 });
  });
});

describe('every mini-game runs headless, ends, and leaves nothing behind', () => {
  let R: Rapier;
  beforeAll(async () => {
    R = await initRapier();
  });

  const shelves = campusFixtures(campus, layouts)
    .filter((f) => f.kind === 'shelf' && f.code)
    .map((f) => f.code!);

  const venueFor = (id: string) => {
    const g = data.data!.games.find((x) => x.id === id)!;
    if (g.venue.area) return venueOf(campus, layouts, { area: g.venue.area })!;
    if (g.venue.space)
      return venueOf(campus, layouts, { space: g.venue.space })!;
    const room = layouts
      .flatMap((l) => l.floors.flatMap((f) => f.rooms))
      .find(
        (r) =>
          r.kind === g.venue.spaceKind &&
          (!g.venue.namePattern ||
            new RegExp(g.venue.namePattern).test(r.code ?? r.name)),
      )!;
    return venueOf(campus, layouts, { space: room.spaceId })!;
  };

  const runs: [string, string, number][] = [
    ['futsal', 'quick', 420], // a draw goes on to golden goal and penalties
    ['futsal', 'penalties', 120],
    ['cricket', 'batting', 180],
    ['basketball', 'freethrows', 120],
    ['basketball', 'shootout', 90],
    ['badminton', 'quick', 240],
    ['tabletennis', 'quick', 240],
    ['quiz', 'five', 30],
    ['labdebug', 'four', 30],
    ['bookhunt', 'timed', 30],
  ];

  for (const [id, mode, seconds] of runs)
    test(`${id} (${mode})`, { timeout: 120_000 }, () => {
      const world = createPhysicsWorld(R, [], {
        groundCenter: [0, 0],
        groundHalfSize: 1000,
      });
      const venue = venueFor(id);
      const player = new PlayerController(R, world, [
        venue.center[0],
        venue.y,
        venue.center[1],
      ]);
      let yaw = 0;
      const input = new InputState();
      input.setContext('minigame');
      const scene = new Group();
      const runner = new MiniGameRunner(() => world, scene);
      const before = {
        bodies: world.bodies.len(),
        colliders: world.colliders.len(),
      };
      const random = rng(hash(`${id}:${mode}`));
      const def = MINIGAMES[id as keyof typeof MINIGAMES];
      let focusCode: string | undefined;
      const session = runner.start(def, mode, {
        R,
        world,
        camera: new PerspectiveCamera(),
        input,
        player: {
          feet: () => player.feet(),
          teleport: (p) => player.teleport(p),
          yaw: () => yaw,
          pitch: () => 0.35,
          setYaw: (y) => (yaw = y),
          action: () => {},
          collider: player.collider,
        },
        venue,
        random,
        data: data.data,
        focus: () =>
          focusCode
            ? { kind: 'shelf', code: focusCode, label: focusCode }
            : undefined,
        shelves,
      });
      // Sports bring things into the scene; these three only ask.
      expect(scene.children.length > 0, `${id} brings things`).toBe(
        !['quiz', 'labdebug', 'bookhunt'].includes(id),
      );
      const dt = 1 / 20;
      const statuses = new Set<string>();
      let t = 0;
      for (; t < seconds && !session.result(); t += dt) {
        // Scripted play: press and release the primary button in a rhythm,
        // answer questions correctly, search the right shelf.
        const beat = Math.floor(t / 0.6) % 2 === 0;
        if (beat) input.down('Mouse0');
        else input.up('Mouse0');
        const hud = session.hud();
        if (hud.question) {
          const bank = [...data.data!.quiz, ...data.data!.labdebug];
          const q = bank.find((x) => hud.question!.text.endsWith(x.text))!;
          input.down(`Digit${q.answer + 1}`);
          input.up(`Digit${q.answer + 1}`);
        }
        const call = /shelf (\w+)\)/.exec(hud.status)?.[1];
        if (call) {
          focusCode = call;
          input.down('KeyE');
          input.up('KeyE');
        }
        player.step(dt, {
          forward: 0,
          right: 0,
          sprint: false,
          jump: false,
          yaw,
        });
        input.frame((t + dt) * 1000, dt, { yaw, pitch: 0.35 });
        session.update(dt);
        statuses.add(hud.score);
      }
      const result = session.result();
      expect(
        result,
        `${id} ${mode} finished within ${seconds} s`,
      ).toBeDefined();
      expect(statuses.size).toBeGreaterThan(0);
      const leaks = runner.stop()!;
      expect(leaks).toMatchObject({ bodies: 0, colliders: 0, objects: 0 });
      expect(world.bodies.len()).toBe(before.bodies);
      expect(world.colliders.len()).toBe(before.colliders);
      expect(scene.children).toHaveLength(0);
      world.free();
    });

  test(
    'futsal: you stay on the court although the fence has gates',
    { timeout: 30_000 },
    () => {
      const world = createPhysicsWorld(R, [], {
        groundCenter: [0, 0],
        groundHalfSize: 1000,
      });
      const venue = venueFor('futsal');
      const court = futsalCourt(venue);
      const player = new PlayerController(R, world, [
        venue.center[0],
        venue.y,
        venue.center[1],
      ]);
      let yaw = 0;
      const runner = new MiniGameRunner(() => world, new Group());
      const before = world.colliders.len();
      const session = runner.start(MINIGAMES.futsal, '3v3', {
        R,
        world,
        camera: new PerspectiveCamera(),
        input: new InputState(),
        player: {
          feet: () => player.feet(),
          teleport: (p) => player.teleport(p),
          yaw: () => yaw,
          pitch: () => 0,
          setYaw: (y) => (yaw = y),
          action: () => {},
          collider: player.collider,
        },
        venue,
        random: rng(3),
        data: data.data,
        focus: () => undefined,
        shelves,
      });
      let far = 0;
      for (let i = 0; i < 8 * 260; i += 1) {
        // Run into every side and corner for nine seconds each.
        yaw = Math.floor(i / 260) * (Math.PI / 4) + 0.1;
        player.step(1 / 30, {
          forward: 1,
          right: 0,
          sprint: true,
          jump: i % 40 === 0,
          yaw,
        });
        session.update(1 / 30);
        const [x, , z] = player.feet();
        far = Math.max(
          far,
          Math.hypot(x - venue.center[0], z - venue.center[1]),
        );
        expect(within(court, x, z)).toBe(true);
      }
      expect(far).toBeGreaterThan(8);
      runner.stop();
      expect(world.colliders.len()).toBe(before);
      world.free();
    },
  );

  test('exiting early (Esc) also leaves nothing behind', () => {
    const world = createPhysicsWorld(R, [], {
      groundCenter: [0, 0],
      groundHalfSize: 1000,
    });
    const scene = new Group();
    const runner = new MiniGameRunner(() => world, scene);
    for (const [id, mode] of [
      ['futsal', '5v5'],
      ['basketball', 'shootout'],
      ['badminton', 'game'],
      ['cricket', 'batting'],
    ] as const) {
      const venue = venueFor(id);
      const player = new PlayerController(R, world, [
        venue.center[0],
        0,
        venue.center[1],
      ]);
      const session = runner.start(MINIGAMES[id], mode, {
        R,
        world,
        camera: new PerspectiveCamera(),
        input: new InputState(),
        player: {
          feet: () => player.feet(),
          teleport: (p) => player.teleport(p),
          yaw: () => 0,
          pitch: () => 0,
          setYaw: () => {},
          action: () => {},
          collider: player.collider,
        },
        venue,
        random: rng(7),
        data: data.data,
        focus: () => undefined,
        shelves,
      });
      for (let i = 0; i < 30; i += 1) {
        player.step(1 / 20, {
          forward: 0,
          right: 0,
          sprint: false,
          jump: false,
          yaw: 0,
        });
        session.update(1 / 20);
      }
      expect(scene.children.length).toBeGreaterThan(0);
      expect(runner.stop()).toMatchObject({
        bodies: 0,
        colliders: 0,
        objects: 0,
      });
    }
    world.free();
  });
});
