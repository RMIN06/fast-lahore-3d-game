import { expect, test } from 'vitest';
import { CALM } from './fight';
import { friend, Square, student } from './ring-fixture';

// Two friends in a room: this page strikes, or is struck.

const facing = () => {
  const s = new Square([]);
  s.foes.push(friend('p2', 0, -0.8));
  return s;
};

test('a punch meets a friend once; no guard and no notice come of it', () => {
  const s = facing().run(1, { punch: true });
  expect(s.strikes).toEqual(['p2 punch']);
  expect(s.fight.spars).toBe('p2');
  expect(s.fight.on).toBe(false);
  s.run(60);
  expect(s.fight.spars).toBeUndefined();
  expect(s.fight.guard).toBeUndefined();
  expect(s.notices).toEqual([]);
  expect(s.fight.busy).toBe(false);
});

test('nobody hits a friend who sits, prays or plays, or who is too far away', () => {
  const s = facing();
  s.foes[0]!.no = 'Not now.';
  s.run(1, { punch: true });
  expect(s.said).toEqual(['Not now.']);
  s.foes[0] = friend('p2', 0, -2);
  s.run(1, { kick: true });
  expect(s.strikes).toEqual([]);
});

test('his blow hurts and pushes back; a jump aside in time saves', () => {
  const s = facing();
  s.fight.hitBy(s.me, 'p2', 'kick', undefined);
  expect(s.hurts).toEqual([14]);
  s.run(0.1);
  // He stands at -z and the player looks at him: straight back.
  expect(s.fight.own!.move!.forward).toBeCloseTo(-1);
  expect(s.fight.own!.move!.right).toBeCloseTo(0);
  s.run(1);
  expect(s.fight.own!.act).toBe('fight.ready');
  s.run(0.2, { dodge: true });
  s.fight.hitBy(s.me, 'p2', 'punch', undefined);
  expect(s.hurts).toEqual([14]);
});

test('no blow counts from far away, from a stranger, or where people pray', () => {
  const s = facing();
  s.fight.hitBy(s.me, 'p9', 'punch', undefined);
  s.fight.hitBy(s.me, 'p2', 'punch', 'Not here. People pray here.');
  s.foes[0] = friend('p2', 0, -5);
  s.fight.hitBy(s.me, 'p2', 'kick', undefined);
  expect(s.hurts).toEqual([]);
  const her = facing();
  her.me.body = 'female';
  her.fight.hitBy(her.me, 'p2', 'punch', undefined);
  expect(her.hurts).toEqual([]);
});

test('when he is down it is over for a while', () => {
  const s = facing().run(1, { punch: true });
  s.foes[0]!.health = 0;
  s.run(0.1);
  expect(s.fight.spars).toBeUndefined();
  expect(s.said).toEqual(['Dot is down. Enough.']);
  s.foes[0]!.health = 100;
  s.run(2);
  s.run(1, { punch: true });
  expect(s.strikes).toHaveLength(1);
  s.run(CALM);
  s.run(1, { punch: true });
  expect(s.strikes).toHaveLength(2);
});

test('people who stand near look on and go back afterwards', () => {
  const s = new Square([student('a', 3.5, 0)]);
  s.foes.push(friend('p2', 0, -0.8));
  s.run(1, { punch: true });
  expect(s.fight.lookers().map((w) => w.id)).toEqual(['a']);
  s.run(20);
  expect(s.fight.lookers()).toEqual([]);
});
