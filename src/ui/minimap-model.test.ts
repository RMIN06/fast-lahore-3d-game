import { describe, expect, it } from 'vitest';
import type { MiniGameHud } from '../minigames/types';
import { DEFAULT_SETTINGS, readSettings } from '../systems/save';
import { loadedCampus } from '../world/campus';
import { mapBlocks, mapGoals } from './map-model';
import {
  areaOf,
  boxOf,
  DRAWN,
  mapShown,
  onMap,
  REACH,
  reachAfter,
  reachFor,
  routeOnSheet,
  sheetTransform,
  SMALL_ROOM,
  unwound,
} from './minimap-model';
import type { MapBox, Moment } from './minimap-model';

const QUARTER = Math.PI / 2;
const close = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 5);
  expect(p.y).toBeCloseTo(y, 5);
};

/** A map of 120 px by 120 px with the mark in its middle: 60 px to every edge. */
const SQUARE: MapBox = { left: 60, right: 60, up: 60, down: 60 };

describe('a place on the map', () => {
  // 30 m north of the player; 60 px are 60 m.
  const north = [10, -10] as const,
    me = [10, 20] as const;
  const at = (yaw: number) => onMap(north, me, yaw, 60, SQUARE);

  it('lies ahead, right, behind and left as the player turns', () => {
    close(at(0), 0, -30);
    close(at(QUARTER), 30, 0); // looks west: north is at the right hand
    close(at(2 * QUARTER), 0, 30);
    close(at(3 * QUARTER), -30, 0);
  });

  it('keeps left and right: east is right when one looks north', () => {
    close(onMap([40, 20], me, 0, 60, SQUARE), 30, 0);
  });

  it('agrees with the direction one looks in, at every angle', () => {
    for (let yaw = -7; yaw < 7; yaw += 0.37) {
      const ahead = [
        me[0] - Math.sin(yaw) * 25,
        me[1] - Math.cos(yaw) * 25,
      ] as const;
      close(onMap(ahead, me, yaw, 60, SQUARE), 0, -25);
    }
  });

  it('shows more in a car, and more still when it is fast', () => {
    const box = boxOf(216, 146);
    expect(onMap(north, me, 0, REACH.car, box).y).toBeCloseTo(
      (-30 * box.up) / REACH.car,
    );
    expect(reachFor(true, 0)).toBe(REACH.car);
    expect(reachFor(true, 30)).toBe(REACH.fast);
    expect(reachFor(true, 8)).toBeGreaterThan(REACH.car);
    // The browser test waits for less than 0.6 of the picture on foot.
    expect(REACH.foot / REACH.car).toBeLessThan(0.6);
  });

  it('steps back a little when one runs, not when one strolls', () => {
    expect(reachFor(false, 0)).toBe(REACH.foot);
    expect(reachFor(false, 1.6)).toBe(REACH.foot);
    expect(reachFor(false, 5)).toBeGreaterThan(REACH.foot);
    expect(reachFor(false, 9)).toBe(REACH.run);
  });

  it('the mark stands low: more is seen ahead than behind', () => {
    const box = boxOf(216, 146);
    expect(box.up).toBeGreaterThan(box.down * 2);
    expect(box.up + box.down).toBeCloseTo(146);
    expect(box.left).toBe(108);
    // 40 m ahead is on the map, 40 m behind is not.
    expect(onMap([10, -20], me, 0, REACH.foot, box).far).toBe(false);
    expect(onMap([10, 60], me, 0, REACH.foot, box).far).toBe(true);
  });

  it('puts what is too far on the edge, in its direction', () => {
    const box = boxOf(216, 146);
    const p = onMap([310, 420], me, 0.4, 60, box, 8);
    expect(p.far).toBe(true);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(box.right - 8 + 1e-6);
    expect(p.y).toBeLessThanOrEqual(box.down - 8 + 1e-6);
    expect(p.y).toBeGreaterThanOrEqual(-(box.up - 8) - 1e-6);
    const free = onMap([310, 420], me, 0.4, 60, {
      left: 1e9,
      right: 1e9,
      up: 60 * (box.up / 60),
      down: 1e9,
    });
    expect(free.far).toBe(false);
    expect(Math.atan2(p.y, p.x)).toBeCloseTo(Math.atan2(free.y, free.x));
    expect(at(0).far).toBe(false);
  });

  it('puts north on the upper edge when one looks north, at the right when one looks west', () => {
    const box = boxOf(216, 146);
    const far = [me[0], me[1] - 1e5] as const;
    close(onMap(far, me, 0, 60, box, 9), 0, -(box.up - 9));
    const west = onMap(far, me, QUARTER, 60, box, 9);
    expect(west.x).toBeCloseTo(box.right - 9);
    expect(west.y).toBeCloseTo(0);
  });
});

describe('the way on the map', () => {
  const corner = [-50, -40] as const;
  it('without a way it is the straight line to the goal', () => {
    expect(routeOnSheet(undefined, [0, 0], [10, 20], corner)).toBe(
      `${50 * DRAWN},${40 * DRAWN} ${60 * DRAWN},${60 * DRAWN}`,
    );
  });

  it('begins where the player is and leaves out what is walked already', () => {
    const way = [
      [0, 0, 0],
      [10, 0, 0],
      [10, 0, 10],
      [20, 0, 10],
    ] as const;
    // On the second stretch, a little beside it.
    const line = routeOnSheet(way, [10.5, 4], [20, 10], corner).split(' ');
    expect(line).toHaveLength(3);
    expect(line[0]).toBe(`${Math.round(60.5 * DRAWN)},${44 * DRAWN}`);
    expect(line[1]).toBe(`${60 * DRAWN},${50 * DRAWN}`);
    expect(line[2]).toBe(`${70 * DRAWN},${50 * DRAWN}`);
  });
});

describe('a small room', () => {
  it('knows the ground a room covers', () => {
    expect(
      areaOf([
        [0, 0],
        [6, 0],
        [6, 4],
        [0, 4],
      ]),
    ).toBeCloseTo(24);
    expect(24).toBeLessThan(SMALL_ROOM);
  });
});

describe('the picture under it', () => {
  /** Does by hand what the browser does with the text. */
  const through = (css: string, [px, py]: [number, number]) => {
    const [, turn, scale, tx, ty] = css
      .match(/rotate\((.+)rad\) scale\((.+)\) translate\((.+)px,(.+)px\)/)!
      .map(Number);
    const x = (px + tx!) * scale!,
      y = (py + ty!) * scale!;
    return {
      x: x * Math.cos(turn!) - y * Math.sin(turn!),
      y: x * Math.sin(turn!) + y * Math.cos(turn!),
    };
  };

  it('lies exactly under the letters, for every block and angle', () => {
    const { campus } = loadedCampus;
    const corner = [-52, -49] as const,
      me = [31.4, 77.7] as const;
    for (const block of mapBlocks(campus))
      for (const yaw of [0, 0.9, QUARTER, -2.2]) {
        const [x, z] = block.plan[0]!;
        const drawn = through(sheetTransform(me, corner, yaw, 60, 74), [
          (x - corner[0]) * DRAWN,
          (z - corner[1]) * DRAWN,
        ]);
        const sign = onMap([x, z], me, yaw, 60, {
          left: 1e9,
          right: 1e9,
          up: 74,
          down: 1e9,
        });
        // Over the upper edge the letter sticks to it, in the same direction.
        const k = sign.far
          ? Math.hypot(sign.x, sign.y) / Math.hypot(drawn.x, drawn.y)
          : 1;
        if (sign.far) expect(sign.y).toBeCloseTo(-74);
        // Rounded to a few digits in the text: less than half a pixel.
        expect(Math.abs(drawn.x * k - sign.x)).toBeLessThan(0.5);
        expect(Math.abs(drawn.y * k - sign.y)).toBeLessThan(0.5);
      }
  });

  it('is flat: the plan of a block is its outline on the ground', () => {
    const { campus } = loadedCampus;
    for (const block of mapBlocks(campus))
      expect(block.plan).toEqual(
        campus.buildings.find((b) => b.id === block.id)!.footprint,
      );
  });

  it('finds the goal of a task on the map', () => {
    const [goal] = mapGoals(loadedCampus.campus, ['gate:G2']);
    expect(onMap(goal!, goal!, 1, 60, boxOf(216, 146))).toEqual({
      x: 0,
      y: 0,
      far: false,
    });
  });
});

describe('turning and stepping back', () => {
  it('never spins round when the angle jumps by a full turn', () => {
    let last = 3.1;
    for (const yaw of [-3.1, -2.9, -3.1, 3.1, 0.2]) {
      const next = unwound(yaw, last);
      expect(Math.abs(next - last)).toBeLessThanOrEqual(Math.PI);
      expect(Math.sin(next)).toBeCloseTo(Math.sin(yaw));
      expect(Math.cos(next)).toBeCloseTo(Math.cos(yaw));
      last = next;
    }
  });

  it('changes its reach softly and arrives', () => {
    let reach: number = REACH.foot,
      before = reach;
    for (let i = 0; i < 200; i += 1) {
      reach = reachAfter(reach, REACH.car, 0.05);
      expect(reach).toBeGreaterThanOrEqual(before);
      expect(reach - before).toBeLessThan(5);
      before = reach;
    }
    expect(reach).toBe(REACH.car);
  });
});

describe('when the map is there', () => {
  const walk: Moment = {
    wanted: true,
    ready: true,
    covered: false,
    picture: false,
    free: false,
    quiet: false,
    film: false,
  };
  const hud = (part: Partial<MiniGameHud>) => part as MiniGameHud;
  const game = (
    part: Partial<NonNullable<Moment['game']>> = {},
  ): NonNullable<Moment['game']> => ({
    moves: true,
    ownsCamera: false,
    waits: false,
    ...part,
  });

  it('is there while one walks or drives freely', () => {
    expect(mapShown(walk)).toBe(true);
  });

  it('goes for the switch, a menu, a camera, a film, the quiet place and a small room', () => {
    expect(mapShown({ ...walk, wanted: false })).toBe(false);
    expect(mapShown({ ...walk, ready: false })).toBe(false);
    for (const key of [
      'covered',
      'picture',
      'free',
      'quiet',
      'film',
      'small',
    ] as const)
      expect(mapShown({ ...walk, [key]: true }), key).toBe(false);
  });

  it('stays in games over the campus: Bomb F Block, rain dash, the rush', () => {
    expect(mapShown({ ...walk, game: game() })).toBe(true);
    expect(
      mapShown({ ...walk, game: game({ hud: hud({ world: { state: '' } }) }) }),
    ).toBe(true);
    expect(
      mapShown({
        ...walk,
        game: game({
          ownsCamera: true,
          hud: hud({ classroom: {} as NonNullable<MiniGameHud['classroom']> }),
        }),
      }),
    ).toBe(true);
  });

  it('goes at tables, in classes, stories, TV sports, films and photo hunts', () => {
    const off: Partial<NonNullable<Moment['game']>>[] = [
      { moves: false },
      { waits: true },
      { ownsCamera: true },
      { hud: hud({ board: {} as NonNullable<MiniGameHud['board']> }) },
      { hud: hud({ story: {} as NonNullable<MiniGameHud['story']> }) },
      { hud: hud({ own: true }) },
      {
        hud: hud({
          world: {
            state: '',
            photo: {
              src: '',
              title: '',
              frame: false,
              zoom: '',
              shutter: 0,
            },
          },
        }),
      },
      {
        hud: hud({
          world: { state: '', brief: { goal: '', steps: [], keys: [] } },
        }),
      },
    ];
    for (const part of off)
      expect(
        mapShown({ ...walk, game: game(part) }),
        JSON.stringify(part),
      ).toBe(false);
  });
});

describe('the switch in the settings', () => {
  it('is on in old settings and is kept when it is off', () => {
    expect(readSettings(DEFAULT_SETTINGS).miniMap ?? true).toBe(true);
    expect(readSettings({ volume: 0.4 }).miniMap ?? true).toBe(true);
    expect(readSettings({ miniMap: false }).miniMap).toBe(false);
    expect(readSettings({ miniMap: 'yes' }).miniMap ?? true).toBe(true);
  });
});
