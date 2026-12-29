import { useGuideStore } from '../state/guide-store';
import { loadedCampus } from '../world/campus';
import { standingSpot } from '../world/standing-spot';
import { CASES } from './data';
import { spotAt, whereIsAt } from './spots';

// An open case begins at the scene: the arrow and the map lead there, and the
// card names the block and the floor.

type Fact = (typeof CASES)[number]['facts'][number];

export const titleOfFact = (f: Fact) => `${f.title} · ${whereIsAt(f.at)}`;

/** Leads to a thing to look at in a case. False when nobody could stand there. */
export function leadToFact(f: Fact): boolean {
  const { position, floor } = spotAt(f.at);
  const at = standingSpot(loadedCampus.campus, [
    position[0],
    floor,
    position[2],
  ]);
  if (!at) return false;
  useGuideStore.getState().lead(
    {
      position: at,
      yaw: Math.atan2(at[0] - position[0], at[2] - position[2]),
    },
    titleOfFact(f),
  );
  return true;
}

/** Leads to the first thing of a case nobody has looked at yet. */
export function leadToScene(caseId: string | undefined, notes: string[]) {
  const next = CASES.find((c) => c.id === caseId)?.facts.find(
    (f) => !notes.includes(f.id),
  );
  if (next) leadToFact(next);
}

/** The thing was seen, so the arrow goes, if it pointed there. */
export function arrivedAt(id: string) {
  const { goal, stop } = useGuideStore.getState();
  const fact = CASES.flatMap((c) => c.facts).find((f) => f.id === id);
  if (fact && goal?.title === titleOfFact(fact)) stop();
}
