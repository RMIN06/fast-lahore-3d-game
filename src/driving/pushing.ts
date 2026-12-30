import { fxPlay } from '../fx/sound';
import { usePlayerStore } from '../state/player-store';
import type { Vec3 } from '../systems/player-controller';
import { loadedCampus } from '../world/campus';
import { pushed, safeSpeed } from './dodge';
import { driveEvents } from './events';
import type { Blast, Crash } from './events';
import { nearestPoint } from './fleet';
import type { Awake, Fleet, Parked } from './fleet';
import type { DriveView, MakePart } from './parts';
import { rampMouth } from './ramp';
import { SPECS } from './specs';

// Vehicles that are pushed slide and fall over. around.ts finds the hit and wakes
// the other one, motion.ts shares the impulse; here they slide on until they stand,
// tell what they ran into, and go home when they are in the way.

/** Slower than this for so long, and it stands (m/s, rad/s, s). */
const SLOW = 0.15,
  TURNS = 0.1,
  REST = 0.4;
/** Longer than this nothing slides that the driver does not push on (s). */
const LONGEST = 4;
/** A push that changes the speed of a motorbike by so much throws it over (m/s). */
const FALLS = 2.5;
/** Lying on bars and pegs (rad). */
const FALLEN = 1.25;
/** The same vehicle tells its next hit after this time (s). */
const AGAIN = 0.3;
/** In the way: so near to a gate, a door or the ramp; and nobody is so near to see it go (m). */
const BLOCKS = 1.6,
  UNSEEN = 40;

/** Places that must stay free, from the data. */
function ways(): [number, number][] {
  const { campus } = loadedCampus;
  const mouth = rampMouth();
  return [
    ...campus.gates.flatMap((g): [number, number][] =>
      g.position ? [[g.position[0], g.position[1]]] : [],
    ),
    ...campus.buildings.flatMap((b) =>
      (b.entries ?? []).flatMap((e): [number, number][] =>
        e.position ? [[e.position[0], e.position[1]]] : [],
      ),
    ),
    [mouth.x, mouth.z],
  ];
}

/** How far a motorbike can lean to one side (1 right, −1 left) before it leans on something. */
export function leanRoom(
  fleet: Pick<Fleet, 'parked' | 'real'>,
  a: Pick<Awake, 'motion' | 'parked'>,
  side: number,
): number {
  const m = a.motion;
  const cos = Math.cos(m.yaw),
    sin = Math.sin(m.yaw);
  let most = FALLEN;
  const see = (
    o: { x: number; z: number; lean?: number },
    long: number,
    wide: number,
  ) => {
    const dx = o.x - m.x,
      dz = o.z - m.z;
    if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return;
    const along = dx * cos - dz * sin,
      gap = (dx * sin + dz * cos) * side - wide;
    if (gap < -wide || gap > 1 || Math.abs(along) > long) return;
    // One that lies already is no support.
    if (Math.abs(o.lean ?? 0) > 0.7) return;
    most = Math.min(most, Math.asin(Math.min(0.95, Math.max(0.12, gap))));
  };
  for (const p of fleet.parked)
    if (p !== a.parked && !p.gone && Math.abs(p.y - m.y) < 1) {
      const { half } = SPECS[p.kind];
      see(p, half[0] + 0.5, half[1]);
    }
  for (const v of fleet.real)
    if (v.motion !== m && Math.abs(v.motion.y - m.y) < 1)
      see(v.motion, v.spec.half[0] + 0.5, v.spec.half[1]);
  return most;
}

export const pushing: MakePart = (d) => {
  const { fleet, around } = d;
  around.loose = fleet;
  const free = ways();
  let look = 1,
    noise = 0;
  const crash: Crash = {
    vehicle: '',
    driven: false,
    speed: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 0,
    what: 'vehicle',
    other: undefined,
  };

  const nameOf = (a: Awake) => a.parked?.id ?? a.real?.home ?? a.id;
  const named = (id: string) => fleet.real.find((v) => v.id === id)?.home ?? id;

  /** What it felt and what it ran into since the last picture. */
  const tell = (a: Awake, dt: number) => {
    const m = a.motion;
    a.quiet -= dt;
    let hard = a.felt;
    crash.what = 'vehicle';
    crash.other = a.by;
    crash.x = a.x;
    crash.z = a.z;
    crash.nx = a.nx;
    crash.nz = a.nz;
    for (const h of m.hits) {
      const felt = h.felt ?? h.speed;
      if (h.what === 'person' || felt <= hard) continue;
      hard = felt;
      crash.what = h.what ? 'vehicle' : (h.kind ?? 'wall');
      crash.other = h.what ? named(h.what) : undefined;
      crash.x = h.x;
      crash.z = h.z;
      crash.nx = h.nx;
      crash.nz = h.nz;
    }
    m.hits.length = 0;
    if (a.felt >= FALLS && m.spec.kind === 'bike' && !m.down) {
      // Away from the push; along it, to the side of its stand.
      const side =
        a.nx * Math.sin(m.yaw) + a.nz * Math.cos(m.yaw) > 0.05 ? 1 : -1;
      m.down = side * leanRoom(fleet, a, side);
    }
    a.felt = 0;
    if (hard < 0.6 || a.quiet > 0) return;
    a.quiet = AGAIN;
    crash.vehicle = nameOf(a);
    // Only its own share: what the hit did to its speed.
    crash.speed = hard;
    crash.y = m.y;
    if (noise <= 0 && hard > 1) {
      noise = 0.12;
      const at: Vec3 = [crash.x, m.y + 0.5, crash.z];
      fxPlay(m.spec.kind === 'bike' ? 'fx-drive-clank' : 'fx-drive-bump', {
        at,
        gain: 0.2 + 0.7 * Math.min(1, hard / 9),
      });
    }
    driveEvents.crash(crash);
  };

  /** The driven one, for those that slide into it. */
  const atTheWheel = ({ car }: DriveView) => {
    // While somebody gets in or out it stands like a wall.
    if (fleet.driven?.motion !== car?.motion)
      fleet.driven = car && { id: car.id, motion: car.motion };
  };

  const self = { x: 0, y: 0, z: 0, r: 0.4 };
  const slide = (dt: number, v: DriveView) => {
    if (!v.car) {
      // Who has just got out is no longer inside: it stops before the player too.
      [self.x, self.y, self.z] = usePlayerStore.getState().position;
      around.people.push(self);
    }
    const pieces = Math.max(1, Math.ceil(dt * 60 - 0.01));
    for (let i = 0; i < pieces; i += 1)
      for (const { motion: m, led } of fleet.awake) {
        if (led) continue;
        // Who prays or sits stays: it stops before them, whatever pushed it.
        const most = safeSpeed(m, v.people),
          speed = m.speed;
        if (speed > most) {
          m.vx *= most / speed;
          m.vz *= most / speed;
        }
        m.skid(dt / pieces, around);
      }
    if (!v.car) around.people.pop();
    for (let i = fleet.awake.length - 1; i >= 0; i -= 1) {
      const a = fleet.awake[i]!,
        m = a.motion;
      if (a.led) {
        a.felt = m.hits.length = 0;
        if (fleet.glide(a, dt)) fleet.sleep(a);
        else fleet.show(a);
        continue;
      }
      tell(a, dt);
      if (m.down) {
        const side = Math.sign(m.down);
        m.down = side * leanRoom(fleet, a, side);
      }
      a.age += dt;
      const quiet =
        m.speed < SLOW &&
        Math.abs(m.spin) < TURNS &&
        !m.airborne &&
        Math.abs(m.lean - m.down) < 0.03;
      a.still = quiet ? a.still + dt : 0;
      if (a.still > REST || a.age > LONGEST) fleet.sleep(a);
      else fleet.show(a);
    }
    fleet.fresh();
  };

  /** For the people: from whom to jump, and what to walk round. */
  const warn = () => {
    pushed.sliding.length = pushed.standing.length = 0;
    for (const a of fleet.awake) pushed.sliding.push(a.motion);
    for (const [p, m] of fleet.moved)
      if (!p.gone && !pushed.sliding.includes(m)) pushed.standing.push(m);
  };

  const inTheWay = (p: Parked): boolean =>
    free.some(([x, z]) => {
      const [px, pz] = nearestPoint(SPECS[p.kind], p, x, z);
      return Math.hypot(px - x, pz - z) < BLOCKS;
    });
  /** One that blocks a way goes home when nobody is near. */
  const tidy = ({ camera }: DriveView) => {
    const e = camera.matrixWorld.elements;
    for (const [p, m] of fleet.moved) {
      if (p.gone || fleet.awake.some((a) => a.parked === p)) continue;
      const start = fleet.startOf(p)!;
      if (Math.hypot(m.x - e[12], m.z - e[14]) < UNSEEN) continue;
      if (Math.hypot(start.x - e[12], start.z - e[14]) < UNSEEN) continue;
      if (!inTheWay(p) || !fleet.freeStart(p)) continue;
      fleet.back(p.id);
      return;
    }
  };

  const onBlast = (b: Blast) => {
    if (b.told) return;
    const near: { id: string; d: number }[] = [];
    const see = (
      id: string,
      name: string,
      at: { x: number; y: number; z: number },
    ) => {
      const far = Math.hypot(at.x - b.x, at.z - b.z);
      if (name !== b.vehicle && far < b.radius && Math.abs(at.y - b.y) < 2)
        near.push({ id, d: far });
    };
    for (const p of fleet.parked) if (!p.gone) see(p.id, p.id, p);
    for (const v of fleet.real) see(v.id, v.home ?? v.id, v.motion);
    near.sort((p, q) => p.d - q.d);
    for (const { id, d: far } of near) {
      const a = fleet.wake(id);
      const m =
        a?.motion ??
        (fleet.driven?.id === id ? fleet.driven.motion : undefined);
      if (!m) continue;
      const { mass } = m.spec;
      const gain = Math.min(7, (5 * (1 - far / b.radius)) / Math.sqrt(mass));
      const dx = (m.x - b.x) / (far || 1),
        dz = (m.z - b.z) / (far || 1);
      m.give(m.x, m.z, dx * gain * mass, dz * gain * mass);
      if (!a) continue;
      a.age = 0;
      a.felt = gain;
      a.by = b.vehicle;
      a.x = m.x;
      a.z = m.z;
      a.nx = dx;
      a.nz = dz;
      // The blast itself has told everybody what it does to them.
      a.quiet = AGAIN;
    }
  };
  const off = driveEvents.onBlast(onBlast);

  return {
    update(dt, v) {
      noise -= dt;
      atTheWheel(v);
      if (fleet.awake.length) slide(dt, v);
      warn();
      if ((look -= dt) > 0) return;
      look = 1;
      tidy(v);
      fleet.fresh();
    },
    home(id) {
      for (const p of [...fleet.moved.keys()])
        if (!p.gone && (id === undefined || p.id === id)) fleet.back(p.id);
      // Another one may have been pushed onto that place.
      if (id !== undefined) for (const p of fleet.onStart(id)) fleet.back(p.id);
      warn();
    },
    dispose() {
      off();
      around.loose = undefined;
      pushed.sliding.length = pushed.standing.length = 0;
    },
  };
};
