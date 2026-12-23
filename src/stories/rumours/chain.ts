// How a rumour travels. Somebody begins it; everybody who passes it on changes
// exactly one detail. All name the person they have it from, and the one who
// began it names somebody as well: so following the names runs in a circle, and
// only comparing the stories shows who cannot have heard it. Pure logic.

/** Number of the variant for who, what, where, when. */
export type Version = readonly [number, number, number, number];
export const DETAILS = ['who', 'what', 'where', 'when'] as const;
const VARIANTS = 4;

export interface Teller {
  id: string;
  version: Version;
  /** Whom they say they have it from. */
  source: string;
  told: string[];
}
export interface Chain {
  tellers: Teller[];
  origin: string;
  /** Who comes to the player with it. */
  first: string;
}

export const differences = (a: Version, b: Version): number =>
  a.filter((x, i) => x !== b[i]).length;

/**
 * Who tells whom, by place in the shuffled list (0 begins it): two branches, so
 * that not everybody lies on the way back to the first one.
 */
const TREE = [-1, 0, 0, 1, 1, 2, 3, 5] as const;
/** The one who meets the player, and the one the beginner points at. */
const FIRST = 6,
  BLAMED = 7;

function change(v: Version, random: () => number): Version {
  const i = Math.floor(random() * 4);
  const by = 1 + Math.floor(random() * (VARIANTS - 1));
  const next = [...v] as [number, number, number, number];
  next[i] = (next[i]! + by) % VARIANTS;
  return next;
}

export function newChain(ids: readonly string[], random: () => number): Chain {
  if (ids.length !== TREE.length) throw new Error('A rumour needs 8 people');
  const people = [...ids];
  for (let i = people.length - 1; i > 0; i -= 1) {
    const k = Math.floor(random() * (i + 1));
    [people[i], people[k]] = [people[k]!, people[i]!];
  }
  for (;;) {
    const versions: Version[] = [
      [0, 1, 2, 3].map(() => Math.floor(random() * VARIANTS)) as never,
    ];
    for (let i = 1; i < TREE.length; i += 1)
      versions.push(change(versions[TREE[i]!]!, random));
    // The false trail must show: at least two details apart. And no two people
    // tell the same story, or the notebook would be dull.
    if (differences(versions[0]!, versions[BLAMED]!) < 2) continue;
    if (new Set(versions.map(String)).size < versions.length) continue;
    return {
      origin: people[0]!,
      first: people[FIRST]!,
      tellers: people.map((id, i) => ({
        id,
        version: versions[i]!,
        source: people[i === 0 ? BLAMED : TREE[i]!]!,
        told: people.filter((_, k) => TREE[k] === i),
      })),
    };
  }
}

/** Everybody whose story does not fit the person they name. */
export function suspects(tellers: readonly Teller[]): string[] {
  const by = new Map(tellers.map((t) => [t.id, t]));
  return tellers
    .filter((t) => {
      const s = by.get(t.source);
      return s && differences(t.version, s.version) !== 1;
    })
    .map((t) => t.id);
}
