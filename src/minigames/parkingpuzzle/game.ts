import * as THREE from 'three';
import levelsJson from '../../../data/details/parking-levels.json';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { Puffs } from '../board/puffs';
import { HIPS, WATCH } from '../chairush/moods';
import { FONT, hideBody, Tag } from '../free/tag';
import { rounded } from '../free/shapes';
import { Athlete } from '../sports/athlete';
import { CHEER, DISMAY, EASY } from '../sports/motion';
import { Players } from '../sports/players';
import { Watchers } from '../sports/watchers';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { PIPE } from './bike';
import { bestOf, noteBest } from '../world/best';
import { Parking } from './rules';
import type { Move } from './rules';
import { HALF, Yard } from './yard';

// Free your motorbike: the others rolled theirs in after you. Drag bikes and
// carts, or choose one and push it with the arrow keys. The rules, the solver
// and the levels' makers are in rules.ts.

export interface Level {
  yard: string;
  /** The fewest moves that free the bike (counted by the solver). */
  moves: number;
}
export const LEVELS: readonly Level[] = levelsJson.levels;
export const STARTS = { first: 0, middle: 9, hard: 19 } as const;
export type ParkingMode = keyof typeof STARTS;

type Phase = 'play' | 'leaving' | 'won' | 'done';

const VIEW = {
  at: new THREE.Vector3(1.1, 7.6, 6.1),
  look: new THREE.Vector3(1.1, 0, 0.35),
  fov: 48,
};
/** Seconds for one square when the keys or a hint roll something. */
const ROLL = 0.16;

const p3 = new THREE.Vector3();
const ground = new THREE.Plane();

/** Your friend waits for the red bike here, in the frame of the yard. */
const FRIEND = { x: -3.72, z: -0.15, yaw: -Math.PI / 2 };
/** People who watch: x, z, where they look, who came together. */
const WATCH_FROM = [
  [3.75, 1.35, 1.35, 1],
  [3.95, 2.15, 1.05, 1],
  [-1.35, -3.85, Math.PI - 0.2, 2],
  [-0.55, -3.95, Math.PI + 0.15, 2],
] as const;

export class ParkingSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'play';
  level: number;
  game!: Parking;
  readonly solved = new Map<number, number>();
  private hints = 0;
  private readonly root = new THREE.Group();
  private readonly yard = new Yard();
  private readonly pointing: Pointing;
  private readonly undoBody: () => void;
  private readonly back = new THREE.Matrix4();
  /** Where every vehicle is drawn, in squares; follows the game. */
  private drawn: number[] = [];
  private selected = 0;
  private hover = -1;
  private drag:
    { k: number; grip: number; at: number; hit: boolean } | undefined;
  private advice: Move | undefined;
  private readonly plate: THREE.Mesh;
  private readonly plateLook: THREE.MeshBasicMaterial;
  private readonly arrows: THREE.Mesh[] = [];
  private readonly arrowLook: THREE.MeshBasicMaterial;
  private readonly owned: THREE.BufferGeometry[] = [];
  private readonly yours = new Tag(220, 64, 0.95, 30);
  private readonly smoke = new Puffs(48, '#4c4f57');
  private readonly dust = new Puffs(64, '#d6c4a6', 0.9);
  private readonly players = new Players();
  private readonly friend: Athlete;
  private readonly watchers: Watchers;
  /** What everybody looks at, and seconds until your friend moves. */
  private readonly focus = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private bored = 6;
  private moods = 0;
  /** Way since the last cloud, for every vehicle. */
  private dusty = 0;
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: VIEW.fov,
  };
  private t = 0;
  private time = 0;
  private rolling = 0;
  private message = '';
  private out = 0;
  private readonly facts: number[] = [];

  constructor(
    private readonly ctx: MiniGameContext,
    mode: ParkingMode,
  ) {
    const spot = ctx.spot ?? {
      position: [
        ctx.venue.center[0],
        ctx.venue.y,
        ctx.venue.center[1],
      ] as const,
      yaw: 0,
    };
    this.root.name = 'parking-puzzle';
    this.root.position.set(...spot.position);
    this.root.rotation.y = spot.yaw;
    this.root.updateMatrixWorld(true);
    this.back.copy(this.root.matrixWorld).invert();
    ctx.scene.add(this.root);
    this.undoBody = hideBody(ctx.scene);
    this.root.add(
      this.yard.root,
      this.yours.sprite,
      this.smoke.points,
      this.dust.points,
    );
    this.friend = new Athlete(
      this.players.figure({
        id: 'parking-friend',
        body: 'male',
        shirt: '#b8191c',
      }),
      EASY,
    );
    ctx.scene.add(this.friend.root);
    p3.set(FRIEND.x, 0, FRIEND.z).applyMatrix4(this.root.matrixWorld);
    this.friend.place(p3.x, p3.y, p3.z, spot.yaw + FRIEND.yaw);
    this.friend.stand(EASY);
    this.watchers = new Watchers(
      ctx.scene,
      WATCH_FROM.map(([x, z, yaw, group]) => {
        p3.set(x, 0, z).applyMatrix4(this.root.matrixWorld);
        return { x: p3.x, y: p3.y, z: p3.z, yaw: spot.yaw + yaw, group };
      }),
      'yard',
    );
    const flat = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
      });
    this.plateLook = flat('#ffc978', 0.4);
    this.arrowLook = flat('#ffffff', 0.95);
    this.plate = new THREE.Mesh(
      this.own(rounded(1, 1, 0.12).rotateX(-Math.PI / 2)),
      this.plateLook,
    );
    this.plate.renderOrder = 2;
    this.root.add(this.plate);
    const s = new THREE.Shape();
    s.moveTo(-0.12, 0.2);
    s.lineTo(0.16, 0);
    s.lineTo(-0.12, -0.2);
    s.closePath();
    const arrow = this.own(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2));
    for (let i = 0; i < 2; i += 1) {
      const m = new THREE.Mesh(arrow, this.arrowLook);
      m.renderOrder = 3;
      this.arrows.push(m);
      this.root.add(m);
    }
    this.yours.draw('yours', (c) => {
      c.beginPath();
      c.roundRect(3, 3, 214, 46, 14);
      c.fillStyle = '#b8191c';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#fff3d6';
      c.stroke();
      c.beginPath();
      c.moveTo(98, 49);
      c.lineTo(122, 49);
      c.lineTo(110, 62);
      c.fillStyle = '#fff3d6';
      c.fill();
      c.font = `800 30px ${FONT}`;
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('YOUR BIKE', 110, 28);
    });
    this.pointing = new Pointing(ctx, {
      move: (ray) => this.move(ray),
      press: (ray) => this.press(ray),
      release: () => this.release(),
      key: (code) => this.key(code),
    });
    // Friends begin at different yards of the one car park.
    const { count, index } = ctx.friends ?? { count: 1, index: 0 };
    this.level =
      (Math.min(STARTS[mode], LEVELS.length - 1) +
        Math.floor((index * LEVELS.length) / count)) %
      LEVELS.length;
    this.load(this.level);
    this.film(0);
  }

  private own<T extends THREE.BufferGeometry>(g: T): T {
    this.owned.push(g);
    return g;
  }

  // ------------------------------------------------------------ with friends

  forFriends() {
    return this.facts;
  }
  /** One car park for all: nobody has to free the same bike again. */
  fromFriend(fact: number, name: string) {
    // Not while your own bike rolls out.
    if (this.phase === 'leaving') return false;
    const level = Math.floor(fact / 1000);
    this.free(level, fact % 1000);
    if (this.phase === 'play' && level === this.level) this.goOn();
    this.message = `${name} freed the bike of yard ${level + 1}.`;
    return true;
  }
  private free(level: number, moves: number) {
    this.solved.set(level, Math.min(this.solved.get(level) ?? Infinity, moves));
    this.kept.delete(level);
  }
  /** The fewest moves ever in this yard, read once. */
  private readonly kept = new Map<number, number | undefined>();
  private bestHere(level: number) {
    if (!this.kept.has(level)) this.kept.set(level, bestOf(`parking:${level}`));
    return this.kept.get(level);
  }
  /** To the next yard; with friends to one that nobody has done. */
  private goOn() {
    if (!this.ctx.friends) return this.load(this.level + 1);
    for (let i = 1; i <= LEVELS.length; i += 1)
      if (!this.solved.has((this.level + i) % LEVELS.length))
        return this.load(this.level + i);
    this.phase = 'done';
  }

  // ----------------------------------------------------------------- playing

  load(level: number) {
    this.level = (level + LEVELS.length) % LEVELS.length;
    this.game = new Parking(LEVELS[this.level]!.yard);
    this.drawn = [...this.game.at];
    this.yard.set(this.game.puzzle, this.level);
    this.selected = 0;
    this.hover = -1;
    this.hints = 0;
    this.advice = this.drag = undefined;
    this.out = 0;
    this.message = this.level
      ? ''
      : 'Your bike is the red one. Clear the way to the right.';
    this.phase = 'play';
  }
  private get vehicles() {
    return this.game.puzzle.vehicles;
  }

  /** Pushes one square; the arrow keys and the tests use it. */
  push(k: number, by: number): boolean {
    if (this.phase !== 'play') return false;
    const at = this.game.at[k]!;
    if (!this.game.roll(k, at + by)) {
      this.sound('moto-clunk', k, 0.5);
      this.message = 'No room there.';
      if (!this.friend.busy) this.friend.play(DISMAY, 0, 1.2);
      return false;
    }
    this.rolled(k);
    return true;
  }
  private rolled(k: number) {
    this.sound('moto-roll', k, 0.6);
    this.message = '';
    if (this.advice?.vehicle === k) this.advice = undefined;
    if (!this.game.done) return;
    this.phase = 'leaving';
    this.t = 0;
    this.drag = undefined;
    this.sound('moto-start', 0, 1);
  }
  takeBack() {
    if (this.phase !== 'play') return;
    const k = this.game.undo();
    if (k === undefined) this.message = 'Nothing to take back.';
    else {
      this.selected = k;
      this.sound('moto-roll', k, 0.4);
    }
    this.advice = undefined;
  }
  help() {
    if (this.phase !== 'play') return;
    const m = this.game.hint();
    if (!m) return;
    this.hints += 1;
    this.advice = m;
    this.selected = m.vehicle;
    const v = this.vehicles[m.vehicle]!;
    const by = m.to - this.game.at[m.vehicle]!;
    const what =
      m.vehicle === 0
        ? 'your bike'
        : v.length === 3
          ? 'this cart'
          : 'this bike';
    const way = v.flat ? (by > 0 ? 'right' : 'left') : by > 0 ? 'down' : 'up';
    const n = Math.abs(by);
    this.message = `Roll ${what} ${n} ${n === 1 ? 'square' : 'squares'} ${way}.`;
    playSound('ui-confirm', { strength: 0.4 });
  }
  private again() {
    this.game.reset();
    this.advice = undefined;
    this.message = 'Everything is back where it was.';
  }

  // ------------------------------------------------------------------- mouse

  private point(ray: THREE.Ray) {
    // Hands take hold at the height of the seat.
    const local = ray.applyMatrix4(this.back);
    ground.set(new THREE.Vector3(0, 1, 0), -0.55);
    return local.intersectPlane(ground, p3);
  }
  private under(p: THREE.Vector3): number {
    let best = -1,
      near = 0.62;
    this.vehicles.forEach((v, k) => {
      const along = this.middle(k);
      const across = v.lane - HALF + 0.5;
      const dx = Math.max(
          0,
          Math.abs((v.flat ? p.x : p.z) - along) - v.length / 2 + 0.35,
        ),
        dz = Math.abs((v.flat ? p.z : p.x) - across);
      const d = Math.hypot(dx, dz);
      if (d < near) {
        near = d;
        best = k;
      }
    });
    return best;
  }
  private middle(k: number) {
    return this.drawn[k]! - HALF + this.vehicles[k]!.length / 2;
  }
  private press(ray: THREE.Ray) {
    if (this.phase !== 'play') return;
    const p = this.point(ray);
    const k = p ? this.under(p) : -1;
    if (!p || k < 0) return;
    this.selected = k;
    const v = this.vehicles[k]!;
    this.drag = {
      k,
      grip: (v.flat ? p.x : p.z) - this.drawn[k]!,
      at: this.drawn[k]!,
      hit: false,
    };
    this.sound('moto-lever', k, 0.4);
  }
  private move(ray: THREE.Ray) {
    const p = this.point(ray);
    if (!p || this.phase !== 'play') return;
    const { drag } = this;
    if (!drag) {
      this.hover = this.under(p);
      return;
    }
    const v = this.vehicles[drag.k]!;
    const [lo, hi] = this.game.range(drag.k);
    const want = (v.flat ? p.x : p.z) - drag.grip;
    drag.at = Math.min(hi, Math.max(lo, want));
    const hit = Math.abs(want - drag.at) > 0.12;
    if (hit && !drag.hit) this.sound('moto-clunk', drag.k, 0.5);
    drag.hit = hit;
  }
  private release() {
    const { drag } = this;
    this.drag = undefined;
    if (!drag || this.phase !== 'play') return;
    if (this.game.roll(drag.k, Math.round(drag.at))) this.rolled(drag.k);
  }

  // -------------------------------------------------------------------- keys

  private key(code: string): boolean {
    if (this.phase !== 'play') return false;
    const step =
      {
        ArrowRight: [1, 0],
        KeyD: [1, 0],
        ArrowLeft: [-1, 0],
        KeyA: [-1, 0],
        ArrowDown: [0, 1],
        KeyS: [0, 1],
        ArrowUp: [0, -1],
        KeyW: [0, -1],
      }[code] ?? undefined;
    if (step) {
      this.go(step[0]!, step[1]!);
      return true;
    }
    const n = this.vehicles.length;
    if (code === 'Tab' || code === 'KeyE') this.choose(1, n);
    else if (code === 'KeyQ') this.choose(-1, n);
    else if (code === 'KeyU' || code === 'Backspace') this.takeBack();
    else if (code === 'KeyH') this.help();
    else if (code === 'KeyR') this.again();
    else if (code === 'KeyN') this.load(this.level + 1);
    else if (code === 'KeyB') this.load(this.level - 1);
    else return false;
    return true;
  }
  private choose(by: number, n: number) {
    this.selected = (this.selected + by + n) % n;
    playSound('ui-toggle', { strength: 0.4 });
  }
  /** Along its lane a vehicle rolls; across it, the next one is chosen. */
  private go(x: number, z: number) {
    const k = this.selected,
      v = this.vehicles[k]!;
    if (v.flat ? x : z) {
      this.push(k, x + z);
      return;
    }
    const place = (i: number) => {
      const w = this.vehicles[i]!,
        across = w.lane - HALF + 0.5;
      return w.flat ? [this.middle(i), across] : [across, this.middle(i)];
    };
    const [ax, az] = place(k) as [number, number];
    let best = k,
      least = Infinity;
    this.vehicles.forEach((_, i) => {
      if (i === k) return;
      const [bx, bz] = place(i) as [number, number];
      const ahead = (bx - ax) * x + (bz - az) * z,
        side = Math.abs((bx - ax) * z) + Math.abs((bz - az) * x);
      if (ahead < 0.4) return;
      const d = ahead + side * 1.6;
      if (d < least) {
        least = d;
        best = i;
      }
    });
    this.selected = best;
    playSound('ui-toggle', { strength: 0.4 });
  }

  act(id: string) {
    if (id === 'undo') this.takeBack();
    else if (id === 'hint') this.help();
    else if (id === 'again' && this.phase === 'play') this.again();
    else if (id === 'next') this.load(this.level + 1);
    else if (id === 'back') this.load(this.level - 1);
  }

  // ------------------------------------------------------------- every frame

  private sound(id: SoundId, k: number, strength: number) {
    const v = this.vehicles[k]!,
      a = this.middle(k),
      b = v.lane - HALF + 0.5;
    p3.set(v.flat ? a : b, 0.5, v.flat ? b : a).applyMatrix4(
      this.root.matrixWorld,
    );
    playSound(id, { at: [p3.x, p3.y, p3.z], strength });
  }

  update(dt: number) {
    const { input } = this.ctx;
    this.time += dt;
    this.t += dt;
    if (this.phase === 'won') {
      if (input.consume('choice1')) this.goOn();
      else if (input.consume('choice2')) this.load(this.level);
      else if (input.consume('choice3')) this.phase = 'done';
    } else
      for (const k of ['choice1', 'choice2', 'choice3'] as const)
        input.consume(k);
    if (this.phase === 'leaving') this.leave(dt);
    this.draw(dt);
    this.film(dt);
    this.smoke.update(dt);
    this.dust.update(dt);
    this.people(dt);
  }
  /** Blue grey smoke out of the exhaust of your bike. */
  private puff(x: number, thick: number) {
    const a = Math.random() - 0.5;
    this.smoke.emit({
      x: x + PIPE[0],
      y: PIPE[1],
      z: -0.5 + PIPE[2],
      vx: -0.9 + a * 0.4,
      vy: 0.12,
      vz: a * 0.35,
      life: 1.6,
      from: 0.09,
      to: 0.62,
      thick,
    });
  }
  /** A little dust behind the wheels of what rolls. */
  private kickUp(x: number, z: number, flat: boolean, s: number, half: number) {
    for (const end of [-0.75, 0.6]) {
      const a = Math.random() - 0.5,
        along = end * half * s;
      this.dust.emit({
        x: x + (flat ? along : a * 0.2),
        y: 0.05,
        z: z + (flat ? a * 0.2 : along),
        vx: flat ? -0.3 * s : a * 0.5,
        vy: 0.12,
        vz: flat ? a * 0.5 : -0.3 * s,
        life: 1.1,
        from: 0.1,
        to: 0.48,
        thick: 0.62,
      });
    }
  }
  private people(dt: number) {
    const { friend, focus } = this;
    const k = 1 - Math.exp(-dt * 6);
    if (this.phase !== 'play')
      this.goal.set(this.middle(0) + this.out, 0.7, -0.5);
    focus.lerp(p3.copy(this.goal).applyMatrix4(this.root.matrixWorld), k);
    // Glad when it runs; before that the time gets long.
    this.bored -= dt;
    if (this.phase === 'leaving' && this.t > 0.7 && !friend.busy)
      friend.play(CHEER);
    else if (this.phase === 'play' && this.bored < 0 && !friend.busy) {
      friend.play(this.moods % 2 ? HIPS : WATCH);
      this.moods += 1;
      this.bored = 9 + (this.moods % 3) * 3;
    }
    friend.look.copy(focus);
    friend.push(dt, 0, 0);
    friend.update(dt);
    this.watchers.update(dt, focus, this.ctx.camera);
  }
  private leave(dt: number) {
    // The engine catches, then it rolls out with a proud little cloud.
    const t = this.t;
    this.yard.buzz = t > 0.5 ? 0.012 * Math.max(0.35, 1.5 - t) : 0.004;
    if (t < 1.1) {
      this.rolling -= dt;
      if (this.rolling <= 0 && t > 0.5) {
        this.rolling = 0.09;
        this.puff(this.middle(0), t < 0.85 ? 0.95 : 0.6);
      }
      return;
    }
    const s = t - 1.1;
    this.rolling -= dt;
    if (this.rolling <= 0 && s < 1.5) {
      this.rolling = 0.07;
      this.puff(this.middle(0) + this.out, 0.5);
    }
    this.out = Math.min(4.6, 0.9 * s * s + 0.5 * s);
    if (t < 3.1) return;
    const best = LEVELS[this.level]!.moves;
    // Only what one did oneself counts for the own best.
    noteBest(`parking:${this.level}`, this.game.moves, true);
    this.free(this.level, this.game.moves);
    this.facts.push(this.level * 1000 + Math.min(999, this.game.moves));
    this.phase = 'won';
    this.watchers.applaud();
    playSound(this.game.moves <= best ? 'applause' : 'ui-confirm', {
      strength: 0.6,
    });
  }

  private draw(dt: number) {
    const { game, drag, yard } = this;
    const quick = this.pointing.still;
    this.vehicles.forEach((v, k) => {
      const want = drag?.k === k ? drag.at : game.at[k]!,
        now = this.drawn[k]!;
      const left = want - now;
      const most = (dt / ROLL) * Math.max(1, Math.abs(left) * 1.4);
      this.drawn[k] =
        quick || drag?.k === k
          ? now + left * (quick ? 1 : 1 - Math.exp(-dt * 26))
          : now + Math.max(-most, Math.min(most, left));
      const a = this.middle(k) + (k === 0 ? this.out : 0),
        b = v.lane - HALF + 0.5;
      const held =
        drag?.k === k ||
        Math.abs(left) > 0.02 ||
        (k === 0 && this.phase !== 'play');
      const x = v.flat ? a : b,
        z = v.flat ? b : a;
      const way = yard.place(k, x, z, held, dt);
      if (!way) return;
      this.goal.set(x, 0.6, z);
      this.dusty += Math.abs(way);
      if (this.dusty > 0.1) {
        this.dusty = 0;
        this.kickUp(x, z, v.flat, Math.sign(want - now) || 1, v.length / 2);
      }
    });
    // What is chosen, and where it can go.
    const k = this.drag?.k ?? (this.hover >= 0 ? this.hover : this.selected);
    const v = this.vehicles[k]!,
      play = this.phase === 'play';
    const a = this.middle(k),
      b = v.lane - HALF + 0.5;
    this.plate.visible = play;
    this.plate.position.set(v.flat ? a : b, 0.012, v.flat ? b : a);
    this.plate.scale.set(
      v.flat ? v.length - 0.06 : 0.92,
      1,
      v.flat ? 0.92 : v.length - 0.06,
    );
    this.plateLook.color.set(k === this.selected ? '#ffc978' : '#ffffff');
    const [lo, hi] = game.range(k);
    this.arrows.forEach((m, i) => {
      const s = i ? 1 : -1;
      const tip = this.advice?.vehicle === k ? this.advice.to - game.at[k]! : 0;
      m.visible =
        play &&
        !this.drag &&
        (tip ? Math.sign(tip) === s : i ? hi > game.at[k]! : lo < game.at[k]!);
      const beat = quick ? 0 : 0.05 * Math.sin(this.time * 5);
      const c = a + s * (v.length / 2 + 0.22 + beat);
      m.position.set(v.flat ? c : b, 0.02, v.flat ? b : c);
      m.rotation.y = (v.flat ? 0 : -Math.PI / 2) + (i ? 0 : Math.PI);
      m.scale.setScalar(tip ? 1.5 : 1);
    });
    this.arrowLook.color.set(
      this.advice?.vehicle === k ? '#7dff9b' : '#ffffff',
    );
    this.yours.sprite.position.set(
      this.middle(0) + this.out,
      1.42 + (quick ? 0 : 0.04 * Math.sin(this.time * 2.4)),
      -0.5,
    );
    this.pointing.cursor(
      !play ? '' : this.drag ? 'grabbing' : this.hover >= 0 ? 'grab' : '',
    );
  }

  private film(dt: number) {
    this.shot.at.copy(VIEW.at).applyMatrix4(this.root.matrixWorld);
    this.shot.look.copy(VIEW.look).applyMatrix4(this.root.matrixWorld);
    this.pointing.film(dt, this.shot, 4, 0.72);
  }

  // ----------------------------------------------------------------- reading

  private praise() {
    const best = LEVELS[this.level]!.moves,
      { moves } = this.game;
    if (this.hints)
      return `Out in ${moves} moves, with ${this.hints} ${this.hints === 1 ? 'hint' : 'hints'}. ${best} is the shortest way.`;
    if (moves <= best)
      return `Out in ${moves} moves. Nobody can do it in fewer!`;
    return `Out in ${moves} moves. The shortest way needs ${best}.`;
  }

  hud(): MiniGameHud {
    const { game, level } = this,
      best = LEVELS[level]!.moves;
    const last = level === LEVELS.length - 1;
    return {
      score: `Yard ${level + 1} of ${LEVELS.length}`,
      status:
        this.phase === 'leaving'
          ? 'Chal pari! It runs.'
          : this.message || 'Bikes and carts roll only forwards and backwards.',
      help: 'Drag a bike with the mouse. Or: arrows (WASD) push the chosen one, arrows across it or Q E choose another. U takes back, H helps, R starts again. Esc leaves.',
      keys: this.keysNow(),
      ...(this.phase === 'won'
        ? {
            question: {
              text: this.praise(),
              options: [
                last ? 'Back to the first yard' : 'Next yard',
                'This one again',
                'Enough for today',
              ],
            },
          }
        : {}),
      board: this.panel(best, game.moves),
    };
  }
  /** Take back, hint and the other yards have buttons with their keys. */
  private keysNow(): [key: string, does: string][] {
    if (this.phase === 'won') return [['1–3', 'choose']];
    if (this.phase !== 'play') return [];
    if (this.drag) return [['Drag', 'let go: it stays']];
    const k = this.selected,
      v = this.vehicles[k]!;
    const [lo, hi] = this.game.range(k),
      now = this.game.at[k]!;
    const free = [
      ...(lo < now ? [v.flat ? '←' : '↑'] : []),
      ...(hi > now ? [v.flat ? '→' : '↓'] : []),
    ].join(' / ');
    const out: [string, string][] = [['Drag', 'roll a bike']];
    if (free) out.push([free, 'roll the yellow one']);
    out.push(['Q / E', 'choose another']);
    return out;
  }
  private panel(best: number, moves: number): BoardHud {
    const mine = this.bestHere(this.level) ?? this.solved.get(this.level);
    const play = this.phase === 'play';
    return {
      players: [
        {
          name: `${moves} ${moves === 1 ? 'move' : 'moves'}`,
          note: `shortest way ${best}`,
          color: '#b8191c',
          active: play,
        },
        {
          name: `${this.solved.size} freed`,
          note: mine ? `your best here ${mine}` : 'this one not yet',
          color: '#3d9950',
          active: false,
        },
      ],
      actions: [
        { id: 'undo', label: 'Take back', key: 'U', disabled: !play || !moves },
        { id: 'hint', label: 'Hint', key: 'H', disabled: !play },
        {
          id: 'again',
          label: 'Start again',
          key: 'R',
          disabled: !play || !moves,
        },
        { id: 'back', label: 'Yard before', key: 'B' },
        { id: 'next', label: 'Next yard', key: 'N' },
      ],
      say: this.message,
      state: [
        this.phase,
        this.level,
        moves,
        this.game.at.join(''),
        this.selected,
      ].join('|'),
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const n = this.solved.size;
    const perfect = [...this.solved].filter(
      ([k, m]) => m <= LEVELS[k]!.moves,
    ).length;
    return {
      summary: `You freed the bike ${n === 1 ? 'once' : `from ${n} yards`}${perfect ? ` · ${perfect === n ? 'always' : `${perfect} times`} in the fewest moves` : ''}`,
      score: { solved: n, perfect },
    };
  }

  dispose() {
    this.pointing.dispose();
    this.undoBody();
    this.yours.dispose();
    this.smoke.dispose();
    this.dust.dispose();
    this.watchers.dispose();
    this.friend.root.removeFromParent();
    this.players.dispose();
    this.yard.dispose();
    this.plateLook.dispose();
    this.arrowLook.dispose();
    this.owned.forEach((g) => g.dispose());
    this.root.removeFromParent();
  }
}

export const parkingpuzzle: MiniGameDef = {
  id: 'parkingpuzzle',
  title: 'Free your motorbike',
  modes: [
    { id: 'first', label: 'From the first yard' },
    { id: 'middle', label: 'Full yards' },
    { id: 'hard', label: 'Friday evening' },
  ],
  start: (ctx, mode) =>
    new ParkingSession(ctx, mode in STARTS ? (mode as ParkingMode) : 'first'),
};
