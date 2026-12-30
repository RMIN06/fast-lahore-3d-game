import { DirectionalLight, Frustum, Mesh, Object3D } from 'three';
import type { Camera, WebGLRenderer } from 'three';
import { due, hurry, partsFor, share, type Aim } from './still-plan';

/**
 * Sun shadows in two layers. Nearly everything that throws a shadow outside stands still: walls,
 * trees, parked cars, up to half a million triangles. They used to be drawn again in every second
 * or third picture, which then took twice as long as the others. Now they are kept in a picture of
 * their own, drawn anew only when the shadow box moves on, the sun has turned or something was
 * moved, and then spread over a few pictures. Each time the shadows are due that one is copied,
 * and only what moves (people, doors, vehicles that drive) is drawn on top.
 *
 * It needs no change in three.js: the shadow of the sun gets its own `updateMatrices` and
 * `getFrustum`, which three.js calls once for every shadow picture.
 */
export class StillShadows {
  /** Something still was moved, came or went: draw it anew soon. */
  stirred = false;
  /** For measuring: how often a part of the still picture was drawn, and how often it was copied. */
  readonly seen = { parts: 0, copies: 0 };

  /** Draws the still things. Never in the scene; its shadow's picture is the one being drawn. */
  private readonly brush = new DirectionalLight();
  /** The finished still picture: in use until the next one is complete, or shadows would blink. */
  private ready: DirectionalLight['shadow']['map'] = null;
  /** The light as it was when the picture that is in use was begun. */
  private readonly base = new DirectionalLight();
  private readonly drawn: Aim = aim();
  private readonly wanted: Aim = aim();
  private readonly begun: Aim = aim();
  /** What lies in the still picture and is left out of the moving layer. */
  private still = new Set<Object3D>();
  private next = new Set<Object3D>();
  private readonly list: Mesh[] = [];
  private readonly weights: number[] = [];
  private readonly ends: number[] = [];
  /** The next part to draw, -1: nothing is being drawn. */
  private part = -1;
  /** Pictures since the last part was drawn. */
  private waited = 0;
  private usable = false;
  private age = 0;
  private readonly root = new Object3D();
  private readonly undo: () => void;
  private failed = false;

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly sun: DirectionalLight,
    /** Below it everything is still, except what `moves` names. */
    private readonly world: Object3D,
    private readonly moves: ReadonlySet<Object3D>,
    private readonly camera: Camera,
  ) {
    const { shadow } = sun,
      real = shadow.getFrustum(),
      place = shadow.updateMatrices,
      view = new Frustum();
    view.intersectsObject = (o) =>
      !this.still.has(o) && real.intersectsObject(o);
    shadow.updateMatrices = (light) => {
      this.paint();
      place.call(shadow, this.usable ? this.base : light);
    };
    shadow.getFrustum = () => {
      if (!this.usable || !this.copy()) return real;
      return view;
    };
    this.brush.castShadow = true;
    // Handed to three.js in place of a scene: only its children count.
    this.root.matrixWorldAutoUpdate = false;
    this.undo = () => {
      // Back to the methods of the class.
      delete (shadow as Partial<typeof shadow>).updateMatrices;
      delete (shadow as Partial<typeof shadow>).getFrustum;
    };
  }

  /** Once a picture, after the sun was placed and before anything is drawn. */
  step(seconds: number): void {
    const { gl, sun, wanted } = this;
    if (this.failed) return;
    this.age += seconds;
    // Nobody sees a shadow now (dusk, or switched off): keep nothing up to date.
    if (!sun.castShadow || !(sun.shadow.intensity > 0)) return;
    const p = sun.position,
      t = sun.target.position,
      far = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) || 1;
    wanted.x = t.x;
    wanted.y = t.y;
    wanted.z = t.z;
    wanted.dx = (p.x - t.x) / far;
    wanted.dy = (p.y - t.y) / far;
    wanted.dz = (p.z - t.z) / far;
    if (this.brush.shadow.mapSize.x !== sun.shadow.mapSize.x) this.forget();
    if (
      this.part < 0 &&
      (!this.usable || due(this.drawn, wanted, this.age, this.stirred))
    )
      this.begin();
    // The parts are drawn from within, with the shadows of what moves: when those are due anyway.
    if (this.part < 0) return;
    this.waited += 1;
    if (hurry(this.usable, this.ends.length, this.waited))
      gl.shadowMap.needsUpdate = true;
  }

  /** The still picture is of no use any more: another size, or another campus. */
  private forget(): void {
    const { shadow } = this.brush;
    shadow.map?.dispose();
    shadow.map = null;
    this.ready?.dispose();
    this.ready = null;
    shadow.mapSize.copy(this.sun.shadow.mapSize);
    this.usable = false;
    this.part = -1;
    this.still.clear();
  }

  /** Lists what stands still and is near enough, and cuts the work into parts. */
  private begin(): void {
    const { brush, sun, wanted, list, weights, begun } = this;
    Object.assign(begun, wanted);
    brush.position.copy(sun.position);
    brush.target.position.copy(sun.target.position);
    brush.updateMatrixWorld();
    brush.target.updateMatrixWorld();
    const { shadow } = brush;
    shadow.camera.copy(sun.shadow.camera);
    shadow.updateMatrices(brush);
    const box = shadow.getFrustum();
    list.length = weights.length = 0;
    this.next.clear();
    const look = (o: Object3D) => {
      if (!o.visible || this.moves.has(o)) return;
      // What three.js never leaves out cannot be told apart later: it stays in the moving layer.
      if (
        o instanceof Mesh &&
        o.castShadow &&
        o.frustumCulled &&
        o.layers.mask // none: another mesh draws it (join-parts.ts)
      ) {
        this.next.add(o);
        if (box.intersectsObject(o)) {
          const g = o.geometry,
            all = (g.index ?? g.getAttribute('position'))?.count ?? 0;
          list.push(o as Mesh);
          weights.push(2000 + Math.min(all, g.drawRange.count));
        }
      }
      for (const child of o.children) look(child);
    };
    look(this.world);
    share(
      weights,
      list.length,
      this.usable ? partsFor(this.drawn, wanted) : 1,
      this.ends,
    );
    this.part = 0;
    this.stirred = false;
  }

  /** Draws the next part of the still picture; after the last one it comes into use. */
  private paint(): void {
    if (this.part < 0) return;
    const { gl, brush, list, ends, part, root } = this,
      { shadowMap, clear } = gl;
    root.children = list.slice(part ? ends[part - 1] : 0, ends[part]);
    // three.js wipes a shadow picture before it draws: only right for the first part.
    if (part) gl.clear = () => {};
    // The size of the picture was set for the sun's; both are the same.
    shadowMap.needsUpdate = true;
    try {
      shadowMap.render([brush], root as never, this.camera);
    } finally {
      gl.clear = clear;
      root.children = [];
      shadowMap.needsUpdate = true;
    }
    this.seen.parts += 1;
    this.waited = 0;
    this.part += 1;
    if (this.part < ends.length) return;
    this.part = -1;
    this.age = 0;
    this.usable = true;
    // The new one comes into use; the old one is painted over next time.
    [this.ready, brush.shadow.map] = [brush.shadow.map, this.ready];
    Object.assign(this.drawn, this.begun);
    this.base.matrixWorld.copy(brush.matrixWorld);
    this.base.target.matrixWorld.copy(brush.target.matrixWorld);
    [this.still, this.next] = [this.next, this.still];
  }

  /** The still picture, colours and depths, into the picture of the sun that is bound now. */
  private copy(): boolean {
    const { gl, sun } = this,
      from = this.ready,
      to = sun.shadow.map;
    if (!from || !to || from.width !== to.width) return false;
    const c = gl.getContext() as WebGL2RenderingContext,
      buffer = (t: typeof from) =>
        (gl.properties.get(t) as { __webglFramebuffer?: WebGLFramebuffer })
          .__webglFramebuffer;
    const source = buffer(from),
      goal = buffer(to);
    if (!source || !goal) return false;
    const n = to.width;
    c.bindFramebuffer(c.READ_FRAMEBUFFER, source);
    c.blitFramebuffer(
      0,
      0,
      n,
      n,
      0,
      0,
      n,
      n,
      c.COLOR_BUFFER_BIT | c.DEPTH_BUFFER_BIT,
      c.NEAREST,
    );
    // As three.js left it and still believes it to be.
    c.bindFramebuffer(c.READ_FRAMEBUFFER, goal);
    this.seen.copies += 1;
    return true;
  }

  dispose(): void {
    this.undo();
    this.failed = true;
    this.brush.shadow.map?.dispose();
    this.brush.shadow.map = null;
    this.ready?.dispose();
    this.ready = null;
    this.still.clear();
    this.next.clear();
    this.list.length = 0;
    this.gl.shadowMap.needsUpdate = true;
  }
}

const aim = (): Aim => ({ x: 0, y: 0, z: 0, dx: 0, dy: 1, dz: 0 });
