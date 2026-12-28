import type { PersonId } from '../../realism/people';
import { Athlete } from '../sports/athlete';
import type { Stance } from '../sports/athlete';
import type { BibLook } from '../sports/bib';
import type { Stage } from '../sports/stage';
import type { PantsLook } from '../sports/trackpants';

/**
 * One of the others, with the looks of this person: only people in shirt and
 * trousers, a long kameez is no basketball kit (`stage.athlete` takes anybody).
 */
export function bodyOf(
  stage: Stage,
  id: string,
  person: PersonId,
  shirt: string,
  stance: Stance,
  bib: BibLook,
  pants: PantsLook,
): Athlete {
  const who = new Athlete(
    stage.players.figure({ id, body: 'male', person, shirt, bib, pants }),
    stance,
  );
  who.feel = stage.feel;
  stage.athletes.push(who);
  stage.root.add(who.root);
  return who;
}
