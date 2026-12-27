import { expect, test, vi } from 'vitest';
import { gameInput } from '../state/minigame-store';
import { INPUT_MAP } from '../systems/input-map';
import { fighting } from './hook';
import { HANDS, Hands } from './keys';
import {
  BLOWS,
  DODGE,
  mayUseHands,
  meets,
  PAUSE,
  safeAt,
  spared,
  yawTo,
} from './rules';
import { student } from './ring-fixture';

const DEG = Math.PI / 180;

test('the table of blows', () => {
  expect(BLOWS.punch).toMatchObject({
    reach: 0.95,
    hits: 0.18,
    whole: 0.45,
    theirs: 12,
    mine: 8,
  });
  expect(BLOWS.kick).toMatchObject({
    reach: 1.25,
    hits: 0.32,
    whole: 0.8,
    theirs: 22,
    mine: 14,
  });
  expect(DODGE).toMatchObject({ way: 1.1, from: 0.05, to: 0.4, whole: 0.55 });
  expect(DODGE.again).toBe(0.9);
  expect(PAUSE).toBe(0.12);
});

test('a blow reaches as far and as wide as the table says', () => {
  for (const { reach, side } of Object.values(BLOWS))
    for (const yaw of [0, 1, -2.5]) {
      const at = (d: number, off: number) =>
        meets(
          { reach, side },
          3,
          -7,
          yaw,
          3 - Math.sin(yaw + off) * d,
          -7 - Math.cos(yaw + off) * d,
        );
      expect(at(reach - 0.01, 0)).toBe(true);
      expect(at(reach + 0.01, 0)).toBe(false);
      for (const s of [1, -1]) {
        expect(at(0.7, s * (side - DEG))).toBe(true);
        expect(at(0.7, s * (side + DEG))).toBe(false);
      }
      expect(at(0.7, Math.PI)).toBe(false);
    }
  expect(yawTo(0, 0, 0, -1)).toBeCloseTo(0);
});

test('a dodge is safe from 0.05 to 0.40 s', () => {
  for (const [t, safe] of [
    [0, false],
    [0.04, false],
    [0.05, true],
    [0.4, true],
    [0.41, false],
  ] as const)
    expect(safeAt(t), String(t)).toBe(safe);
  expect(safeAt(undefined)).toBe(false);
});

test('only men who study, and stand or walk', () => {
  const man = student('a', 0, 0);
  expect(spared(man)).toBeUndefined();
  expect(spared({ ...man, body: 'female' })).toBe('Never.');
  expect(spared({ ...man, prays: true })).toBe('Never.');
  expect(spared({ ...man, sits: true })).toBe('Not him.');
  for (const archetype of [
    'faculty',
    'guard',
    'cafe_staff',
    'librarian',
    'medical',
    'shopkeeper',
  ] as const)
    expect(spared({ ...man, archetype }), archetype).toBeTruthy();
  expect(mayUseHands('female')).toBe(false);
  expect(mayUseHands('male')).toBe(true);
});

test('no key does two things on the campus', () => {
  // G salam, Q, X and Y answer cards on the screen.
  const cards = ['KeyG', 'KeyQ', 'KeyX', 'KeyY'];
  for (const [code, hand] of Object.entries(HANDS)) {
    expect([undefined, hand]).toContain(INPUT_MAP.explore[code]);
    expect(INPUT_MAP.menu[code]).toBeUndefined();
    expect(INPUT_MAP.dialogue[code]).toBeUndefined();
    expect(cards).not.toContain(code);
  }
  expect(new Set(Object.values(HANDS)).size).toBe(3);
});

test('a press waits a moment for free hands, and then is forgotten', () => {
  const h = new Hands(() => false);
  h.press('punch', 1000);
  expect(h.take(false, 1100)).toBeUndefined();
  expect(h.take(true, 1150)).toBe('punch');
  expect(h.take(true, 1160)).toBeUndefined();
  h.press('kick', 2000);
  expect(h.take(true, 2400)).toBeUndefined();
});

test('in a room with friends C and Z are for talking until a fight goes on', () => {
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('Element', class {});
  gameInput.setContext('explore');
  let on = false;
  const h = new Hands(() => on);
  const stop = h.listen();
  const press = (code: string) => {
    page.dispatchEvent(Object.assign(new Event('keydown'), { code }));
    return h.take(true);
  };
  expect(['KeyR', 'KeyC', 'KeyZ'].map(press)).toEqual([
    'punch',
    'kick',
    'dodge',
  ]);
  fighting.friends = true;
  expect(['KeyR', 'KeyC', 'KeyZ'].map(press)).toEqual([
    'punch',
    undefined,
    undefined,
  ]);
  on = true;
  expect(['KeyC', 'KeyZ'].map(press)).toEqual(['kick', 'dodge']);
  fighting.friends = undefined;
  stop();
  vi.unstubAllGlobals();
});
