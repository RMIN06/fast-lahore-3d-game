import type { Rumour } from './data';

// The rules of "Catch the whisper", without a picture: which thing is new, what
// a wrong click costs, and that the story always goes on.

/** The second wrong accusation of a game brings one DC notice; more bring none. */
export const NOTICE_AT = 2;
/** After so many wrong clicks in one scene the new thing begins to shimmer. */
export const HINT_AT = 2;

export type Verdict = 'right' | 'wrong';

export class Case {
  /** 0 the truth, then 1 to 3. */
  level = 0;
  /** Wrong clicks in this scene and in the whole game. */
  here = 0;
  wrong = 0;
  /** Whispers that were caught before the notice board. */
  caught = 0;
  private readonly tried = new Set<string>();
  /** For friends with the same rumour: a hundred for the scene, and which thing. */
  readonly facts: number[] = [];
  private helped = false;

  constructor(readonly rumour: Rumour) {}

  next(): Rumour['tellings'][number] {
    this.level += 1;
    this.here = 0;
    this.helped = false;
    this.tried.clear();
    return this.telling;
  }
  get telling() {
    return this.rumour.tellings[this.level - 1]!;
  }
  get over(): boolean {
    return this.level >= 3;
  }
  /** Things to be seen at this level: what a later telling adds is not there yet. */
  shown(level = this.level): string[] {
    const later = this.rumour.tellings
      .slice(level)
      .map((t) => t.add)
      // The first one was there from the beginning, only small.
      .filter((id) => id !== this.rumour.tellings[0].add);
    return this.rumour.things
      .map((t) => t.id)
      .filter((id) => !later.includes(id));
  }
  label(id: string): string | undefined {
    return this.rumour.things.find((t) => t.id === id)?.label;
  }
  private tell(id: string) {
    this.facts.push(
      this.level * 100 + this.rumour.things.findIndex((t) => t.id === id),
    );
  }
  /**
   * What a friend accused: a wrong thing is crossed out for you too, the right
   * one begins to shimmer. False: he is a scene ahead. Undefined: old news.
   */
  friend(fact: number): { id: string; right: boolean } | false | undefined {
    const level = Math.floor(fact / 100);
    if (level > this.level) return false;
    const id = this.rumour.things[fact % 100]?.id;
    if (level < this.level || !id) return undefined;
    const right = id === this.telling.add;
    if (right) this.helped = true;
    else this.tried.add(id);
    return { id, right };
  }
  /** Undefined: this was accused before, it costs nothing again. */
  accuse(
    id: string,
  ): { verdict: Verdict; notice: boolean; line: string } | undefined {
    if (id === this.telling.add) {
      this.tell(id);
      return { verdict: 'right', notice: false, line: this.telling.why };
    }
    if (this.tried.has(id)) return undefined;
    this.tell(id);
    this.tried.add(id);
    const line = this.rumour.worse[this.wrong % this.rumour.worse.length]!;
    this.here += 1;
    this.wrong += 1;
    return { verdict: 'wrong', notice: this.wrong === NOTICE_AT, line };
  }
  get hint(): boolean {
    return this.helped || this.here >= HINT_AT;
  }
  /** Three stars for a clean game, never less than one. */
  get stars(): number {
    return Math.max(1, 3 - Math.min(1, this.wrong) - (this.wrong > 2 ? 1 : 0));
  }
}

/** Not the same rumour twice in a row. */
export function choose(
  ids: readonly string[],
  today: number,
  last: string | undefined,
  old: boolean,
  random: () => number,
): number {
  const now = ((today % ids.length) + ids.length) % ids.length;
  if (!old && ids[now] !== last) return now;
  const others = ids
    .map((_, i) => i)
    .filter((i) => i !== now && ids[i] !== last);
  return others[Math.floor(random() * others.length)] ?? now;
}
