import { Outlook } from '../outlook';

/**
 * Which rooms somebody inside a block could see if they turned round where they stand. What
 * costs something to change (the lists of furniture) follows this and not the picture itself,
 * so that turning the head never changes them. Between two floors, on the stairs, the last
 * answer counts. Main thread only; allocates nothing in play.
 *
 * @example
 * const around = new Around(outlooksOf(layouts));
 * if (around.look(camera.position)) refill(); // true when other rooms show than before
 * around.shows('F', '1', 3); // cell 3 of `planFloor` on that floor
 */
export class Around {
  /** The block the eye is in, or was in last. */
  own: Outlook | undefined;
  private readonly outlooks: readonly Outlook[];
  private readonly shown: Uint8Array;

  constructor(outlooks: readonly Outlook[]) {
    this.outlooks = outlooks.map((o) => new Outlook(o.layout, o.beside, o));
    this.shown = new Uint8Array(Math.max(...outlooks.map((o) => o.size)));
  }

  look(eye: { x: number; y: number; z: number }): boolean {
    for (let i = 0; i < this.outlooks.length; i += 1) {
      const o = this.outlooks[i]!;
      if (!o.near(eye.x, eye.z)) continue;
      o.look(eye);
      if (!o.inside) continue;
      const other = o.copy(this.shown) || this.own !== o;
      this.own = o;
      return other;
    }
    return false;
  }

  /** The eye left the blocks: nothing is remembered. */
  leave(): void {
    this.own = undefined;
  }

  /** Can what is in this cell show? Through the pane over a shut door only what hangs `high`. */
  shows(
    buildingId: string,
    floorId: string,
    cell: number,
    high = false,
  ): boolean {
    const first = this.own?.firstOf(buildingId, floorId) ?? -1;
    if (first < 0) return false;
    const how = this.shown[first + cell]!;
    return how === 1 || (high && how === 2);
  }

  /** Does anything of this floor show, if only through a pane? */
  floorShows(buildingId: string, floorId: string): boolean {
    const { own } = this;
    if (!own) return false;
    const first = own.firstOf(buildingId, floorId);
    if (first < 0) return false;
    for (let i = own.cellsOf(first) - 1; i >= 0; i -= 1)
      if (this.shown[first + i]) return true;
    return false;
  }
}
