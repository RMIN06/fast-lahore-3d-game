import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ActName } from '../../realism/acts';
import { HeldThings } from '../../realism/held';
import { npcCurtain } from '../../state/npc-store';
import { seatAt } from '../../state/seats';
import { taskData } from '../../state/task-store';
import type { Fixture } from '../../systems/fixtures';
import { hash, rng } from '../../systems/npc';
import { CharacterRig } from '../../world/character-mesh';
import { mateLook } from '../classroom/stage';
import { Talk } from '../classroom/hud';
import type { Hunt, HuntNews, HuntView } from '../rounds';
import type { MiniGameContext } from '../types';
import { pickChairs, readerAct, spotFor } from './readers';

// The library during the book hunt: every shelf shows its letter, the wanted
// book stands out of its row, found books pile up on the arm, and people sit at
// the tables and read. The rules are those of rounds.ts.

/** The shelf of art/furniture.py: books look along −z (m). */
const SHELF = {
  front: 0.155,
  depth: 0.19,
  plate: { x: 0.55, y: 2, z: 0.2035 },
};
/** Top of the reading tables (m). */
const TABLE = 0.757;
const SPINES = ['#8c2f2b', '#1f5a6b', '#7a5a1e'];
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
const CELL = { w: 256, h: 94, across: 6 };

interface Reader {
  rig: CharacterRig;
  habit: number;
  /** Sits up, or is bent over the book. */
  upright: boolean;
  look: Vector3;
  height: number;
  /** Looks up for so long (s). */
  up: number;
  seat: { x: number; z: number };
}
interface Book {
  group: Group;
  label: MeshBasicMaterial;
}

export class Library implements HuntView {
  readonly talk = new Talk();
  private readonly root = new Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly readers: Reader[] = [];
  private readonly held: HeldThings;
  private readonly shelves = new Map<string, Fixture>();
  private readonly books: Book[] = [];
  private readonly arm = new Group();
  private readonly eye = new Vector3();
  private time = 0;
  private out = 0;
  /** The found book is on its way from the shelf to the arm, 0..1. */
  private fly = 1;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly curtain = npcCurtain.current;
  private readonly moving: Parameters<CharacterRig['move']>[0] = {
    state: 'sit',
    distance: 0,
    dt: 0,
  };

  constructor(
    private readonly ctx: MiniGameContext,
    hunt: Hunt,
  ) {
    const { spaceId } = ctx.venue;
    this.root.name = 'library-hunt';
    ctx.scene.add(this.root);
    this.held = this.own(new HeldThings(this.root));
    const mine = taskData().fixtures.filter((f) => f.spaceId === spaceId);
    for (const f of mine)
      if (f.kind === 'shelf' && f.code) this.shelves.set(f.code, f);
    if (typeof document === 'undefined') return;
    document.documentElement?.classList.add('playing-hunt');
    this.signs();
    hunt.targets.forEach((t, i) => this.book(t.shelf, t.call, i));
    this.arm.visible = false;
    this.root.add(this.arm);
    this.sit(mine.filter((f) => f.kind === 'seat'));
  }

  private own<T extends { dispose(): void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /** Letters and numbers on the two plates of every shelf, and large on its top. */
  private signs() {
    const list = [...this.shelves.values()];
    const down = Math.ceil(list.length / CELL.across);
    const c = document.createElement('canvas');
    c.width = CELL.w * CELL.across;
    c.height = CELL.h * down;
    const g = c.getContext('2d')!;
    const parts: BufferGeometry[] = [],
      frames: BufferGeometry[] = [];
    list.forEach((shelf, i) => {
      const x = (i % CELL.across) * CELL.w,
        y = Math.floor(i / CELL.across) * CELL.h;
      g.fillStyle = '#f7f3e6';
      g.fillRect(x, y, CELL.w, CELL.h);
      g.fillStyle = '#0f5a5e';
      g.fillRect(x, y, 78, CELL.h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.font = `700 66px ${SIGN}`;
      g.fillText(shelf.code!.slice(0, 1), x + 39, y + 50);
      g.fillStyle = '#1b2148';
      g.font = `700 72px ${SIGN}`;
      g.fillText(shelf.code!, x + 166, y + 51);
      const sign = (
        w: number,
        h: number,
        px: number,
        py: number,
        pz: number,
      ) => {
        const p = new PlaneGeometry(w, h);
        const uv = p.getAttribute('uv') as BufferAttribute;
        for (let k = 0; k < uv.count; k += 1)
          uv.setXY(
            k,
            (x + 2 + uv.getX(k) * (CELL.w - 4)) / c.width,
            1 - (y + 2 + (1 - uv.getY(k)) * (CELL.h - 4)) / c.height,
          );
        parts.push(
          this.stand(p.rotateY(Math.PI).translate(px, py, -pz), shelf),
        );
      };
      const { plate } = SHELF;
      for (const s of [-1, 1]) sign(0.29, 0.104, s * plate.x, plate.y, plate.z);
      sign(0.6, 0.22, 0, 2.235, 0.0165);
      frames.push(
        this.stand(
          new BoxGeometry(0.64, 0.25, 0.03).translate(0, 2.2305, 0),
          shelf,
        ),
      );
    });
    const map = this.own(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const add = (list_: BufferGeometry[], material: Material) => {
      const whole = this.own(mergeGeometries(list_));
      for (const p of list_) p.dispose();
      const m = new Mesh(whole, this.own(material));
      m.name = 'shelf-signs';
      this.root.add(m);
    };
    add(parts, new MeshStandardMaterial({ map, roughness: 0.7 }));
    add(frames, new MeshStandardMaterial({ color: '#7b5330', roughness: 0.6 }));
  }

  /** From the frame of a shelf into the world. */
  private stand(g: BufferGeometry, { position: [x, y, z], yaw }: Fixture) {
    return g.rotateY(yaw).translate(x, y, z);
  }

  /** The wanted book: its own spine with the number on it. */
  private book(code: string, call: string, i: number) {
    const shelf = this.shelves.get(code);
    const group = new Group();
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 640;
    const g = c.getContext('2d')!;
    g.fillStyle = SPINES[i % SPINES.length]!;
    g.fillRect(0, 0, 128, 640);
    g.fillStyle = '#e2b659';
    for (const y of [36, 52, 588, 604]) g.fillRect(0, y, 128, 6);
    g.fillStyle = '#f7f3e6';
    g.fillRect(8, 90, 112, 460);
    g.fillStyle = '#1b2148';
    g.translate(64, 320);
    g.rotate(Math.PI / 2);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 96px ${SIGN}`;
    g.fillText(call, 0, 6);
    const map = this.own(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const w = 0.056,
      h = 0.275,
      d = SHELF.depth;
    const cover = this.own(
      new MeshStandardMaterial({
        color: SPINES[i % SPINES.length]!,
        roughness: 0.55,
      }),
    );
    const pages = this.own(
      new MeshStandardMaterial({ color: '#efe7d2', roughness: 0.9 }),
    );
    const body = new Mesh(this.own(new BoxGeometry(w, h, d)), cover);
    const paper = new Mesh(
      this.own(new BoxGeometry(w - 0.008, h + 0.0008, d - 0.012)),
      pages,
    );
    paper.position.z = 0.004;
    const label = this.own(new MeshBasicMaterial({ map }));
    const spine = new Mesh(this.own(new PlaneGeometry(w, h)), label);
    spine.rotation.y = Math.PI;
    spine.position.z = -d / 2 - 0.0008;
    body.castShadow = true;
    group.add(body, paper, spine);
    group.visible = false;
    if (shelf) {
      const { x, y } = spotFor(`${code}:${call}`);
      group.userData = { x, y: y + h / 2, code };
      this.root.add(group);
    }
    this.books.push({ group, label });
  }

  /** People at the tables, always the same ones. */
  private sit(chairs: readonly Fixture[]) {
    const list = pickChairs(chairs);
    for (const { chair, upright } of list) {
      const { body, look } = mateLook(chair);
      const rig = new CharacterRig(body, look);
      const [x, y, z] = chair.position;
      rig.group.position.set(x, y, z);
      rig.group.rotation.y = chair.yaw;
      rig.group.name = 'reader';
      rig.minLevel = 1;
      this.root.add(rig.group);
      this.readers.push({
        rig,
        habit: rng(hash(`habit:${chair.id}`))(),
        upright,
        look: new Vector3(),
        height: seatAt(chair.position)?.height ?? 0.49,
        up: 0,
        seat: { x, z },
      });
    }
    const before = this.curtain;
    npcCurtain.current = (at) =>
      (before?.(at) ?? false) ||
      this.readers.some(
        (r) =>
          Math.abs(r.seat.x - at[0]) < 0.45 &&
          Math.abs(r.seat.z - at[2]) < 0.45,
      );
  }

  update(
    dt: number,
    hunt: Hunt,
    facing: string | undefined,
    news: HuntNews | undefined,
  ) {
    this.time += dt;
    this.talk.update(dt);
    if (news) this.hear(news, hunt);
    this.ctx.camera.getWorldPosition(this.eye);
    this.shelfBook(dt, hunt, facing);
    this.carry(dt, hunt);
    this.held.begin();
    for (let i = 0; i < this.readers.length; i += 1)
      this.read(this.readers[i]!, dt);
    this.held.end();
    this.root.updateMatrixWorld();
  }

  private hear({ shelf, found }: HuntNews, hunt: Hunt) {
    const { ctx, talk } = this;
    if (found) {
      this.fly = 0;
      this.from.copy(this.books[hunt.found - 1]!.group.position);
      talk.cheer(hunt.over ? 'All found!' : 'Found it!');
      return;
    }
    talk.cheer(`Not on ${shelf}: −5 s`, false);
    // Too loud: the nearest readers look up.
    const [px, , pz] = ctx.player.feet();
    let near = Infinity;
    for (const r of this.readers) {
      const d = Math.hypot(r.seat.x - px, r.seat.z - pz);
      near = Math.min(near, d);
      if (d < 12) r.up = 1.4 + r.habit * 1.6;
    }
    if (near < 12) talk.say('A reader', 'Shhh!', 'top', 'whisper', 1.6);
  }

  /** It stands out a little, and more when the player is before the right shelf. */
  private shelfBook(dt: number, hunt: Hunt, facing: string | undefined) {
    for (let i = hunt.found; i < this.books.length; i += 1) {
      const { group, label } = this.books[i]!;
      const wanted = i === hunt.found && this.fly >= 1;
      const shelf = this.shelves.get(hunt.targets[i]!.shelf);
      group.visible = wanted && shelf !== undefined;
      if (!wanted || !shelf) continue;
      const here = facing === shelf.code;
      this.out += ((here ? 1 : 0) - this.out) * Math.min(1, dt * 6);
      const { x, y } = group.userData as { x: number; y: number };
      const z = -(SHELF.front - SHELF.depth / 2 + 0.03 + 0.055 * this.out);
      const c = Math.cos(shelf.yaw),
        s = Math.sin(shelf.yaw);
      const [px, py, pz] = shelf.position;
      group.position.set(px + c * x + s * z, py + y, pz - s * x + c * z);
      group.rotation.set(0, shelf.yaw, 0);
      const light = 0.8 + this.out * (0.5 + 0.35 * Math.sin(this.time * 5));
      label.color.setRGB(light, light, light * (1 - 0.12 * this.out));
    }
  }

  /** Found books lie on the arm, low on the right of the picture. */
  private carry(dt: number, hunt: Hunt) {
    const { arm, ctx, eye, to, from } = this;
    arm.visible = hunt.found > 0;
    if (!arm.visible) return;
    this.fly = Math.min(1, this.fly + dt * 1.6);
    const { camera } = ctx;
    const [fx, fy, fz] = ctx.player.feet();
    const own = Math.hypot(eye.x - fx, eye.z - fz) < 0.6;
    if (own) {
      to.set(0.27, -0.235, -0.52);
      camera.localToWorld(to);
      arm.position.copy(to);
      arm.quaternion.copy(camera.quaternion);
      arm.rotateX(0.35);
      arm.rotateY(0.25);
    } else {
      // Seen from behind: in front of the chest.
      const yaw = ctx.player.yaw();
      arm.position.set(
        fx - Math.sin(yaw) * 0.3,
        fy + 1.08,
        fz - Math.cos(yaw) * 0.3,
      );
      arm.rotation.set(0, yaw, 0);
    }
    for (let i = 0; i < hunt.found; i += 1) {
      const { group, label } = this.books[i]!;
      const last = i === hunt.found - 1 && this.fly < 1;
      group.visible = true;
      if (last) {
        const k = this.fly * this.fly * (3 - 2 * this.fly);
        group.position.lerpVectors(from, arm.position, k);
        group.position.y += Math.sin(k * Math.PI) * 0.12;
        continue;
      }
      if (group.parent !== arm) {
        arm.add(group);
        // Flat, one on the other, the numbers towards the reader.
        group.rotation.set(0, Math.PI + (i % 2 ? 0.09 : -0.06), -Math.PI / 2);
        group.position.set(0, i * 0.058, 0);
        group.scale.setScalar(own ? 0.8 : 1);
        group.position.y *= group.scale.x;
        label.color.setScalar(0.9);
      }
    }
  }

  private read(r: Reader, dt: number) {
    const { moving, eye } = this;
    r.up -= dt;
    const act: ActName | undefined =
      r.up > 0 ? undefined : readerAct(r.habit, r.upright, this.time);
    r.look.copy(eye);
    r.rig.lookAt = act ? undefined : r.look;
    moving.dt = dt;
    moving.act = act;
    moving.table = TABLE;
    moving.seat = r.height;
    r.rig.move(moving);
    this.held.add(r.rig);
  }

  dispose() {
    npcCurtain.current = this.curtain;
    globalThis.document?.documentElement?.classList.remove('playing-hunt');
    for (const r of this.readers) r.rig.dispose();
    this.readers.length = 0;
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    (this.root as Object3D).removeFromParent();
    this.root.clear();
  }
}

export const startLibrary = (ctx: MiniGameContext, hunt: Hunt): HuntView =>
  new Library(ctx, hunt);
