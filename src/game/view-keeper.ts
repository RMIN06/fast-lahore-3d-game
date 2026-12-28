/**
 * A game with a camera of its own still gets every movement of the mouse, as aim:
 * the eyes of the walk went up to the sky or down to the shoes behind it, and the
 * camera on foot stood under the player when the game was over. This keeps how
 * high the player looked before, and gives it back.
 */
export class ViewKeeper {
  private before: number | undefined;

  /** Once per picture, before the camera of the walk is set. */
  step(ownsCamera: boolean, look: { pitch: number }): void {
    if (ownsCamera) this.before ??= look.pitch;
    else if (this.before !== undefined) {
      look.pitch = this.before;
      this.before = undefined;
    }
  }
}
