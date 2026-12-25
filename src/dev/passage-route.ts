import { toWorld } from '../systems/interior';
import type { InteriorLayout, LinkEnd, Rect } from '../systems/interior';

/** The way through one passage between two blocks, for tests: feet positions, corner by corner. */
export interface PassageRoute {
  id: string;
  /** From the block that builds the passage to the other one; the height is that of the floor there. */
  points: [number, number, number][];
}

/** Straight behind an end, `deep` m into its block and `aside` along the wall. */
function behind(
  l: InteriorLayout,
  end: LinkEnd,
  deep: number,
  aside: number,
): [number, number, number] {
  const { side, way, from, to } = end,
    long = side.startsWith('u');
  const mid = (from + to) / 2 + aside,
    into = side.endsWith('0') ? 1 : -1,
    row = !way ? 0 : long ? way.u1 - way.u0 : way.v1 - way.v0,
    at = l.interior[side] + into * (row + deep);
  const [x, z] = long ? toWorld(l.frame, at, mid) : toWorld(l.frame, mid, at);
  return [x, end.position[1], z];
}

/** Every passage of the campus, walked `aside` m beside its middle line. */
export function passageRoutes(
  layouts: readonly InteriorLayout[],
  aside = 0,
): PassageRoute[] {
  return layouts.flatMap((l) =>
    l.links.flatMap((near): PassageRoute[] => {
      const { legs, mouth } = near;
      if (!legs || !mouth) return [];
      const far = layouts.find((x) => x.buildingId === near.leads.buildingId)!,
        end = far.links.find((x) => x.id === near.id)!;
      const on = (u: number, v: number, i: number) => {
        const [x, z] = toWorld(l.frame, u, v);
        return [x, near.position[1] + legs[i]!.rise, z] as [
          number,
          number,
          number,
        ];
      };
      const mids = legs.map(({ rect }) => [
        (rect.u0 + rect.u1) / 2,
        (rect.v0 + rect.v1) / 2,
      ]) as [number, number][];
      // Where two pieces meet one turns in the middle of both.
      const corners = legs.slice(1).map((_, i) => {
        const { rect } = legs[i]!;
        const alongU = rect.u1 - rect.u0 > rect.v1 - rect.v0;
        return alongU
          ? on(mids[i + 1]![0], mids[i]![1], i)
          : on(mids[i]![0], mids[i + 1]![1], i + 1);
      });
      if (legs.length > 1) {
        const m = (mouth.from + mouth.to) / 2,
          i = legs.length - 1;
        corners.push(
          mouth.side.startsWith('v')
            ? on(m, mids[i]![1], i)
            : on(mids[i]![0], m, i),
        );
      }
      return [
        {
          id: near.id,
          points: [
            behind(l, near, 1.2, aside),
            ...corners,
            behind(far, end, 4, aside),
          ],
        },
      ];
    }),
  );
}

/** Ways over the second staircase of a block: out of the door at its top, and round its rails into the hall. */
export function exitRoutes(
  layouts: readonly InteriorLayout[],
  aside = 0,
): PassageRoute[] {
  return layouts.flatMap((l): PassageRoute[] => {
    const { exit, doors, interior } = l;
    if (!exit) return [];
    const { rect: r, y0, y1 } = exit,
      mid = (r.v0 + r.v1) / 2 + aside;
    const on = (u: number, v: number, y: number): [number, number, number] => {
      const [x, z] = toWorld(l.frame, u, v);
      return [x, y, z];
    };
    const top = (r.u1 + interior.u1) / 2,
      up = [on(r.u0 - 5, mid, y0), on(r.u0 - 0.6, mid, y0), on(top, mid, y1)];
    const beside = l.floors
      .find((f) => f.floorId === exit.toFloor)!
      .ways!.find((w) => w.u1 > r.u1)!;
    // The door is not quite in line with the stairs.
    const gate = (d: Rect) => Math.min(Math.max(mid, d.v0 + 0.6), d.v1 - 0.6);
    // The free side of the opening.
    const free =
        beside.v1 - r.v1 > r.v0 - beside.v0
          ? (beside.v1 + r.v1) / 2
          : (beside.v0 + r.v0) / 2,
      out = doors.find((d) => d.vestibule.u0 >= interior.u1 - 0.01);
    return [
      {
        id: `${l.buildingId}:stairs-hall`,
        points: [
          ...up,
          on(top, free, y1),
          on(r.u0 - 1.5, free, y1),
          on(r.u0 - 5, free, y1),
        ],
      },
      ...(out
        ? [
            {
              id: `${l.buildingId}:stairs-${out.id}`,
              points: [
                ...up,
                on(out.vestibule.u1 - 0.3, gate(out.vestibule), y1),
                on(out.vestibule.u1 + 2.5, gate(out.vestibule), 0),
              ],
            },
          ]
        : []),
    ];
  });
}
