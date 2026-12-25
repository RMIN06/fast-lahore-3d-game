import { describe, expect, it } from 'vitest';
import doc from '../../../data/minigames.json';
import south from '../../../public/world/south.json';
import { campusFurniture } from '../../systems/fixtures';
import { npcCurtain } from '../../state/npc-store';
import { taskData } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { venueOf } from '../venue';
import type { VenueRef } from '../schema';
import {
  badmintonCourt,
  basketballCourt,
  cricketCourt,
  futsalCourt,
  tableCourt,
  within,
} from './courts';
import type { Court } from './courts';
import { equipment, planOf } from './equipment';
import { Workshop } from './props';
import { places } from './stands';
import type { Sport } from './stands';
import { moodOf, Watchers } from './watchers';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import type { CharacterRig } from '../../world/character-mesh';

const { campus } = loadedCampus;
const { layouts } = taskData();
const make = {
  futsal: futsalCourt,
  basketball: basketballCourt,
  badminton: badmintonCourt,
  tabletennis: tableCourt,
  cricket: cricketCourt,
} as const;
const courts = Object.entries(make).map(([id, build]) => {
  const { venue } = doc.games.find((g) => g.id === id)!;
  return [
    id as Sport,
    build(venueOf(campus, layouts, venue as VenueRef)!),
  ] as const;
});
const local = ({ center, u, v }: Court, x: number, z: number) => {
  const dx = x - center[0],
    dz = z - center[1];
  return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]] as const;
};

describe.each(courts)('people beside the court: %s', (sport, court) => {
  const all = places(sport, court);

  it('has a crowd, and the same one every time', () => {
    expect(all.length).toBeGreaterThan(9);
    expect(all.length).toBeLessThan(48);
    expect(places(sport, court)).toEqual(all);
  });

  it('keeps people and things off the playing area', () => {
    const half = sport === 'tabletennis' ? 2.74 / 2 + 1 : court.length / 2,
      wide = sport === 'tabletennis' ? 1.525 / 2 + 1 : court.width / 2;
    const free = (a: number, b: number) =>
      sport === 'cricket'
        ? !within(
            court,
            court.center[0] + court.u[0] * a + court.v[0] * b,
            court.center[1] + court.u[1] * a + court.v[1] * b,
          )
        : Math.abs(a) > half || Math.abs(b) > wide + 0.2;
    for (const p of all) {
      const [a, b] = local(court, p.x, p.z);
      expect(free(a, b), `person at ${a.toFixed(1)}, ${b.toFixed(1)}`).toBe(
        true,
      );
    }
    const { items = [], board } = planOf(sport);
    for (const { what, at } of [...items, { what: 'board', at: board!.at }])
      expect(free(at[0]!, at[1]!), `${what} at ${at.join(', ')}`).toBe(true);
  });

  it('gives everybody room, and the court to look at', () => {
    all.forEach((p, i) => {
      for (const q of all.slice(i + 1))
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.5);
      const dx = court.center[0] - p.x,
        dz = court.center[1] - p.z;
      const front =
        (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / Math.hypot(dx, dz);
      expect(front).toBeGreaterThan(0.2);
    });
  });

  it('builds its equipment as one mesh', () => {
    const shop = new Workshop();
    const mesh = equipment(sport, court, shop)!;
    expect(mesh.geometry.getAttribute('position').count / 3).toBeLessThan(
      40_000,
    );
    shop.dispose();
  });
});

it('seats people on the team benches that are drawn', () => {
  for (const sport of ['futsal', 'basketball'] as const) {
    const court = courts.find(([id]) => id === sport)![1];
    const sitting = places(sport, court).filter((p) => p.seat);
    expect(sitting.length).toBeGreaterThan(3);
    for (const p of sitting)
      expect(
        south.solids.some(
          (s) =>
            Math.abs(s.w - 3.6) < 0.01 &&
            Math.hypot(s.x - p.x, s.z - p.z) < 1.4,
        ),
      ).toBe(true);
  }
});

it('seats people on the wall benches of the table tennis hall', () => {
  const court = courts.find(([id]) => id === 'tabletennis')![1];
  const benches = campusFurniture(campus, layouts).filter(
    (i) => i.model === 'bench_wood' && i.spaceId === 'C-B1-TABLETENNIS',
  );
  const sitting = places('tabletennis', court).filter((p) => p.seat);
  expect(sitting).toHaveLength(4);
  for (const p of sitting)
    expect(
      benches.some(
        ({ position: [x, , z] }) => Math.hypot(x - p.x, z - p.z) < 0.7,
      ),
    ).toBe(true);
});

it('is glad for its own side and sad for the other', () => {
  expect(moodOf(0, 0, true, 0.2)).toBe('cheer');
  expect(moodOf(0, 0, true, 0.9)).toBe('clap');
  expect(moodOf(0, 0, false, 0.2)).toBe('clap');
  expect(moodOf(1, 0, true, 0.2)).toBe('sad');
  expect(moodOf(1, 0, false, 0.2)).toBeUndefined();
});

it('keeps the campus crowd away from its places, and lets it back', () => {
  const [, court] = courts[0]!;
  const spots = places('futsal', court);
  const w = new Watchers(new Group(), spots, 'test');
  const { x, y, z } = spots[0]!;
  expect(npcCurtain.current?.([x, y, z])).toBe(true);
  expect(npcCurtain.current?.([x + 300, y, z])).toBe(false);
  w.dispose();
  expect(npcCurtain.current).toBeUndefined();
});

it('lets the bodies behind the camera wait, but not for long', () => {
  const [, court] = courts[0]!;
  const [place] = places('futsal', court);
  const { x, y, z } = place!;
  const w = new Watchers(new Group(), [place!], 'x');
  const moved: number[] = [];
  // Without a browser no bodies are made: this one only writes down its time.
  w.people.push({
    rig: {
      move: ({ dt }: { dt: number }) => void moved.push(dt),
      group: new Group(),
      dispose: () => undefined,
    } as unknown as CharacterRig,
    place: place!,
    look: new Vector3(),
    fan: 0,
    habit: 0.5,
    act: undefined,
    wait: 0,
    left: 0,
    owed: 0,
    next: 9,
  });
  const camera = new PerspectiveCamera();
  camera.position.set(x, y + 1.6, z + 5);
  const run = () => {
    moved.length = 0;
    camera.updateMatrixWorld();
    for (let i = 0; i < 60; i += 1) w.update(1 / 60, { x, y, z }, camera);
    return moved.reduce((sum, dt) => sum + dt, 0);
  };
  expect(run()).toBeCloseTo(1, 5); // looks at them: every picture
  expect(moved).toHaveLength(60);
  camera.rotation.y = Math.PI;
  expect(run()).toBeGreaterThan(0.55); // turned away: seldom, but no time is lost
  expect(moved.length).toBeLessThan(4);
  w.dispose();
});
