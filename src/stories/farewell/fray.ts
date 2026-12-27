import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { Charger } from '../../minigames/kit';
import { THROW } from '../../minigames/sports/motion';
import type { MiniGameContext } from '../../minigames/types';
import { fxPlay } from '../../fx/sound';
import { drawnGroundAt } from '../../world/footing';
import type { Hit, Person, Troupe } from '../live/troupe';
import type { PropShop } from '../live/shop';
import { flown, GRAVITY, lob, speedOf } from './rules';
import { garland, garlandRing, handful, oneEgg } from './props';

// Throwing by hand: hold the click for strength, aim with the view, let go. The
// same for the friends, who aim at where somebody will be. Every thing flies in
// a real arc and touches real arms, heads and shirts.

export type Load = 'powder' | 'egg' | 'garland';
interface Shot {
  kind: Load;
  mesh: Mesh | undefined;
  from: Vector3;
  v: Vector3;
  p: Vector3;
  before: Vector3;
  t: number;
  dye: string;
  by: Person;
  spin: number;
}
export interface Landing {
  kind: Load;
  dye: string;
  by: Person;
  at: Vector3;
  v: Vector3;
  /** Nobody: the ground. */
  hit: Hit | undefined;
}

const DOTS = 26,
  STEP = 0.045;
/** The middle of a shirt, and from where on a look means the head (m over the ground). */
const SHIRT = 1.12,
  HEADSHOT = 1.8;
/** From letting go to leaving the hand (s). */
const RELEASE = 0.11;
const m = new Matrix4(),
  a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  look = new Vector3();
/** Waits with something that leaves a hand (a throw, not only words). */
const leaving = (w: { leaves: boolean }) => w.leaves;
const SIZE: Record<Load, number> = { powder: 0.16, egg: 0.085, garland: 0.24 };

export class Fray {
  readonly charger = new Charger(0.85);
  /** What the player throws now; undefined: hands are empty. */
  load: Load | undefined;
  dye = '#e5308a';
  /** Things the player has left, or as many as one likes. */
  left = Infinity;
  /** Who can be hit. */
  targets: readonly Person[] = [];
  /** How often the player threw. */
  thrown = 0;
  private readonly shots: Shot[] = [];
  private readonly pool = new Map<string, Mesh[]>();
  private readonly dots: InstancedMesh | undefined;
  private readonly waiting: { in: number; go: () => void; leaves: boolean }[] =
    [];
  private readonly held = new Map<string, Mesh>();
  /** Where the throw of the player is meant to land, and at whom. */
  readonly goal = new Vector3();
  meant: Person | undefined;

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly drawn: boolean,
    private readonly parent: Object3D,
    private readonly shop: PropShop,
    private readonly troupe: Troupe,
    private readonly landed: (l: Landing) => void,
  ) {
    if (!drawn) return;
    this.dots = new InstancedMesh(
      new SphereGeometry(1, 10, 7),
      shop.material(
        'dots',
        () =>
          new MeshBasicMaterial({
            color: '#fff7df',
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          }),
      ),
      DOTS,
    );
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    this.dots.renderOrder = 4;
    parent.add(this.dots);
  }

  private mesh(kind: Load, dye: string, flies = false): Mesh | undefined {
    if (!this.drawn) return undefined;
    // A garland hangs from the hand and opens to a ring in the air.
    const ring = flies && kind === 'garland';
    const key = kind === 'powder' ? dye : ring ? 'ring' : kind;
    const free = this.pool.get(key)?.pop();
    if (free) {
      free.visible = true;
      return free;
    }
    const { shop } = this;
    const made =
      kind === 'powder'
        ? handful(shop, dye)
        : kind === 'egg'
          ? oneEgg(shop)
          : ring
            ? garlandRing(shop)
            : garland(shop);
    made.userData.key = key;
    this.parent.add(made);
    return made;
  }
  private back(mesh: Mesh | undefined): void {
    if (!mesh) return;
    mesh.visible = false;
    const key = mesh.userData.key as string;
    const list = this.pool.get(key);
    if (list) list.push(mesh);
    else this.pool.set(key, [mesh]);
  }
  private ground(x: number, z: number, y: number): number {
    return this.drawn ? drawnGroundAt(x, z) : y;
  }

  /** The aim of the player as a speed: from the hand to what lies under the point. */
  private aim(power: number, out: Vector3): Vector3 {
    const { camera } = this.ctx;
    const you = this.troupe.you!;
    camera.getWorldDirection(look);
    you.athlete.palm(1, a);
    // The person nearest to the middle of the view, else ten metres on.
    let far = 11,
      best = 0.8,
      near: Person | undefined;
    for (const p of this.targets) {
      if (p === you) continue;
      b.set(p.at.x, p.at.y + 1.25, p.at.z).sub(camera.position);
      const along = b.dot(look);
      if (along < 1 || along > 16) continue;
      // Of two in one line it is the front one.
      const off =
        b.addScaledVector(look, -along).length() +
        Math.max(0, along - 4) * 0.04;
      if (off < best) [best, far, near] = [off, along, p];
    }
    b.copy(camera.position).addScaledVector(look, far);
    const s = speedOf(power);
    // An arm throws a little ahead of somebody who runs, by itself, and finds
    // most of the way to somebody one looks at.
    if (near) {
      b.x += (near.at.x - b.x) * 0.8;
      b.z += (near.at.z - b.z) * 0.8;
      // Colour and eggs belong on the shirt, unless one clearly looks at the
      // head or over it. A garland goes over the head.
      const high = b.y - near.at.y,
        top = this.load === 'garland' || high > HEADSHOT ? 1.5 : SHIRT;
      b.y = near.at.y + Math.min(top, Math.max(0.7, high));
      const time = Math.hypot(b.x - a.x, b.z - a.z) / s + RELEASE;
      b.x += near.athlete.vx * time * 0.8;
      b.z += near.athlete.vz * time * 0.8;
    }
    this.meant = near;
    // Strength: how fast it flies, so how far it gets and how little time there is to duck.
    this.goal.copy(b);
    lob(a, b, s, out);
    return out;
  }

  /** The player's part of a frame. Gives the strength while it is held. */
  aimed(can = true): number | undefined {
    const { input } = this.ctx;
    const you = this.troupe.you!;
    const ready = can && this.load !== undefined && this.left > 0;
    if (!ready) {
      this.charger.fire(input);
      if (this.dots) this.dots.visible = false;
      you.athlete.relax();
      return undefined;
    }
    const shot = this.charger.fire(input);
    const holding = input.isHeld('primary');
    if (holding && !you.athlete.waiting) you.athlete.windUp(THROW, 0.12);
    if (shot) {
      const { load, dye } = this;
      const kind = load!;
      this.left -= 1;
      this.thrown += 1;
      this.aim(shot.power, c);
      const to = this.goal.clone(),
        speed = speedOf(shot.power);
      you.athlete.playFor(THROW, RELEASE);
      this.later(
        RELEASE,
        () => {
          // The hand is in front now, no longer drawn back: from there it goes.
          you.athlete.palm(1, a);
          this.launch(kind, dye, you, a, lob(a, to, speed, new Vector3()));
        },
        true,
      );
    }
    const power = holding ? this.charger.value : 0;
    if (this.dots) {
      this.dots.visible = holding;
      if (holding) {
        const v = this.aim(power, c);
        you.athlete.palm(1, a);
        const from = a.clone(),
          floor = this.ground(from.x, from.z, from.y - 1.4);
        for (let i = 0; i < DOTS; i += 1) {
          flown(from, v, 0.06 + i * STEP, b);
          const size = b.y > floor - 0.3 ? 0.035 * (1 - (i / DOTS) * 0.55) : 0;
          m.makeScale(size, size, size).setPosition(b);
          this.dots.setMatrixAt(i, m);
        }
        this.dots.instanceMatrix.needsUpdate = true;
      }
    }
    return holding ? power : 0;
  }
  /** `leaves`: something goes out of a hand then, and is not drawn in it before. */
  later(seconds: number, go: () => void, leaves = false): void {
    this.waiting.push({ in: seconds, go, leaves });
  }

  /** A friend throws at a point after winding up. */
  throwAt(
    who: Person,
    kind: Load,
    dye: string,
    target: Vector3,
    speed: number,
  ): void {
    who.athlete.playFor(THROW, RELEASE);
    const to = target.clone();
    this.later(
      RELEASE,
      () => {
        who.athlete.palm(1, a);
        this.launch(kind, dye, who, a, lob(a, to, speed, new Vector3()));
      },
      true,
    );
  }
  launch(kind: Load, dye: string, by: Person, from: Vector3, v: Vector3): void {
    const mesh = this.mesh(kind, dye, true);
    this.shots.push({
      kind,
      mesh,
      dye,
      by,
      from: from.clone(),
      v: v.clone(),
      p: from.clone(),
      before: from.clone(),
      t: 0,
      spin: this.ctx.random() * 6,
    });
    fxPlay('fx-farewell-throw', {
      at: [from.x, from.y, from.z],
      gain: by.id === 'you' ? 0.9 : 0.6,
    });
  }
  /** Something lies ready in a hand. */
  hold(who: Person, kind: Load | undefined, dye = '#fff'): void {
    const old = this.held.get(who.id);
    const key = kind === 'powder' ? dye : kind;
    if (old && old.userData.key === key) return;
    this.back(old);
    this.held.delete(who.id);
    if (!kind) return;
    const mesh = this.mesh(kind, dye);
    if (mesh) this.held.set(who.id, mesh);
  }
  /** Does something of somebody else fly towards this person? */
  comesTo(p: Person): boolean {
    for (const s of this.shots) {
      if (s.by === p) continue;
      const x = p.at.x - s.p.x,
        z = p.at.z - s.p.z;
      if (Math.hypot(x, z) < 8 && x * s.v.x + z * s.v.z > 0) return true;
    }
    return false;
  }
  get flying(): number {
    return this.shots.length + this.waiting.length;
  }

  update(dt: number): void {
    for (let i = this.waiting.length - 1; i >= 0; i -= 1) {
      const w = this.waiting[i]!;
      w.in -= dt;
      if (w.in > 0) continue;
      this.waiting.splice(i, 1);
      w.go();
    }
    for (const [id, mesh] of this.held) {
      const who = this.troupe.get(id);
      who.athlete.palm(1, a);
      mesh.position.copy(a);
      // Not twice: it has left the hand.
      mesh.visible =
        !who.hidden &&
        !this.waiting.some(leaving) &&
        !(
          who.athlete.busy &&
          !who.athlete.waiting &&
          who.athlete.untilContact < 0
        );
      mesh.rotation.y = who.yaw;
    }
    for (let i = this.shots.length - 1; i >= 0; i -= 1) {
      const s = this.shots[i]!;
      s.t += dt;
      s.before.copy(s.p);
      flown(s.from, s.v, s.t, s.p);
      if (s.mesh) {
        s.mesh.position.copy(s.p);
        if (s.kind === 'garland')
          s.mesh.rotation.set(
            0.3 + 0.22 * Math.sin(s.t * 6),
            s.t * 6 + s.spin,
            0.16 * Math.cos(s.t * 5),
          );
        else s.mesh.rotation.set(s.t * 11, s.spin, s.t * 5);
      }
      let hit: Hit | undefined;
      for (const p of this.targets) {
        if (p === s.by) continue;
        if (s.kind === 'garland') {
          // A garland goes over the head.
          p.faceNow(b, 0);
          b.y += 0.1;
          c.subVectors(s.p, s.before);
          const k = Math.min(
            1,
            Math.max(
              0,
              a.subVectors(b, s.before).dot(c) / Math.max(1e-6, c.lengthSq()),
            ),
          );
          if (a.copy(s.before).addScaledVector(c, k).distanceTo(b) < 0.52)
            hit = { person: p, at: b.clone(), rest: b.clone(), head: true };
        } else hit = p.touches(s.before, s.p, SIZE[s.kind]);
        if (hit) break;
      }
      const floor = this.ground(s.p.x, s.p.z, this.troupe.you!.at.y);
      if (!hit && s.p.y > floor + 0.02 && s.t < 5) continue;
      if (!hit) s.p.y = floor + 0.02;
      this.shots.splice(i, 1);
      this.back(s.mesh);
      c.copy(s.v).setY(s.v.y - GRAVITY * s.t);
      this.landed({
        kind: s.kind,
        dye: s.dye,
        by: s.by,
        at: hit?.at ?? s.p,
        v: c.clone(),
        hit,
      });
    }
  }
  /** Hands empty, nothing in the air. */
  rest(): void {
    this.load = undefined;
    // The button may still be down: the arm does not stay up.
    this.troupe.you?.athlete.relax();
    for (const s of this.shots.splice(0)) this.back(s.mesh);
    this.waiting.length = 0;
    for (const mesh of this.held.values()) this.back(mesh);
    this.held.clear();
    if (this.dots) this.dots.visible = false;
  }
  dispose(): void {
    this.dots?.geometry.dispose();
    this.dots?.dispose();
  }
}
