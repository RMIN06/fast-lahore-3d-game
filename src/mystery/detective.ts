import type { Case, Claim } from './schema';

/**
 * The logic behind "Who took the project?". Everybody tells the truth except the
 * one who was at the scene. So a suspect fits when all the others' sentences and
 * the facts can be true together with that suspect standing at the scene.
 */
const same = (a: string, b: string) => a === b || a === '*' || b === '*';

/** Can these two not both be true? One person is in one place at a time. */
export const clash = (a: Claim, b: Claim): boolean => {
  if (a.slot !== b.slot || !same(a.who, b.who)) return false;
  if (a.not && b.not) return false;
  if (a.not || b.not) return a.place === b.place;
  return a.place !== b.place;
};

export interface Sentence {
  /** Statement or fact id. */
  id: string;
  /** Suspect, or undefined for a fact. */
  by: string | undefined;
  claims: readonly Claim[];
}
export const sentencesOf = (c: Case): Sentence[] => [
  ...c.facts.map((f) => ({ id: f.id, by: undefined, claims: f.claims })),
  ...c.suspects.flatMap((s) =>
    s.says.map((x) => ({ id: x.id, by: s.id, claims: x.claims })),
  ),
];
export const sentencesClash = (a: Sentence, b: Sentence): boolean =>
  a.claims.some((p) => b.claims.some((q) => clash(p, q)));

/** Suspects who could have done it. A fair case has exactly one. */
export function fitting(c: Case): string[] {
  const all = sentencesOf(c);
  return c.suspects
    .filter((s) => {
      const true_ = all.filter((x) => x.by !== s.id).flatMap((x) => x.claims);
      const world = [...true_, { who: s.id, ...c.crime }];
      return (
        !world.some((a, i) => world.slice(i + 1).some((b) => clash(a, b))) &&
        all.some(
          (x) =>
            x.by === s.id &&
            x.claims.some((a) => world.some((b) => clash(a, b))),
        )
      );
    })
    .map((s) => s.id);
}

/** Pairs of sentences that cannot both be true. */
export const contradictions = (c: Case): [Sentence, Sentence][] => {
  const all = sentencesOf(c);
  return all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => sentencesClash(a, b))
      .map((b): [Sentence, Sentence] => [a, b]),
  );
};

export type Verdict = 'right' | 'no-clash' | 'wrong-person';
/** An accusation needs a person and two notes that contradict each other. */
export function judge(
  c: Case,
  who: string,
  notes: readonly [string, string],
): Verdict {
  const all = sentencesOf(c);
  const [a, b] = notes.map((id) => all.find((x) => x.id === id));
  if (!a || !b || a === b || !sentencesClash(a, b)) return 'no-clash';
  return who === c.culprit ? 'right' : 'wrong-person';
}
