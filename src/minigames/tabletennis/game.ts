import { Quaternion, Vector3 } from 'three';
import { RallyGame, signOf } from '../rally-game';
import type { Launch, Meet, RallySport, Side } from '../rally-game';
import type { Choice, Table } from '../racket-tactics';
import { TABLE_TENNIS } from '../rally';
import type { MiniGameDef } from '../types';
import { TABLE, tableCourt } from '../sports/courts';
import {
  BALLS,
  Flight,
  heightAtPlane,
  meetPlane,
  solveLaunch,
} from '../sports/flight';
import type { Meeting } from '../sports/flight';
import { netLook } from '../sports/look';
import { PADDLE_READY } from '../sports/motion';
import { RACKET_WALK } from '../sports/motion-badminton';
import { FREE_HANDS, SHAKE_HANDS } from '../sports/motion-cricket';
import {
  BACK_BLOCK,
  BACK_CHOP,
  BACK_FLICK,
  BACK_LOOP,
  BACK_PUSH,
  FORE_BLOCK,
  FORE_CHOP,
  FORE_DRIVE,
  FORE_LOB,
  FORE_LOOP,
  FORE_PUSH,
  FORE_WIDE,
  HIGH_DRIVE,
  HIGH_TOUCH,
  PADDLE_FAR,
  PADDLE_LOW,
  SERVE_BACK,
  SERVE_PENDULUM,
  TABLE_SMASH,
  WIPE_TABLE,
} from '../sports/motion-tabletennis';
import type { Move } from '../sports/racket-motion';
import { TAKE_UP } from '../sports/racket-reactions';
import { clamp } from '../sports/stage';

// Table tennis in the C block basement, one against one. The ball really
// bounces and really spins: topspin dips and kicks forward, backspin floats
// and stays short, a side spin serve bends. What can be done with a ball
// depends on how it comes.

const { top: TOP } = TABLE;
const L = TABLE.length / 2,
  W = TABLE.width / 2;
const NET_TOP = TOP + 0.1525;
/** Shots end this far from the middle of the table at most (m). */
const PLAY = 0.56;

const at = new Vector3();
const target: [number, number, number] = [0, 0, 0];
const plan = new Flight(BALLS.tabletennis);
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const v: [number, number, number] = [0, 0, 0];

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

const TOO_LOW = shot('smash', 'Smash', 2, 0, 2.3, 0.3, 'fast');

const STROKES: Table = {
  // Topspin, about as high as the net.
  top: {
    left: shot('drive', 'Topspin', 0.18, 0.44, 2, 0.4, 'top'),
    right: shot('kill', 'Hard loop', 0.72, 0.68, 2.3, 0.33, 'fast'),
    soft: shot('block', 'Block', 0.14, 0.3, 1.7, 0.48, 'back'),
  },
  // Backspin: it dies on the table and pulls the next one down.
  back: {
    left: shot('loop', 'Loop', 0.36, 0.5, 2, 0.45, 'top'),
    right: TOO_LOW,
    soft: shot('push', 'Push', 0.12, 0.24, 1.7, 0.52, 'back'),
  },
  // High above the net: a present.
  high: {
    left: shot('drive', 'Topspin', 0.14, 0.56, 2.1, 0.37, 'top'),
    right: shot('smash', 'Smash', 0.3, 0.95, 2.4, 0.27, 'fast'),
    soft: shot('stop', 'Short stop', 0.26, 0.48, 1.6, 0.5, 'back'),
  },
  // A smash or a hard loop.
  fast: {
    left: shot('counter', 'Counter', 0.62, 0.52, 2.1, 0.38, 'top'),
    right: TOO_LOW,
    soft: shot('block', 'Block', 0.2, 0.3, 1.9, 0.44, 'top'),
  },
};
const LOB = shot('lob', 'Lob', 0.08, 0.14, 2.1, 1.05, 'high');

/** Forward spin of each stroke (rad/s); below zero it is backspin. */
const SPIN: Readonly<Record<string, number>> = {
  drive: 130,
  loop: 190,
  kill: 170,
  counter: 120,
  smash: 60,
  block: 40,
  push: -120,
  chop: -190,
  stop: -90,
  lob: 70,
  'serve-top': 90,
  'serve-side': 30,
  'serve-back': -110,
};
/** And round the upright axis: only this one bends to the side. */
const SIDE_SPIN = 190;

/** Forward spin (rad/s) of a ball flying towards `s`. */
function topspin(g: RallyGame, s: number, amount: number, out: Launch['spin']) {
  const { u } = g.stage.court;
  out[0] = u[1] * s * amount;
  out[1] = 0;
  out[2] = -u[0] * s * amount;
}

/** Follows a flight over its bounce to a line `a` metres from the net. */
function follow(g: RallyGame, from: Flight, a: number) {
  const { stage } = g;
  const { court } = stage;
  plan.copy(from);
  plan.floor = court.y + TOP;
  stage.p(a, 0, 0, at);
  return meetPlane(plan, at.x, at.z, court.u[0], court.u[1], meeting, 2.5);
}

const netHeight = (g: RallyGame, launch: Launch) => {
  const { court } = g.stage;
  const y = heightAtPlane(
    g.flight,
    launch.v,
    launch.spin,
    court.center[0],
    court.center[1],
    court.u[0],
    court.u[1],
    1.5,
  );
  return y === undefined ? 0 : y - court.y;
};

/**
 * A serve bounces on the own half first, then over the net; tried out until
 * the second bounce comes down `deep` metres behind it.
 */
function serve(g: RallyGame, s: number, b: number, deep: number, out: Launch) {
  const { stage, flight } = g;
  let best = Infinity;
  for (let i = 0; i < 6; i += 1)
    for (let j = 0; j < 10; j += 1) {
      stage
        .p(
          -s * (0.4 + i * 0.15),
          b * 0.2 + stage.b(flight.x, flight.z) * 0.6,
          TOP + 0.02,
          at,
        )
        .toArray(target);
      solveLaunch(flight, target, 0.1 + j * 0.03, v, out.spin);
      plan.copy(flight).launch(...v, ...out.spin);
      plan.floor = stage.court.y + TOP;
      let clear = 0,
        second = 0,
        bounces = 0;
      let falling = true;
      for (let n = 0; n < 260 && bounces < 2; n += 1) {
        const was = stage.a(plan.x, plan.z);
        plan.step();
        const now = stage.a(plan.x, plan.z);
        if (was * now <= 0 && was !== now)
          clear = plan.y - stage.court.y - NET_TOP;
        if (falling && plan.vy > 0) {
          bounces += 1;
          second = now * s;
          falling = false;
        }
        if (plan.vy < 0) falling = true;
      }
      const cost =
        Math.abs(second - deep) +
        (clear < 0.04 ? 3 + (0.04 - clear) * 20 : clear * 0.9);
      if (bounces === 2 && cost < best) {
        best = cost;
        out.v[0] = v[0];
        out.v[1] = v[1];
        out.v[2] = v[2];
      }
    }
}

const across = (g: RallyGame, side: Side, b: number) =>
  (b - g.stage.b(g.players[side].at.x, g.players[side].at.z)) * -signOf(side);

/** Where a ball of each kind is taken (metres from the net). */
const TAKE: Readonly<Record<string, number>> = {
  top: 1.86,
  back: 1.62,
  high: 1.95,
  fast: 2.3,
};
/** Room behind the player who steps back. */
const FAR = 2.75;

/** What the paddle gets ready for. */
function family(coming: string, right: number): Move {
  if (coming === 'high') return HIGH_DRIVE;
  if (right < 0.12) return coming === 'back' ? BACK_PUSH : BACK_LOOP;
  return right > 0.75 ? FORE_WIDE : FORE_LOOP;
}

function meetAt(
  g: RallyGame,
  to: Side,
  from: Flight,
  coming: string,
  a: number,
  before: number,
): Meet {
  const { stage } = g;
  const s = signOf(to);
  let m = follow(g, from, s * a);
  let line = a;
  // A lob is let down to the height of the shoulder.
  for (let i = 0; i < 5 && m && m.y - stage.court.y > 1.55; i += 1)
    m = follow(g, from, s * (line += 0.17));
  const b = m ? stage.b(m.x, m.z) : stage.b(from.x, from.z);
  const right = across(g, to, b);
  return {
    coming,
    motion: family(coming, right),
    a: s * line,
    b,
    h: m ? m.y - stage.court.y : 0.95,
    time: before + (m?.time ?? 0.7),
    left: right < 0.12,
  };
}

const pants = (color: string, stripe: string) => ({ color, stripe });

export const sport: RallySport = {
  name: 'tabletennis',
  title: 'Table tennis',
  lead: 'One against one in the C block basement. Watch the spin and choose your stroke.',
  rules: TABLE_TENNIS,
  points: [5, 11],
  foes: [
    {
      name: 'Haris',
      note: 'Loops everything. Push it short.',
      id: 'tabletennis-nofal-5',
      shirt: '#a5304a',
      bib: { color: '#a5304a', number: 3 },
      pants: pants('#1f222b', '#e58aa0'),
      likes: { left: 0.14, right: 0.05 },
      skill: 0,
    },
    {
      name: 'Sufyan',
      note: 'Plays in his kurta and never misses a push.',
      id: 'tabletennis-nofal-1',
      shirt: '#cfd8cc',
      likes: { soft: 0.18, right: -0.05 },
      skill: 0.03,
    },
    {
      name: 'Yahya',
      note: 'Smashes anything high. Keep it low.',
      id: 'tabletennis-yahya',
      shirt: '#2f7d84',
      bib: { color: '#2f7d84', number: 10 },
      pants: pants('#23262e', '#8fd3d8'),
      likes: { right: 0.16 },
      skill: -0.01,
    },
  ],
  you: {
    bib: { color: '#1f5fa8', number: 7 },
    pants: pants('#1b2233', '#7fb2e8'),
  },
  window: 0.24,
  ahead: 0.11,
  ball: BALLS.tabletennis,
  court: (ctx) => tableCourt(ctx.venue),
  build(stage) {
    const { shop } = stage;
    const table = shop.table(TOP);
    stage.p(0, 0, 0, table.position);
    table.rotation.y = Math.atan2(-stage.court.u[1], stage.court.u[0]);
    stage.root.add(table);
    const p = new Vector3();
    const half = 0.915;
    const net = stage.net(
      {
        cols: 28,
        rows: 3,
        at: (c, r, o) => {
          const b = (c / 28) * 2 * half - half,
            y = (r / 3) * 0.148;
          stage.p(0, b, NET_TOP - y, p);
          o[0] = p.x;
          o[1] = p.y;
          o[2] = p.z;
          o[3] = b + 10;
          o[4] = y;
        },
        held: (c, r) =>
          c === 0 || c === 28 ? 1 : r === 0 ? 0.985 : r === 3 ? 0.9 : 0.3,
        pull: 260,
        calm: 5,
        tight: 0.8,
      },
      shop.material('table-net', () =>
        netLook('table', 0.0125, 0.0011, 0x16243c, { tape: 0.014 }),
      ),
    );
    return { ball: shop.ball('tabletennis'), net };
  },
  racket: (stage) => stage.shop.paddle(),
  left: {
    at: new Vector3(0, -0.08, 0.03),
    turn: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -1.85),
  },
  stances: {
    ready: PADDLE_READY,
    low: PADDLE_LOW,
    walk: RACKET_WALK,
    free: FREE_HANDS,
  },
  waits: (meet) => (Math.abs(meet.a) > 2.2 ? PADDLE_FAR : PADDLE_READY),
  table: STROKES,
  lob: LOB,
  serves: {
    left: {
      name: 'Topspin serve',
      choice: shot('serve-top', 'Topspin serve', 0, 0.26, 1.95, 0.5, 'top'),
      motion: SERVE_BACK,
    },
    right: {
      name: 'Side spin serve',
      choice: shot('serve-side', 'Side spin serve', 0, 0.36, 1.9, 0.5, 'top'),
      motion: SERVE_PENDULUM,
    },
    soft: {
      name: 'Backspin serve',
      choice: shot('serve-back', 'Backspin serve', 0, 0.26, 1.6, 0.5, 'back'),
      motion: SERVE_PENDULUM,
    },
  },
  toss: {
    'serve-top': [0.42, 0.26],
    'serve-side': [0.44, 0.28],
    'serve-back': [0.44, 0.28],
  },
  move(g, side, choice, meet) {
    const { motion } = meet;
    // Whoever has not wound up yet is free to begin with any stroke.
    const free = !g.players[side].waiting;
    const back = motion === BACK_LOOP || motion === BACK_PUSH;
    const far = Math.abs(meet.a) > 2.2;
    switch (choice.stroke) {
      case 'smash':
        return meet.coming === 'high'
          ? TABLE_SMASH
          : back
            ? BACK_FLICK
            : FORE_LOOP;
      case 'stop':
        return HIGH_TOUCH;
      case 'lob':
        return back ? BACK_LOOP : FORE_LOB;
      case 'block':
        if (free && far) return back ? BACK_CHOP : FORE_CHOP;
        return back ? BACK_BLOCK : FORE_BLOCK;
      case 'push':
        return back ? BACK_PUSH : FORE_PUSH;
      case 'drive':
        if (motion === HIGH_DRIVE || motion === FORE_WIDE) return motion;
        if (back) return g.random() < 0.4 ? BACK_FLICK : BACK_LOOP;
        return g.random() < 0.5 ? FORE_DRIVE : FORE_LOOP;
      default:
        return back ? BACK_LOOP : motion === FORE_WIDE ? motion : FORE_LOOP;
    }
  },
  serveAt: [1.98, 0.3],
  home: 2.12,
  run: 3.6,
  pace: 2.5,
  reach: 0.6,
  mark: [0.8, PLAY, TOP, 0.1],
  wide: PLAY,
  shot(g, to, { choice, b: aim, quality, loose, serve: first }, out): Meet {
    const s = signOf(to);
    const { stage, flight, random } = g;
    const b = aim * PLAY;
    let { brings: coming } = choice;
    topspin(g, s, SPIN[choice.stroke] ?? 60, out.spin);
    if (first) {
      if (choice.stroke === 'serve-side')
        out.spin[1] = SIDE_SPIN * (aim > 0 ? 1 : -1) * -s;
      serve(g, s, b, coming === 'back' ? 0.62 : 0.95, out);
    } else {
      // Only just met, it goes up instead of forward.
      let t = choice.time * (1.12 - quality * 0.16);
      let deep = coming === 'back' ? 0.62 : coming === 'high' ? 0.95 : 0.85;
      if (loose) {
        if (coming === 'fast') coming = 'top';
        else {
          coming = 'high';
          t = Math.max(t, 0.72);
          deep = 0.7;
          // No backspin in a high ball: it would drop dead behind the table.
          topspin(g, s, 40, out.spin);
        }
      }
      stage.p(s * (deep + random() * 0.3), b, TOP + 0.02, at).toArray(target);
      for (let i = 0; i < 9; i += 1) {
        solveLaunch(flight, target, t, out.v, out.spin);
        if (netHeight(g, out) > NET_TOP + 0.045) break;
        t *= 1.07;
      }
    }
    probe.copy(flight).launch(...out.v, ...out.spin);
    return meetAt(g, to, probe, coming, TAKE[coming]!, 0);
  },
  // A ball with backspin never comes so far: the lob is played at the table.
  retreat: (g, side, meet, now) =>
    meet.coming === 'high' || meet.coming === 'back' || meet.time - now < 0.2
      ? undefined
      : { ...meetAt(g, side, g.flight, meet.coming, FAR, now) },
  fault(g, from, aim, kind, out) {
    const s = -signOf(from);
    const { stage } = g;
    topspin(g, s, 20, out.spin);
    if (kind === 'out') {
      stage.p(s * (L + 0.5), aim * 0.7, TOP, at).toArray(target);
      solveLaunch(g.flight, target, 0.55, out.v, out.spin);
      return;
    }
    const h =
      kind === 'cord' ? NET_TOP + 0.004 : TOP + 0.07 + g.random() * 0.05;
    stage.p(0, aim * 0.4, h, at).toArray(target);
    solveLaunch(g.flight, target, 0.26, out.v, out.spin);
  },
  touch(g, f) {
    const { stage, net } = g;
    const { court } = stage;
    const a = stage.a(f.x, f.z),
      b = stage.b(f.x, f.z);
    const onTable = Math.abs(a) < L + 0.01 && Math.abs(b) < W + 0.01;
    f.floor = onTable && f.y > court.y + TOP - 0.02 ? court.y + TOP : court.y;
    if (f.rolling && !onTable && f.floor > court.y) f.rolling = false;
    if (f.rolling && !onTable && f.y > court.y + 0.1) f.rolling = false;
    const was = stage.a(f.px, f.pz);
    const h = f.y - court.y;
    if (
      was * a <= 0 &&
      was !== a &&
      Math.abs(b) < 0.915 &&
      h < NET_TOP + (g.trips ? 0.06 : 0.012) &&
      h > TOP
    ) {
      const speed = f.speed;
      net.shake(f.x, f.y, f.z, 0.22, f.vx * 1.6, 0, f.vz * 1.6);
      const back = was < 0 ? -1 : 1;
      if (g.trips || h > NET_TOP - 0.012) {
        // Net cord: it trips over.
        g.trips = false;
        stage.p(-back * 0.01, b, NET_TOP + 0.022, at);
        f.place(at.x, at.y, at.z);
        f.launch(-court.u[0] * back * 0.7, 0.75, -court.u[1] * back * 0.7);
      } else {
        stage.p(back * 0.024, b, h, at);
        f.place(at.x, at.y, at.z);
        f.launch(court.u[0] * back * 0.5, 0, court.u[1] * back * 0.5);
        g.landed = true;
      }
      stage.sound('goal-net', f, { strength: Math.min(0.35, speed / 30) });
    }
    f.hitFence(court.edge, 4, 0.5);
  },
  bounced(g, f, speed) {
    const table = f.floor > g.stage.court.y + 0.1;
    if (!table) g.landed = true;
    if (speed > 0.3)
      g.stage.sound('ball-bounce', f, {
        ball: 'tabletennis',
        surface: table ? 'table' : 'tile',
        strength: Math.min(1, speed / 5),
      });
  },
  struck(g, _side, s) {
    g.stage.sound('paddle-hit', g.flight, {
      strength: 0.45 + (s ? s.choice.attack * s.quality : 0.3) * 0.55,
    });
  },
  views: {
    menu(g, eye, look) {
      // Both between the menu and the board with the keys.
      g.stage.p(-5.3, 0.35, 1.45, eye);
      g.stage.p(-1.2, -1.15, 0.95, look);
      return 50;
    },
    walk(g, t, eye, look) {
      const near = clamp(t / 3, 0, 1);
      // In front of the people who watch.
      g.stage.p(-1.9 + near * 0.9, 3.5 - near * 0.2, 1.7, eye);
      g.stage.p(0, 0.9, 1.32, look);
      return 54;
    },
    play(g, eye, look) {
      const { stage } = g;
      const { x, z } = g.viewer.root.position;
      const a = stage.a(x, z),
        b = stage.b(x, z);
      // Over the right shoulder: your own body never stands before the ball.
      stage.p(Math.min(-5.5, a - 2.9), b * 0.35 + 1.3, 2.2, eye);
      stage.p(0.3, b * 0.12 - 0.08, 0.6, look);
      return 34;
    },
    encore(g, side, eye, look) {
      const { stage } = g;
      const { x, z } = g.players[side].root.position;
      const s = signOf(side),
        a = stage.a(x, z),
        b = stage.b(x, z);
      stage.p(s * 0.3, b - s * 2.1, 1.3, eye);
      stage.p(a - s * 0.35, b, 1.1, look);
      return 46;
    },
  },
  poses: [
    [-2.24, -0.44],
    [-1.57, 0.05],
  ],
  meeting: { a: 0.52, b: 1.3, from: 2.7, shake: SHAKE_HANDS },
  round(g, who, to) {
    const { stage } = g;
    const a = stage.a(who.at.x, who.at.z),
      b = stage.b(who.at.x, who.at.z);
    const ta = stage.a(to.x, to.z),
      tb = stage.b(to.x, to.z);
    const near = L + 0.3,
      side = W + 0.32;
    // Beside the table or past its end, and the same for the goal: straight on.
    const inside = Math.abs(b) >= side - 0.12,
      goal = Math.abs(tb) >= side - 0.12;
    if (Math.abs(a) >= near - 0.1 && Math.abs(ta) >= near - 0.1 && a * ta > 0)
      return;
    if (inside && goal) return;
    // Otherwise the corner first.
    const s = Math.abs(a) >= near - 0.1 ? Math.sign(a) : Math.sign(ta);
    const over = goal ? Math.sign(tb) : Math.sign(b || 1);
    stage.p(s * (near + 0.12), over * (side + 0.05), 0, to);
  },
  moods(g, side) {
    const { x, z } = g.players[side].at;
    const a = Math.abs(g.stage.a(x, z));
    return a > 1.85 && a < 2.12 && Math.abs(g.stage.b(x, z)) < 0.6
      ? [WIPE_TABLE, WIPE_TABLE]
      : [];
  },
  canFetch: (a, b) =>
    a < 4.6 &&
    Math.abs(b) < 3.2 &&
    (a > L + 0.2 || (Math.abs(b) > W + 0.3 && a > 0.2)),
  take: { move: TAKE_UP, near: 0.44, by: 'palm', hands: TAKE_UP.contact },
  nosed: false,
  readable: [2.6, 1.8],
  shout: {
    smash: 'Smash!',
    kill: 'What a loop!',
    counter: 'What a counter!',
    stop: 'Cheeky stop!',
    loop: 'Super loop!',
  },
};
const probe = new Flight(BALLS.tabletennis);

export const tabletennis: MiniGameDef = {
  id: 'tabletennis',
  title: 'Table tennis',
  modes: [
    { id: 'game', label: 'Game to 11' },
    { id: 'quick', label: 'Quick game to 5' },
  ],
  start: (ctx, mode) => new RallyGame(ctx, sport, mode === 'quick' ? 5 : 11),
};
