import type { Campus } from '../types/campus';
import type { InteriorLayout } from '../systems/interior';
import { minigamesSchema } from './schema';
import type { MiniGamesData, VenueRef } from './schema';

// Validate data/minigames.json against the campus: every venue resolves to a
// real area (with a polygon) or room with a generated interior.

export interface MiniGameIssue {
  path: string;
  message: string;
}

export function validateMinigames(
  campus: Campus,
  layouts: InteriorLayout[],
  input: unknown,
): { issues: MiniGameIssue[]; data?: MiniGamesData } {
  const issues: MiniGameIssue[] = [];
  const parsed = minigamesSchema.safeParse(input);
  if (!parsed.success)
    return {
      issues: parsed.error.issues.map((i) => ({
        path: `minigames.${i.path.join('.')}`,
        message: i.message,
      })),
    };
  const rooms = layouts.flatMap((l) => l.floors.flatMap((f) => f.rooms));
  const ids = new Set<string>();
  parsed.data.games.forEach((g, i) => {
    const path = `minigames.games.${i}`;
    if (ids.has(g.id))
      issues.push({ path: `${path}.id`, message: `Duplicate game "${g.id}"` });
    ids.add(g.id);
    const v = g.venue;
    if (v.area) {
      const area = campus.areas.find((a) => a.id === v.area);
      if (!area)
        issues.push({
          path: `${path}.venue.area`,
          message: `Unknown area "${v.area}"`,
        });
      else if (!area.polygon)
        issues.push({
          path: `${path}.venue.area`,
          message: `Area "${v.area}" has no polygon`,
        });
    }
    if (v.space && !rooms.some((r) => r.spaceId === v.space))
      issues.push({
        path: `${path}.venue.space`,
        message: `No generated room "${v.space}"`,
      });
    if (v.spaceKind && !rooms.some((r) => matchesRoom(v, r)))
      issues.push({
        path: `${path}.venue`,
        message: `No room of kind "${v.spaceKind}"`,
      });
  });
  return { issues, data: parsed.data };
}

export const matchesRoom = (
  v: VenueRef,
  room: { kind: string; spaceId: string; code?: string; name: string },
) =>
  v.space
    ? room.spaceId === v.space
    : v.spaceKind
      ? room.kind === v.spaceKind &&
        (!v.namePattern ||
          new RegExp(v.namePattern).test(room.code ?? room.name))
      : false;
