import { Quaternion, Vector3 } from 'three';
import { RallyGame, signOf } from '../rally-game';
import type { Launch, Meet, RallySport, Side } from '../rally-game';
import type { Choice, Table } from '../racket-tactics';
import { BADMINTON } from '../rally';
import type { MiniGameDef } from '../types';
import { BADMINTON_NET, badmintonCourt } from '../sports/courts';
import { BALLS, heightAtPlane, solveLaunch } from '../sports/flight';
import { netLook } from '../sports/look';
import { BACKHAND, DRIVE, RACKET_READY } from '../sports/motion';
import {
  BACK_CLEAR,
  BLOCK,
  BLOCK_FOREHAND,
  CLEAR,
  DEFEND,
  DIG,
  DROP,
  HALF_SMASH,
  JUMP_SMASH,
  LIFT,
  LIFT_BACKHAND,
  NET_BACKHAND,
  NET_KILL,
  NET_SHOT,
  RACKET_LOW,
  RACKET_WALK,
  ROUND_HEAD,
  SCOOP,
  SERVE_LONG,
  SERVE_SHORT,
  SIDE_ON,
  SMASH,
} from '../sports/motion-badminton';
import { FREE_HANDS } from '../sports/motion-cricket';
import type { Move } from '../sports/racket-motion';
import { SHAKE_OVER } from '../sports/racket-reactions';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';

// Badminton on the badminton court, one against one. Rally scoring (win by
// two, capped at 30). The shuttle leaves the racket fast, brakes hard in the
// air and drops steeply; what can be done with it depends on where it comes.

const NET = BADMINTON_NET;
/** The top of the net hangs a little lower in the middle. */
const sag = (b: number) => NET.top + 0.03 * (b / NET.half) ** 2;
const DEPTH = 0.76;
const HALF_WIDTH = 2.45;
/** Shots across the court end this far from the middle at most (m). */
const PLAY = HALF_WIDTH * 0.86;

const at = new Vector3(),
  local = new Vector3();

function buildNet(stage: Stage) {
  const { court } = stage;
  // The still net of the campus makes room for the moving one.
  stage.cut(
    'cafe',
    ['goal_net', 'white', 'net'],
    [stage.box(0, 0, court.y + 1.15, [0.09, 0.52, NET.half + 0.03])],
    'badminton',
  );
  const p = new Vector3();
  const net = stage.net(
    {
      cols: 40,
      rows: 6,
      at: (c, r, o) => {
        const b = (c / 40) * 2 * NET.half - NET.half;
        stage.p(0, b, sag(b) - (r / 6) * DEPTH, p);
        o[0] = p.x;
        o[1] = p.y;
        o[2] = p.z;
        o[3] = b + 10;
        o[4] = (r / 6) * DEPTH;
      },
      held: (c, r) => (c === 0 || c === 40 ? 1 : r === 0 ? 0.93 : 0),
      pull: 34,
      calm: 2.6,
      tight: 0.7,
    },
    stage.shop.material('badminton-net', () =>
      netLook('badminton', 0.019, 0.0013, 0x2c2622, {
        tape: 0.036,
        tapeColor: 'vec3(0.03, 0.4, 0.1)', // green, as on the campus courts
      }),
    ),
  );
  return { ball: stage.shop.shuttle(), net };
}

// -------------------------------------------------------------------- the strokes

const shot = (
  stroke: string,
  name: string,
  need: number,
  attack: number,
  to: number,
  time: number,
  brings: string,
): Choice => ({ stroke, name, need, attack, to, time, brings });

const LIFTED = shot('lift', 'Lift', 0.14, 0.2, 5.3, 1.28, 'high');
/** Below the tape a smash can only go into the net. */
const TOO_LOW = shot('smash', 'Smash', 2, 0, 3.6, 0.6, 'body');

const TABLE: Table = {
  // Above the head: everything is possible.
  high: {
    left: shot('clear', 'Clear', 0.14, 0.26, 5.4, 1.35, 'high'),
    right: shot('smash', 'Smash', 0.4, 0.82, 3.6, 0.6, 'body'),
    soft: shot('drop', 'Drop', 0.24, 0.42, 1.5, 0.95, 'low'),
  },
  // Beside the body, about as high as the tape.
  mid: {
    left: shot('drive', 'Drive', 0.18, 0.36, 3.8, 0.8, 'mid'),
    right: shot('flat', 'Flat smash', 0.68, 0.68, 3.8, 0.62, 'body'),
    soft: shot('block', 'Drop', 0.26, 0.4, 1.4, 0.85, 'low'),
  },
  // A smash at the body.
  body: {
    left: LIFTED,
    right: TOO_LOW,
    soft: shot('block', 'Block', 0.3, 0.46, 1.3, 0.8, 'low'),
  },
  // Low at the net.
  low: {
    left: LIFTED,
    right: TOO_LOW,
    soft: shot('net', 'Net shot', 0.36, 0.3, 1.05, 0.8, 'low'),
  },
  // Above the tape and close to it: a present.
  net: {
    left: shot('push', 'Push', 0.18, 0.5, 4.7, 0.85, 'mid'),
    right: shot('kill', 'Net kill', 0.28, 0.93, 3, 0.5, 'body'),
    soft: shot('net', 'Net shot', 0.2, 0.3, 1.1, 0.8, 'low'),
  },
};

const across = (g: RallyGame, side: Side, b: number) =>
  (b - g.stage.b(g.players[side].at.x, g.players[side].at.z)) * -signOf(side);

/** What the racket gets ready for. */
function family(coming: string, right: number): Move {
  switch (coming) {
    case 'high':
      return right < -1.3 ? BACK_CLEAR : right < -0.45 ? ROUND_HEAD : CLEAR;
    case 'mid':
      return right < -0.2 ? BACKHAND : DRIVE;
    case 'body':
      return right > 0.55 ? BLOCK_FOREHAND : BLOCK;
    case 'net':
      return NET_KILL;
    default:
      return right < -0.15 ? NET_BACKHAND : NET_SHOT;
  }
}

const smashes: readonly Move[] = [JUMP_SMASH, SMASH, HALF_SMASH];
/** The smash each of them played last. */
const lately = [0, 0];

const target: [number, number, number] = [0, 0, 0];
const NONE = [0, 0, 0] as const;

/** Launch to a court place in `time`, slower and higher until it clears the net. */
function over(
  g: RallyGame,
  a: number,
  b: number,
  h: number,
  time: number,
  out: Launch,
) {
  const { stage, flight } = g;
  const { court } = stage;
  stage.p(a, b, h, at).toArray(target);
  let t = time;
  for (let i = 0; i < 9; i += 1) {
    solveLaunch(flight, target, t, out.v);
    const y = heightAtPlane(
      flight,
      out.v,
      NONE,
      court.center[0],
      court.center[1],
      court.u[0],
      court.u[1],
    );
    if (y === undefined || y - court.y > NET.top + 0.07) break;
    t *= 1.08;
  }
  out.spin[0] = out.spin[1] = out.spin[2] = 0;
  return t;
}

export const sport: RallySport = {
  name: 'badminton',
  title: 'Badminton',
  lead: 'One against one on the badminton court. Three strokes, and the right moment.',
  rules: BADMINTON,
  points: [7, 11, 21],
  foes: [
    {
      name: 'Zayan',
      note: 'Smashes whenever he can. Keep it low.',
      id: 'badminton-zayan-7',
      // The shirt has the colour of the bib: a thin bib never covers all of it.
      shirt: '#c8452e',
      bib: { color: '#c8452e', number: 9 },
      pants: { color: '#1d2027', stripe: '#c8452e' },
      likes: { right: 0.14 },
      skill: -0.01,
    },
    {
      name: 'Mustafa',
      note: 'Gets everything back. Move him about.',
      id: 'badminton-mustafa',
      shirt: '#1f7a4d',
      bib: { color: '#1f7a4d', number: 4 },
      pants: { color: '#22352c', stripe: '#e9e4d4' },
      likes: { left: 0.16, right: -0.06 },
      skill: 0.03,
    },
    {
      name: 'Saif',
      note: 'Soft hands at the net. Lift it over him.',
      id: 'badminton-saif-3',
      shirt: '#e6dcc0',
      bib: { color: '#e0a11b', number: 12, ink: '#20242c' },
      pants: { color: '#2b2f3a', stripe: '#e0a11b' },
      likes: { soft: 0.16 },
      skill: 0,
    },
  ],
  you: {
    bib: { color: '#1f5fa8', number: 7 },
    pants: { color: '#1b2233', stripe: '#7fb2e8' },
  },
  window: 0.24,
  ahead: 0.12,
  ball: BALLS.shuttle,
  court: (ctx) => badmintonCourt(ctx.venue),
  build: buildNet,
  racket: (stage, side) =>
    side === 0
      ? stage.shop.racket(0x1f4f8a, 0xe9e6df)
      : stage.shop.racket(0xa8222a, 0x24262a),
  left: {
    at: new Vector3(0, -0.08, 0.03),
    turn: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -1.85),
  },
  stances: {
    ready: RACKET_READY,
    low: RACKET_LOW,
    walk: RACKET_WALK,
    free: FREE_HANDS,
  },
  waits: (meet) =>
    meet.coming === 'high' && meet.motion !== BACK_CLEAR
      ? SIDE_ON
      : meet.coming === 'body'
        ? DEFEND
        : RACKET_READY,
  table: TABLE,
  serves: {
    left: {
      name: 'Long serve',
      choice: shot('serve-long', 'Long serve', 0, 0.12, 5.2, 1.65, 'high'),
      motion: SERVE_LONG,
    },
    right: {
      name: 'Flat serve',
      choice: shot('serve-flat', 'Flat serve', 0, 0.3, 4.3, 0.95, 'mid'),
      motion: SERVE_SHORT,
    },
    soft: {
      name: 'Short serve',
      choice: shot('serve-short', 'Short serve', 0, 0.24, 2, 0.9, 'low'),
      motion: SERVE_SHORT,
    },
  },
  toss: {},
  move(g, side, choice, meet) {
    const who = g.players[side];
    const { motion } = meet;
    switch (choice.stroke) {
      case 'smash':
        if (meet.coming !== 'high') return motion;
        if (motion === BACK_CLEAR) return motion;
        // Never the same one twice in a row.
        lately[side] =
          (lately[side]! + 1 + Math.floor(g.random() * 2)) % smashes.length;
        return smashes[lately[side]!]!;
      case 'drop':
        return motion === BACK_CLEAR ? motion : DROP;
      case 'lift':
        if (meet.coming === 'low')
          return motion === NET_BACKHAND ? LIFT_BACKHAND : LIFT;
        return motion === BLOCK ? DIG : motion;
      case 'net':
        // With the racket already up for the kill there is no way back.
        return meet.coming === 'net' && !who.waiting ? NET_SHOT : motion;
      default:
        return motion;
    }
  },
  serveAt: [2.3, 0.75],
  home: 4.1,
  run: 5.6,
  pace: 4.5,
  reach: 1.2,
  mark: [4.2, PLAY, 0, 0.3],
  wide: PLAY,
  shot(g, to, { choice, b: aim, quality, loose, serve }, out): Meet {
    const s = signOf(to),
      r = g.random;
    const b = aim * PLAY;
    let { brings: coming, to: deep, time } = choice;
    if (loose) {
      // Only just met: a high one stays short, a soft one stays up.
      if (coming === 'high') deep = 3.7;
      else if (coming === 'low') {
        coming = 'net';
        deep = 1.25;
      } else {
        coming = 'mid';
        time *= 1.2;
      }
    } else if (!serve) time *= 1.08 - quality * 0.12;
    const a = s * (deep + (r() - 0.5) * 0.4);
    const right = across(g, to, b);
    const motion = family(coming, right);
    const h = g.players[to].meetPoint(motion, local).y;
    return {
      coming,
      motion,
      a,
      b,
      h,
      time: over(g, a, b, h, time, out),
      left: right < 0,
    };
  },
  fault(g, from, aim, kind, out) {
    const s = -signOf(from);
    if (kind === 'net' || kind === 'cord') {
      const h =
        kind === 'cord'
          ? sag(aim * 1.4) + 0.012
          : NET.top - 0.14 - g.random() * 0.25;
      g.stage.p(0, aim * 1.4, h, at).toArray(target);
      solveLaunch(g.flight, target, kind === 'cord' ? 0.55 : 0.42, out.v);
    } else if (Math.abs(aim) > 0.72) {
      // Wide of the side line.
      over(g, s * 5, Math.sign(aim) * 3.7, 0, 1.45, out);
    } else over(g, s * 7.6, aim * 2, 0, 1.75, out);
  },
  touch(g, f) {
    const { stage, net } = g;
    const { court } = stage;
    f.floor = court.y;
    const now = stage.a(f.x, f.z),
      was = stage.a(f.px, f.pz);
    if (now * was <= 0 && now !== was) {
      const b = stage.b(f.x, f.z),
        top = sag(b);
      const h = f.y - court.y;
      const inside = Math.abs(b) < NET.half;
      const back = was < 0 ? -1 : 1;
      if (g.trips && inside && h < top + 0.12 && h > top - 0.12) {
        // It hangs on the tape for a moment and falls over.
        g.trips = false;
        net.shake(f.x, f.y, f.z, 0.45, f.vx * 0.9, 0, f.vz * 0.9);
        stage.p(-back * 0.03, b, top + 0.03, at);
        f.place(at.x, at.y, at.z);
        f.launch(-court.u[0] * back * 0.55, 0.7, -court.u[1] * back * 0.55);
        stage.sound('goal-net', f, { strength: 0.3 });
      } else if (inside && h < top && h > top - DEPTH) {
        const v = f.speed;
        net.shake(f.x, f.y, f.z, 0.55, f.vx * 1.5, f.vy * 0.4, f.vz * 1.5);
        // Caught by the mesh: it stops and drops on the side it came from.
        stage.p(back * 0.03, b, h, at);
        f.place(at.x, at.y, at.z);
        f.launch(court.u[0] * back * 0.35, -0.3, court.u[1] * back * 0.35);
        stage.sound('goal-net', f, { strength: Math.min(0.5, v / 30) });
      } else if (h < top + 0.03 && h > 0 && inside)
        // It only brushes the tape.
        net.shake(f.x, f.y, f.z, 0.3, f.vx * 0.3, 0, f.vz * 0.3);
    }
    if (f.hitFence(court.edge, 6, 0.1) > 0) f.vy = Math.min(f.vy, 0);
  },
  bounced(g, f) {
    if (g.landed) return;
    g.landed = true;
    g.stage.sound('shuttle-land', f, { strength: 0.6 });
  },
  struck(g, _side, s) {
    const hard = s ? s.choice.attack * s.quality : 0.3;
    const soft = s?.choice.brings === 'low';
    g.stage.sound('racket-hit', g.flight, {
      strength: soft ? 0.25 : 0.5 + hard * 0.5,
    });
    if (hard > 0.5)
      g.stage.dust.crumbs(
        g.flight.x,
        g.flight.y,
        g.flight.z,
        0.25,
        0xf2efe6,
        g.random,
      );
  },
  views: {
    menu(g, eye, look) {
      g.stage.p(-5.4, 0.9, 1.5, eye);
      g.stage.p(0, -0.35, 1.05, look);
      return 40;
    },
    walk(g, t, eye, look) {
      // Along the net while they come, closer for the handshake.
      const near = Math.min(1, t / 3);
      g.stage.p(-1.5 + near * 0.7, 4.7 - near * 1.7, 1.75, eye);
      g.stage.p(0, 0, 1.25 + near * 0.1, look);
      return 46;
    },
    play(g, eye, look) {
      const { stage } = g;
      const { x, z } = g.viewer.root.position;
      const a = stage.a(x, z),
        b = stage.b(x, z);
      // A long lens from further back keeps the other one large; it looks up
      // with a high shuttle.
      const high = g.flight.y - stage.court.y;
      stage.p(Math.min(-11, a - 6.4), b * 0.45 + 0.75, 2.35, eye);
      stage.p(1.6, b * 0.22, 0.82 + clamp((high - 2.2) * 0.34, 0, 1.3), look);
      return 31;
    },
    encore(g, side, eye, look) {
      const { stage } = g;
      const { x, z } = g.players[side].root.position;
      const s = signOf(side),
        a = stage.a(x, z),
        b = stage.b(x, z);
      // From the front and the racket side, low: the jump shows against the sky.
      stage.p(a - s * 3.8, b - s * 2.3, 1.15, eye);
      stage.p(a - s * 0.3, b, 1.3, look);
      return 46;
    },
  },
  poses: [
    [-0.9, 0.82],
    [0.66, 0.02],
  ],
  meeting: { a: 0.55, b: 0, from: 4.6, shake: SHAKE_OVER },
  canFetch: (a, b) => a > 0.35 && a < 7.4 && Math.abs(b) < 3.4,
  take: { move: SCOOP, near: 0.6, by: 'racket', hands: 1.03 },
  nosed: true,
  readable: [4.2, 2.6],
  shout: {
    smash: 'Smash!',
    flat: 'Smash!',
    kill: 'Net kill!',
    drop: 'Lovely drop!',
    net: 'What a touch!',
    block: 'What a block!',
  },
};

export const badminton: MiniGameDef = {
  id: 'badminton',
  title: 'Badminton',
  modes: [
    { id: 'game', label: 'Game to 21' },
    { id: 'quick', label: 'Quick game to 7' },
  ],
  start: (ctx, mode) => new RallyGame(ctx, sport, mode === 'quick' ? 7 : 21),
};
