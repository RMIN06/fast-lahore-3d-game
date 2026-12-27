import type { PersonId } from '../realism/people';
import type { npcLook } from '../world/npc-meshes';

// Every woman in the stories has her head covered (owner's rule, 27 December
// 2026). Until all four female bodies had a scarf, these two functions put the
// only covered one in place of the others. Now the loader itself lets no other
// body into the game (src/realism/people-covered.ts), so everybody comes as
// they were chosen and the women differ again.

/** The body for somebody in a story; `person` when somebody was chosen. */
export const coveredPerson = (
  _body: 'male' | 'female',
  person?: PersonId,
): PersonId | undefined => person;

type Wears = ReturnType<typeof npcLook>;
/** The same for people made with npcLook. */
export const coveredLook = (w: Wears): Wears => w;
