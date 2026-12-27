import { describe, expect, it } from 'vitest';
import type { MiniGameHud } from '../minigames/types';
import { DEFAULT_SETTINGS, readSettings } from '../systems/save';
import { loadedCampus } from '../world/campus';
import { mapBlocks, mapGoals } from './map-model';
import {
  DRAWN,
  mapShown,
  northOn,
  onDial,
  REACH,
  reachAfter,
  sheetTransform,
  unwound,
} from './minimap-model';
import type { Moment } from './minimap-model';

const QUARTER = Math.PI / 2;
const close = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 5);
  expect(p.y).toBeCloseTo(y, 5);
};

describe('a place on the dial', () => {
  // 30 m north of the player, on a dial of 60 px for 60 m.
  const north = [10, -10] as const,
    me = [10, 20] as const;
  const at = (yaw: number) => onDial(north, me, yaw, 60, 60);

  it('lies ahead, right, behind and left as the player turns', () => {
    close(at(0), 0, -30);
    close(at(QUARTER), 30, 0); // looks west: north is at the right hand
    close(at(2 * QUARTER), 0, 30);
    close(at(3 * QUARTER), -30, 0);
  });

  it('keeps left and right: east is right when one looks north', () => {
    close(onDial([40, 20], me, 0, 60, 60), 30, 0);
  });

  it('agrees with the direction one looks in, at every angle', () => {
    for (let yaw = -7; yaw < 7; yaw += 0.37) {
      const ahead = [
        me[0] - Math.sin(yaw) * 25,
        me[1] - Math.cos(yaw) * 25,
      ] as const;
      close(onDial(ahead, me, yaw, 60, 60), 0, -25);
    }
  });

  it('shows less in a car', () => {
    expect(onDial(north, me, 0, REACH.car, 74).y).toBeCloseTo((-30 * 74) / 110);
  });

  it('puts what is too far on the rim, in its direction', () => {
    const p = onDial([310, 420], me, 0.4, 60, 60, 52);
    expect(p.far).toBe(true);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(52);
    const free = onDial([310, 420], me, 0.4, 60, 60, 1e9);
    expect(free.far).toBe(false);
    expect(Math.atan2(p.y, p.x)).toBeCloseTo(Math.atan2(free.y, free.x));
    expect(at(0).far).toBe(false);
  });

  it('puts the N where north is', () => {
    for (const yaw of [0, 0.7, QUARTER, 3, -2]) {
      const p = onDial([me[0], me[1] - 5000], me, yaw, 60, 60);
      const [x, y] = northOn(yaw, 60);
      close(p, x, y);
    }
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
        const sign = onDial([x, z], me, yaw, 60, 74, 1e9);
        // Rounded to a few digits in the text: less than half a pixel.
        expect(Math.abs(drawn.x - sign.x)).toBeLessThan(0.5);
        expect(Math.abs(drawn.y - sign.y)).toBeLessThan(0.5);
      }
  });

  it('is flat: the plan of a block is its outline on the ground', () => {
    const { campus } = loadedCampus;
    for (const block of mapBlocks(campus))
      expect(block.plan).toEqual(
        campus.buildings.find((b) => b.id === block.id)!.footprint,
      );
  });

  it('finds the goal of a task on the dial', () => {
    const [goal] = mapGoals(loadedCampus.campus, ['gate:G2']);
    expect(onDial(goal!, goal!, 1, 60, 74)).toEqual({ x: 0, y: 0, far: false });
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

  it('goes for the switch, a menu, a camera, a film and the quiet place', () => {
    expect(mapShown({ ...walk, wanted: false })).toBe(false);
    expect(mapShown({ ...walk, ready: false })).toBe(false);
    for (const key of ['covered', 'picture', 'free', 'quiet', 'film'] as const)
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
