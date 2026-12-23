import { CLUES, signed } from './data';
import { compassWay, farness } from './hunt';
import type { Hunt } from './hunt';
import type { Helper } from './schema';
import { spotAt, spotOf } from './spots';
import { clueById, boxById } from './data';

// What the friends say when they are asked about the running hunt. Three of
// them are right, each in another way. Danish is never right, and always sure.

const FLOORS: Record<string, string> = {
  B: 'in the basement',
  G: 'on the ground floor',
  '1': 'on the first floor',
  '2': 'on the second floor',
};
const seedOf = (text: string) => {
  let seed = 7;
  for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) % 100_003;
  return seed;
};
const areaOf = (id: string) => (clueById.get(id) ?? boxById.get(id))!.area;

/** Steps of a walking person, in tens. */
const stepsFor = (metres: number) => Math.max(10, Math.round(metres / 7) * 10);

/**
 * The hint of this helper for the clue or box `target` of `hunt`.
 *
 * @example
 * helperLine(STORY.helpers[0]!, hunt, 'dome', 1); // "It is this place: …"
 */
export function helperLine(
  helper: Helper,
  hunt: Hunt,
  target: string,
  step: number,
): string {
  const seed = seedOf(`${hunt.id}:${step}:${helper.id}`);
  const line = helper.lines[seed % helper.lines.length]!;
  const spot = spotOf(target),
    own = spotAt(helper.at).position;
  const far = farness(own, spot.position);
  const level = spot.buildingId
    ? `It is inside, ${FLOORS[spot.floorId ?? 'G'] ?? 'on some floor'}.`
    : 'It is outside, under the open sky.';
  const others = CLUES.map((c) => c.area).filter((a) => a !== areaOf(target));
  return signed(
    line
      .replace('{area}', areaOf(target))
      .replace(
        '{way}',
        far < 6 ? 'right here' : `to the ${compassWay(own, spot.position)}`,
      )
      .replace('{steps}', String(stepsFor(far)))
      .replace('{level}', level)
      .replace('{wrong}', others[seed % others.length]!),
  );
}
