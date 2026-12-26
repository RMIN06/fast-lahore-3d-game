import { heartbeat, lookTo, shake, slowMotion } from '../../fx/screen';
import type { Fright } from './fright';
import { CARRY, DUST, GRAB, STILL, THROW } from './fright-poses';
import { POINT, STERN } from './poses';
import type { Seat } from './room';
import { faceOf, lightFace } from './scare';
import { over, wait } from './script';
import type { Scene } from './script';
import { ease } from './stage';
import type { TeacherActor } from './teacher';

// The paper has hit the teacher. The class stops in the middle of its
// movement, everything goes black, and then somebody is carried out of the
// room, seen from the own eyes. Never cruel: the landing is soft, and the
// class laughs. The teacher is always of the player's own gender.

export interface Thrower {
  fright: Fright;
  teacher: TeacherActor;
  seat: Seat;
  aisle: number;
  say(text: string, seconds?: number): void;
  /** The own body is drawn. */
  body(there: boolean): void;
  /** The notice, while the class laughs. */
  notice(): void;
  /** From where the eyes look at this moment. */
  eyes(): { x: number; y: number; z: number; yaw: number; pitch: number };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The eyes turn to the face of the teacher. */
function follow(v: Thrower, dt: number, rate: number, low = 0.05) {
  const { fright, teacher } = v;
  const { shot } = fright;
  const f = faceOf(teacher);
  const to = fright.toward(f.x, f.y - low, f.z);
  shot.yaw += wrap(to.yaw - shot.yaw) * ease(rate, dt);
  shot.pitch += (to.pitch - shot.pitch) * ease(rate, dt);
}

/** A red light for the face of the teacher, and for nothing else. */
function red(v: Thrower, power: number) {
  const { fright, teacher } = v;
  const { shot } = fright;
  lightFace(fright, teacher, shot.x, shot.z, power);
}

export function* carried(v: Thrower): Scene {
  const { fright, teacher, seat, aisle } = v;
  const { shot, door, gloom, stage } = fright;
  const { body } = teacher;
  // ---- the hit, in slow motion; the class stops
  fright.play('tock', { vital: true }, teacher.x, 1.65, teacher.z);
  slowMotion(0.3, 1.1);
  fright.take({ ...v.eyes(), roll: 0, fov: 56 });
  body.motion = undefined;
  body.stand(STILL);
  const lookAway = { x: body.look.x, y: body.look.y, z: body.look.z };
  stage.stare(teacher.x, 1.5, teacher.z, 60);
  yield* over(0.16, (_k, dt) => follow(v, dt, 5));
  stage.frozen = true;
  fright.play('gasp', { vital: true });
  fright.play('pencil', { delay: 0.7 }, seat.x + 1, 0.1, seat.z - 1.2);
  yield* over(0.55, (k, dt) => {
    follow(v, dt, 4);
    shot.fov = 56 - 14 * k;
    fright.hold(teacher, dt, lookAway.x, lookAway.y, lookAway.z);
  });
  slowMotion(1, 0);
  yield* wait(0.5);
  // ---- black, and a heart
  fright.play('die', { vital: true });
  fright.air(0, 0.9);
  lookTo({ black: 1 }, 0.18);
  gloom.to(0, 0, 0.1);
  heartbeat(62, 1);
  yield* wait(1.5);
  heartbeat(80, 1);
  yield* wait(0.9);
  // ---- a red light, and a head that turns
  gloom.to(0, 0, 0);
  // One step from the board, unseen: so the light on the face misses it.
  body.place(teacher.x, 0, teacher.z + 0.32, body.yaw);
  fright.cloak.on(teacher);
  shot.fov = 34;
  lookTo({ black: 0, red: 0.96, edges: 0.6 }, 0.9);
  fright.play('swell', { gain: 0.7 });
  const near = { ...shot };
  const from = Math.atan2(-(lookAway.x - teacher.x), -(lookAway.z - teacher.z));
  const to = Math.atan2(-(seat.x - teacher.x), -(seat.z - teacher.z));
  const way = wrap(to - from) || Math.PI;
  heartbeat(98, 1);
  yield* over(2.3, (k, dt) => {
    red(v, 2.4);
    const a = from + way * k;
    // The neck first; the shoulders come when it cannot go further.
    if (Math.abs(wrap(a - body.yaw)) > 0.95) body.face(dt, a, 1.6);
    fright.hold(
      teacher,
      dt,
      teacher.x - Math.sin(a) * 3,
      1.45 - 0.25 * k,
      teacher.z - Math.cos(a) * 3,
    );
    follow(v, dt, 3);
    shot.fov = near.fov - 6 * k;
  });
  heartbeat(118, 1);
  yield* over(0.8, (_k, dt) => {
    red(v, 2.4);
    body.face(dt, to, 3);
    fright.hold(teacher, dt, seat.x, 1.2, seat.z);
    follow(v, dt, 4);
  });
  // ---- steps
  const land = teacher.onStep;
  const [sx, sz] = [
    seat.x + Math.sign(aisle - seat.x || 1) * 0.74,
    seat.z - 0.34,
  ];
  let step = 0;
  const wide = shot.fov;
  const reach = Math.hypot(aisle - teacher.x, sz - teacher.z);
  heartbeat(138, 1);
  yield* fright.walk(
    teacher,
    [
      [aisle + (teacher.x - aisle) * 0.3, 1.95],
      [aisle, 2.5],
      [aisle, sz - 0.2],
      [sx, sz],
    ],
    2.05,
    (dt) => {
      red(v, 2.4);
      follow(v, dt, 7);
      const left = Math.hypot(sx - teacher.x, sz - teacher.z);
      shot.fov = wide + (47 - wide) * (1 - Math.min(1, left / reach));
      if (body.footfall) {
        step += 1;
        shake(0.012 + step * 0.0028, 0.24);
      }
    },
    1.35,
  );
  teacher.onStep = land;
  heartbeat(150, 1);
  body.stand(STERN);
  const face = Math.atan2(-(seat.x - sx), -(seat.z - 0.13 - sz));
  yield* over(0.75, (_k, dt) => {
    red(v, 2.4);
    body.face(dt, face, 6);
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
    follow(v, dt, 8, -0.06);
  });
  // ---- up
  body.play(GRAB);
  yield* over(0.4, (_k, dt) => {
    red(v, 2.4);
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
    follow(v, dt, 8, -0.06);
  });
  fright.play('grab', { vital: true });
  fright.play('chair', { vital: true, delay: 0.1 });
  fright.play('topple', { delay: 0.62 }, seat.x, 0.2, seat.z);
  shake(0.05, 0.4);
  v.body(false);
  const low = { ...shot };
  yield* over(0.75, (k, dt) => {
    red(v, 2.4);
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
    follow(v, dt, 9, -0.04);
    shot.y = low.y + 0.62 * k;
    shot.roll = 0.22 * Math.sin(k * Math.PI);
  });
  lookTo({ black: 1, red: 0 }, 0.12);
  fright.play('cloth', { gain: 1.5 });
  heartbeat(0);
  yield* wait(0.4);
  // ---- over the shoulder: the class passes by, all faces come along
  stage.frozen = false;
  gloom.to(0.42, 0.62, 0);
  gloom.shine(0, 0, 0, 0, 0, 1, 0);
  fright.air(0.6, 0.15);
  fright.cloak.off();
  body.place(aisle, 0, sz, Math.PI);
  body.stand(CARRY);
  lookTo({ black: 0, edges: 0.35 }, 0.25);
  let sway = 0,
    swing = 0;
  shot.fov = 66;
  const hang = (dt: number) => {
    const back = body.yaw + Math.PI;
    // The eyes hang behind the back and see where they come from.
    const x = teacher.x - Math.sin(back) * 0.34,
      z = teacher.z - Math.cos(back) * 0.34;
    if (body.footfall) {
      sway = 1;
      shake(0.012, 0.2);
    }
    sway *= Math.exp(-5 * dt);
    shot.x = x;
    shot.z = z;
    shot.y = 1.5 - 0.055 * sway;
    shot.yaw = -back;
    shot.pitch = -0.24 - 0.05 * sway;
    swing += dt * 5.2;
    shot.roll = 0.13 * Math.sin(swing);
    for (const m of stage.mates) {
      m.turnTo.set(x, 1.4, z);
      // They turn round on their chairs, as far as a chair allows.
      const to = Math.atan2(-(x - m.seat.x), -(z - m.seat.z));
      const g = m.rig.group;
      const want = Math.max(-0.95, Math.min(0.95, to * 0.6));
      g.rotation.y += (want - g.rotation.y) * ease(3 + 3 * m.habit, dt);
    }
  };
  hang(0);
  const stop = door.z - 0.95;
  yield* fright.walk(
    teacher,
    [
      [aisle, Math.min(stop - 0.6, seat.z + 2.2)],
      [door.x, stop],
    ],
    1.75,
    hang,
    1.2,
  );
  // ---- the door
  yield* over(0.25, (_k, dt) => hang(dt));
  const turn = body.yaw;
  // Nobody can look into the shoulder that carries.
  body.root.visible = false;
  yield* over(0.4, (k, dt) => {
    // Half a turn: now the door is in front of the eyes.
    body.face(dt, turn + Math.PI * k, 12);
    hang(dt);
    shot.yaw = -(turn + Math.PI + Math.PI * k);
    shot.pitch = -0.24 + 0.24 * k;
  });
  fright.play('bang', { vital: true }, door.x, 1.2, door.z);
  shake(0.06, 0.5);
  body.place(door.x, 0, door.z - 1.2, Math.PI);
  yield* over(0.2, (k) => {
    door.open = k;
    shot.yaw = Math.PI;
    shot.x = door.x;
    shot.z = door.z - 0.75 + 0.3 * k;
  });
  door.open = 1;
  // ---- one swing, and away
  // Under the cloak the arms stay still: no hand comes through the cloth.
  const woman = teacher.who.body === 'female';
  if (woman) body.stand(STILL);
  else body.play(THROW);
  const at = { x: shot.x, y: shot.y, z: shot.z };
  yield* over(0.28, (k) => {
    shot.z = at.z - 0.22 * k;
    shot.y = at.y - 0.18 * k;
  });
  // She stands in the door against the light: wide cloth, no outline.
  fright.cloak.on(teacher, true);
  body.root.visible = true;
  fright.play('fly', { vital: true });
  slowMotion(0.55, 0.6);
  const off = shot.z,
    top = shot.y,
    end = door.z + 1.85;
  let t = 0;
  while (t < 0.55) {
    t += yield;
    const k = Math.min(1, t / 0.55);
    shot.z = off + (end - off) * k;
    shot.y = top + 1.1 * k - (top + 1.1 - 0.24) * k * k;
    // Round in the air: the door comes back into sight.
    shot.yaw = Math.PI - Math.PI * k ** 1.4;
    shot.roll = 0.95 * Math.sin((k * Math.PI) / 2);
    shot.pitch = -0.35 * Math.sin(k * Math.PI);
    shot.fov = 66 + 12 * Math.sin(k * Math.PI);
  }
  slowMotion(1, 0);
  fright.play('land', { vital: true });
  shake(0.12, 0.5);
  lookTo({ black: 0.35, edges: 0.6 }, 0.04);
  body.stand(woman ? STILL : STERN);
  const aim = { z: shot.z };
  yield* over(0.7, (k, dt) => {
    // A little slide on the tiles, and the head comes up.
    shot.z = aim.z + 0.22 * k;
    shot.y = 0.24 + 0.1 * k;
    shot.roll = 0.95 - 0.7 * k;
    const f = fright.toward(door.x, 1.15, door.z - 0.6);
    shot.yaw += wrap(f.yaw - shot.yaw) * ease(8, dt);
    shot.pitch += (f.pitch - shot.pitch) * ease(8, dt);
    shot.fov = 66 - 6 * k;
    fright.hold(teacher, dt, shot.x, shot.y, shot.z);
  });
  lookTo({ black: 0, edges: 0.3 }, 0.3);
  // ---- hands clean, a word, the door
  if (!woman) body.play(DUST);
  for (const d of [0.25, 0.5, 0.75]) fright.play('cloth', { delay: d });
  yield* over(1.1, (_k, dt) =>
    fright.hold(teacher, dt, shot.x, shot.y, shot.z),
  );
  v.say('Paper is for writing.', 2);
  yield* over(1.5, (_k, dt) =>
    fright.hold(teacher, dt, shot.x, shot.y, shot.z),
  );
  yield* over(0.24, (k) => {
    door.open = 1 - k;
  });
  yield* shut(v);
}

/** The door falls shut. Nothing … and then thirty people. */
function* shut(v: Thrower): Scene {
  const { fright, teacher } = v;
  const { door, shot } = fright;
  door.open = 0;
  teacher.body.root.visible = false;
  fright.play('slam', { vital: true }, door.x, 1.2, door.z);
  shake(0.03, 0.5);
  fright.air(0, 0);
  yield* over(1.7, (_k, dt) => {
    shot.roll += (0.06 - shot.roll) * ease(2, dt);
  });
  fright.play('fx-laugh-giggle', { vital: true }, door.x, 1.2, door.z + 0.1);
  yield* wait(0.9);
  fright.play('fx-laugh-behind', { vital: true }, door.x, 1.3, door.z + 0.1);
  v.notice();
  const y = shot.y;
  yield* over(4.4, (k, dt) => {
    // Slowly up on the elbows; the head sinks again.
    shot.y = y + 0.14 * Math.sin(k * Math.PI);
    shot.roll += (0.1 * Math.sin(k * 6) - shot.roll) * ease(3, dt);
  });
}

/** The same in the light and in a few seconds: a look, a finger, the door. */
export function* shown(v: Thrower): Scene {
  const { fright, teacher, seat } = v;
  const { shot, door, stage } = fright;
  const { body } = teacher;
  fright.play('tock', { vital: true }, teacher.x, 1.65, teacher.z);
  fright.take({ ...v.eyes(), roll: 0, fov: 56 });
  body.motion = undefined;
  body.stand(STERN);
  stage.stare(teacher.x, 1.5, teacher.z, 1.2);
  const to = Math.atan2(-(seat.x - teacher.x), -(seat.z - teacher.z));
  yield* over(1, (k, dt) => {
    follow(v, dt, 6);
    shot.fov = 56 - 14 * k;
    body.face(dt, to, 4);
    fright.hold(teacher, dt, seat.x, 1.2, seat.z);
  });
  body.play(POINT);
  stage.stare(seat.x, 1.2, seat.z, 6);
  v.say('You. Out, please.', 1.8);
  fright.play('fx-laugh-class', { gain: 0.8 });
  yield* over(1.3, (_k, dt) => {
    follow(v, dt, 6);
    fright.hold(teacher, dt, seat.x, 1.2, seat.z);
  });
  v.body(false);
  door.open = 1;
  body.place(door.x, 0, door.z - 0.6, Math.PI);
  Object.assign(shot, {
    x: door.x,
    y: 1.5,
    z: door.z + 1.8,
    roll: 0,
    fov: 58,
  });
  const f = fright.toward(door.x, 1.35, door.z - 0.6);
  shot.yaw = f.yaw;
  shot.pitch = f.pitch;
  body.play(DUST);
  yield* over(0.9, (_k, dt) =>
    fright.hold(teacher, dt, shot.x, shot.y, shot.z),
  );
  yield* over(0.3, (k) => {
    door.open = 1 - k;
  });
  door.open = 0;
  body.root.visible = false;
  fright.play('slam', { gain: 0.5 }, door.x, 1.2, door.z);
  fright.play('fx-laugh-behind', { gain: 0.8 }, door.x, 1.3, door.z + 0.1);
  v.notice();
  yield* wait(2.4);
}
