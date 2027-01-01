import { z } from 'zod';
import table from '../../data/details/halls.json';
import type { FurnitureKind } from './fixtures';

// Furniture of the big halls that no room layout fills (data/details/halls.json).
// Pure data, checked when it is first used. Coordinates are those of the building.

const point = z.tuple([z.number(), z.number()]);
const FACES = { 'u+': [1, 0], 'u-': [-1, 0], 'v+': [0, 1], 'v-': [0, -1] };

const piece = z
  .strictObject({
    model: z.string().min(1),
    at: point,
    /** Where somebody looks who sits on it or stands behind it. */
    face: z.enum(['u+', 'u-', 'v+', 'v-']),
    n: z.number().int().min(2).optional(),
    step: point.optional(),
    /** Three chairs on both long sides of a table, with this name. */
    chairs: z.string().min(1).optional(),
    /** Four red chairs around a round table, with this name. */
    around: z.string().min(1).optional(),
    /** A seat with this name. */
    sit: z.string().min(1).optional(),
  })
  .refine((p) => (p.n === undefined) === (p.step === undefined), {
    message: '`n` and `step` belong together',
  });
const schema = z.strictObject({
  note: z.string(),
  confidence: z.enum(['placeholder', 'estimated', 'confirmed']),
  halls: z.array(
    z.strictObject({
      building: z.string(),
      floor: z.string(),
      room: z.string().optional(),
      /** Lines people walk along; nothing stands there. */
      ways: z.array(z.tuple([point, point])),
      pieces: z.array(piece),
    }),
  ),
});

export const HALLS = schema.parse(table).halls;

export interface HallPiece {
  model: FurnitureKind;
  u: number;
  v: number;
  /** Direction it looks. */
  du: number;
  dv: number;
  room?: string | undefined;
  /** Name of the seat, when one can sit on it. */
  sit?: string | undefined;
  /** How much a loose chair is moved and turned. */
  loose?: true;
  tint?: string;
}

/** Chairs along a table for three, and how far from its middle (m). */
const CHAIRS = [-0.58, 0, 0.58],
  CHAIR_OUT = 0.8,
  ROUND_OUT = 0.95;

/** Every piece of the hall on this floor, chairs of the tables included. */
export function hallPieces(
  buildingId: string,
  floorId: string,
  models: readonly FurnitureKind[],
): HallPiece[] {
  const known = (name: string): FurnitureKind => {
    const model = models.find((m) => m === name);
    if (!model) throw new Error(`data/details/halls.json: no model "${name}"`);
    return model;
  };
  return HALLS.filter(
    (h) => h.building === buildingId && h.floor === floorId,
  ).flatMap(({ room, pieces }) =>
    pieces.flatMap((p) =>
      Array.from({ length: p.n ?? 1 }, (_, i): HallPiece[] => {
        const [du, dv] = FACES[p.face] as [number, number];
        const u = p.at[0] + i * (p.step?.[0] ?? 0),
          v = p.at[1] + i * (p.step?.[1] ?? 0);
        const chairs = [-1, 1].flatMap((s) =>
          CHAIRS.map((k): HallPiece => ({
            model: 'chair_bent',
            u: u + du * s * CHAIR_OUT - dv * k,
            v: v + dv * s * CHAIR_OUT + du * k,
            du: -du * s,
            dv: -dv * s,
            room,
            sit: p.chairs,
            loose: true,
          })),
        );
        const round = Object.values(FACES).map(([a, b]): HallPiece => ({
          model: 'chair_bent',
          u: u + a! * ROUND_OUT,
          v: v + b! * ROUND_OUT,
          du: -a!,
          dv: -b!,
          room,
          sit: p.around,
          loose: true,
          tint: '#b01020',
        }));
        return [
          { model: known(p.model), u, v, du, dv, room, sit: p.sit },
          ...(p.chairs ? chairs : []),
          ...(p.around ? round : []),
        ];
      }).flat(),
    ),
  );
}
