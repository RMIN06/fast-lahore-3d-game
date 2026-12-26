import { Vector3 } from 'three';
import { heartbeat, lookTo, shake } from '../../fx/screen';
import { LEAN, STILL, TAKE } from './fright-poses';
import type { Fright } from './fright';
import type { Seat } from './room';
import { over, wait } from './script';
import type { Scene } from './script';
import { ease } from './stage';
import type { TeacherActor } from './teacher';
import { STERN } from './poses';

// What happens when the phone is seen. Three times, three scenes; each one
// ends with the same hand. With the horror scenes switched off the same story
// is told in full light and in four seconds.

export interface Victim {
  fright: Fright;
  teacher: TeacherActor;
  seat: Seat;
  /** The way next to the player's chair: −1 on the left, 1 on the right. */
  side: number;
  aisle: number;
  /** The phone is seen in the hand (true) or gone. */
  phone(there: boolean): void;
  say(text: string, seconds?: number): void;
  /** The own body, for looks over the shoulder. */
  body(there: boolean): void;
  /** The notice of the third time. */
  notice(): void;
  /** The class is lit like in a lesson again. */
  lit(): void;
}

const head = new Vector3();
/** The face of the teacher, room frame. */
export function faceOf(t: TeacherActor, out = head): Vector3 {
  const joint = t.body.solver.joints.get('head');
  if (!joint) return out.set(t.x, 1.6, t.z);
  t.body.world(joint.at, out);
  // The joint is at the neck; the eyes are higher and in front.
  out.x -= Math.sin(t.body.yaw) * 0.09;
  out.z -= Math.cos(t.body.yaw) * 0.09;
  out.y += 0.07;
  return out;
}

/**
 * A small light for the face alone, seen from (x, z). From the collar down and
 * behind the head everything stays black: no shape of a body is drawn.
 */
export function lightFace(
  fright: Fright,
  t: TeacherActor,
  x: number,
  z: number,
  power: number,
  low = false,
) {
  const f = faceOf(t);
  const d = Math.hypot(x - f.x, z - f.z) || 1,
    dx = (x - f.x) / d,
    dz = (z - f.z) / d;
  fright.gloom.shine(
    f.x + dx * 0.62,
    f.y + (low ? -0.3 : 0.52),
    f.z + dz * 0.62,
    f.x,
    f.y + 0.05,
    f.z,
    power,
    // So narrow that a board right behind the head stays dark too.
    low ? 0.92 : 0.94,
  );
  // From the collar in front up to behind the crown.
  fright.gloom.cut(f.x, f.y - 0.18, f.z, -dx * 0.3, -0.45, -dz * 0.3);
}

const eyes = (v: Victim) => ({ x: v.seat.x, y: 1.17, z: v.seat.z - 0.13 });
/** Where the teacher stands to bend down to the player. */
const beside = (v: Victim) =>
  [v.seat.x + v.side * 0.72, v.seat.z - 0.06] as const;

/** Darkness at once, with the sound of it. */
function* out(v: Victim, times: number): Scene {
  const { fright } = v;
  fright.gloom.flicker(times);
  yield* wait(times * 0.55);
  fright.play('die', { vital: true });
  fright.gloom.to(0, 0, 0);
  fright.gloom.lamp.power = 0;
  fright.gloom.shine(0, 0, 0, 0, 0, 1, 0);
  fright.ticking = false;
  fright.air(0.25, 1);
  lookTo({ black: 1, red: 0, edges: 0.75 }, 0.12);
  v.phone(false);
}

/** Bent down beside the chair, in the dark, face to face. */
function bend(v: Victim) {
  const { teacher, seat } = v;
  const [x, z] = beside(v);
  teacher.body.root.visible = true;
  teacher.body.place(x, 0, z, Math.atan2(-(seat.x - x), -(seat.z - 0.24 - z)));
  teacher.body.stand(LEAN);
  v.fright.cloak.off();
}

/** The phone lights up, and there is the face. The hand takes the phone. */
function* face(v: Victim, words: string, long = 1.5): Scene {
  const { fright, teacher } = v;
  const { shot, gloom } = fright;
  const e = eyes(v);
  bend(v);
  // The body needs a moment to bend; nobody sees it.
  yield* over(0.5, (_k, dt) => fright.hold(teacher, dt, e.x, e.y + 0.02, e.z));
  v.phone(true);
  v.body(true);
  fright.take({ ...e, yaw: v.side * 1.1, pitch: -0.1, roll: 0, fov: 41 });
  const light = (power: number) => {
    lightFace(fright, teacher, e.x, e.z - 0.1, power, true);
  };
  const look = (dt: number, rate: number) => {
    const f = faceOf(teacher);
    const to = fright.toward(f.x, f.y - 0.03, f.z);
    const k = ease(rate, dt);
    shot.yaw += (to.yaw - shot.yaw) * k;
    shot.pitch += (to.pitch - shot.pitch) * k;
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
  };
  fright.play('fx-caught-hit', { vital: true });
  lookTo({ black: 0, edges: 0.6 }, 0.05);
  shake(0.035, 0.5);
  heartbeat(138, 1);
  yield* over(long, (k, dt) => {
    light(1.5 + 0.25 * Math.sin(k * 40));
    look(dt, 9);
    shot.fov = 41 - 7 * k;
  });
  v.say(words, 2.4);
  yield* over(0.7, (_k, dt) => {
    light(1.5);
    look(dt, 6);
  });
  teacher.body.play(TAKE);
  fright.play('cloth');
  yield* over(0.62, (k, dt) => {
    light(1.5);
    look(dt, 5);
    shot.pitch -= 0.25 * dt * k;
  });
  fright.play('grab', { gain: 0.8 });
  v.phone(false);
  yield* over(0.18, (k) => light(1.5 * (1 - k)));
  lookTo({ black: 1 }, 0.05);
  gloom.shine(0, 0, 0, 0, 0, 1, 0);
  heartbeat(80, 0.7);
}

/** After the cut: light, the lesson, as if nothing had been. */
function* light(v: Victim, words: string): Scene {
  const { fright, teacher } = v;
  yield* wait(0.9);
  heartbeat(0);
  teacher.home(4.5);
  fright.cloak.off();
  fright.door.release();
  fright.shot.on = false;
  fright.ticking = true;
  fright.air(1, 0);
  v.body(true);
  v.lit();
  fright.gloom.flicker(1);
  lookTo({ black: 0, edges: 0 }, 0.35);
  fright.play('breath');
  v.say(words, 3.2);
  yield* wait(0.8);
}

const NOTHING = (dt: number) => void dt;

/** First time: the light dies, and somebody stands in the door behind you. */
export function* first(v: Victim): Scene {
  const { fright, teacher, seat, side, aisle } = v;
  const { shot, door, gloom } = fright;
  yield* seen(v, 1.1);
  yield* out(v, 2);
  heartbeat(58, 0.8);
  yield* wait(1.3);
  fright.play('breath');
  // The teacher is no longer where the teacher was.
  teacher.body.place(door.x, 0, door.z + 0.75, 0);
  teacher.body.stand(STILL);
  teacher.body.root.visible = false;
  fright.cloak.on(teacher);
  door.open = 0;
  v.body(false);
  const e = eyes(v);
  fright.take({ ...e, y: 1.2, yaw: 0, pitch: -0.05, roll: 0, fov: 56 });
  lookTo({ black: 0.35 }, 0.8);
  gloom.to(0.018, 0.012, 0);
  yield* wait(0.7);
  // Slowly round, over the shoulder next to the way.
  fright.play('creak', {}, door.x, 1.2, door.z);
  const goal = fright.toward(door.x, 1.25, door.z);
  yield* over(2.1, (k) => {
    shot.yaw = goal.yaw * k;
    shot.pitch = -0.05 + (goal.pitch + 0.05) * k;
    shot.x = e.x + side * 0.1 * k;
    shot.z = e.z + 0.1 * k;
    door.open = Math.max(0, k - 0.35) * 0.8;
    door.glow(Math.max(0, k - 0.4) * 0.9);
  });
  lookTo({ black: 0 }, 0.4);
  fright.play('breath', { delay: 0.2 });
  yield* over(0.8, (k) => {
    door.open = 0.52 + 0.48 * k;
    door.glow(0.54 + 0.4 * k);
  });
  // A shadow comes into the light.
  teacher.body.root.visible = true;
  teacher.body.place(door.x + 0.95, 0, door.z + 0.75, Math.PI / 2);
  heartbeat(74, 1);
  yield* fright.walk(teacher, [[door.x, door.z + 0.7]], 0.75);
  teacher.body.stand(STILL);
  yield* over(1.5, (k, dt) => {
    teacher.body.face(dt, 0, 2.2);
    fright.hold(teacher, dt, seat.x, 1.1, seat.z);
    shot.fov = 56 - 12 * k;
  });
  lookTo({ black: 1 }, 0.08);
  fright.play('die', { gain: 0.45, rate: 1.3 });
  door.glow(0);
  // Only steps. Each one is nearer.
  const back = door.z - seat.z;
  heartbeat(88, 1);
  for (let i = 0; i < 4; i += 1) {
    yield* wait(0.62);
    fright.step(aisle, door.z - 0.6 - i * 0.55, 1 + i * 0.12);
  }
  yield* wait(0.5);
  // One look: black against nearly black, in the middle of the way.
  teacher.body.place(aisle, 0, seat.z + back * 0.42, 0);
  const near = fright.toward(aisle, 1.45, seat.z + back * 0.42);
  shot.yaw = near.yaw;
  shot.pitch = near.pitch;
  door.glow(0.5);
  lookTo({ black: 0.1 }, 0.06);
  fright.play('swell', { gain: 0.8 });
  yield* over(0.95, (k, dt) => {
    fright.hold(teacher, dt, seat.x, 1.15, seat.z);
    shot.fov = 44 - 4 * k;
    lightFace(fright, teacher, shot.x, shot.z, 0.35);
  });
  lookTo({ black: 1 }, 0.06);
  door.glow(0);
  gloom.shine(0, 0, 0, 0, 0, 1, 0);
  heartbeat(108, 1);
  for (let i = 0; i < 3; i += 1) {
    yield* wait(0.56);
    fright.step(
      aisle + (seat.x - aisle) * 0.3,
      seat.z + 1.5 - i * 0.6,
      1.35 + i * 0.12,
    );
  }
  yield* wait(0.45);
  const [bx, bz] = beside(v);
  fright.play('cloth', { gain: 1.4 }, bx, 1.2, bz);
  fright.play('near', { vital: true, gain: 1.1 }, bx, 1.2, bz);
  yield* over(1.5, NOTHING);
  yield* face(v, 'Give me that.', 1.5);
  yield* light(v, 'Once. I say it once.');
}

/** Second time: the light comes and goes, and each time it is nearer. */
export function* second(v: Victim): Scene {
  const { fright, teacher, seat, aisle } = v;
  const { shot, gloom, stage } = fright;
  yield* seen(v, 0.7);
  yield* out(v, 1);
  heartbeat(76, 0.9);
  fright.take({ ...eyes(v), yaw: 0, pitch: -0.04, roll: 0, fov: 54 });
  const places = [
    [aisle * 0.6 + teacher.x * 0.4, 1.95],
    [aisle, seat.z - 2.75],
    [aisle, seat.z - 1.35],
  ] as const;
  yield* wait(1.1);
  for (let i = 0; i < places.length; i += 1) {
    const [x, z] = places[i]!;
    teacher.body.root.visible = true;
    teacher.body.place(x, 0, z, Math.atan2(-(seat.x - x), -(seat.z - z)));
    teacher.body.stand(STILL);
    fright.cloak.on(teacher);
    // Everybody looks at you, and nobody moves.
    stage.stare(seat.x, 1.15, seat.z, 30);
    const to = fright.toward(x, 1.42, z);
    shot.yaw = to.yaw;
    shot.pitch = to.pitch;
    shot.fov = 52 - i * 3;
    yield* over(0.3, (_k, dt) =>
      fright.hold(teacher, dt, seat.x, 1.16, seat.z - 0.1),
    );
    fright.play('flicker');
    gloom.to(0.035, 0.022, 0);
    // Only the face, and all the others who look.
    lightFace(fright, teacher, shot.x, shot.z, 1.5);
    lookTo({ black: 0, edges: 0.7 }, 0.03);
    if (i) fright.play('breath', { rate: 1.1 });
    yield* over(0.95 - i * 0.12, (k, dt) => {
      fright.hold(teacher, dt, seat.x, 1.16, seat.z - 0.1);
      shot.fov = 52 - i * 3 - 2 * k;
      lightFace(fright, teacher, shot.x, shot.z, 1.5);
    });
    fright.play('flicker', { gain: 0.7, rate: 0.8 });
    lookTo({ black: 1 }, 0.03);
    heartbeat(92 + i * 16, 1);
    const next = places[i + 1] ?? beside(v);
    for (const k of [0.35, 0.8]) {
      yield* wait(0.44);
      fright.step(x + (next[0] - x) * k, z + (next[1] - z) * k, 1.1 + i * 0.2);
    }
    yield* wait(0.3);
  }
  const [bx, bz] = beside(v);
  gloom.to(0, 0, 0);
  gloom.shine(0, 0, 0, 0, 0, 1, 0);
  fright.play('near', { vital: true, gain: 1.2 }, bx, 1.2, bz);
  yield* wait(1.7);
  yield* face(v, 'Again.', 1.3);
  yield* light(v, 'There is no third warning.');
}

/** Third time: no warning, and no way back into the class. */
export function* third(v: Victim): Scene {
  const { fright, teacher } = v;
  const { door, shot, stage } = fright;
  const stern = (dt: number) => {
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
    lightFace(fright, teacher, shot.x, shot.z, 1.1);
  };
  yield* seen(v, 0.45);
  yield* out(v, 0);
  heartbeat(66, 1);
  const [bx, bz] = beside(v);
  yield* wait(1.5);
  fright.play('near', { vital: true, gain: 1.3 }, bx, 1.2, bz);
  yield* wait(2.1);
  yield* face(v, 'Enough.', 1.2);
  // Up, and out: heard, not seen.
  heartbeat(120, 1);
  yield* wait(0.25);
  fright.play('chair', { vital: true });
  yield* wait(0.8);
  for (let i = 0; i < 5; i += 1) {
    fright.step(door.x, door.z - 3 + i * 0.6, 1.2);
    yield* wait(0.42);
  }
  // The corridor. The door, and who stands in it.
  door.open = 1;
  v.body(false);
  teacher.body.root.visible = true;
  teacher.body.place(door.x, 0, door.z - 0.35, Math.PI);
  teacher.body.stand(STILL);
  fright.take({
    x: door.x + 0.25,
    y: 1.45,
    z: door.z + 1.95,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 50,
  });
  v.lit();
  fright.gloom.to(0.2, 0.13, 0);
  fright.cloak.on(teacher);
  stage.stare(door.x, 1.5, door.z + 2, 30);
  const aim = fright.toward(door.x, 1.42, door.z - 0.3);
  shot.yaw = aim.yaw;
  shot.pitch = aim.pitch;
  yield* over(0.25, (_k, dt) => stern(dt));
  lookTo({ black: 0, edges: 0.7 }, 0.2);
  fright.air(0.2, 0.3);
  fright.play('breath', { rate: 1.15 });
  yield* over(1.5, (k, dt) => {
    stern(dt);
    shot.z = door.z + 1.95 + 0.12 * k;
  });
  v.say('Out. The DC office will write to you.', 2.6);
  heartbeat(90, 0.7);
  yield* over(1.5, (_k, dt) => stern(dt));
  yield* over(0.3, (k) => {
    door.open = 1 - k;
  });
  fright.gloom.shine(0, 0, 0, 0, 0, 1, 0);
  teacher.body.root.visible = false;
  door.open = 0;
  fright.play('slam', { vital: true }, door.x, 1.2, door.z);
  shake(0.05, 0.6);
  fright.air(0, 0.15);
  heartbeat(0);
  yield* wait(1.2);
  v.notice();
  yield* wait(3);
}

/** The eyes have met: the whole class stops, a pencil falls. */
function* seen(v: Victim, long: number): Scene {
  const { fright, teacher, seat } = v;
  const { stage } = fright;
  teacher.scold(seat.x, seat.z, 60, false);
  teacher.body.motion = undefined;
  teacher.body.stand(STILL);
  stage.stare(seat.x, 1.1, seat.z, 60);
  fright.play('gasp');
  fright.play(
    'pencil',
    { delay: 0.35 },
    seat.x - v.side * 1.5,
    0.1,
    seat.z - 1,
  );
  heartbeat(64, 0.8);
  // The head first, then the body, slowly.
  const to = Math.atan2(-(seat.x - teacher.x), -(seat.z - teacher.z));
  yield* over(long, (k, dt) => {
    if (k > 0.2) teacher.body.face(dt, to, 3.4);
    fright.hold(teacher, dt, seat.x, 1.12, seat.z);
  });
}

/** The same story in the light: a walk, a look, a hand. */
export function* plain(v: Victim, words: string, last: boolean): Scene {
  const { fright, teacher, seat, aisle, side } = v;
  const { shot } = fright;
  teacher.scold(seat.x, seat.z, 60, false);
  teacher.body.motion = undefined;
  teacher.body.stand(STERN);
  fright.stage.stare(seat.x, 1.1, seat.z, 5);
  fright.play('gasp', { gain: 0.7 });
  yield* wait(0.5);
  fright.take({ ...eyes(v), yaw: 0, pitch: 0, roll: 0, fov: 54 });
  const [x, z] = beside(v);
  // Cut to the last steps: nobody waits for the whole way.
  teacher.body.place(aisle, 0, seat.z - 1.7, Math.PI);
  const watch = (dt: number) => {
    const f = faceOf(teacher);
    const to = fright.toward(f.x, f.y - 0.05, f.z);
    shot.yaw += (to.yaw * 0.85 - shot.yaw) * ease(7, dt);
    shot.pitch += (to.pitch - 0.06 - shot.pitch) * ease(7, dt);
  };
  yield* fright.walk(teacher, [[x + side * 0.1, z]], 1.5, watch, 0.7);
  bend(v);
  const e = eyes(v);
  yield* over(0.7, (_k, dt) => {
    fright.hold(teacher, dt, e.x, e.y, e.z);
    watch(dt);
  });
  v.say(words, 2.2);
  teacher.body.play(TAKE);
  yield* over(0.62, (_k, dt) => {
    fright.hold(teacher, dt, e.x, e.y, e.z);
    watch(dt);
  });
  fright.play('grab', { gain: 0.6 });
  v.phone(false);
  yield* over(0.7, (_k, dt) => {
    fright.hold(teacher, dt, e.x, e.y, e.z);
    watch(dt);
  });
  shot.on = false;
  if (last) v.notice();
  else teacher.home(4.5);
}
