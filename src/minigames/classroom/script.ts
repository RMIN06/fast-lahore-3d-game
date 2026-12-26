// A scene is a generator: it says what happens, one thing after the other, and
// every `yield` gives back the seconds of the next picture.

export type Scene = Generator<void, void, number>;

export class Director {
  private scene: Scene | undefined;
  private then: (() => void) | undefined;

  get busy(): boolean {
    return this.scene !== undefined;
  }
  play(scene: Scene, then?: () => void) {
    this.scene = scene;
    this.then = then;
    scene.next();
  }
  update(dt: number) {
    const { scene } = this;
    if (!scene || !scene.next(dt).done) return;
    // A new scene may have begun inside the old one.
    if (this.scene === scene) this.cut();
  }
  /** The end at once. */
  cut() {
    const { then } = this;
    this.scene = this.then = undefined;
    then?.();
  }
}

export function* wait(seconds: number): Scene {
  let left = seconds;
  while (left > 0) left -= yield;
}
/** Calls `each` with 0..1 (soft at both ends) for so long. */
export function* over(
  seconds: number,
  each: (k: number, dt: number) => void,
): Scene {
  let t = 0;
  while (t < seconds) {
    const dt = yield;
    t = Math.min(seconds, t + dt);
    const k = t / seconds;
    each(k * k * (3 - 2 * k), dt);
  }
}
