import * as THREE from 'three';
import { fxPlay } from '../fx/sound';
import { lifted, liftOut } from '../realism/lift';
import type { Lift } from '../realism/lift';
import { lampsOut } from '../realism/lamps';
import type { LampOut } from '../realism/lamps';
import { usePlayerStore } from '../state/player-store';
import { driveEvents, TOUCH } from './events';
import type { Crash } from './events';
import { driver } from './hook';
import type { DrivePart, DriveView, MakePart } from './parts';

// Slim poles that stand alone: lamps with their banners and flags, signposts, flagpoles, the
// volleyball net. The first hit stops the vehicle and leaves the pole leaning, the next one bends
// it, the third lays it down. Walls, trees and posts that carry a roof stay hard.

/** Sizes of the boxes round such poles (m): width, height, and how far arms, plates and cloth reach. */
const KINDS = [
  { w: 0.34, h: 3.2, reach: 0.95 }, // lanterns and twin lamps in the gardens
  { w: 0.36, h: 3.2, reach: 0.95 },
  { w: 0.36, h: 3.6, reach: 0.95 },
  { w: 0.3, h: 3, reach: 0.95 }, // lamps of the cafe
  { w: 0.2, h: 3.05, reach: 1.3 }, // signposts
  { w: 0.24, h: 5.4, reach: 0.5 }, // slim lamps of the car park
  { w: 0.25, h: 4, reach: 1 }, // floodlights
  { w: 0.35, h: 4, reach: 1 }, // flags
  { w: 0.15, h: 2.4, reach: 0.2 }, // the posts of the volleyball net
] as const;
/** Two posts of this size and no farther apart hold one net (m). */
const NET = { w: 0.15, h: 2.4, far: 12 };
/** Round the foot nothing else belongs to the pole (m), up to this height. */
const FOOT = 0.23,
  ARMS = 2.6;
/** On a signpost of this width the plates begin lower (m). */
const SIGN = 0.2,
  PLATES = 1.6;
/** No pole is higher (m). */
const TOP = 10;

/** A harder hit than this counts for one and a half (m/s). */
export const HARD = 14;
/** How far it leans after each stage (rad); the last lies on the ground. */
export const LEANS = [0, 0.14, 0.62, 1.52] as const;
/** The same push is not counted twice (s). */
const PAUSE = 0.7;
/** What is left of the speed when it breaks. */
const GOES_ON = 0.55;
/** Somebody mends it after so long (s), when nobody is near (m). */
export const MENDED = 300,
  FAR = 45;

export interface PolePlace {
  /** Names of the boxes: one, or two with a net between them. */
  ids: string[];
  /** Middle and foot of each. */
  at: { x: number; y: number; z: number }[];
  w: number;
  reach: number;
}
interface Box {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
}
const same = (a: number, b: number) => Math.abs(a - b) < 0.004;

/** Which of the boxes of the campus are poles. */
export function polesOf(boxes: readonly Box[]): PolePlace[] {
  const out: PolePlace[] = [];
  let post: PolePlace | undefined;
  for (const b of boxes) {
    const kind = KINDS.find(
      (k) => same(b.w, k.w) && same(b.d, k.w) && same(b.h, k.h),
    );
    if (!kind) continue;
    const at = { x: b.x, y: b.y, z: b.z };
    if (same(b.w, NET.w) && same(b.h, NET.h)) {
      const a = post?.at[0];
      if (post && a && Math.hypot(a.x - b.x, a.z - b.z) < NET.far) {
        post.ids.push(b.id);
        post.at.push(at);
        post = undefined;
        continue;
      }
    }
    const pole = { ids: [b.id], at: [at], w: kind.w, reach: kind.reach };
    if (same(b.w, NET.w)) post = pole;
    out.push(pole);
  }
  return out;
}

/** The stage after hits of this weight. */
export const stageOf = (hits: number): number => Math.min(3, Math.floor(hits));
export const weightOf = (speed: number): number =>
  speed < TOUCH ? 0 : speed > HARD ? 1.5 : 1;

/**
 * Where a point of a bent pole goes: `s` over the foot, `r` beside it along the way it leans.
 * It is straight below and above the bend, which lies where a bumper hits.
 */
export function bentAt(
  s: number,
  r: number,
  lean: number,
  out: { up: number; along: number; turn: number },
): void {
  const from = lean > 1 ? 0.06 : 0.2,
    to = lean > 1 ? 0.3 : 1.1;
  const t = Math.min(1, Math.max(0, (s - from) / (to - from)));
  const turn = lean * t;
  // A round bend: the arc up to here, then straight on.
  const k = lean / (to - from),
    arc = Math.min(Math.max(0, s - from), to - from),
    rest = Math.max(0, s - to);
  const small = Math.abs(lean) < 1e-4;
  const along = small ? 0 : (1 - Math.cos(k * arc)) / k,
    up = small ? arc : Math.sin(k * arc) / k;
  out.turn = turn;
  out.along = along + rest * Math.sin(turn) + r * Math.cos(turn);
  out.up = Math.min(s, from) + up + rest * Math.cos(turn) - r * Math.sin(turn);
}

interface Post {
  hits: number;
  stage: number;
  /** The way it leans, level, of length 1. */
  dx: number;
  dz: number;
  lean: number;
  speed: number;
  pause: number;
}
interface Pole extends PolePlace {
  posts: Post[];
  lift: Lift | undefined;
  /** Corners as they were: place and normal. */
  was: { at: Float32Array; up: Float32Array }[];
  moving: boolean;
  age: number;
  dark: (() => void) | undefined;
}

const bent = { up: 0, along: 0, turn: 0 };

class Poles implements DrivePart {
  private readonly poles: Pole[];
  private readonly root = new THREE.Group();
  private readonly offs: (() => void)[];
  private readonly mendAll = () => {
    for (const p of this.poles) this.mend(p);
  };

  constructor(private readonly d: DriveView) {
    this.root.name = 'poles';
    d.effects.root.add(this.root);
    const boxes: Box[] = [];
    for (const [id, c] of driver.rig!.colliders) {
      if (!id.startsWith('solid:')) continue;
      const half = c.halfExtents();
      if (!half) continue;
      const { x, y, z } = c.translation();
      boxes.push({
        id,
        x,
        y: y - half.y,
        z,
        w: half.x * 2,
        d: half.z * 2,
        h: half.y * 2,
      });
    }
    this.poles = polesOf(boxes).map((p) => ({
      ...p,
      posts: p.at.map(() => ({
        hits: 0,
        stage: 0,
        dx: 1,
        dz: 0,
        lean: 0,
        speed: 0,
        pause: 0,
      })),
      lift: undefined,
      was: [],
      moving: false,
      age: 0,
      dark: undefined,
    }));
    this.offs = [
      driveEvents.onCrash((c) => {
        if (c.driven) this.crashed(c, true);
      }),
      driveEvents.onSeen((c) => this.crashed(c, false)),
    ];
    lifted.add(this.mendAll);
  }

  private crashed(c: Crash, own: boolean): void {
    if (c.what !== 'thing') return;
    const weight = weightOf(c.speed);
    if (!weight) return;
    for (const pole of this.poles)
      for (let i = 0; i < pole.at.length; i += 1) {
        const at = pole.at[i]!,
          post = pole.posts[i]!;
        if (
          Math.hypot(at.x - c.x, at.z - c.z) > pole.w * 0.71 + 0.12 ||
          Math.abs(at.y - c.y) > 1.5 ||
          post.stage === 3 ||
          post.pause > 0
        )
          continue;
        this.hit(pole, i, c, weight, own);
        return;
      }
  }

  private hit(
    pole: Pole,
    i: number,
    c: Crash,
    weight: number,
    own: boolean,
  ): void {
    const post = pole.posts[i]!,
      at = pole.at[i]!;
    if (!pole.lift && !this.raise(pole)) return;
    post.pause = PAUSE;
    post.hits += weight;
    const stage = stageOf(post.hits);
    // Away from the vehicle; a pole that leans already turns that way.
    const old = LEANS[post.stage]!,
      more = Math.max(0.1, LEANS[stage]! - old);
    const dx = post.dx * old - c.nx * more,
      dz = post.dz * old - c.nz * more,
      long = Math.hypot(dx, dz);
    if (long > 0.01) {
      post.dx = dx / long;
      post.dz = dz / long;
    }
    post.stage = stage;
    post.speed += 1.2 + c.speed * 0.12;
    pole.moving = true;
    pole.age = 0;
    const place = [at.x, at.y + 0.8, at.z] as const;
    fxPlay('fx-drive-clank', { at: [...place], gain: 0.6 });
    if (stage < 3) return;
    fxPlay('fx-drive-crunch', { at: [...place], gain: 0.8 });
    driver.rig?.colliders.get(pole.ids[i]!)?.setEnabled(false);
    pole.dark ??= this.douse(pole);
    const car = own ? this.d.car : undefined;
    if (!car) return;
    // It gives way: the vehicle keeps a part of its speed.
    car.motion.vx -= c.nx * c.speed * GOES_ON;
    car.motion.vz -= c.nz * c.speed * GOES_ON;
  }

  /** Out of the big meshes of the campus. */
  private raise(pole: Pole): boolean {
    let top: THREE.Object3D = this.d.effects.root;
    while (top.parent) top = top.parent;
    const world = top.getObjectByName('realistic-world');
    if (!world) return false;
    const [a, b] = pole.at as [PolePlace['at'][0], PolePlace['at'][0]?];
    const box = new THREE.Box3();
    for (const { x, y, z } of pole.at) {
      box.expandByPoint(new THREE.Vector3(x - 1.4, y - 0.1, z - 1.4));
      box.expandByPoint(new THREE.Vector3(x + 1.4, y + TOP, z + 1.4));
    }
    const lift = liftOut(world, box, (p) => {
      if (p.y < a.y - 0.05 || p.y > a.y + TOP) return false;
      if (b) return this.beside(p, a, b) < pole.reach && p.y < a.y + 3;
      const arms = pole.w === SIGN ? PLATES : ARMS;
      const r = p.y < a.y + arms ? footOf(p.y - a.y) : pole.reach;
      return Math.hypot(p.x - a.x, p.z - a.z) < r;
    });
    if (!lift.meshes.length) return false;
    pole.lift = lift;
    pole.was = lift.meshes.map((m) => ({
      at: Float32Array.from(m.geometry.getAttribute('position').array),
      up: Float32Array.from(m.geometry.getAttribute('normal').array),
    }));
    this.root.add(...lift.meshes);
    return true;
  }
  private beside(
    p: { x: number; z: number },
    a: { x: number; z: number },
    b: { x: number; z: number },
  ): number {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      t = Math.min(
        1,
        Math.max(
          0,
          ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz),
        ),
      );
    return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
  }

  /** Its lamp goes out, and the glass is gone. */
  private douse(pole: Pole): () => void {
    const { x, z } = pole.at[0]!;
    const out: LampOut = { x, z, r: 1 };
    lampsOut.add(out);
    for (const m of pole.lift!.meshes)
      if (m.material.name === 'lamp') m.visible = false;
    let top: THREE.Object3D = this.d.effects.root;
    while (top.parent) top = top.parent;
    const glow = top.getObjectByName('lamp-glow') as THREE.Mesh | undefined;
    const spot = glow?.geometry.getAttribute('spot') as
      THREE.InstancedBufferAttribute | undefined;
    const mine: [number, number][] = [];
    if (spot)
      for (let i = 0; i < spot.count; i += 1)
        if (Math.hypot(spot.getX(i) - x, spot.getZ(i) - z) < out.r) {
          mine.push([i, spot.getY(i)]);
          spot.setY(i, -1000);
        }
    if (spot) spot.needsUpdate = true;
    return () => {
      lampsOut.delete(out);
      for (const [i, y] of mine) spot!.setY(i, y);
      if (spot) spot.needsUpdate = true;
    };
  }

  private bend(pole: Pole): void {
    const [a, b] = pole.at as [PolePlace['at'][0], PolePlace['at'][0]?];
    const lx = b ? b.x - a.x : 0,
      lz = b ? b.z - a.z : 0,
      l2 = lx * lx + lz * lz || 1;
    pole.lift!.meshes.forEach((m, k) => {
      const { at, up } = pole.was[k]!;
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute,
        nor = m.geometry.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 1) {
        const x = at[i * 3]!,
          y = at[i * 3 + 1]!,
          z = at[i * 3 + 2]!,
          nx = up[i * 3]!,
          ny = up[i * 3 + 1]!,
          nz = up[i * 3 + 2]!;
        // On a net each corner follows both posts, the nearer one more.
        const t = b
          ? Math.min(1, Math.max(0, ((x - a.x) * lx + (z - a.z) * lz) / l2))
          : 0;
        const cx = a.x + lx * t,
          cz = a.z + lz * t;
        let ox = 0,
          oy = 0,
          oz = 0,
          mx = 0,
          my = 0,
          mz = 0;
        for (let j = 0; j < pole.posts.length; j += 1) {
          const post = pole.posts[j]!,
            share = b ? (j ? t : 1 - t) : 1;
          if (!share) continue;
          const { dx, dz } = post,
            r = (x - cx) * dx + (z - cz) * dz;
          bentAt(y - a.y, r, post.lean, bent);
          const go = bent.along - r;
          ox += share * go * dx;
          oz += share * go * dz;
          oy += share * (bent.up - (y - a.y));
          const nr = nx * dx + nz * dz,
            cos = Math.cos(bent.turn),
            sin = Math.sin(bent.turn),
            turned = nr * cos + ny * sin;
          mx += share * (nx + (turned - nr) * dx);
          mz += share * (nz + (turned - nr) * dz);
          my += share * (ny * cos - nr * sin);
        }
        pos.setXYZ(i, x + ox, Math.max(y + oy, a.y + 0.02), z + oz);
        nor.setXYZ(i, mx, my, mz);
      }
      pos.needsUpdate = nor.needsUpdate = true;
    });
  }

  update(dt: number): void {
    for (const pole of this.poles) {
      if (!pole.lift) continue;
      pole.age += dt;
      for (const post of pole.posts) post.pause -= dt;
      if (pole.moving) {
        let rests = true;
        // In small steps: a spring does not like long ones.
        for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) {
          const step = Math.min(left, 0.01);
          for (const post of pole.posts) {
            const goal = LEANS[post.stage]!;
            if (post.stage === 3) {
              post.speed += (1.5 + 6 * Math.sin(post.lean)) * step;
              post.lean += post.speed * step;
              if (post.lean > goal) {
                post.lean = goal;
                post.speed = post.speed > 0.8 ? post.speed * -0.22 : 0;
              }
            } else {
              post.speed += ((goal - post.lean) * 160 - post.speed * 9) * step;
              post.lean += post.speed * step;
            }
          }
        }
        for (const post of pole.posts)
          if (
            Math.abs(post.speed) > 0.01 ||
            Math.abs(post.lean - LEANS[post.stage]!) > 0.002
          )
            rests = false;
        this.bend(pole);
        pole.moving = !rests;
      }
      if (pole.age < MENDED) continue;
      const [x, , z] = usePlayerStore.getState().position,
        { x: px, z: pz } = pole.at[0]!;
      if (Math.hypot(x - px, z - pz) > FAR) this.mend(pole);
    }
  }

  private mend(pole: Pole): void {
    if (!pole.lift) return;
    this.root.remove(...pole.lift.meshes);
    pole.lift.back();
    pole.lift = undefined;
    pole.was = [];
    pole.dark?.();
    pole.dark = undefined;
    pole.moving = false;
    pole.posts.forEach((post, i) => {
      if (post.stage === 3)
        driver.rig?.colliders.get(pole.ids[i]!)?.setEnabled(true);
      Object.assign(post, { hits: 0, stage: 0, lean: 0, speed: 0, pause: 0 });
    });
  }

  home(id?: string): void {
    if (id === undefined) this.mendAll();
  }
  dispose(): void {
    this.mendAll();
    lifted.delete(this.mendAll);
    for (const off of this.offs) off();
    this.root.removeFromParent();
  }
}

/** Boards hang a little wider than the post. */
const footOf = (over: number) => (over > 0.9 ? 0.3 : FOOT);

export const poles: MakePart = (d) => new Poles(d);
