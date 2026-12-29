/**
 * Which part of a joined mesh belongs to which room. All rooms of a floor share one mesh
 * per material; the triangles of a room lie together in it, so a room nobody sees is left
 * out by drawing less of the mesh: no call more, nothing written to the graphics card.
 * Pure numbers, no three.js.
 *
 * @example
 * const ranges = new CellRanges();
 * ranges.add(3, 0, 600); // the first 600 corners are cell 3
 * ranges.pick((cell) => outlook.seenAt(first + cell)); // writes from, count
 */
export class CellRanges {
  /** cell, first corner, corners; in turn, in the order they lie in the mesh. */
  private readonly list: number[] = [];
  /** What lies behind the last cell belongs to nobody and always shows. */
  private tail = 0;
  /** The part to draw, after `pick`. */
  from = 0;
  count = 0;

  constructor(private total = 0) {}

  /** Corners `from`..`to` of the mesh belong to this cell. */
  add(cell: number, from: number, to: number): void {
    if (to <= from) return;
    const { list } = this;
    const last = list.length - 3;
    if (last >= 0 && list[last] === cell && list[last + 2]! === from)
      list[last + 2] = to;
    else list.push(cell, from, to);
    this.tail = Math.max(this.tail, to);
  }

  /** How long the mesh is; everything after the last cell always shows. */
  close(total: number): this {
    this.total = total;
    return this;
  }

  /**
   * One stretch from the first to the last thing that shows. Cells in between are drawn as
   * well, which is why neighbours should lie beside each other. Returns false for nothing.
   */
  pick(seen: (cell: number) => boolean): boolean {
    const { list, total, tail } = this;
    let from = total,
      to = 0;
    for (let i = 0; i < list.length; i += 3)
      if (seen(list[i]!)) {
        from = Math.min(from, list[i + 1]!);
        to = Math.max(to, list[i + 2]!);
      }
    if (total > tail) {
      from = Math.min(from, tail);
      to = total;
    }
    this.from = Math.min(from, to);
    this.count = to - this.from;
    return this.count > 0;
  }
}
