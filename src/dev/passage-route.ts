import { toWorld } from '../systems/interior';
import type { InteriorLayout, LinkEnd } from '../systems/interior';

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
