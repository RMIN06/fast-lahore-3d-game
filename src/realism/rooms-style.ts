import { z } from 'zod';
import table from '../../data/details/interiors.json';

/**
 * The look of every room, corridor and hall, read from data/details/interiors.json
 * and checked at load time. Pure data, no three.js. Not tied to one thread.
 */
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
/** Printed size in metres of every picture that can hang on a wall. */
export const PICTURE_SIZE = {
  plaque: [0.9, 0.45],
  hills: [0.95, 0.5],
  valley: [1.35, 0.85],
  star: [0.42, 0.6],
  waves: [0.42, 0.6],
  leaves: [0.42, 0.6],
  arches: [0.42, 0.6],
  sheet: [0.6, 0.85],
  chart: [0.6, 0.85],
} as const;
export type PictureId = keyof typeof PICTURE_SIZE;
const PICTURE_IDS = Object.keys(PICTURE_SIZE) as [PictureId, ...PictureId[]];

const pair = z.tuple([z.number(), z.number()]);

const floorStyle = z.strictObject({
  type: z.enum(['tile', 'terrazzo', 'carpet', 'concrete']),
  /** Tile or slab size. */
  size: z.number().positive(),
  /** Turn of the tile grid in degrees. */
  angle: z.number().default(0),
  color: hex,
  joint: hex,
  /** 0 = matt, 1 = polished. */
  gloss: z.number().min(0).max(1),
  /** Two inlay lines along the walls: distance, width, distance, width. */
  lines: z
    .tuple([z.number(), z.number(), z.number(), z.number()])
    .default([0, 0, 0, 0]),
  lineColor: hex.default('#000000'),
  /** Coloured strip along the walls: distance, width. */
  strip: pair.default([0, 0]),
  stripColor: hex.default('#000000'),
  /** Radius of an eight-point star outline in the middle of the room, 0 = none. */
  star: z.number().default(0),
  /** Share of darker tiles in between, 0 = none. */
  dark: z.number().min(0).max(1).default(0),
  darkColor: hex.default('#000000'),
  /** Inlaid border that steps in at the corners, with linked squares there: distance from the wall, 0 = none. */
  steps: z.number().min(0).default(0),
  /** Row of inlaid diamonds down the middle of a corridor: spacing, 0 = none. */
  diamonds: z.number().min(0).default(0),
  /** Short strips at right angles to both long walls of a corridor: spacing (0 = none), distance from the wall, length. */
  ticks: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  /** The inlay lines make closed rectangles of this length along a corridor, 0 = they run through. */
  panels: z.number().min(0).default(0),
  /** One line along each wall of a corridor that runs to the middle and crosses the other one: from crossing to crossing (0 = none), distance from the wall. */
  knots: pair.default([0, 0]),
});
const wallStyle = z.strictObject({
  /** `flowers` = white tiles over blue-striped ones, with a blue flower border. */
  type: z.enum(['paint', 'ceramic', 'fabric', 'flowers']),
  upper: hex,
  lower: hex,
  /** Height of the lower colour, 0 = none. */
  dado: z.number().min(0),
  skirting: hex,
});
const lightStyle = z.strictObject({
  /** Spacing, half size and shift from the room centre, along u and v. */
  pitch: pair,
  half: pair,
  offset: pair,
  /** Brightness on the floor in the middle of the room, 1 = very bright. */
  level: z.number().positive(),
  tint: hex,
  round: z.boolean().default(false),
});
const windowStyle = z.strictObject({
  pitch: z.number().positive(),
  width: z.number().min(0),
  sill: z.number(),
  head: z.number(),
  /** Panes next to each other. */
  bars: z.number().int().default(1),
  depth: z.number().default(0.3),
  frame: hex.default('#222222'),
  /** Height of a pointed top, 0 = square. */
  arch: z.number().default(0),
  /** An opening of an arcade: no frame and no glass. */
  open: z.boolean().default(false),
  /** Round instead of pointed top, with bars like a fan. */
  round: z.boolean().default(false),
  frosted: z.boolean().default(false),
  /** Cream roller blind under the arch: how far down it may hang, as a share of the window; each hangs a little differently. */
  blind: z.number().min(0).max(1).default(0),
});
const cellFields = z.strictObject({
  floor: z.string(),
  wall: z.string(),
  /** `groove` = flat, with a black groove and small lamps along the walls; `beams` = white beams crossing each other. */
  ceiling: z.enum(['tiles', 'gypsum', 'coffers', 'slab', 'groove', 'beams']),
  height: z.number().positive(),
  light: z.string(),
  /** Window style; default is the block's own. */
  window: z.string().optional(),
  /** Free wall (m) kept in the middle of the front wall for the board or screen. */
  board: z.number().optional(),
  /** Ceiling air conditioners. */
  ac: z.number().int().optional(),
  /** Glass towards the corridor: `glazing` = black framed, `counter` = shop window over a low tiled wall, `frosted` = green frosted sheets without a frame. */
  front: z.enum(['wall', 'glazing', 'counter', 'frosted']).optional(),
  /** Wall behind the stairs. */
  feature: z.enum(['none', 'brick']).optional(),
  /** Radius of a dome over the middle, and height of the gallery round the hall. */
  dome: z.number().optional(),
  gallery: z.number().optional(),
  ceilingColor: hex.optional(),
});
/** Applied after a block's own values are laid over the general ones. */
const CELL_DEFAULTS = {
  board: 0,
  ac: 0,
  front: 'wall',
  feature: 'none',
  dome: 0,
  gallery: 0,
  ceilingColor: '#ecebe6',
} as const;
const partial = cellFields.partial();
const building = z
  .strictObject({
    window: z.string(),
    wood: hex,
    door: hex,
    /** Turquoise tile frieze under balconies. */
    frieze: z.boolean().default(false),
    /** Rails of the flights: turned wood, or round steel posts and bars. */
    stairRail: z.enum(['wood', 'steel']).default('wood'),
    /** Leaves of the room doors: brown panels, or yellow wood with a tall arched pane. */
    leaf: z.enum(['wood', 'arched']).default('wood'),
    /** Between hall and corridor: a wooden frame, a black one with glass leaves folded back, or nothing. */
    portals: z.enum(['wood', 'glass', 'none']).default('wood'),
  })
  .catchall(partial);

/** Columns, glass front and cafe zones of a big open hall; metres from the middle of its room. */
const structure = z.strictObject({
  note: z.string().optional(),
  floors: z.array(z.string()).min(1),
  /** Middle of columns, counter and menu board, from the middle of the room along u. */
  shift: z.number().default(0),
  size: z.number().min(0.3).max(1.2),
  u: z.array(z.number()),
  v: z.array(z.number()),
  extra: z.array(pair).default([]),
  front: z
    .strictObject({
      openings: z.array(z.tuple([z.number(), z.number().min(1.4)])),
      height: z.number().positive(),
    })
    .optional(),
  /** Ceiling lights of the open room, which also light the hall. */
  light: z.string(),
  /** Lamps seen in the ceiling of the hall, set between its beams; default is `light`. */
  hallLight: z.string().optional(),
  /** Beams under the ceiling of the hall along the column lines: width and drop. */
  beam: pair,
  /** Floor areas with a finish of their own, along u and along v; mirrored to all four corners unless `once`. */
  zones: z
    .array(
      z.strictObject({
        u: pair,
        v: pair,
        floor: z.string(),
        once: z.literal(true).optional(),
      }),
    )
    .default([]),
  /**
   * Thin menu board hanging over the counter and a row of round ceiling lamps: distance of
   * each from the middle of the counter along u, underside of the board, length of the row.
   */
  menu: z
    .strictObject({
      out: z.number(),
      height: z.number().min(2.1),
      lamps: z.number(),
      length: z.number().positive(),
    })
    .optional(),
  /** Carved wooden balcony on the atrium rail of the floor above. */
  balcony: z.boolean().default(false),
});
/** Glass panel in the ceiling over every opening in the floor below it. */
const skylight = z.strictObject({
  note: z.string().optional(),
  /** Floor whose ceiling has it. */
  floor: z.string(),
  /** Free ceiling between the edge of the opening and the glass (m). */
  inset: z.number().min(0),
  /** Distance between the glazing bars (m), about. */
  bars: z.number().positive(),
});
/** Panelled reception front flush with a wall, wall clock and door mats of an entrance hall. */
const reception = z.strictObject({
  note: z.string().optional(),
  floor: z.string(),
  side: z.enum(['u0', 'u1', 'v0', 'v1']),
  /** Start and length along the wall, from its low end. */
  panel: pair,
  height: z.number().positive(),
  /** Windows in the panelling: middle from its start, width. */
  windows: z.array(pair),
  /** Boarded front; `false` = only the service window with its shelf in the painted wall. */
  boarded: z.boolean().default(true),
  /** Words on the hanging sign. */
  words: z.string().default('OFFICES'),
  /** Middle of the hanging sign along the wall, from its low end. */
  sign: z.number(),
  /** Middle of the hall's water cooler along the same wall, from its low end. */
  cooler: z.number(),
  /** Side whose gallery edge carries the clock. */
  clock: z.enum(['u0', 'u1', 'v0', 'v1']),
  /** Door mat: along the door and into the room. */
  mat: pair,
});
/** The one room of a block with a carved double door and a mat before it. */
const carvedDoor = z.strictObject({
  note: z.string().optional(),
  space: z.string(),
  /** Mat along the wall and away from it (m), and its colour. */
  mat: pair,
  color: z.string(),
});
/** Row of wooden lockers flat against a corridor wall. */
const lockers = z.strictObject({
  note: z.string().optional(),
  floor: z.string(),
  side: z.enum(['v0', 'v1']),
  /** Start and length along the wall, in the building's own frame (m). */
  at: pair,
  depth: z.number().min(0.2).max(0.5),
  height: z.number().min(1).max(2.2),
});
/** A framed picture or plaque on a wall of a hall or corridor. All are invented and drawn in rooms-signs.ts. */
const picture = z.strictObject({
  floor: z.string(),
  side: z.enum(['u0', 'u1', 'v0', 'v1']),
  room: z.enum(['hall', 'corridor']),
  show: z.enum(PICTURE_IDS),
  /** Middle of each copy along the wall, in the building's own frame, and above the floor (m). */
  at: z.array(z.number()).min(1),
  height: z.number().positive(),
});
/**
 * A sign with the words of the real one. It hangs at `at` (the block's own u and v) and faces
 * away from `side`; `hang` lets it down from the ceiling on two rods, without it it is flat on
 * that side's wall. A line break starts a second, smaller line.
 */
const wordSign = z.strictObject({
  floor: z.string(),
  at: z.tuple([z.number(), z.number()]),
  side: z.enum(['u0', 'u1', 'v0', 'v1']),
  text: z.string().min(1),
  /** Width, and middle above the floor (m). */
  width: z.number().positive(),
  height: z.number().positive(),
  hang: z.boolean().default(false),
  color: z.string().default('#1c4f8c'),
  ink: z.string().default('#f4f6f8'),
});
/** A row of framed prints on every free stretch of the named walls. */
const prints = z.strictObject({
  note: z.string().optional(),
  floors: z.array(z.string()).min(1),
  room: z.enum(['hall', 'corridor']),
  sides: z.array(z.enum(['u0', 'u1', 'v0', 'v1'])).min(1),
  /** Also on the walls of labs left and right of their door. */
  labs: z.boolean().default(false),
  /** Along u nothing hangs beyond this place. */
  until: z.number().optional(),
  /** They take turns along the wall. */
  shows: z.array(z.enum(PICTURE_IDS)).min(1),
  /** From middle to middle, and the middle above the floor (m). */
  every: z.number().min(0.6),
  height: z.number().positive(),
});
/** Stair and gallery of a two-storey entrance hall; the fields are explained in src/systems/grand-stair.ts. */
const stair = z.strictObject({
  note: z.string(),
  confidence: z.literal('estimated'),
  floor: z.string(),
  side: z.enum(['v0', 'v1']),
  width: z.number().min(1.4),
  tread: z.number().min(0.25).max(0.4),
  risers: z.tuple([z.number().int().min(3), z.number().int().min(2)]),
  landing: pair,
  sideRun: z.number().positive(),
  bridge: pair,
  front: z.number().min(1),
  corner: z.number().min(0),
  /** Window styles over the landing and behind the gallery; sill and head count from there. */
  windows: z.strictObject({ landing: z.string(), gallery: z.string() }),
});
const place = z.tuple([z.number(), z.number()]);
/** Open terraces in the facade; the fields are explained in src/systems/terrace.ts. */
const terrace = z
  .strictObject({
    note: z.string(),
    confidence: z.literal('estimated'),
    floors: z.array(z.string()).min(1),
    /** From floor to floor, for the block model (a test compares it with the rooms). */
    storey: z.number().positive(),
    edge: z.tuple([place, place]),
    recess: place,
    back: z.number().min(0),
    height: z.number().min(2.4),
    balcony: z.array(place),
    out: z.number().min(1),
    parapet: z.number().min(1),
    door: z.number(),
    width: z.number().min(1.4),
    columns: z.array(z.number()),
    column: place,
    pots: z.array(place),
  })
  .refine((t) => t.balcony.length === t.floors.length, 'one balcony a floor');
/** Curved stair in an opening of the hall; the fields are explained in src/systems/curved-stair.ts. */
const curve = z
  .strictObject({
    note: z.string(),
    confidence: z.literal('estimated'),
    floor: z.string(),
    width: z.number().min(1.2),
    risers: z.number().int().min(8),
    tread: z.number().min(0.25).max(0.4),
    radius: z.number().positive(),
    straight: z.number().min(0),
    gap: z.number().min(0),
    turned: z.boolean().optional(),
    marble: z.boolean().optional(),
  })
  .refine((c) => c.radius > c.width, 'the inner side needs steps too')
  .refine(
    (c) => c.risers * c.tread - c.straight < c.radius * 2.4,
    'the arc turns too far',
  );
/** Second staircase, from the end of a corridor up to a door; see `ExitStairs` in src/systems/interior.ts. */
const exitStairs = z.strictObject({
  note: z.string(),
  confidence: z.literal('estimated'),
  from: z.string(),
  run: z.number().min(3),
  landing: z.number().min(1),
});
/** Railed openings and flights in the middle of a wide corridor; the fields are explained in src/systems/corridor-wells.ts. */
const wells = z.strictObject({
  note: z.string(),
  confidence: z.literal('estimated'),
  floor: z.string(),
  width: z.number().min(1.6).max(4),
  openings: z.array(place),
  stairs: z.array(
    z.strictObject({
      top: z.number(),
      down: z.union([z.literal(1), z.literal(-1)]),
      run: z.number().min(3),
      risers: z.number().int().min(8),
      end: z.number(),
    }),
  ),
});
const schema = z.strictObject({
  note: z.string(),
  confidence: z.literal('placeholder'),
  atriums: z.record(z.string(), z.array(z.string())),
  swingDoors: z
    .strictObject({ note: z.string(), blocks: z.array(z.string()) })
    .default({ note: '', blocks: [] }),
  structures: z.record(z.string(), structure).default({}),
  skylights: z.record(z.string(), skylight).default({}),
  receptions: z.record(z.string(), reception).default({}),
  lockers: z.record(z.string(), z.array(lockers)).default({}),
  carvedDoors: z.record(z.string(), carvedDoor).default({}),
  pictures: z.record(z.string(), z.array(picture)).default({}),
  prints: z.record(z.string(), prints).default({}),
  signs: z.record(z.string(), z.array(wordSign)).default({}),
  stairs: z.record(z.string(), stair).default({}),
  terraces: z.record(z.string(), terrace).default({}),
  curves: z.record(z.string(), curve).default({}),
  exitStairs: z.record(z.string(), exitStairs).default({}),
  wells: z.record(z.string(), z.array(wells)).default({}),
  floors: z.record(z.string(), floorStyle),
  walls: z.record(z.string(), wallStyle),
  lights: z.record(z.string(), lightStyle),
  windows: z.record(z.string(), windowStyle),
  kinds: z.record(z.string(), cellFields),
  buildings: z.record(z.string(), building),
});

export type FloorStyle = z.infer<typeof floorStyle>;
export type WallStyle = z.infer<typeof wallStyle>;
export type LightStyle = z.infer<typeof lightStyle>;
export type WindowStyle = z.infer<typeof windowStyle>;
type CellFields = z.infer<typeof cellFields>;
export type CellStyle = Required<CellFields>;
export interface BlockStyle {
  window: string;
  wood: string;
  door: string;
  frieze: boolean;
  stairRail: 'wood' | 'steel';
  portals: 'wood' | 'glass' | 'none';
  leaf: 'wood' | 'arched';
}
export type Lockers = z.infer<typeof lockers>;
export type HallLook = z.infer<typeof structure>;
export type RoomStyles = z.infer<typeof schema>;

/** Throws with the offending path when the table is wrong or names an unknown style. */
export function parseRoomStyles(input: unknown): RoomStyles {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(
      `data/details/interiors.json: ${result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`,
    );
  const s = result.data;
  const known = (
    list: Record<string, unknown>,
    name: string | undefined,
    path: string,
  ) => {
    if (name !== undefined && !(name in list))
      throw new Error(
        `data/details/interiors.json: ${path} names unknown style "${name}"`,
      );
  };
  const cell = (c: Partial<CellFields>, path: string) => {
    known(s.floors, c.floor, `${path}.floor`);
    known(s.walls, c.wall, `${path}.wall`);
    known(s.lights, c.light, `${path}.light`);
    known(s.windows, c.window, `${path}.window`);
  };
  for (const [k, c] of Object.entries(s.kinds)) cell(c, `kinds.${k}`);
  for (const [id, h] of Object.entries(s.structures)) {
    h.zones.forEach((q, i) =>
      known(s.floors, q.floor, `structures.${id}.zones.${i}.floor`),
    );
    known(s.lights, h.light, `structures.${id}.light`);
    known(s.lights, h.hallLight, `structures.${id}.hallLight`);
  }
  for (const [id, h] of Object.entries(s.stairs))
    for (const [k, w] of Object.entries(h.windows))
      known(s.windows, w, `stairs.${id}.windows.${k}`);
  for (const [id, b] of Object.entries(s.buildings)) {
    known(s.windows, b.window, `buildings.${id}.window`);
    for (const [k, c] of Object.entries(b))
      if (typeof c === 'object') {
        // A kind, "kind@floor", or the id of one room of this block.
        if (!k.startsWith(`${id}-`))
          known(s.kinds, k.split('@')[0], `buildings.${id}`);
        cell(c, `buildings.${id}.${k}`);
      }
  }
  return s;
}

export const ROOM_STYLES: RoomStyles = parseRoomStyles(table);

export function blockStyle(buildingId: string): BlockStyle {
  const b = ROOM_STYLES.buildings[buildingId];
  if (!b)
    throw new Error(
      `data/details/interiors.json: no style for building ${buildingId}`,
    );
  return b;
}

/**
 * The finish of one space: the block's own version of the kind over the general one, then
 * what `buildings` says for "kind@floor" and for the room itself (both optional).
 * @example cellStyle('F', 'classroom').floor // 'cream_plain'
 */
export function cellStyleOf(
  buildingId: string,
  kind: string,
  floorId?: string,
  spaceId?: string,
): CellStyle {
  const block = ROOM_STYLES.buildings[buildingId];
  const base = ROOM_STYLES.kinds[kind];
  if (!block || !base)
    throw new Error(
      `data/details/interiors.json: no style for ${buildingId} ${kind}`,
    );
  const merged = { ...CELL_DEFAULTS, ...base };
  for (const key of [kind, `${kind}@${floorId}`, spaceId ?? '']) {
    const own = block[key];
    if (typeof own === 'object') Object.assign(merged, own);
  }
  return { ...merged, window: merged.window ?? block.window };
}
