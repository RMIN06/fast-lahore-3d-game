import { buildingMasses, edgeOutward } from '../systems/campus-geometry';
import { centroid } from '../systems/geometry-utils';
import type { Campus, Vec2 } from '../types/campus';

// The campus plan as a small model: every block is pushed up from its real outline, so
// the map stays north-up and to scale but reads like an architect's model.

/** Map metres a block is raised: a base plus a little for each floor. */
const BASE = 4,
  PER_FLOOR = 2.6;

export interface MapWall {
  points: Vec2[];
  /** 0 = edge-on, 1 = facing the viewer (south). */
  facing: number;
}
export interface MapBlock {
  id: string;
  label: string;
  rise: number;
  /** The outline on the ground, not pushed up: the mini-map is flat. */
  plan: Vec2[];
  middle: Vec2;
  roof: Vec2[];
  walls: MapWall[];
  /** Middle of the roof, for the sign. */
  sign: Vec2;
}

/** How far south a block reaches: nearer blocks are drawn over the ones behind. */
const south = (block: MapBlock) =>
  Math.max(...block.roof.map((p) => p[1] + block.rise));
const raise = ([x, z]: Vec2, by: number): Vec2 => [x, z - by];

export function mapBlocks(campus: Campus): MapBlock[] {
  return buildingMasses(campus)
    .map((mass) => {
      const rise = BASE + PER_FLOOR * mass.aboveGround;
      const plan = mass.footprint;
      const walls = plan.flatMap((a, i): MapWall[] => {
        const b = plan[(i + 1) % plan.length]!;
        const facing = edgeOutward(plan, i)[1];
        return facing > 0.05
          ? [{ points: [a, b, raise(b, rise), raise(a, rise)], facing }]
          : [];
      });
      return {
        id: mass.id,
        label: mass.label,
        rise,
        plan,
        middle: centroid(plan),
        roof: plan.map((p) => raise(p, rise)),
        // Walls further north are drawn first.
        walls: walls.sort((p, q) => p.points[0]![1] - q.points[0]![1]),
        sign: raise(centroid(plan), rise),
      };
    })
    .sort((a, b) => south(a) - south(b));
}

/** Left, top, width and height that show the whole campus. */
export function mapFrame(
  campus: Campus,
  pad = 9,
): [number, number, number, number] {
  const all = [
    ...(campus.boundary.polygon ?? []),
    ...campus.areas.flatMap((a) => a.polygon ?? []),
    ...campus.buildings.flatMap((b) => b.footprint ?? []),
    ...campus.gates.flatMap((g) => (g.position ? [g.position] : [])),
  ];
  const xs = all.map((p) => p[0]),
    zs = all.map((p) => p[1]);
  const left = Math.min(...xs) - pad,
    top = Math.min(...zs) - pad;
  return [left, top, Math.max(...xs) + pad - left, Math.max(...zs) + pad - top];
}

/** One pin where several goals fall on one spot ("Show the way" to a place of the task). */
export function onePin(goals: readonly (readonly [number, number])[]): Vec2[] {
  return [
    ...new Map(goals.map(([x, z]): [string, Vec2] => [`${x}:${z}`, [x, z]])),
  ].map(([, at]) => at);
}

/** Where the active task wants you to go ("space:C-1-CS1", "area:…", …), at most `most`. */
export function mapGoals(
  campus: Campus,
  places: readonly string[],
  most = 6,
): Vec2[] {
  const found = new Map<string, Vec2>();
  for (const place of places) {
    const [kind, id = ''] = place.split(':');
    const building = kind === 'space' ? id.split('-')[0] : id;
    let at: Vec2 | null | undefined;
    if (kind === 'space' || kind === 'building') {
      const plan = campus.buildings.find((b) => b.id === building)?.footprint;
      at = plan && centroid(plan);
    } else if (kind === 'area') {
      const plan = campus.areas.find((a) => a.id === id)?.polygon;
      at = plan && centroid(plan);
    } else if (kind === 'gate') {
      at = campus.gates.find((g) => g.id === id)?.position;
    }
    if (at) found.set(kind === 'space' ? `building:${building}` : place, at);
  }
  return onePin([...found.values()]).slice(0, most);
}
