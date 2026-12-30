import keepers from '../../data/details/keepers.json';
import { personFor } from './character-mesh';
import type { Look, SharedCharacter } from './character-mesh';
import type { Body } from '../systems/character';
import { hash, rng } from '../systems/npc';
import type { Archetype, NpcDay } from '../systems/npc';
import { HAIR_STYLES, SKIN_TONES } from '../systems/save';
import { isBuilt, personInfo } from '../realism/people';
import type { PersonId } from '../realism/people';
import {
  clothsOf,
  LEG_COLORS,
  OUTFIT_COLORS,
  SCARF_COLORS,
  SCARF_PRINTS,
} from '../systems/wardrobe';
import type { Wear } from '../systems/wardrobe';

// Who an NPC is: one of the invented people, in one of that person's everyday
// colours. Staff wear a colour per role so they read at a glance (own work, no
// real uniforms implied).

const UNIFORMS: Partial<Record<Archetype, readonly string[]>> = {
  guard: ['#27324a'],
  cafe_staff: ['#1f2a44'],
  medical: ['#e4eef2'],
  librarian: ['#5b4a3a', '#46505c'],
  faculty: ['#4a4f57', '#6d5c46', '#3d4a5a', '#5a4650'],
  shopkeeper: ['#8a6d4b', '#5f6b4a'],
  gardener: ['#6f7a4e', '#7d7250'],
  cleaner: ['#3f6470', '#5a6b73'],
};

/** The men who keep a shop have a look of their own (data/details/keepers.json). */
const KEEPERS: Record<
  string,
  { person: string; cloth: string; skin: number } | undefined
> = keepers.keepers;

/** Which people can have a role; students are any of the nine. */
const CAST: Record<Body, Partial<Record<Archetype, readonly PersonId[]>>> = {
  male: {
    guard: ['guard'],
    cafe_staff: ['cafe'],
    medical: ['teacher'],
    librarian: ['teacher', 'gardener'],
    faculty: ['teacher'],
    shopkeeper: ['gardener'],
    gardener: ['gardener'],
    cleaner: ['cafe'],
    student: [
      'student_m1',
      'student_m2',
      'student_m3',
      'student_m4',
      'student_m5',
    ],
  },
  female: {
    student: ['student_f1', 'student_f2', 'student_f3', 'student_f4'],
  },
};
/** Women on the staff dress like the two students in shalwar kameez. */
const STAFF_WOMEN: readonly PersonId[] = ['student_f4', 'student_f2'];
/**
 * Students who pray today, nobody with a backpack on. Each of them has socks for
 * it (art/people_socks.py).
 */
export const WORSHIPPERS: Record<Body, readonly PersonId[]> = {
  male: ['student_m3', 'student_m1', 'student_m5'],
  female: ['student_f4', 'student_f1', 'student_f2'],
};

/** Deterministic person, skin and outfit for an NPC. */
export function npcLook(npc: NpcDay): { body: Body; look: Look; key: string } {
  const r = rng(hash(`look:${npc.id}`));
  const pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const { body } = npc;
  const keeper = body === 'male' ? KEEPERS[npc.id] : undefined;
  const skinTone = SKIN_TONES[keeper?.skin ?? -1] ?? pick(SKIN_TONES);
  const prays =
    (npc.archetype === 'student' || body === 'female') &&
    npc.activities.some((a) => a.kind === 'prayer');
  const cast =
    (keeper && [keeper.person as PersonId]) ??
    (prays ? WORSHIPPERS[body] : CAST[body][npc.archetype]) ??
    (body === 'female' ? STAFF_WOMEN : CAST.male.student!);
  const built = cast.filter(isBuilt);
  const person = built.length
    ? pick(built)
    : personFor(body, { skinTone, hair: pick(HAIR_STYLES), outfitColor: '' });
  const own =
    keeper?.cloth ?? pick(UNIFORMS[npc.archetype] ?? personInfo(person).tint);
  const hair =
    HAIR_STYLES.find(
      (h) =>
        personFor(body, { skinTone, hair: h, outfitColor: own }) === person,
    ) ?? 'short';
  // Students dress as freely as the player; the staff keep the colour of their role.
  const student = npc.archetype === 'student';
  const outfitColor = student && r() < 0.65 ? pick(OUTFIT_COLORS) : own;
  const wear = student ? studentWear(body, hair, prays, r) : undefined;
  return {
    body,
    look: { skinTone, hair, outfitColor, person, ...(wear && { wear }) },
    key: `${person}|${skinTone}|${outfitColor}|${JSON.stringify(wear ?? '')}`,
  };
}

/** Half of the students in plain cloth, a few with sunglasses, nobody who goes to pray. */
function studentWear(
  body: Body,
  hair: string,
  prays: boolean,
  r: () => number,
): Wear {
  const pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const maybe = <T>(chance: number, list: readonly T[]) => {
    const one = pick(list);
    return r() < chance ? one : undefined;
  };
  const cloth = maybe(0.5, clothsOf({ body, hair }));
  const legs = maybe(0.4, LEG_COLORS);
  const scarf = maybe(0.6, SCARF_COLORS);
  const print = maybe(0.4, SCARF_PRINTS);
  const shades = r() < 0.08 && !prays;
  return {
    ...(cloth && { cloth }),
    ...(legs && { legs }),
    ...(body === 'female' && scarf && { scarf }),
    ...(body === 'female' && print && { print }),
    ...(shades && { shades }),
  };
}

/** The rigs of one crowd, by look; `dispose` frees all of them. */
export class NpcGeometryCache {
  private readonly entries = new Map<string, SharedCharacter>();

  get(body: Body, look: Look, key: string): SharedCharacter {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { person: personFor(body, look), rigs: new Set() };
      this.entries.set(key, entry);
    }
    return entry;
  }

  get size() {
    return this.entries.size;
  }

  dispose() {
    for (const { rigs } of this.entries.values())
      for (const rig of rigs) rig.dispose();
    this.entries.clear();
  }
}
