import campusJson from '../../../data/campus.json';
import type { Rapier, World } from '../../systems/physics';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { Robot } from '../sports/robot';
import type { RobotOptions } from '../sports/robot';
import { venueOf } from '../venue';
import type { Venue } from '../venue';
import { Vector3 } from 'three';
import { FutsalMatch, hips } from './match';
import type { Man, MatchPlan } from './match';
import { resume } from './rules';

// For tests: matches without a screen, played by the computer or by a robot
// that sits at the keyboard.

let venue: Venue | undefined;
const futsalVenue = () => {
  if (venue) return venue;
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  return (venue = venueOf(campus, interiorLayouts(campus), {
    area: 'futsal',
  })!);
};

export function openMatch(
  R: Rapier,
  world: World,
  plan: MatchPlan,
  options: RobotOptions = {},
) {
  const robot = new Robot({ reaction: 0, ...options });
  const ctx = robot.context(futsalVenue(), {
    R,
    world,
    seed: options.seed ?? 1,
  });
  return { robot, ctx, match: new FutsalMatch(ctx, plan) };
}

/** Puts somebody somewhere (court metres), standing still. */
export function put(
  robot: Robot,
  g: FutsalMatch,
  m: Man,
  a: number,
  b: number,
) {
  const p = g.stage.p(a, b);
  m.who.place(p.x, p.y, p.z, m.who.yaw);
  m.goal.copy(p);
  if (m.you) robot.body.teleport([p.x, p.y, p.z]);
}

/** You and the ball alone in the middle of a match; the others far away. */
export function alone(robot: Robot, g: FutsalMatch, a: number, b: number) {
  resume(g.match);
  let n = 0;
  for (const m of g.men)
    if (!m.you) {
      put(robot, g, m, -15 + n, 7.6);
      m.cool = 99;
      n += 1;
    }
  put(robot, g, g.you, a, b);
}

/** Yaw and pitch at which the middle of the picture is on a place. */
export function lookAt(
  g: FutsalMatch,
  a: number,
  b: number,
  h: number,
): { yaw: number; pitch: number } {
  const want = g.stage.p(a, b, h);
  const { x, z } = g.you.who.at;
  let yaw = Math.atan2(-(want.x - x), -(want.z - z)),
    pitch = 0;
  // The camera stands behind and beside you: a few rounds are enough.
  const from = want.clone(),
    to = want.clone();
  for (let i = 0; i < 40; i += 1) {
    g.view(yaw, pitch, from, to);
    const dx = to.x - from.x,
      dy = to.y - from.y,
      dz = to.z - from.z;
    const wx = want.x - from.x,
      wy = want.y - from.y,
      wz = want.z - from.z;
    const turn = Math.atan2(-wx, -wz) - Math.atan2(-dx, -dz);
    yaw += Math.atan2(Math.sin(turn), Math.cos(turn));
    pitch += (wy / Math.hypot(wx, wz) - dy / Math.hypot(dx, dz)) * 0.7;
  }
  return { yaw, pitch };
}

const one = new Vector3(),
  two = new Vector3();

/** Between the middles of the two bodies that are nearest to each other. */
export function closest(g: FutsalMatch): number {
  let least = Infinity;
  for (const m of g.men) {
    hips(m.who, one);
    for (const o of g.men)
      if (o.n > m.n) {
        hips(o.who, two);
        least = Math.min(least, Math.hypot(two.x - one.x, two.z - one.z));
      }
  }
  return least;
}
