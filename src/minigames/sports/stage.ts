import { Group, MathUtils, Quaternion, Vector3 } from 'three';
import type { Material, Object3D, PerspectiveCamera } from 'three';
import { useAppStore } from '../../state/app-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId, SoundOptions } from '../../systems/audio-events';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { MiniGameContext, Vec3 } from '../types';
import { venueYaw } from '../venue';
import { Athlete } from './athlete';
import type { Stance } from './athlete';
import type { Court } from './courts';
import type { BibLook } from './bib';
import { Dust, Spots, Streak } from './effects';
import {
  equipment,
  planOf,
  ScoreBoard,
  shamiana,
  spareBalls,
} from './equipment';
import type { Score } from './equipment';
import { BALLS, Ticker } from './flight';
import type { Flight } from './flight';
import { Net } from './net';
import type { NetPlan } from './net';
import { Players } from './players';
import type { PantsLook } from './trackpants';
import { Workshop } from './props';
import { places } from './stands';
import type { Sport } from './stands';
import { Watchers } from './watchers';
import { cutWorld } from './worldcut';
import type { CutBox } from './worldcut';
import './hud.css';

// What every sport needs: a place to draw, players, nets, effects, a steady
// camera and one dispose() that takes everything away again.

const FWD = new Vector3(0, 1, 0);
const dir = new Vector3(),
  turn = new Quaternion();

/** Frame-rate independent share of the way to go. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class Stage {
  readonly root = new Group();
  readonly shop = new Workshop();
  readonly players = new Players();
  readonly ticker = new Ticker();
  readonly dust: Dust;
  readonly spots: Spots;
  /** The player's own look. */
  readonly avatar: Avatar;
  /** three.js yaw looking along +u. */
  readonly yaw: number;
  readonly athletes: Athlete[] = [];
  /** People beside the court, once `watch` has been called. */
  crowd: Watchers | undefined;
  private board: ScoreBoard | undefined;
  private boardIn = 0;
  private readonly nets: Net[] = [];
  private readonly streaks: Streak[] = [];
  private readonly undo: (() => void)[] = [];
  private readonly camAt = new Vector3();
  private readonly camLook = new Vector3();
  private camFov = 0;
  private filming = false;
  /** How the players of this court move (`Athlete.feel`). */
  feel: 'full' | 'plain' = 'full';

  constructor(
    readonly ctx: MiniGameContext,
    readonly court: Court,
    spots: number,
    /** The middle of the picture is where the mouse aims. */
    aimed = false,
  ) {
    this.root.name = 'sport';
    this.avatar =
      ctx.look ?? useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    // Moves the score out of the way (hud.css); no page in unit tests.
    const page = globalThis.document?.documentElement;
    page?.classList.add('playing-sport');
    page?.classList.toggle('playing-aimed', aimed);
    this.undo.push(() =>
      page?.classList.remove('playing-sport', 'playing-aimed'),
    );
    ctx.scene.add(this.root);
    this.yaw = venueYaw(court);
    this.dust = new Dust(this.root);
    this.spots = new Spots(this.root, spots);
  }

  // ------------------------------------------------------------ court places

  /** World point: a along the court, b across it, h above the surface. */
  p(a: number, b: number, h = 0, out = new Vector3()): Vector3 {
    const { center, u, v, y } = this.court;
    return out.set(
      center[0] + u[0] * a + v[0] * b,
      y + h,
      center[1] + u[1] * a + v[1] * b,
    );
  }
  v3(a: number, b: number, h = 0): Vec3 {
    this.p(a, b, h, dir);
    return [dir.x, dir.y, dir.z];
  }
  a(x: number, z: number) {
    const { center, u } = this.court;
    return (x - center[0]) * u[0] + (z - center[1]) * u[1];
  }
  b(x: number, z: number) {
    const { center, v } = this.court;
    return (x - center[0]) * v[0] + (z - center[1]) * v[1];
  }
  /** Yaw of somebody at (a, b) who looks at (ta, tb). */
  yawTo(a: number, b: number, ta: number, tb: number) {
    const { u, v } = this.court;
    const x = u[0] * (ta - a) + v[0] * (tb - b),
      z = u[1] * (ta - a) + v[1] * (tb - b);
    return Math.atan2(-x, -z);
  }

  // ------------------------------------------------------------------ people

  /** Somebody who plays; 'you' has the look the player chose. */
  athlete(
    id: string,
    shirt: string,
    stance: Stance,
    role: 'you' | 'other' = 'other',
    bib?: BibLook,
    pants?: PantsLook,
  ): Athlete {
    const friend = this.ctx.cast?.(id);
    const own = friend ?? (role === 'you' ? this.avatar : undefined);
    const a = new Athlete(
      this.players.figure({
        id,
        body: own?.body ?? 'male',
        shirt: friend?.outfitColor ?? shirt,
        avatar: own,
        bib,
        pants,
      }),
      stance,
    );
    a.feel = this.feel;
    this.athletes.push(a);
    this.root.add(a.root);
    return a;
  }

  /** Fills the places beside the court (data/details/sports.json, `watch`). */
  watch(sport: Sport): Watchers {
    const crowd = new Watchers(this.root, places(sport, this.court), sport, {
      close: sport === 'tabletennis',
    });
    this.undo.push(() => crowd.dispose());
    return (this.crowd = crowd);
  }

  /**
   * The things beside the court (`things` in the same file); `read` tells the
   * board the score, a few times a second.
   */
  equip(sport: Sport, read?: () => Score) {
    const { court, shop, root } = this;
    const things = equipment(sport, court, shop);
    if (things) root.add(things);
    // Pictures drawn by the page itself: not in unit tests.
    if (typeof document === 'undefined') return;
    for (const { ball, at, turn: angle } of spareBalls(sport, court)) {
      const kind = ball as 'basketball' | 'futsal';
      const o = shop.ball(kind);
      o.position.copy(at);
      o.position.y += BALLS[kind].radius;
      o.rotation.set(angle, angle * 2, 0);
      root.add(o);
    }
    const { tent, board } = planOf(sport);
    if (tent) {
      const { mesh, dispose } = shamiana(court, tent);
      root.add(mesh);
      this.undo.push(dispose);
    }
    if (board && read) {
      const b = (this.board = new ScoreBoard(court, board, read));
      root.add(b.mesh);
      this.undo.push(() => b.dispose());
    }
  }

  /** Third-person sports show an athlete instead of the walking player. */
  hidePlayer() {
    let top: Object3D = this.ctx.scene;
    while (top.parent) top = top.parent;
    const body = top.getObjectByName('player-body');
    if (!body) return;
    const s = body.scale.x;
    body.scale.setScalar(1e-4);
    this.undo.push(() => body.scale.setScalar(s));
  }

  // ------------------------------------------------------------------- world

  net(plan: NetPlan, material: Material): Net {
    const n = new Net(plan, material);
    this.nets.push(n);
    this.root.add(n.mesh);
    return n;
  }
  /** Leaves the still pieces out of the picture where moving ones stand. */
  cut(
    part: string,
    materials: readonly string[],
    boxes: readonly CutBox[],
    key: string,
  ): () => void {
    const { restore } = cutWorld(this.ctx.scene, part, materials, boxes, key);
    this.undo.push(restore);
    return restore;
  }
  /**
   * Keeps the walking player on the court while the game runs: invisible
   * walls along its edge, because the fence has open gates.
   */
  enclose(height = 3) {
    const { R, world } = this.ctx;
    const { edge, y } = this.court;
    const mx = edge.reduce((n, p) => n + p[0], 0) / edge.length,
      mz = edge.reduce((n, p) => n + p[1], 0) / edge.length;
    const walls = edge.map((p, i) => {
      const q = edge[(i + 1) % edge.length]!;
      const dx = q[0] - p[0],
        dz = q[1] - p[1],
        l = Math.hypot(dx, dz);
      const x = (p[0] + q[0]) / 2,
        z = (p[1] + q[1]) / 2;
      // The inner face stands on the edge.
      const out = (x - mx) * dz - (z - mz) * dx > 0 ? 0.15 : -0.15;
      const turn = Math.atan2(-dz, dx) / 2;
      return world.createCollider(
        R.ColliderDesc.cuboid(l / 2, height / 2, 0.15)
          .setTranslation(
            x + (dz / l) * out,
            y + height / 2,
            z - (dx / l) * out,
          )
          .setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) }),
      );
    });
    this.undo.push(() => walls.forEach((w) => world.removeCollider(w, false)));
  }
  box(
    a: number,
    b: number,
    y: number,
    half: readonly [number, number, number],
  ): CutBox {
    const p = this.p(a, b);
    return { center: [p.x, y, p.z], u: this.court.u, half };
  }

  // -------------------------------------------------------------------- ball

  streak(radius: number, color?: number): Streak {
    const s = new Streak(this.root, radius, color);
    this.streaks.push(s);
    return s;
  }

  /** Draws a ball between two physics steps. `nose` points it along its way. */
  show(o: Object3D, f: Flight, nose?: { rate: number; dt: number }) {
    const k = this.ticker.share;
    o.position.set(
      f.px + (f.x - f.px) * k,
      f.py + (f.y - f.py) * k,
      f.pz + (f.z - f.pz) * k,
    );
    if (!nose) o.quaternion.set(f.qx, f.qy, f.qz, f.qw);
    else {
      dir.set(f.vx, f.vy, f.vz);
      const v = dir.length();
      if (v < 0.4) return;
      turn.setFromUnitVectors(FWD, dir.divideScalar(v));
      o.quaternion.slerp(turn, ease(nose.rate * Math.min(1, v / 6), nose.dt));
    }
  }

  /**
   * Small things far away would shrink to a pixel: draw them a little larger
   * with distance, as sports games and television do. `full` is the distance
   * up to which the real size is kept.
   */
  readable(o: Object3D, full: number, most: number) {
    const d = o.position.distanceTo(this.ctx.camera.position);
    o.scale.setScalar(clamp(d / full, 1, most));
  }

  sound(
    id: SoundId,
    at: { x: number; y: number; z: number },
    options: SoundOptions = {},
  ) {
    playSound(id, { ...options, at: [at.x, at.y, at.z] });
  }

  // ------------------------------------------------------------------ camera

  /** Camera to a place and a point to look at; the first call jumps there. */
  film(
    dt: number,
    at: Vector3,
    look: Vector3,
    fov: number,
    rate = 5,
    lookRate = rate,
  ) {
    const camera = this.ctx.camera as PerspectiveCamera;
    if (!this.filming) {
      this.filming = true;
      this.camAt.copy(at);
      this.camLook.copy(look);
      this.camFov = fov;
      const { fov: old } = camera;
      this.undo.push(() => {
        camera.fov = old;
        camera.updateProjectionMatrix?.();
      });
    }
    this.camAt.lerp(at, ease(rate, dt));
    this.camLook.lerp(look, ease(lookRate, dt));
    this.camFov += (fov - this.camFov) * ease(4, dt);
    camera.position.copy(this.camAt);
    camera.lookAt(this.camLook);
    if (Math.abs(camera.fov - this.camFov) > 0.01) {
      camera.fov = this.camFov;
      camera.updateProjectionMatrix();
    }
  }
  /** Cut to a new view instead of gliding there. */
  cutTo(at: Vector3, look: Vector3) {
    this.camAt.copy(at);
    this.camLook.copy(look);
  }

  // ------------------------------------------------------------------- frame

  /**
   * Bodies, nets and effects of this frame; call after the ball has moved.
   * `ball` is what the people beside the court look at.
   */
  update(dt: number, ball?: { x: number; y: number; z: number }) {
    if (ball) this.crowd?.update(dt, ball, this.ctx.camera);
    this.boardIn -= dt;
    if (this.boardIn < 0) {
      this.boardIn = 0.3;
      this.board?.refresh();
    }
    for (let i = 0; i < this.athletes.length; i += 1) {
      const m = this.athletes[i]!;
      if (m.root.visible) m.update(dt);
    }
    for (let i = 0; i < this.nets.length; i += 1) this.nets[i]!.update(dt);
    this.dust.update(dt, this.ctx.camera, this.pixels);
  }
  private get pixels() {
    return this.ctx.renderer?.domElement.height ?? 720;
  }

  dispose() {
    for (let i = this.undo.length - 1; i >= 0; i -= 1) this.undo[i]!();
    this.undo.length = 0;
    for (const n of this.nets) n.dispose();
    for (const s of this.streaks) s.dispose();
    this.dust.dispose();
    this.spots.dispose();
    this.players.dispose();
    this.shop.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}

export const { clamp } = MathUtils;
