/** Pieces of 60 ms that are kept: as long as a place is held on the line, and a little more. */
const KEPT = 8;
const LOOK_MS = 20;

/**
 * The server hears three at once. When the third place is only held for a moment,
 * by a note or by the last word of somebody, the first words wait for it here and
 * then go out together: they come a little later instead of never.
 */
export class Turn {
  private waiting: Uint8Array[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly out: (packet: Uint8Array) => void,
    /** Three others have the places now. */
    private readonly full: () => boolean,
  ) {}

  send(packet: Uint8Array) {
    this.waiting.push(packet);
    if (this.waiting.length > KEPT) this.waiting.shift();
    this.flush();
  }

  clear() {
    this.waiting = [];
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private flush = () => {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.full()) {
      this.timer = setTimeout(this.flush, LOOK_MS);
      return;
    }
    const all = this.waiting;
    this.waiting = [];
    all.forEach(this.out);
  };
}
