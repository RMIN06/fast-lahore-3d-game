import { describe, expect, it } from 'vitest';
import {
  AT,
  CARD,
  LABEL,
  LABEL_AT,
  labelSize,
  LEDGE,
  LEDGE_X,
  pixels,
  PLACE_X,
  PLACE_Z,
  seen,
  SHELF_TOP,
  SIGNS,
  signSize,
  TOP,
} from './signs';
import { SHELF, TIME } from './rules';
import type { Food } from './rules';
import {
  apart,
  breadColor,
  breadOf,
  panColor,
  panStep,
  REACH,
  TEA_COLOR,
} from './steps';
import { BUBBLE } from './bubble';

type XYZ = readonly [number, number, number];
const SHAPES = { '4:3': 4 / 3, '16:10': 1.6, '16:9': 16 / 9, '21:9': 21 / 9 };
/** At least 3 % of the picture stay free at every edge. */
const EDGE = 0.94;

describe('the picture of the counter', () => {
  it.each(Object.entries(SHAPES))('shows every sign whole at %s', (_, a) => {
    const flat: { name: string; at: XYZ; size: readonly [number, number] }[] = [
      ...SIGNS.map((s) => ({ name: s.id, at: s.at, size: signSize(s) })),
      ...LABEL_AT.map((at, i) => ({
        name: `label${i}`,
        at,
        size: labelSize(),
      })),
      ...PLACE_X.map((x, i) => ({
        name: `card${i}`,
        at: [x, CARD.y, CARD.z] as const,
        size: [CARD.wide, (CARD.wide * BUBBLE.h) / BUBBLE.w] as const,
      })),
    ];
    for (const { name, at, size } of flat) {
      const [x, y, deep] = seen(at, a);
      // Signs face the lens: half their size beside and above their middle.
      const px = pixels(deep, 2, a);
      expect(Math.abs(x) + (size[0] / 2) * (px / a), `${name} x`).toBeLessThan(
        EDGE,
      );
      expect(Math.abs(y) + (size[1] / 2) * px, `${name} y`).toBeLessThan(EDGE);
    }
  });
  it.each(Object.entries(SHAPES))('shows every place at %s', (_, a) => {
    const places: XYZ[] = [
      ...[
        AT.oil,
        AT.griddle,
        ...AT.pans,
        AT.ice,
        AT.milk,
        AT.leaves,
        AT.sugar,
        ...AT.cash,
        AT.bin,
      ].map(([x, z]) => [x, TOP + 0.05, z] as const),
      ...Array.from(
        { length: SHELF },
        (_, i) => [AT.shelf(i)[0], SHELF_TOP, AT.shelf(i)[1]] as const,
      ),
      ...PLACE_X.map((x) => [x, 1.5, PLACE_Z] as const),
      ...PLACE_X.flatMap((x) =>
        LEDGE_X.map((d) => [x + d, LEDGE.y, LEDGE.z] as const),
      ),
    ];
    for (const p of places) {
      const [x, y] = seen(p, a);
      expect(Math.max(Math.abs(x), Math.abs(y)), String(p)).toBeLessThan(EDGE);
    }
  });
  it('has capitals of 14 pixels or more at 1280 × 720', () => {
    for (const s of SIGNS)
      expect(
        0.7 * s.size * pixels(seen(s.at, 16 / 9)[2], 720, 16 / 9),
        s.id,
      ).toBeGreaterThanOrEqual(14);
    for (const at of LABEL_AT)
      expect(
        0.7 * LABEL.size * pixels(seen(at, 16 / 9)[2], 720, 16 / 9),
      ).toBeGreaterThanOrEqual(14);
  });
  it('has no sign that covers its neighbour', () => {
    SIGNS.forEach((a, i) =>
      SIGNS.slice(i + 1).forEach((b) => {
        const [ax, ay, d] = seen(a.at, 16 / 9),
          [bx, by, e] = seen(b.at, 16 / 9);
        const p = pixels(d, 720, 16 / 9),
          q = pixels(e, 720, 16 / 9);
        const x =
            Math.abs(ax - bx) * 640 -
            (signSize(a)[0] * p + signSize(b)[0] * q) / 2,
          y =
            Math.abs(ay - by) * 360 -
            (signSize(a)[1] * p + signSize(b)[1] * q) / 2;
        expect(Math.max(x, y), `${a.id} ${b.id}`).toBeGreaterThan(0);
      }),
    );
  });
});

describe('things one can tell apart', () => {
  it('milk, leaves, tea and what boiled over', () => {
    const steps = ['empty', 'milk', 'leaves', 'boils', 'over'] as const;
    steps
      .slice(1)
      .forEach((s, i) =>
        expect(apart(panColor(steps[i]!), panColor(s)), s).toBeGreaterThan(70),
      );
    // The three teas, and each of them from milk.
    const { chai, karak, pheeki } = TEA_COLOR;
    expect(apart(chai, karak)).toBeGreaterThan(70);
    expect(apart(chai, pheeki)).toBeGreaterThan(70);
    for (const t of [chai, karak, pheeki])
      expect(apart(t, panColor('milk'))).toBeGreaterThan(70);
    const p = { milk: true, leaves: 1, sugar: true, lit: true, cups: 2 };
    expect(panStep({ ...p, heat: 1 })).toBe('heats');
    expect(panStep({ ...p, heat: TIME.boil })).toBe('boils');
    expect(panStep({ ...p, heat: TIME.over })).toBe('over');
  });
  it('dough, a golden and a burnt paratha', () => {
    const of = (side: 0 | 1, t: number) =>
      breadColor(breadOf({ side, t }, { top: 0, under: 0 }).top);
    const raw = of(0, 0.2),
      golden = of(1, TIME.side),
      burnt = of(1, TIME.sideBurnt);
    expect(apart(raw, golden)).toBeGreaterThan(70);
    expect(apart(golden, burnt)).toBeGreaterThan(150);
    // Forgotten on its first side it shows it, too.
    expect(apart(of(0, TIME.sideBurnt), raw)).toBeGreaterThan(150);
  });
  it('no glass or plate touches its neighbour', () => {
    const foods = Object.keys(REACH) as Food[];
    const most = Math.max(...foods.map((f) => REACH[f]));
    expect(AT.shelf(1)[0] - AT.shelf(0)[0]).toBeGreaterThan(2 * most);
    const xs = PLACE_X.flatMap((x) => LEDGE_X.map((d) => x + d)).sort(
      (a, b) => a - b,
    );
    xs.slice(1).forEach((x, i) => expect(x - xs[i]!).toBeGreaterThan(2 * most));
  });
});
