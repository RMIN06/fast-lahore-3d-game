import { Box3, Matrix4, Mesh } from 'three';
import type {
  BufferGeometry,
  Camera,
  Material,
  Object3D,
  Scene,
  WebGLRenderer,
} from 'three';
import { razed } from '../../state/razed';
import { outsideBy } from '../shell';
import {
  choose,
  cutting,
  PieceMesh,
  planesOf,
  shows,
  WORTH,
  type Pieces,
} from './pieces';
import { outsideShows } from '../unseen';
import { Skyline, type Hides, type Wall } from './skyline';

type P = readonly [number, number];

/** Metres outside of a house from which its walls count as seen from outside. */
const OUTSIDE = 0.35;
/** Half as wide as somebody with stretched arms, and how high above the feet anything of them reaches (m). */
const BODY = 1,
  TALL = 2.5;

/** What can be chosen one by one by whoever draws it (parked vehicles). */
export interface Chooses {
  /** Called right before the player's own picture is collected. `line`: what the houses hide. */
  choose: (line: Hides | undefined) => void;
}

/** One mesh of the campus that never moves. */
interface Still {
  mesh: Mesh;
  /** All of these must be visible for it to be drawn. */
  above: readonly Object3D[];
  /** The house it is part of. */
  of: string | undefined;
  box: Float32Array;
  piece?: PieceMesh;
}

const boxOf = (mesh: Mesh, box: Box3): Float32Array => {
  const g = mesh.geometry as BufferGeometry;
  if (!g.boundingBox) g.computeBoundingBox();
  box.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld);
  return Float32Array.from([...box.min.toArray(), ...box.max.toArray()]);
};

/** Pieces for a mesh that is worth it, made a little at a time and kept with its shape. */
export function* piecing(
  mesh: Mesh,
  parts: readonly number[] = [],
): Generator<undefined, Pieces | undefined> {
  const g = mesh.geometry as BufferGeometry,
    { transparent } = mesh.material as Material;
  if ('pieces' in g.userData) return g.userData.pieces as Pieces | undefined;
  // The order counts where one looks through things.
  const pieces =
    !transparent && g.index && g.index.count / 3 > WORTH
      ? yield* cutting(g, mesh.matrixWorld, parts)
      : undefined;
  g.userData.pieces = pieces;
  return pieces;
}

/**
 * Leaves out of the player's own picture what cannot be seen in it: pieces of the campus outside
 * of the view, and whatever the walls of the houses hide (skyline.ts). Works on the numbers of
 * this very picture, so nothing comes too late. Shadows, mirrors and photographs are not touched:
 * things are hidden only while three.js collects what to draw.
 */
export class CampusCull {
  readonly line = new Skyline();
  /** For measuring: turned off, everything is drawn as before. */
  on = true;
  private readonly still: Still[] = [];
  private readonly known = new Set<Mesh>();
  private readonly walls = new Map<string, readonly Wall[]>();
  private all: Wall[] = [];
  private readonly outlines = new Map<string, readonly P[]>();
  private readonly hidden: Object3D[] = [];
  private readonly planes = new Float32Array(24);
  private readonly lens = new Matrix4();
  private readonly box = new Box3();
  private readonly roomBoxes = new WeakMap<Mesh, Float32Array>();
  private live = true;
  private readonly undo: () => void;
  /** Places of `look` when it was worked out last. */
  private at = [NaN, NaN, NaN];
  private changed = true;
  private goneSeen = -1;

  constructor(
    gl: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly choosers: readonly Chooses[],
    /** Houses somebody is in now or looks into through a passage: their walls are open. */
    private readonly opened: () => readonly (string | undefined)[],
  ) {
    const before = scene.onBeforeRender,
      { shadowMap } = gl,
      shadows = shadowMap.render;
    const look: Scene['onBeforeRender'] = (...a) => {
      before.apply(scene, a);
      if (this.live && a[2] === camera) this.look();
    };
    const back: typeof shadows = (lights, of, eye) => {
      this.show();
      shadows.call(shadowMap, lights, of, eye);
    };
    scene.onBeforeRender = look;
    shadowMap.render = back;
    this.undo = () => {
      // Somebody else may have put theirs around these meanwhile: then they stay and do nothing.
      if (scene.onBeforeRender === look) scene.onBeforeRender = before;
      if (shadowMap.render === back) shadowMap.render = shadows;
    };
  }

  /** A part of the campus that stands still. `above`: groups that are switched as a whole; `of`: its house. */
  add(root: Object3D, above: readonly Object3D[] = [root], of?: string): void {
    root.updateWorldMatrix(true, true);
    root.traverse((o) => {
      if (!(o instanceof Mesh) || this.known.has(o as Mesh)) return;
      const mesh = o as Mesh;
      if (!mesh.layers.mask) return; // drawn by another mesh (join-parts.ts)
      this.known.add(mesh);
      const pieces = mesh.geometry.userData.pieces as Pieces | undefined;
      this.still.push({
        mesh,
        above,
        of,
        box: boxOf(mesh, this.box),
        ...(pieces && {
          piece: new PieceMesh(
            mesh,
            pieces,
            (eye) => this.on && eye === this.camera,
            this.lens,
          ),
        }),
      });
    });
  }

  /** Walls that hide things, and the outline of their house on the ground. */
  wall(id: string, outline: readonly P[], walls: readonly Wall[]): void {
    this.outlines.set(id, outline);
    this.walls.set(id, walls);
    this.all = [...this.walls.values()].flat();
    this.changed = true;
  }

  private hide(o: Object3D): void {
    if (!o.visible) return;
    o.visible = false;
    this.hidden.push(o);
  }

  private show(): void {
    for (let i = 0; i < this.hidden.length; i += 1)
      this.hidden[i]!.visible = true;
    this.hidden.length = 0;
  }

  /** The sight over the houses from this very place; undefined: nothing is hidden by any. */
  private sight(): Skyline | undefined {
    const { line, at } = this,
      { x, y, z } = this.camera.position,
      now = this.opened();
    let same =
      !this.changed &&
      at[0] === x &&
      at[1] === y &&
      at[2] === z &&
      this.goneSeen === razed.count;
    for (let i = 0; i < 2; i += 1)
      if (this.was[i] !== now[i]) {
        this.was[i] = now[i];
        same = false;
      }
    if (!same) {
      this.changed = false;
      at[0] = x;
      at[1] = y;
      at[2] = z;
      this.goneSeen = razed.count;
      this.openIds.clear();
      for (const [id, outline] of this.outlines)
        if (
          id === now[0] ||
          id === now[1] ||
          razed.has(id) ||
          outsideBy(outline, x, z) < OUTSIDE
        )
          this.openIds.add(id);
      line.look(x, y, z, this.all, this.isOpen);
    }
    return line.any ? line : undefined;
  }
  private readonly was: (string | undefined)[] = [undefined, undefined];
  private readonly openIds = new Set<string>();
  private readonly isOpen = (id: string) => this.openIds.has(id);

  /** From within a house: what lies beside its doors and windows, or behind other houses. */
  private readonly beside: Hides = {
    hides: (x0, z0, x1, z1, top) =>
      !(outsideShows.through?.outThere(x0, z0, x1, z1) ?? true) ||
      (this.line.any && this.line.hides(x0, z0, x1, z1, top)),
  };

  private look(): void {
    this.show();
    if (!this.on) {
      for (const c of this.choosers) c.choose(undefined);
      return;
    }
    const { through } = outsideShows,
      own = through?.layout.buildingId,
      // Somebody in a room without a view: all of the campus but this house is left out already (unseen.ts).
      blind = through && !outsideShows.now;
    const { camera, planes, still } = this;
    planesOf(
      this.lens.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ).elements,
      planes,
    );
    const sky = this.sight(),
      past = through ? this.beside : sky;
    for (let i = 0; i < still.length; i += 1) {
      const s = still[i]!,
        { box, mesh } = s,
        mine = through && s.of === own;
      if (!mesh.visible || (blind && !mine)) continue;
      // The house around the camera is not seen through its own doors only.
      const line = mine ? sky : past;
      let here = true;
      for (let k = 0; k < s.above.length && here; k += 1)
        here = s.above[k]!.visible;
      if (!here) continue;
      if (
        !shows(planes, box, 0) ||
        line?.hides(box[0]!, box[2]!, box[3]!, box[5]!, box[4]!)
      ) {
        this.hide(mesh);
        continue;
      }
      if (!s.piece) continue;
      choose(s.piece.pieces, planes, line, s.piece.runs);
      if (!s.piece.runs.n && !s.piece.whole(mesh.geometry)) this.hide(mesh);
    }
    if (blind) return;
    for (const c of this.choosers) c.choose(past);
    if (sky) this.others(sky);
  }

  /** People, and rooms seen from outside, behind the houses. */
  private others(line: Hides): void {
    const { children } = this.scene;
    for (let i = 0; i < children.length; i += 1) {
      const top = children[i]!;
      if (!top.visible) continue;
      if (top.name === 'npcs')
        for (let k = 0; k < top.children.length; k += 1) {
          const one = top.children[k]!,
            { x, y, z } = one.position;
          if (
            one.visible &&
            one.name.startsWith('npc:') &&
            line.hides(x - BODY, z - BODY, x + BODY, z + BODY, y + TALL)
          )
            this.hide(one);
        }
      else if (top.name === 'interiors')
        for (let k = 0; k < top.children.length; k += 1)
          if (top.children[k]!.visible) this.rooms(top.children[k]!, line);
    }
  }

  private rooms(o: Object3D, line: Hides): void {
    for (let i = 0; i < o.children.length; i += 1) {
      const child = o.children[i]!;
      if (!child.visible) continue;
      const mesh = child as Mesh & {
        isInstancedMesh?: boolean;
        isSkinnedMesh?: boolean;
      };
      if (mesh.isMesh && !mesh.isInstancedMesh && !mesh.isSkinnedMesh) {
        let box = this.roomBoxes.get(mesh);
        if (!box) this.roomBoxes.set(mesh, (box = boxOf(mesh, this.box)));
        if (
          !child.children.length &&
          mesh.frustumCulled &&
          line.hides(box[0]!, box[2]!, box[3]!, box[5]!, box[4]!)
        )
          this.hide(child);
      } else if (child.children.length) this.rooms(child, line);
    }
  }

  dispose(): void {
    this.live = false;
    this.show();
    this.undo();
    for (const s of this.still) s.piece?.dispose();
    this.still.length = 0;
    this.known.clear();
  }
}
