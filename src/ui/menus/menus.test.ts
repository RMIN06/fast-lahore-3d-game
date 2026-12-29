import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../systems/save';
import { INPUT_MAP } from '../../systems/input-map';
import { loadedCampus } from '../../world/campus';
import { KEYBOARD, KEYBOARD_SIZE, kindOf } from './keyboard';
import {
  keptView,
  KINDS,
  mapPlaces,
  metresTo,
  nearestFirst,
  placeAt,
} from './places';
import { ALL_KEYS, changed, fresh, GROUPS } from './settings-model';
import { behind } from './store';
import { TILES, tileOf } from './tiles';

describe('the pause menu', () => {
  it('opens a tile with its own key, never with a key that is still held', () => {
    expect(tileOf({ code: 'KeyS' })).toBe('settings');
    expect(tileOf({ code: 'KeyS', repeat: true })).toBeUndefined();
    expect(tileOf({ code: 'KeyS', ctrlKey: true })).toBeUndefined();
    expect(tileOf({ code: 'KeyX' })).toBeUndefined();
    expect(new Set(TILES.map((t) => t.code)).size).toBe(TILES.length);
  });
  it('uses the keys of the walk for what they open there', () => {
    const { explore } = INPUT_MAP;
    const at = (id: string) => TILES.find((t) => t.id === id)!.code;
    expect(explore[at('map')]).toBe('map');
    expect(explore[at('phone')]).toBe('phone');
    expect(explore[at('time')]).toBe('timePanel');
  });
  it('knows the menu one step back', () => {
    expect(behind('settings', 'pause', null)).toBe('pause');
    expect(behind('settings', 'phone', null)).toBe('phone');
    expect(behind('settings', 'phone', 'pause')).toBe('phone');
    expect(behind('map', null, null)).toBeNull();
    expect(behind(null, 'pause', null)).toBeNull();
    expect(behind('phone', 'map', 'pause')).toBeNull();
  });
});

describe('settings', () => {
  const picture = GROUPS[0].keys;
  it('finds what was changed, and a missing value is no change', () => {
    expect(changed(DEFAULT_SETTINGS, ALL_KEYS)).toEqual([]);
    expect(
      changed({ ...DEFAULT_SETTINGS, scary: true, mouse: 1 }, ALL_KEYS),
    ).toEqual([]);
    const mine = { ...DEFAULT_SETTINGS, graphics: 'low' as const, mouse: 2 };
    expect(changed(mine, ALL_KEYS)).toEqual(['graphics', 'mouse']);
    expect(changed(mine, picture)).toEqual(['graphics']);
  });
  it('puts back one group and nothing else', () => {
    const mine = {
      ...DEFAULT_SETTINGS,
      graphics: 'low' as const,
      detail: { shadows: 'high' as const },
      mouse: 2,
      clock: 'fast' as const,
    };
    const next = { ...mine, ...fresh(picture) };
    expect(next).toMatchObject({ graphics: 'auto', mouse: 2, clock: 'fast' });
    expect(next.detail).toBeUndefined();
    expect({ ...mine, ...fresh(ALL_KEYS) }.clock).toBe('fast');
  });
  it('knows the size of the display and whether it always stays', () => {
    const screen = GROUPS.find((g) => g.id === 'screen')!.keys;
    const same = { ...DEFAULT_SETTINGS, hudScale: 1, hudAlways: false };
    expect(changed(same, screen)).toEqual([]);
    const mine = { ...same, hudScale: 1.3, hudAlways: true };
    expect(changed(mine, screen)).toEqual(['hudScale', 'hudAlways']);
    expect(changed({ ...mine, ...fresh(screen) }, screen)).toEqual([]);
  });
});

describe('places of the map', () => {
  const { campus } = loadedCampus;
  const places = mapPlaces(campus);
  it('has every block, every gate and only kinds the legend knows', () => {
    const of = (kind: string) => places.filter((p) => p.kind === kind).length;
    expect(of('block')).toBe(
      campus.buildings.filter((b) => b.footprint).length,
    );
    expect(of('gate')).toBe(campus.gates.filter((g) => g.position).length);
    expect(of('sport')).toBeGreaterThan(2);
    const known = new Set(KINDS.map((k) => k.id));
    expect(places.every((p) => known.has(p.kind) && p.doors.length)).toBe(true);
  });
  it('sorts by distance and finds what is pointed at', () => {
    const gate = places.find((p) => p.kind === 'gate')!;
    const [first, second] = nearestFirst(places, 'gate', gate.at);
    expect(first!.id).toBe(gate.id);
    expect(metresTo(second!, gate.at)).toBeGreaterThan(0);
    expect(placeAt(places, gate.at, 5)!.id).toBe(gate.id);
    expect(placeAt(places, [9999, 9999], 20)).toBeUndefined();
  });
  it('keeps the view on the campus', () => {
    const frame = [0, 0, 100, 200] as const,
      room = [300, 200] as const;
    expect(keptView({ x: 5, z: 5, scale: 0.2 }, frame, room)).toEqual({
      x: 50,
      z: 100,
      scale: 1,
    });
    expect(keptView({ x: 5, z: 5, scale: 4 }, frame, room)).toEqual({
      x: 37.5,
      z: 25,
      scale: 4,
    });
  });
});

describe('the drawn keyboard', () => {
  it('has no two keys on one place and stays in its frame', () => {
    for (const a of KEYBOARD) {
      expect(a.x + a.w).toBeLessThanOrEqual(KEYBOARD_SIZE[0] + 1e-9);
      for (const b of KEYBOARD)
        if (a !== b && a.y === b.y)
          expect(a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9).toBe(true);
    }
  });
  it('shows every key of the game but the mouse', () => {
    const drawn = new Set(KEYBOARD.map((k) => k.code));
    for (const context of ['explore', 'drive', 'minigame'] as const)
      for (const code of Object.keys(INPUT_MAP[context]))
        if (!code.startsWith('Mouse')) expect(drawn).toContain(code);
    expect(kindOf('sprint')).toBe('move');
    expect(kindOf('map')).toBe('open');
    expect(kindOf('interact')).toBe('act');
  });
});
