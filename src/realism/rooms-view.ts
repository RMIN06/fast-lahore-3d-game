import * as THREE from 'three';
import { floorAt, inRect, toLocal } from '../systems/interior';
import type { FloorLayout, InteriorLayout } from '../systems/interior';
import { atOnce } from '../systems/slices';
import type { Outlook } from './outlook';
import { balusterGeometry, buildFloor } from './rooms-build';
import type { FloorModel, Part } from './rooms-build';
import type { CellRanges } from './rooms-cull/ranges';
import { roomMaterials } from './rooms-materials';
import { planFloor } from './rooms-plan';
import { signSheet } from './rooms-signs';
import type { SignSheet } from './rooms-signs';
import { blockStyle } from './rooms-style';

/**
 * The inside of one block in the scene. Floors are built when first needed and only the
 * ones that can be seen from the camera are drawn. Main thread only.
 *
 * @example
 * const view = new BlockView(layout, 8);
 * scene.add(view.group);
 * view.update(camera.position, true); // every frame, cheap when nothing changes
 * view.dispose();
 */
interface FloorView {
  model: FloorModel;
  parts: Record<Part, THREE.Group>;
  posts?: THREE.InstancedMesh;
  /** Floors and ceilings: they face one way only, so from the wrong side nothing of them shows. */
  flat: { mesh: THREE.Mesh; up: boolean; y: number }[];
  /** Every mesh of the floor and the stretch of it that each room fills. */
  pieces: { mesh: THREE.Mesh; ranges: CellRanges }[];
}

/** Whether every corner of a mesh faces up (true) or down (false), and the height it starts to show at. */
export function flatOf(
  geometry: THREE.BufferGeometry,
): { up: boolean; y: number } | undefined {
  const n = geometry.getAttribute('normal'),
    p = geometry.getAttribute('position');
  let low = Infinity,
    high = -Infinity,
    up = 0,
    down = 0;
  for (let i = 0; i < p.count; i += 1) {
    if (n.getY(i) > 0.99) up += 1;
    if (n.getY(i) < -0.99) down += 1;
    low = Math.min(low, p.getY(i));
    high = Math.max(high, p.getY(i));
  }
  if (up === p.count) return { up: true, y: low };
  return down === p.count ? { up: false, y: high } : undefined;
}

/** Furniture comes before both (`FURNITURE_ORDER` in furniture.ts), people and the campus after them. */
const WALLS_ORDER = -2,
  FLATS_ORDER = -1;
const PARTS = ['core', 'rooms', 'upper', 'link'] as const;
const wholeFloor = ({ pieces }: FloorView) => {
  for (let i = 0; i < pieces.length; i += 1)
    pieces[i]!.mesh.geometry.setDrawRange(0, Infinity);
};
/** Work on a floor nobody sees yet, for each frame (ms); one room can take longer. */
const SLICE = 3;

/** What of one floor is drawn. */
export type Shown = {
  core: boolean;
  rooms: boolean;
  upper: boolean;
  link: boolean;
};
/** What shows through a passage: its own walls only, or the floor behind it as well. */
export type Through = { floorId: string; whole: boolean };

/**
 * Decides which floors a viewer can see. From outside only the ground-floor hall shows
 * through the door, and through a passage only what `through` says; in a room only that floor; in halls and corridors also the floors
 * above and below, which are open to each other at the stairs and atriums.
 */
export function shownFloors(
  layout: InteriorLayout,
  eye: { x: number; y: number; z: number },
  inside: boolean,
  through?: Through,
): Map<string, Shown> {
  const out = new Map<string, Shown>();
  // Looked at through a passage from the next block: only the floor it leads to.
  if (!inside && through)
    return out.set(through.floorId, {
      core: through.whole,
      rooms: through.whole,
      upper: false,
      link: true,
    });
  if (!inside) {
    const ground = layout.floors.find((f) => f.level === 0);
    if (!ground) return out;
    const hall = { core: true, rooms: false, upper: false, link: false };
    out.set(ground.floorId, hall);
    // An atrium shows its upper floor through the door as well.
    const above = layout.floors[layout.floors.indexOf(ground) + 1];
    if (above && layout.voids.some((o) => o.floorId === above.floorId))
      out.set(above.floorId, hall);
    // The stairs behind the door at the end of the block go down from there.
    if (
      layout.exit &&
      toLocal(layout.frame, [eye.x, eye.z])[0] > layout.interior.u1
    )
      out.set(layout.exit.fromFloor, hall);
    return out;
  }
  const floor = floorAt(layout, eye.y - 0.4),
    i = layout.floors.indexOf(floor);
  out.set(floor.floorId, { core: true, rooms: true, upper: true, link: true });
  const [u, v] = toLocal(layout.frame, [eye.x, eye.z]);
  const room = floor.rooms.find(
    (r) => (floor.corridors || r.closed) && !r.corner && inRect(r.rect, u, v),
  );
  // Deep in a passage the stairs are out of sight.
  const passing = layout.links.some(
    (l) =>
      l.floorId === floor.floorId &&
      (l.legs?.some((leg) => inRect(leg.rect, u, v)) ||
        (l.way && inRect(l.way, u, v, -1.5))),
  );
  if (!room && !passing)
    for (const near of [layout.floors[i - 1], layout.floors[i + 1]])
      if (near) {
        // Through an atrium the glass fronts of the next floor show as well.
        // So do the rooms beside the gallery of a two-storey hall.
        // The opening is in the upper one of the two floors.
        const upper = near === layout.floors[i + 1] ? near : floor;
        const linked =
          Boolean(layout.grand) ||
          layout.voids.some((o) => o.floorId === upper.floorId);
        out.set(near.floorId, {
          core: true,
          rooms: linked && Boolean(near.corridors),
          upper: true,
          link: false,
        });
      }
  // Through the open door of a room beside the second stairs.
  const { exit } = layout;
  if (room && exit)
    for (const [here, there] of [
      [exit.fromFloor, exit.toFloor],
      [exit.toFloor, exit.fromFloor],
    ] as const)
      if (floor.floorId === here)
        out.set(there, { core: true, rooms: false, upper: true, link: false });
  // Openings above each other show the hall two floors away as well.
  const pierced = (f: FloorLayout | undefined) =>
    Boolean(f && layout.voids.some((o) => o.floorId === f.floorId));
  if (!room)
    for (const [first, second, far] of [
      [i, i - 1, i - 2],
      [i + 1, i + 2, i + 2],
    ] as const)
      if (
        layout.floors[far] &&
        pierced(layout.floors[first]) &&
        pierced(layout.floors[second])
      )
        out.set(layout.floors[far].floorId, {
          core: true,
          rooms: false,
          upper: false,
          link: false,
        });
  return out;
}

export class BlockView {
  readonly group = new THREE.Group();
  private readonly floors = new Map<string, FloorView>();
  private readonly sheet: SignSheet;
  private posts?: THREE.BufferGeometry;
  /** The floor that is being built ahead, a little in every frame. */
  private ahead?: { floor: FloorLayout; work: Generator<unknown, FloorModel> };
  /** Time spent building the last floor (ms), for the dev view. */
  buildMs = 0;

  constructor(
    readonly layout: InteriorLayout,
    private readonly aniso: number,
  ) {
    this.group.name = `interior:${layout.buildingId}`;
    const f = layout.frame;
    this.group.position.set(f.origin[0], 0, f.origin[1]);
    this.group.rotation.y = Math.atan2(-f.u[1], f.u[0]);
    this.group.updateMatrixWorld(true);
    this.sheet = signSheet(layout);
  }

  private build(floor: FloorLayout): void {
    const start = performance.now();
    // Begun already: only the rest is left.
    const begun = this.ahead?.floor === floor ? this.ahead.work : undefined;
    if (begun) this.ahead = undefined;
    this.show(
      floor,
      atOnce(begun ?? buildFloor(this.layout, floor, this.sheet)),
    );
    this.buildMs = performance.now() - start;
  }

  private show(floor: FloorLayout, model: FloorModel): void {
    const materials = roomMaterials(this.aniso);
    const parts = {
      core: new THREE.Group(),
      rooms: new THREE.Group(),
      upper: new THREE.Group(),
      link: new THREE.Group(),
    };
    const flat: FloorView['flat'] = [],
      pieces: FloorView['pieces'] = [];
    for (const { part, material, geometry, ranges } of model.pieces) {
      const [kind, style] = material.split(':') as [string, string | undefined];
      const mesh = new THREE.Mesh(
        geometry,
        kind === 'floor'
          ? materials.floor(style!)
          : kind === 'ceiling'
            ? materials.ceiling(style!)
            : kind === 'sign'
              ? materials.sign(this.sheet.texture)
              : materials[
                  kind as
                    | 'wall'
                    | 'brick'
                    | 'trim'
                    | 'pane'
                    | 'glass'
                    | 'inlay'
                    | 'shade'
                ],
      );
      mesh.name = `${floor.floorId}:${part}:${material}`;
      // Walls before the campus behind an open door, floors and ceilings after what stands
      // before them: what is hidden by then costs next to nothing.
      mesh.renderOrder =
        kind === 'floor' || kind === 'ceiling' ? FLATS_ORDER : WALLS_ORDER;
      // Glass last, so the room behind it is already there.
      if (kind === 'glass') mesh.renderOrder = 2;
      if (kind === 'shade') mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      parts[part].add(mesh);
      pieces.push({ mesh, ranges });
      const side =
        kind === 'floor' || kind === 'ceiling' ? flatOf(geometry) : undefined;
      if (side) flat.push({ mesh, ...side });
    }
    const view: FloorView = { model, parts, flat, pieces };
    const n = model.balusters.length / 6;
    if (n) {
      this.posts ??= balusterGeometry(blockStyle(this.layout.buildingId).wood);
      const geometry = this.posts.clone(),
        light = new Float32Array(n * 2);
      const posts = new THREE.InstancedMesh(geometry, materials.trim, n),
        m = new THREE.Matrix4();
      for (let i = 0; i < n; i += 1) {
        const [x, y, z, h, lamp, day] = model.balusters.subarray(
          i * 6,
          i * 6 + 6,
        ) as unknown as [number, number, number, number, number, number];
        posts.setMatrixAt(i, m.makeScale(1, h, 1).setPosition(x, y, z));
        light.set([lamp, day], i * 2);
      }
      geometry.setAttribute(
        'aLight',
        new THREE.InstancedBufferAttribute(light, 2),
      );
      posts.name = `${floor.floorId}:balusters`;
      posts.computeBoundingSphere();
      parts.core.add(posts);
      view.posts = posts;
    }
    for (const [name, g] of Object.entries(parts)) {
      g.name = name;
      g.visible = false;
      this.group.add(g);
    }
    this.floors.set(floor.floorId, view);
  }

  /**
   * Shows what the camera can see; builds at most one missing floor per call, the
   * viewer's own first, so walking upstairs never stalls for long.
   */
  update(
    eye: { x: number; y: number; z: number },
    inside: boolean,
    through?: Through,
  ): void {
    const shown = shownFloors(this.layout, eye, inside, through);
    let built = false;
    for (const id of shown.keys()) {
      if (built || this.floors.has(id)) continue;
      this.build(this.layout.floors.find((f) => f.floorId === id)!);
      built = true;
    }
    for (const [id, view] of this.floors) {
      const s = shown.get(id);
      view.parts.core.visible = Boolean(s?.core);
      view.parts.rooms.visible = Boolean(s?.rooms);
      view.parts.upper.visible = Boolean(s?.upper);
      view.parts.link.visible = Boolean(s?.link);
      for (const { mesh, up, y } of view.flat)
        mesh.visible = up ? eye.y > y : eye.y < y;
    }
    if (inside && !built) this.lookAhead(eye.y);
  }

  /**
   * Leaves out of this one picture the rooms that `own` does not see, on every floor.
   * `hide` keeps what it hides until the picture is drawn; `whole` brings the rest back.
   */
  narrow(own: Outlook, hide: (o: THREE.Object3D) => void): void {
    this.own = own;
    this.hide = hide;
    this.floors.forEach(this.narrowFloor);
    this.narrowed = true;
  }

  // Kept and not made anew: this runs in every picture.
  private readonly narrowFloor = (view: FloorView, floorId: string) => {
    const own = this.own!,
      hide = this.hide!,
      first = own.firstOf(this.layout.buildingId, floorId);
    if (first < 0) return;
    this.first = first;
    let any = false;
    for (let i = view.model.cells - 1; i >= 0 && !any; i -= 1)
      any = own.seenAt(first + i);
    if (!any) {
      for (let i = 0; i < PARTS.length; i += 1) hide(view.parts[PARTS[i]!]);
      return;
    }
    for (let i = 0; i < view.pieces.length; i += 1) {
      const { mesh, ranges } = view.pieces[i]!;
      if (!mesh.visible || !mesh.parent!.visible) continue;
      if (ranges.pick(this.shows))
        mesh.geometry.setDrawRange(ranges.from, ranges.count);
      else hide(mesh);
    }
  };

  /** Every room is drawn again, for mirrors and photographs. */
  whole(): void {
    if (!this.narrowed) return;
    this.narrowed = false;
    this.floors.forEach(wholeFloor);
  }

  private narrowed = false;
  private own?: Outlook;
  private hide?: (o: THREE.Object3D) => void;
  private first = 0;
  private readonly shows = (cell: number) =>
    this.own!.seenAt(this.first + cell);

  /**
   * Builds the other floors of the block, the nearest first, so that the next stairs find
   * them ready: an opening can bring two new ones into view at the same moment.
   */
  private lookAhead(y: number): void {
    const { floors } = this.layout,
      here = floors.indexOf(floorAt(this.layout, y - 0.4));
    for (let i = 2; i < floors.length * 2 && !this.ahead; i += 1) {
      const floor = floors[here + (i % 2 ? -1 : 1) * (i >> 1)];
      if (floor && !this.floors.has(floor.floorId))
        this.ahead = {
          floor,
          work: buildFloor(this.layout, floor, this.sheet),
        };
    }
    if (!this.ahead) return;
    const { floor, work } = this.ahead,
      end = performance.now() + SLICE;
    do {
      const { done, value } = work.next();
      if (!done) continue;
      this.ahead = undefined;
      this.show(floor, value);
      return;
    } while (performance.now() < end);
  }

  /** Builds a floor before it is seen; says whether that took place now. */
  prepare(floorId: string): boolean {
    if (this.floors.has(floorId)) return false;
    this.build(this.layout.floors.find((f) => f.floorId === floorId)!);
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const { model, posts } of this.floors.values()) {
      model.dispose();
      posts?.geometry.dispose();
      posts?.dispose();
    }
    this.floors.clear();
    this.ahead = undefined;
    this.posts?.dispose();
    this.sheet.dispose();
  }
}

/** A viewpoint inside a room or hall, for the dev view: id is a space id or "F/G/hall". */
export function findCell(layouts: readonly InteriorLayout[], id: string) {
  const [building, floorId, name] = id.split('/');
  for (const layout of layouts)
    for (const floor of layout.floors) {
      if (name && (layout.buildingId !== building || floor.floorId !== floorId))
        continue;
      const cell = planFloor(layout, floor).find((c) =>
        name ? c.id === `${floorId}:${name}` || c.id === name : c.id === id,
      );
      if (cell) return { layout, floor, cell };
    }
  return undefined;
}
