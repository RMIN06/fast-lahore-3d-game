import type { Dodge } from './hook';
import type { VehicleSpec } from './specs';

// Nobody is ever run over: who stands in the way sees the vehicle coming, jumps
// aside with a shout, looks after it, and walks back when it is gone. Pure rules
// on plain numbers; Npcs.tsx draws what comes out.

/** Somebody on the campus, as far as this needs to know. */
export interface Walker {
  id: string;
  /** Feet, where the plan of the day has them. */
  at: readonly [number, number, number];
  /** Praying, or on a chair: they stay, and the vehicle stops for them. */
  stays: boolean;
}
export interface Mover {
  spec: VehicleSpec;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

/** Vehicles somebody has pushed: people jump away from those that slide and walk round the others. */
export const pushed: { sliding: Mover[]; standing: Mover[] } = {
  sliding: [],
  standing: [],
};

interface Aside extends Dodge {
  /** Way of the jump, and where it leads to. */
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  /** Where they were in the last picture. */
  wasX: number;
  wasZ: number;
  t: number;
  /** jump, look after it, walk back. */
  phase: 'jump' | 'look' | 'back';
  /** What they jumped away from; undefined: the one that drives. */
  from: Mover | undefined;
  seen: number;
}

export const JUMP = 0.46;
const HOP = 0.24;
const CLEAR = 1.05;
const BACK = 1.35;

const turnTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export class Crowd {
  private readonly aside = new Map<string, Aside>();
  private clock = 0;
  /** Told once per jump: who, and where. */
  onShout: (id: string, x: number, y: number, z: number) => void = () =>
    undefined;
  /** Can somebody land there? */
  free: (
    x: number,
    y: number,
    z: number,
    fromX: number,
    fromZ: number,
  ) => boolean = () => true;

  of(id: string): Dodge | undefined {
    return this.aside.get(id);
  }

  /** `car` drives now; `all` are the vehicles that stand where the plans do not expect them. */
  update(
    dt: number,
    people: Iterable<Walker>,
    car: Mover | undefined,
    all: readonly Mover[],
  ): void {
    this.clock += dt;
    const speed = car ? Math.hypot(car.vx, car.vz) : 0;
    for (const p of people) {
      let a = this.aside.get(p.id);
      const x = p.at[0] + (a?.x ?? 0),
        z = p.at[2] + (a?.z ?? 0);
      for (let i = -1; i < pushed.sliding.length; i += 1) {
        const from = i < 0 ? car : pushed.sliding[i];
        if (!from || p.stays || a?.phase === 'jump') continue;
        const fast = i < 0 ? speed : Math.hypot(from.vx, from.vz);
        if (fast <= 1.2 || Math.abs(p.at[1] - from.y) >= 1.3) continue;
        const jump = this.escape(from, fast, x, p.at[1], z);
        if (jump) {
          a ??= this.start(p.id);
          a.from = i < 0 ? undefined : from;
          a.fromX = x;
          a.fromZ = z;
          a.toX = jump[0];
          a.toZ = jump[1];
          a.t = 0;
          a.phase = 'jump';
          a.yaw = turnTo(from.x - x, from.z - z);
          this.onShout(p.id, x, p.at[1], z);
        }
      }
      let px = 0,
        pz = 0;
      if (!a || a.phase !== 'jump')
        for (const list of [all, pushed.sliding, pushed.standing])
          for (const v of list) {
            if (Math.abs(p.at[1] - v.y) > 1.3) continue;
            if (Math.abs(x - v.x) > 4 || Math.abs(z - v.z) > 4) continue;
            const out = pushOut(v, x, z, 0.36);
            if (!out) continue;
            px += out[0];
            pz += out[1];
          }
      if ((px || pz) && !p.stays) {
        a ??= this.start(p.id);
        if (a.phase === 'back') a.moved = 0;
        a.x += px;
        a.z += pz;
        a.wasX = p.at[0] + a.x;
        a.wasZ = p.at[2] + a.z;
        a.seen = this.clock;
        continue;
      }
      if (a) this.on(p, a, dt, car, speed);
    }
    for (const [id, a] of this.aside)
      if (this.clock - a.seen > 1) this.aside.delete(id);
  }

  private start(id: string): Aside {
    const a: Aside = {
      x: 0,
      y: 0,
      z: 0,
      yaw: undefined,
      state: undefined,
      fromX: 0,
      fromZ: 0,
      toX: 0,
      toZ: 0,
      wasX: 0,
      wasZ: 0,
      t: 0,
      phase: 'back',
      from: undefined,
      moved: 0,
      seen: this.clock,
    };
    this.aside.set(id, a);
    return a;
  }

  private on(
    p: Walker,
    a: Aside,
    dt: number,
    driven: Mover | undefined,
    drives: number,
  ): void {
    const car = a.from ?? driven,
      speed = a.from ? Math.hypot(a.from.vx, a.from.vz) : drives;
    a.seen = this.clock;
    a.moved = 0;
    a.t += dt;
    if (a.phase === 'jump') {
      const k = Math.min(1, a.t / JUMP),
        s = 1 - (1 - k) * (1 - k);
      a.x = a.fromX + (a.toX - a.fromX) * s - p.at[0];
      a.z = a.fromZ + (a.toZ - a.fromZ) * s - p.at[2];
      a.y = HOP * 4 * k * (1 - k);
      a.state = 'jump';
      if (k >= 1) {
        a.phase = 'look';
        a.t = 0;
      }
      return;
    }
    a.y = 0;
    if (a.phase === 'look') {
      a.state = 'idle';
      if (car) a.yaw = turnTo(car.x - p.at[0] - a.x, car.z - p.at[2] - a.z);
      // Stays there while it is still about.
      const near = car && Math.hypot(car.x - p.at[0], car.z - p.at[2]) < 7;
      // They keep their place while the plan walks on.
      a.x = a.toX - p.at[0];
      a.z = a.toZ - p.at[2];
      a.wasX = a.toX;
      a.wasZ = a.toZ;
      if ((a.t > 1.7 && !(near && speed > 0.5)) || Math.hypot(a.x, a.z) > 6)
        a.phase = 'back';
      return;
    }
    const d = Math.hypot(a.x, a.z);
    if (d < 0.03) {
      this.aside.delete(p.id);
      return;
    }
    // Quicker when the plan has gone on meanwhile.
    const step = Math.min(d, BACK * dt * (d > 2.5 ? 2 : 1.2));
    a.x -= (a.x / d) * step;
    a.z -= (a.z / d) * step;
    const wx = p.at[0] + a.x - a.wasX,
      wz = p.at[2] + a.z - a.wasZ;
    a.wasX += wx;
    a.wasZ += wz;
    a.moved = Math.min(0.3, Math.hypot(wx, wz));
    if (a.moved > 1e-4) a.yaw = turnTo(wx, wz);
    a.state = a.moved > 3 * dt ? undefined : 'walk';
  }

  /** Where to jump, when the vehicle would come too close in the next second. */
  private escape(
    car: Mover,
    speed: number,
    x: number,
    y: number,
    z: number,
  ): [number, number] | undefined {
    const ux = car.vx / speed,
      uz = car.vz / speed;
    const dx = x - car.x,
      dz = z - car.z;
    const ahead = dx * ux + dz * uz,
      side = dx * -uz + dz * ux;
    const [hx, hz] = car.spec.half;
    // How long and how wide it is along its way, also when it slides.
    const c = Math.abs(ux * Math.cos(car.yaw) - uz * Math.sin(car.yaw)),
      s = Math.sqrt(Math.max(0, 1 - c * c));
    const long = hx * c + hz * s,
      wide = hx * s + hz * c;
    if (ahead < -long * 0.4 || ahead > long + 0.9 + speed * 0.95)
      return undefined;
    if (Math.abs(side) > wide + 0.5) return undefined;
    const goal = wide + CLEAR;
    const first = side >= 0 ? 1 : -1;
    for (const way of [first, -first]) {
      const shift = way * goal - side;
      // Not across the bonnet when it is already here.
      if (way !== first && ahead < long + speed * 0.5) continue;
      for (const along of [0, 0.5, -0.5]) {
        const tx = x - uz * shift + ux * along,
          tz = z + ux * shift + uz * along;
        if (this.free(tx, y, tz, x, z)) return [tx, tz];
      }
    }
    return undefined;
  }

  clear(): void {
    this.aside.clear();
  }
}

/** The shortest way out of the box round a vehicle and `gap` more. */
export function pushOut(
  v: Pick<Mover, 'x' | 'z' | 'yaw' | 'spec'>,
  x: number,
  z: number,
  gap: number,
): [number, number] | undefined {
  const cos = Math.cos(v.yaw),
    sin = Math.sin(v.yaw);
  const px = (x - v.x) * cos - (z - v.z) * sin,
    pz = (x - v.x) * sin + (z - v.z) * cos;
  const ex = v.spec.half[0] + gap - Math.abs(px),
    ez = v.spec.half[1] + gap - Math.abs(pz);
  if (ex <= 0 || ez <= 0) return undefined;
  const ox = ex < ez ? (px < 0 ? -ex : ex) : 0,
    oz = ex < ez ? 0 : pz < 0 ? -ez : ez;
  return [ox * cos + oz * sin, -ox * sin + oz * cos];
}

/**
 * How fast a vehicle may be so that it still stops before somebody who does not
 * get out of its way: its own rule, whatever the driver does with the pedals.
 */
export function safeSpeed(
  car: Mover,
  people: readonly { x: number; y: number; z: number; r: number }[],
): number {
  const speed = Math.hypot(car.vx, car.vz);
  if (speed < 1e-3) return Infinity;
  const ux = car.vx / speed,
    uz = car.vz / speed;
  const [hx, hz] = car.spec.half;
  // How long and how wide it is along its way: what is pushed also goes sideways.
  const c = Math.abs(ux * Math.cos(car.yaw) - uz * Math.sin(car.yaw)),
    s = Math.sqrt(Math.max(0, 1 - c * c));
  const long = hx * c + hz * s,
    wide = hx * s + hz * c;
  let least = Infinity;
  for (const p of people) {
    if (Math.abs(p.y - car.y) > 1.3) continue;
    const dx = p.x - car.x,
      dz = p.z - car.z;
    const ahead = dx * ux + dz * uz,
      side = Math.abs(dx * -uz + dz * ux);
    if (ahead < 0 || side > wide + p.r + 0.12) continue;
    const gap = ahead - long - p.r - 0.25;
    if (gap > 14) continue;
    least = Math.min(least, Math.sqrt(2 * 9 * Math.max(0, gap)));
  }
  return least;
}
