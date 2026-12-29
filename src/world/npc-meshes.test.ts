import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import keepers from '../../data/details/keepers.json';
import { loadCampus } from './campus-loader';
import { interiorLayouts } from './interiors';
import { CharacterRig } from './character-mesh';
import { NpcGeometryCache, npcLook } from './npc-meshes';
import { planDay } from '../systems/npc';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const plans = planDay({ campus, layouts: interiorLayouts(campus) }, 0);

test('NPC looks are deterministic, varied, and staff wear role colours', () => {
  expect(plans.map(npcLook)).toEqual(plans.map(npcLook));
  const keys = new Set(plans.map((p) => npcLook(p).key));
  expect(keys.size).toBeGreaterThan(15);
  const guards = plans
    .filter((p) => p.archetype === 'guard')
    .map((p) => npcLook(p).look.outfitColor);
  expect(new Set(guards)).toEqual(new Set(['#27324a']));
  for (const p of plans) expect(npcLook(p).body).toBe(p.body);
});

test('roles are played by fitting people', () => {
  for (const p of plans) {
    const { person } = npcLook(p).look;
    expect(person).toBeDefined();
    const woman = person!.startsWith('student_f');
    expect(woman).toBe(p.body === 'female');
    if (p.archetype === 'guard' && p.body === 'male')
      expect(person).toBe('guard');
    if (p.archetype === 'cafe_staff' && p.body === 'male')
      expect(person).toBe('cafe');
    if (p.archetype === 'student') expect(person).toMatch(/^student_/);
  }
  // All nine students walk the campus.
  const students = plans.filter((p) => p.archetype === 'student');
  expect(new Set(students.map((p) => npcLook(p).look.person)).size).toBe(9);
});

test('every shop is kept by somebody who looks different', () => {
  const men = plans.filter(
    (p) => p.archetype === 'shopkeeper' && p.body === 'male',
  );
  expect(men.length).toBeGreaterThanOrEqual(3);
  expect(new Set(men.map((p) => npcLook(p).key)).size).toBe(men.length);
  // The two stalls beside each other: two men, not one in other clothes.
  const of = (id: string) =>
    npcLook(plans.find((p) => p.id === `shopkeeper-${id}`)!).look.person;
  expect(of('juice-corner')).not.toBe(of('tuck-shop'));
  for (const id of Object.keys(keepers.keepers))
    expect(
      plans.some((p) => p.id === id),
      id,
    ).toBe(true);
});

test('NPCs wearing the same look share one entry, and the cache frees their rigs', () => {
  const cache = new NpcGeometryCache();
  const a = npcLook(plans[0]!);
  const first = cache.get(a.body, a.look, a.key);
  expect(cache.get(a.body, a.look, a.key)).toBe(first);
  expect(first.person).toBe(a.look.person);
  for (const p of plans.slice(0, 40)) {
    const l = npcLook(p);
    cache.get(l.body, l.look, l.key);
  }
  expect(cache.size).toBe(
    new Set(plans.slice(0, 40).map((p) => npcLook(p).key)).size,
  );
  // Someone who leaves is let go at once, not kept until the crowd ends.
  const passing = new CharacterRig(a.body, a.look, first);
  expect(first.rigs.has(passing)).toBe(true);
  passing.dispose();
  expect(first.rigs.size).toBe(0);
  const rig = new CharacterRig(a.body, a.look, first);
  expect(first.rigs.has(rig)).toBe(true);
  let disposed = 0;
  rig.dispose = () => (disposed += 1);
  cache.dispose();
  expect(disposed).toBe(1);
  expect(cache.size).toBe(0);
});

test('students wear the new clothes, the staff keep the colour of their role', () => {
  const students = plans.filter((p) => p.archetype === 'student').map(npcLook);
  const some = (is: (n: (typeof students)[number]) => unknown) =>
    students.filter(is).length;
  expect(new Set(students.map((n) => n.look.outfitColor)).size).toBeGreaterThan(
    12,
  );
  expect(some((n) => n.look.wear?.cloth)).toBeGreaterThan(5);
  expect(some((n) => n.look.wear?.scarf)).toBeGreaterThan(3);
  // Only a few with sunglasses.
  expect(some((n) => n.look.wear?.shades)).toBeLessThan(students.length / 5);
  for (const n of students)
    if (n.body === 'male') expect(n.look.wear?.scarf).toBeUndefined();
  for (const p of plans.filter((p) => p.archetype !== 'student'))
    expect(npcLook(p).look.wear).toBeUndefined();
});
