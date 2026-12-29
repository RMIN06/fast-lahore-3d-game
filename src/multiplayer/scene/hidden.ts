/** Friends whose bodies a shared game draws itself; the campus leaves them out meanwhile. */
export const hiddenFriends = new Set<string>();

/** Whoever leaves first steps aside, then he is seen again (s). */
const ASIDE = 1;

/** Hides those a game draws, and shows again who has left it while the others play on. */
export class Hiding {
  private readonly last = new Map<string, number>();

  constructor(private readonly ids: readonly string[]) {
    for (const id of ids) hiddenFriends.add(id);
  }
  /** @param here those who play now. @param time of the match (s). */
  update(here: ReadonlySet<string | undefined>, time: number): void {
    for (const id of this.ids)
      if (here.has(id)) {
        hiddenFriends.add(id);
        this.last.set(id, time);
      } else if (time > (this.last.get(id) ?? 0) + ASIDE)
        hiddenFriends.delete(id);
  }
  end(): void {
    for (const id of this.ids) hiddenFriends.delete(id);
  }
}
