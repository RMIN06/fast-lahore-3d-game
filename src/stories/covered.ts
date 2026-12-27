import type { PersonId } from '../realism/people-info';
import type { npcLook } from '../world/npc-meshes';

// Every woman in the stories has her head covered (owner's rule, 27 December
// 2026). Of the bodies for daily life only this one wears a dupatta; when the
// others get one, these two functions are the only place to change.

const COVERED: PersonId = 'student_f4';

/** The body for somebody in a story; `person` when somebody was chosen. */
export const coveredPerson = (
  body: 'male' | 'female',
  person?: PersonId,
): PersonId | undefined => (body === 'female' ? COVERED : person);

type Wears = ReturnType<typeof npcLook>;
/** The same for people made with npcLook. */
export const coveredLook = (w: Wears): Wears =>
  w.body === 'female' && w.look.person !== COVERED
    ? {
        body: w.body,
        look: { ...w.look, hair: 'covered', person: COVERED },
        key: `${w.key}|covered`,
      }
    : w;
