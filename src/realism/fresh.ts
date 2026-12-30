import { Group, HalfFloatType, WebGLRenderTarget } from 'three';
import type { Camera, Material, Object3D, Scene, WebGLRenderer } from 'three';
import { isDrawn, shaderKeys } from './prepare';

// Things that come into the picture during play: players in their kit, a goal, a trophy. The
// driver needs up to a second for a new shader, and three.js waits for it in the middle of the
// picture. Here such a thing stays out of the picture until its shader is there: it comes a
// moment later, and nothing stands still.

/** Shaders asked for in one picture: three.js looks for the lights of the whole scene each time. */
const BATCH = 5;
/** Longer than this nothing stays away (s). */
export const LONGEST_AWAY = 6;

type Drawn = Object3D & { material: Material | Material[] };
type Program = { isReady?: () => boolean };
interface Waiting {
  o: Drawn;
  layers: number;
  keys: readonly string[];
  since: number;
}

export class Fresh {
  /** What each thing was drawn with when it was looked at. */
  private readonly seen = new WeakMap<Object3D, Material | Material[]>();
  private readonly programs = new Map<string, Program | undefined>();
  private readonly queue = new Map<string, Drawn>();
  private readonly ready = new Set<string>();
  private waiting: Waiting[] = [];
  private image: WebGLRenderTarget | undefined;
  private readonly batch = new Group();

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly now: () => number = () => performance.now() / 1000,
  ) {}

  /** Before every picture. `film`: the picture goes through a film pass, with shaders of its own. */
  look(root: Object3D, film: boolean): void {
    root.traverse((o) => {
      if (!isDrawn(o) || this.seen.get(o) === o.material) return;
      this.seen.set(o, o.material);
      const keys = shaderKeys(o).filter((k) => !this.ready.has(k));
      if (!keys.length) return;
      for (const k of keys)
        if (!this.programs.has(k) && !this.queue.has(k)) this.queue.set(k, o);
      const there = this.waiting.find((w) => w.o === o);
      if (there) there.keys = keys;
      else
        this.waiting.push({
          o,
          layers: o.layers.mask,
          keys,
          since: this.now(),
        });
      o.layers.mask = 0;
    });
    if (this.queue.size) this.ask(film);
    if (this.waiting.length) this.show();
  }

  private ask(film: boolean): void {
    const { gl, batch } = this;
    const some = [...this.queue].slice(0, BATCH);
    batch.children = [...new Set(some.map(([, o]) => o))]; // on loan: they keep their parents
    const before = gl.getRenderTarget();
    if (film)
      gl.setRenderTarget(
        (this.image ??= new WebGLRenderTarget(1, 1, { type: HalfFloatType })),
      );
    try {
      gl.compile(batch, this.camera, this.scene);
    } catch (e) {
      console.warn('Shaders of the game', e);
    }
    gl.setRenderTarget(before);
    batch.children = [];
    for (const [key, o] of some) {
      this.queue.delete(key);
      const m = [o.material].flat().find((x) => key.startsWith(x.uuid));
      this.programs.set(
        key,
        m &&
          (gl.properties.get(m) as { currentProgram?: Program }).currentProgram,
      );
    }
  }

  private show(): void {
    const late = this.now() - LONGEST_AWAY;
    this.waiting = this.waiting.filter((w) => {
      const open = w.keys.some((k) => {
        if (this.ready.has(k)) return false;
        if (this.queue.has(k)) return true;
        if (this.programs.get(k)?.isReady?.() === false) return true;
        this.ready.add(k);
        this.programs.delete(k);
        return false;
      });
      if (open && w.since > late) return true;
      w.o.layers.mask = w.layers;
      return false;
    });
  }

  dispose(): void {
    for (const w of this.waiting) w.o.layers.mask = w.layers;
    this.waiting = [];
    this.queue.clear();
    this.image?.dispose();
    this.image = undefined;
  }
}
