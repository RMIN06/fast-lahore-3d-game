import {
  BufferGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { ofTerrace } from '../systems/terrace';
import { toLocal } from '../systems/interior';
import type { InteriorLayout, Rect } from '../systems/interior';
import { atOnce } from '../systems/slices';

// A block seen from inside: its own walls and roof must not stand in the view, but
// what is built onto it outside (porches, arcades, winding stairs) belongs to the
// view through the doors and windows, and must not jump up when one steps out. So do
// terraces in the facade and wings without rooms of their own, except where a passage to
// another block runs through.

type Point = readonly [number, number];

/** Draws nothing but still throws shadows. */
const ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/** Too thin or too low to keep the sun out of a room. */
const NO_SHADE = new Set(['steel_f', 'marble', 'door']);
/** Is not drawn at all. */
const nothing = new MeshBasicMaterial({ visible: false });
/** Never drawn: has the shader of the hidden walls built behind the loading screen. */
export const shellSample = (): Mesh => new Mesh(new BufferGeometry(), ghost);

/** Built on if it reaches this far out of the walls … (m) */
const OUT = 0.35,
  /** … and no further into them than this. */
  INTO = 0.7,
  /** The walls around the rooms are nearer to them than this; a wing reaches further. */
  WING = 3,
  /** So far the facade stands out in front of the windows of a passage at most. */
  FRONT = 2.6;

/** What the rooms of a block take up, and its outline on the ground. */
export interface Shape {
  layout: Pick<InteriorLayout, 'frame' | 'interior' | 'doors' | 'terraces'>;
  outline: readonly Point[];
  /** Pieces of passages from or to this block; nothing of the shell may stand in them. */
  passages?: readonly Passage[];
}
export interface Passage {
  frame: InteriorLayout['frame'];
  rect: Rect;
  y0: number;
  y1: number;
}

/** What lies between the windows of a passage and the outside of the facade. */
function frontOf(
  { side, from, to }: { side: keyof Rect; from: number; to: number },
  rect: Rect,
): Rect {
  const at = rect[side],
    end = at + (side.endsWith('0') ? -FRONT : FRONT),
    [a, b] = [Math.min(at, end), Math.max(at, end)];
  return side.startsWith('u')
    ? { u0: a, u1: b, v0: from, v1: to }
    : { u0: from, u1: to, v0: a, v1: b };
}

/** The pieces of all passages that touch a block. */
export const passagesOf = (
  layouts: readonly InteriorLayout[],
  buildingId: string,
): Passage[] =>
  layouts.flatMap(({ frame, floors, links, buildingId: owner }) =>
    links
      .filter((l) => [owner, l.leads.buildingId].includes(buildingId))
      .flatMap((l) => {
        const { base, top } = floors.find((f) => f.floorId === l.floorId)!;
        return (l.legs ?? [])
          .filter((g) => !g.door)
          .flatMap(({ rect, windows: w }) =>
            // The facade in front of its windows, too: one looks out there.
            (w ? [rect, frontOf(w, rect)] : [rect]).map((rect) => ({
              frame,
              rect,
              y0: base - 0.2,
              y1: top,
            })),
          );
      }),
  );

const lowest = (a: number, b: number, c: number) => Math.min(a, b, c),
  highest = (a: number, b: number, c: number) => Math.max(a, b, c);

/** Does a triangle reach into a passage? Exact for walls along it, which is all there is. */
function blocks({ frame, rect, y0, y1 }: Passage, t: readonly Vector3[]) {
  const [a, b, c] = t as [Vector3, Vector3, Vector3];
  if (highest(a.y, b.y, c.y) < y0 || lowest(a.y, b.y, c.y) > y1) return false;
  const [au, av] = toLocal(frame, [a.x, a.z]),
    [bu, bv] = toLocal(frame, [b.x, b.z]),
    [cu, cv] = toLocal(frame, [c.x, c.z]);
  return (
    highest(au, bu, cu) > rect.u0 - 0.05 &&
    lowest(au, bu, cu) < rect.u1 + 0.05 &&
    highest(av, bv, cv) > rect.v0 - 0.05 &&
    lowest(av, bv, cv) < rect.v1 + 0.05
  );
}

const outsideRect = ({ u0, u1, v0, v1 }: Rect, u: number, v: number) => {
  const du = Math.max(u0 - u, u - u1),
    dv = Math.max(v0 - v, v - v1);
  return du > 0 && dv > 0 ? Math.hypot(du, dv) : Math.max(du, dv);
};

/** Metres from the outline of a building; less than nothing inside it. */
export function outsideBy(outline: readonly Point[], x: number, z: number) {
  let inside = false,
    best = Infinity;
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
      inside = !inside;
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.min(
      1,
      Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
    );
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  });
  return inside ? -best : best;
}

/** So many corners are measured in one piece. */
const PIECE = 1000;

/**
 * Puts the triangles that stand outside first and the others behind them, as two
 * groups (used only with two materials). Returns how many corners stand outside.
 */
export const splitShell = (mesh: Mesh, shape: Shape): number =>
  atOnce(splitting(mesh, shape));

/** The same in pieces. Nothing changes before the last one, so somebody may walk in meanwhile. */
function* splitting(
  mesh: Mesh,
  { layout, outline, passages = [] }: Shape,
): Generator<undefined, number> {
  const geometry = mesh.geometry as BufferGeometry;
  const done = geometry.userData.outside as number | undefined;
  if (done !== undefined) return done;
  const { index } = geometry;
  const position = geometry.getAttribute('position');
  let count = 0;
  if (index) {
    const p = new Vector3();
    /** Of each corner: metres from the outline, the rooms and the nearest entrance hall. */
    const walls = new Float32Array(position.count),
      rooms = new Float32Array(position.count),
      halls = new Float32Array(position.count),
      /** Which terrace, counted from 1; 0 = none. */
      terrace = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i += 1) {
      if (i % PIECE === PIECE - 1) yield;
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const [u, v] = toLocal(layout.frame, [p.x, p.z]);
      walls[i] = outsideBy(outline, p.x, p.z);
      rooms[i] = outsideRect(layout.interior, u, v);
      let hall = Infinity;
      for (const d of layout.doors)
        hall = Math.min(hall, outsideRect(d.vestibule, u, v));
      halls[i] = hall;
      terrace[i] =
        layout.terraces.findIndex((t) => ofTerrace(t, p.x, p.y, p.z)) + 1;
    }
    const meanwhile = geometry.userData.outside as number | undefined;
    if (meanwhile !== undefined) return meanwhile;
    const old = index.array.slice(),
      { length } = old;
    let behind = length;
    const corners = [new Vector3(), new Vector3(), new Vector3()];
    // From both ends: what stands outside to the front, the rest to the back.
    for (let i = 0; i < length; i += 3) {
      const a = old[i]!,
        b = old[i + 1]!,
        c = old[i + 2]!;
      const least = (of: Float32Array) => Math.min(of[a]!, of[b]!, of[c]!),
        most = (of: Float32Array) => Math.max(of[a]!, of[b]!, of[c]!);
      const builtOn = most(walls) > OUT && least(walls) > -INTO,
        wing = most(rooms) > WING && least(rooms) > 0.2 && least(halls) > -0.05;
      const open =
        terrace[a]! > 0 &&
        terrace[a] === terrace[b] &&
        terrace[a] === terrace[c];
      let outside = builtOn || wing || open;
      if (outside && passages.length) {
        [a, b, c].forEach((i, k) =>
          corners[k]!.fromBufferAttribute(position, i).applyMatrix4(
            mesh.matrixWorld,
          ),
        );
        outside = !passages.some((p) => blocks(p, corners));
      }
      const to = outside ? count : (behind -= 3);
      if (outside) count += 3;
      index.array[to] = a;
      index.array[to + 1] = b;
      index.array[to + 2] = c;
    }
    if (count && count < length) index.needsUpdate = true;
    else index.array.set(old);
    geometry.clearGroups();
    geometry.addGroup(0, count, 0);
    if (count < length) geometry.addGroup(count, length - count, 1);
  }
  geometry.userData.outside = count;
  return count;
}

/** The parts of a block that hide or split for somebody inside. */
function shellOf(block: Object3D): Mesh[] {
  const found: Mesh[] = [];
  block.updateMatrixWorld();
  block.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    // Two materials: the block is open already, somebody went in very early.
    const { name } = ([o.material] as Material[]).flat()[0]!;
    // Interiors hides the dark boxes behind open doors by this name.
    if (!name.startsWith('doorway')) found.push(o);
  });
  return found;
}

/** Longest piece of that work beside play (ms). */
const LONGEST = 6;

/** Splits a block in small steps, so that walking in later costs nothing. */
export async function prepareShell(
  block: Object3D,
  shape: Shape,
  rest: () => Promise<unknown>,
): Promise<void> {
  for (const mesh of shellOf(block)) {
    const work = splitting(mesh, shape);
    let began = performance.now();
    while (!work.next().done)
      if (performance.now() - began > LONGEST) {
        await rest();
        began = performance.now();
      }
    await rest();
  }
}

/** Hides the walls and roof of a block for somebody inside; call the result to undo it. */
export function openShell(block: Object3D, shape: Shape): () => void {
  const swapped = shellOf(block).map((mesh): [Mesh, Material] => {
    const own = mesh.material as Material,
      hidden = mesh.castShadow && !NO_SHADE.has(own.name) ? ghost : nothing;
    mesh.material = splitShell(mesh, shape) ? [own, hidden] : hidden;
    return [mesh, own];
  });
  return () => swapped.forEach(([mesh, own]) => (mesh.material = own));
}
