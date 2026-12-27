import { fxPlay } from '../fx/sound';
import { shake } from '../fx/screen';
import { parkedField } from '../realism/vehicles';
import { usePlayerStore } from '../state/player-store';
import type { Vec3 } from '../systems/player-controller';
import type { DriveEffects } from './effects';
import { driveEvents } from './events';
import type { Crash } from './events';
import type { Fleet, Parked, Vehicle } from './fleet';
import type { Lamps } from './model';
import type { Hit } from './motion';
import { VehicleSound } from './sound';
import { SPECS } from './specs';

// What happens after a hit: the noise, the shake, the news for the parts, and
// the vehicles nobody drives, which rock and cry for their owner.

interface Rocking {
  index: number;
  power: number;
  t: number;
}
/** Contact with the same thing within this time is still the same hit (s). */
const AGAIN = 0.3;

export class Knocks {
  private readonly alarms = new Map<
    string,
    { sound: VehicleSound; at: Parked; left: number }
  >();
  private readonly rocking: Rocking[] = [];
  private readonly lamps: Lamps = {
    head: 0,
    tail: 0,
    brake: 0,
    back: 0,
    blink: 0,
  };
  private scrape = 0;
  private stuck = 0;
  private readonly told = Array.from({ length: 6 }, () => ({
    what: '',
    speed: 0,
    left: 0,
  }));
  /** Used again for every hit: see events.ts. */
  private readonly crash: Crash = {
    vehicle: '',
    driven: true,
    speed: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 0,
    what: 'wall',
    other: undefined,
  };

  constructor(
    private readonly fleet: Fleet,
    private readonly effects: DriveEffects,
    private readonly sounds: Map<Vehicle, VehicleSound>,
    private readonly hint: (text: string) => void,
  ) {}

  /** It stands well again: the seconds of being stuck do not count. */
  freed(): void {
    this.stuck = 0;
  }

  /** What it ran into since the last picture. */
  driven(v: Vehicle, dt: number, pedals: number): void {
    const m = v.motion;
    const bike = v.spec.kind === 'bike';
    this.scrape = Math.max(0, this.scrape - dt);
    for (const t of this.told) t.left -= dt;
    if (m.landed > 1.1) {
      fxPlay('fx-drive-thud', {
        at: [m.x, m.y, m.z],
        gain: Math.min(1.2, m.landed / 3),
      });
      shake(Math.min(0.05, m.landed * 0.012), 0.3);
    }
    m.landed = 0;
    for (const h of m.hits) {
      if (h.what === 'person' || h.speed < 0.6) continue;
      this.tell(v, h);
      if (this.scrape > 0) continue;
      this.scrape = 0.16;
      const power = Math.min(1, (h.felt ?? h.speed) / 9);
      const at: Vec3 = [h.x, m.y + 0.6, h.z];
      fxPlay(bike ? 'fx-drive-clank' : 'fx-drive-bump', {
        at,
        gain: 0.25 + 0.9 * power,
      });
      if (power > 0.12) {
        shake(0.012 + 0.07 * power, 0.22 + 0.25 * power);
        this.effects.crash(h.x, m.y, h.z, power);
      }
      if (h.what) this.bumped(h.what, h.speed);
    }
    m.hits.length = 0;
    // Wheels that turn and nothing moves: say what helps.
    this.stuck = pedals > 0 && m.speed < 0.25 && v.engine ? this.stuck + dt : 0;
    if (this.stuck > 2.2) {
      this.stuck = 0;
      this.hint('Stuck? Go back with S, or press R.');
    }
  }

  /** To the parts and whoever listens: one crash for each thing it hits. */
  private tell(v: Vehicle, h: Hit): void {
    // A row of small steps against the same thing is one hit, unless it gets much harder.
    let slot = this.told[0]!;
    for (const t of this.told) {
      if (t.left > 0 && t.what === h.what) {
        if (h.speed < t.speed * 1.5) {
          t.left = AGAIN;
          return;
        }
        slot = t;
        break;
      }
      if (t.left < slot.left) slot = t;
    }
    slot.what = h.what;
    slot.speed = h.speed;
    slot.left = AGAIN;
    const { crash } = this;
    crash.vehicle = v.home ?? v.id;
    crash.driven = true;
    crash.speed = h.speed;
    crash.x = h.x;
    crash.y = v.motion.y;
    crash.z = h.z;
    crash.nx = h.nx;
    crash.nz = h.nz;
    crash.what = h.what ? 'vehicle' : (h.kind ?? 'wall');
    crash.other = h.what
      ? (this.fleet.real.find((r) => r.id === h.what)?.home ?? h.what)
      : undefined;
    driveEvents.crash(crash);
  }

  /** The other one rocks on its springs; a car cries for its owner. */
  private bumped(id: string, speed: number): void {
    const real = this.fleet.real.find((r) => r.id === id);
    if (real) {
      real.motion.shove(speed * 0.35, speed * 0.2);
      if (real.spec.kind !== 'bike' && speed > 1.4) real.alarm = 5;
      return;
    }
    const p = this.fleet.parked.find((q) => q.id === id);
    if (!p) return;
    if (p.field !== undefined) {
      const known = this.rocking.find((r) => r.index === p.field);
      if (known) known.t = 0;
      else
        this.rocking.push({
          index: p.field,
          power: Math.min(1, speed / 7),
          t: 0,
        });
    }
    if (p.kind === 'bike')
      fxPlay('fx-drive-clank', {
        at: [p.x, p.y + 0.5, p.z],
        gain: 0.5,
        delay: 0.05,
      });
    else if (speed > 1.4) {
      const known = this.alarms.get(id);
      if (known) known.left = 5;
      else
        this.alarms.set(id, {
          sound: new VehicleSound(p.kind),
          at: p,
          left: 5,
        });
    }
  }

  /** Vehicles nobody drives: springs that come to rest, alarms, lamps. */
  others(dt: number, driven: Vehicle | undefined, seconds: number): void {
    const at = usePlayerStore.getState().position;
    for (let i = this.rocking.length - 1; i >= 0; i -= 1) {
      const r = this.rocking[i]!;
      r.t += dt;
      const fade = Math.exp(-r.t * 2.6) * r.power;
      const over = r.t > 2.2;
      parkedField.current?.rock(
        r.index,
        over ? 0 : 0.09 * fade * Math.sin(r.t * 13),
        over ? 0 : 0.03 * fade * Math.sin(r.t * 11 + 1),
      );
      if (over) this.rocking.splice(i, 1);
    }
    const flash = (seconds * 1.16) % 1 < 0.5 ? 1 : 0;
    for (const [id, a] of this.alarms) {
      a.left -= dt;
      const p = a.at;
      a.sound.ring(a.left > 0 && !p.gone, p);
      if (flash) this.blinkers(SPECS[p.kind], p);
      if (a.left <= 0 || p.gone) {
        a.sound.dispose();
        this.alarms.delete(id);
      }
    }
    for (const v of this.fleet.real) {
      const m = v.motion;
      if (v !== driven) {
        m.rest(dt);
        if (v.alarm > 0) {
          v.alarm -= dt;
          let s = this.sounds.get(v);
          if (!s) this.sounds.set(v, (s = new VehicleSound(v.spec.kind)));
          s.ring(v.alarm > 0, m);
          if (flash) this.blinkers(v.spec, m);
        }
        const { lamps } = this;
        lamps.head = lamps.tail = lamps.brake = lamps.back = 0;
        lamps.blink = v.alarm > 0 ? flash : 0;
        v.model?.set(m, lamps, v.stand, v.door);
      }
      if (v.model && Math.hypot(m.x - at[0], m.z - at[2]) < 70)
        this.effects.under(m);
    }
  }

  private blinkers(
    spec: { half: readonly [number, number] },
    p: { x: number; y: number; z: number; yaw: number },
  ) {
    const cos = Math.cos(p.yaw),
      sin = Math.sin(p.yaw);
    for (const [a, b] of CORNERS) {
      const ax = a * spec.half[0] * 0.97,
        az = b * spec.half[1] * 0.8;
      this.effects.lamp(
        p.x + cos * ax + sin * az,
        p.y + 0.72,
        p.z - sin * ax + cos * az,
        1,
        0.45,
        0.05,
      );
    }
  }

  /** Nothing rocks and nothing cries any more. */
  home(): void {
    for (const r of this.rocking) parkedField.current?.rock(r.index, 0, 0);
    this.rocking.length = 0;
    for (const a of this.alarms.values()) a.sound.dispose();
    this.alarms.clear();
    for (const t of this.told) t.left = 0;
  }

  dispose(): void {
    for (const a of this.alarms.values()) a.sound.dispose();
    this.alarms.clear();
  }
}

const CORNERS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
