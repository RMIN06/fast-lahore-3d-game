import { z } from 'zod';

const text = z.string().trim().min(1);
const number = z.number().finite();
const positive = number.positive();
export const confidenceSchema = z.enum([
  'measured',
  'traced',
  'estimated',
  'placeholder',
]);
export const vec2Schema = z.tuple([number, number]);
export const vec3Schema = z.tuple([number, number, number]);
export const polygonSchema = z.array(vec2Schema).min(3);
const box = z.tuple([number, number, positive, positive]);
const provenance = { source: text.optional(), notes: text.optional() };
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM (24 hour)');

export const spaceSchema = z.strictObject({
  id: text,
  code: text.optional(),
  name: text,
  kind: z.enum([
    'classroom',
    'lab',
    'office',
    'common_room',
    'washroom',
    'prayer_room',
    'library',
    'cafe',
    'auditorium',
    'seminar_hall',
    'medical',
    'recreation',
    'parking',
    'open_seating',
    'student_centre',
    'shop',
    'stairs',
    'other',
  ]),
  /** `hall`: no room of its own but a corner of the upstairs hall behind plain boards. */
  side: z.enum(['left', 'right', 'front', 'middle', 'back', 'hall']).optional(),
  order: number.int().nonnegative().optional(),
  /** Length along the corridor compared with its neighbours (default 1). */
  share: positive.optional(),
  /**
   * Which end of the building, seen from the entrance hall along the longest wall: `low` or
   * `high`. Without it the generator picks. A `back` room with a `depth` stands at that wall.
   */
  half: z.enum(['low', 'high']).optional(),
  /** Only a `back` room: its length across the building (m); what is left over stays open floor. */
  depth: positive.optional(),
  /** A bay without a front wall and without a door, open to its corridor. */
  openFront: z.literal(true).optional(),
  /** Only an open bay: width of a railed eight-sided opening in its middle, down to the floor below (m). */
  well: positive.optional(),
  /**
   * What people sit on in a hall, if not on theatre seats. `long_desks` is for classrooms:
   * rows of padded seats behind closed desks, and the boards on the wall with the door.
   */
  seating: z
    .enum([
      'seminar_desks',
      'wooden_chairs',
      'long_desks',
      'machines',
      'round_tables',
      'water_benches',
      'long_tables',
    ])
    .optional(),
  /** What the real sign at the door says, where that is not the code. */
  plate: text.optional(),
  /**
   * Middle of the door along the front of a room, 0 to 1 (default 0.5). A `back` room with a
   * `depth` has its door on the way beside it unless this is given.
   */
  doorAt: number.min(0.1).max(0.9).optional(),
  polygon: polygonSchema.optional(),
  /** Most seats in a hall with a `seating`; the number of computers in a lab. */
  capacity: number.int().nonnegative().optional(),
  confidence: confidenceSchema,
  ...provenance,
});
export const connectorSchema = z.strictObject({
  id: text,
  kind: z.enum(['stairs', 'lift']),
  position: vec2Schema.nullable(),
  connects: z.array(text).min(1),
});
export const floorSchema = z.strictObject({
  id: text,
  level: number.int(),
  height: positive.optional(),
  label: text,
  /**
   * `corridor_spine`: one corridor with rooms on both sides. `corridor_ring`: two
   * corridors joined at the far end; `left` and `right` rooms at the windows, `middle`
   * ones between them (two with the same `order` stand back to back, the first one
   * opens to the right). In an `open_hall`, `back` rooms stand behind a wall in a row
   * across the end away from the entrance; the first of the others fills the rest.
   */
  layout: z.enum([
    'corridor_spine',
    'corridor_ring',
    'open_hall',
    'parking',
    'custom',
  ]),
  spaces: z.array(spaceSchema),
  connectors: z.array(connectorSchema),
  glb: text
    .refine(
      (value) =>
        value.startsWith('/models/') &&
        value.endsWith('.glb') &&
        !value.includes('..'),
      'Expected a shipped /models/*.glb path',
    )
    .optional(),
});
/**
 * A passage inside from an upstairs or basement corridor of this block to the corridor of
 * another one. Where exactly follows from the two layouts (src/systems/links.ts).
 */
export const linkSchema = z.strictObject({
  id: text,
  floor: text,
  to: text,
  toFloor: text,
  /** What the sign over the way says, in this block and in the other one. */
  signs: z.tuple([text, text]),
  /**
   * Set when the passage turns outside this block: it leaves the end of the corridor,
   * runs beside the outside wall (`gap` m away, `width` m wide) and enters the other
   * block through the wall it meets. `windows` is a window style for its open side.
   */
  bend: z
    .strictObject({
      width: z.number().min(1.6).max(4),
      gap: z.number().min(0).max(3),
      windows: text.optional(),
    })
    .optional(),
  confidence: confidenceSchema,
  ...provenance,
});
export const buildingSchema = z.strictObject({
  id: text,
  label: text,
  aliases: z.array(text),
  footprint: polygonSchema.nullable(),
  schematicBoxPx: box.optional(),
  features: z.array(text).optional(),
  entries: z.array(
    z.strictObject({
      id: text,
      position: vec2Schema.nullable(),
      floor: text,
      kind: z.enum(['main', 'side', 'stair', 'ramp']),
      label: text.optional(),
      confidence: confidenceSchema.optional(),
      notes: text.optional(),
    }),
  ),
  /** Point on the facade behind which the entrance hall lies, where that is not the main entrance. */
  hallAt: vec2Schema.optional(),
  /** Between the walls of its corridors (m); default is `meta.defaults.corridorWidth`. */
  corridorWidth: number.min(2).max(8).optional(),
  floors: z.array(floorSchema).min(1),
  links: z.array(linkSchema).optional(),
  // Confidence in the floor count itself (A and E upper floors are unknown).
  floorsConfidence: confidenceSchema.optional(),
  roomCodePrefix: text.optional(),
  confidence: confidenceSchema,
  ...provenance,
});
export const campusSchema = z.strictObject({
  mapNotes: z
    .strictObject({
      benches: text,
      entryPoints: text,
      roomBlockClassNames: z.record(text, text),
    })
    .optional(),
  meta: z.strictObject({
    name: text,
    origin: text,
    geo: z
      .strictObject({
        lat: number.min(-90).max(90),
        lng: number.min(-180).max(180),
        rotationDeg: number,
      })
      .optional(),
    calibration: z
      .strictObject({
        method: text,
        metersPerPixel: positive.optional(),
        refs: z.array(text),
        residualPct: number.nonnegative().optional(),
        date: z.iso.date(),
      })
      .optional(),
    defaults: z.strictObject({
      floorHeight: positive,
      basementHeight: positive,
      wallThickness: positive,
      corridorWidth: positive,
      doorWidth: positive,
      doorHeight: positive,
      boundaryWallHeight: positive.optional(),
      gateWidth: positive.optional(),
    }),
    schematicMap: z.strictObject({
      file: text,
      sizePx: z.tuple([positive.int(), positive.int()]),
      northDirection: text.optional(),
      author: text.optional(),
      notToScale: z.boolean().optional(),
    }),
    officialAreaAcres: positive.optional(),
    notes: text.optional(),
    mapToWorld: z
      .strictObject({
        originPx: vec2Schema,
        originGate: text,
        formula: text,
        assumption: text,
        status: text,
      })
      .optional(),
  }),
  // The supplied seed has unresolved geometry. Curated-mode validation rejects nulls.
  boundary: z.strictObject({
    polygon: polygonSchema.nullable(),
    confidence: confidenceSchema,
  }),
  gates: z.array(
    z.strictObject({
      id: text,
      label: text,
      position: vec2Schema.nullable(),
      heading: number.optional(),
      schematicPx: vec2Schema.optional(),
      opens: z
        .strictObject({
          days: z
            .array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']))
            .optional(),
          fromTime: time.optional(),
          toTime: time.optional(),
        })
        .optional(),
      confidence: confidenceSchema,
      ...provenance,
    }),
  ),
  buildings: z.array(buildingSchema),
  areas: z.array(
    z.strictObject({
      id: text,
      label: text,
      kind: z.enum([
        'lawn',
        'ground',
        'court',
        'parking',
        'path',
        'road',
        'plaza',
        'shop',
        'cafe',
        'masjid',
        'prayer',
        'water_feature',
        'other',
      ]),
      polygon: polygonSchema.nullable(),
      schematicBoxPx: box.optional(),
      surface: z
        .enum(['grass', 'asphalt', 'paving', 'clay', 'turf', 'concrete'])
        .optional(),
      /** What is said at the counter of a shop: a file of data/dialogue. */
      dialogue: text.optional(),
      confidence: confidenceSchema,
      ...provenance,
    }),
  ),
  // CAMPUS_SPEC names PropGroup but provides no contract; never silently accept opaque placement data.
  props: z
    .array(z.never())
    .max(0, 'PropGroup contract is undefined; see OPEN_QUESTIONS'),
  departments: z.array(
    z.strictObject({
      id: text,
      name: text,
      buildingIds: z.array(text).min(1),
      spawnAnchor: text,
      aliases: z.array(text),
      notes: text.optional(),
    }),
  ),
  anchors: z.array(
    z.strictObject({
      id: text,
      kind: z.enum(['spawn', 'seat', 'interact', 'npc_wp', 'camera']),
      position: vec3Schema.nullable(),
      heading: number.optional(),
      refs: z.array(text).optional(),
      confidence: confidenceSchema.optional(),
      notes: text.optional(),
    }),
  ),
});
