import { Vector3 } from 'three';
import { RallyGame, signOf } from '../rally-game';
import type { Launch, Meet, RallySport } from '../rally-game';
import { BADMINTON } from '../rally';
import type { MiniGameDef } from '../../../minigames/types';
import {
  BADMINTON_NET,
  badmintonCourt,
} from '../../../minigames/sports/courts';
import {
  BALLS,
  heightAtPlane,
  solveLaunch,
} from '../../../minigames/sports/flight';
import { netLook } from '../../../minigames/sports/look';
import {
  BACKHAND,
  DRIVE,
  OVERHEAD,
  RACKET_READY,
  SERVE,
  UNDERHAND,
} from '../../../minigames/sports/motion';
import type { Stage } from '../../../minigames/sports/stage';

// Badminton on the badminton court: a 1v1 rally against another student.
// Rally scoring to 21 (win by two, capped at 30), or a quick game to 7. The
// shuttle leaves the racket fast, brakes hard in the air and drops steeply.

const NET = BADMINTON_NET;
/** The top of the net hangs a little lower in the middle. */
const sag = (b: number) => NET.top + 0.03 * (b / NET.half) ** 2;
const DEPTH = 0.76;
const HALF_WIDTH = 2.45;

const at = new Vector3(),
  look = new Vector3();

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
  for (let i = 0; i < 7; i += 1) {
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
    if (y === undefined || y - court.y > NET.top + 0.09) break;
    t *= 1.1;
  }
  out.spin[0] = out.spin[1] = out.spin[2] = 0;
  return t;
}

export const sport: RallySport = {
  name: 'badminton',
  rules: BADMINTON,
  window: 0.26,
  skill: 0.94,
  ball: BALLS.shuttle,
  court: (ctx) => badmintonCourt(ctx.venue),
  build: buildNet,
  racket: (stage, side) =>
    side === 0
      ? stage.shop.racket(0x1f4f8a, 0xe9e6df)
      : stage.shop.racket(0xa8222a, 0x24262a),
  stance: RACKET_READY,
  opponent: '#d9cda6',
  serve: SERVE,
  serveAt: [2.3, 0.75],
  home: 4.1,
  run: 5.6,
  nosed: true,
  readable: [4.2, 2.6],
  mark: [4.2, HALF_WIDTH * 0.86, 0, 0.3],
  shot(g, to, across, hard, serve, out): Meet {
    const s = signOf(to),
      r = g.random;
    const b = across * HALF_WIDTH * 0.86;
    const me = g.players[to];
    const k = me.solver.scale;
    const pick = serve ? 0 : r() + (hard > 0.62 ? 0.42 : 0);
    let a: number, h: number, time: number, motion;
    if (pick < 0.52) {
      // High and deep: taken above the head.
      a = s * (4.35 + r() * 0.8);
      h = 2.42 * k;
      time = 1.32 + (1 - hard) * 0.3;
      motion = OVERHEAD;
    } else if (pick < 0.92) {
      // Flat: beside the body, on whichever side it comes.
      a = s * (3.5 + r() * 0.7);
      h = 1.42 * k;
      time = 1.02 + (1 - hard) * 0.16;
      const right = (b - g.stage.b(me.at.x, me.at.z)) * -s;
      motion = right < -0.25 ? BACKHAND : DRIVE;
    } else {
      // Smash or drop: dug out low in front.
      a = s * (2.7 + r() * 0.5);
      h = 0.62 * k;
      time = 1.0 + (1 - hard) * 0.12;
      motion = UNDERHAND;
    }
    return { motion, a, b, h, time: over(g, a, b, h, time, out) };
  },
  fault(g, from, across, kind, out) {
    const s = -signOf(from);
    if (kind === 'net') {
      g.stage
        .p(0, across * 1.4, NET.top - 0.16 - g.random() * 0.25, at)
        .toArray(target);
      solveLaunch(g.flight, target, 0.42, out.v);
    } else if (Math.abs(across) > 0.72) {
      // Wide of the side line.
      over(g, s * 5, Math.sign(across) * 3.7, 0, 1.45, out);
    } else over(g, s * 7.6, across * 2, 0, 1.75, out);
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
      if (Math.abs(b) < NET.half && h < top && h > top - DEPTH) {
        const v = f.speed;
        net.shake(f.x, f.y, f.z, 0.55, f.vx * 1.5, f.vy * 0.4, f.vz * 1.5);
        // Caught by the mesh: it stops and drops on the side it came from.
        const back = was < 0 ? -1 : 1;
        stage.p(back * 0.03, b, h, at);
        f.place(at.x, at.y, at.z);
        f.launch(court.u[0] * back * 0.35, -0.3, court.u[1] * back * 0.35);
        stage.sound('goal-net', f, { strength: Math.min(0.5, v / 30) });
      } else if (h < top + 0.03 && h > 0 && Math.abs(b) < NET.half)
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
  struck(g, _side, hard) {
    g.stage.sound('racket-hit', g.flight, { strength: 0.45 + hard * 0.55 });
    if (hard > 0.75)
      g.stage.dust.crumbs(
        g.flight.x,
        g.flight.y,
        g.flight.z,
        0.25,
        0xf2efe6,
        g.random,
      );
  },
  camera(g, dt) {
    const { stage } = g;
    const b = stage.b(g.players[0].at.x, g.players[0].at.z);
    stage.p(-9.1, b * 0.42 + 0.55, 2.85, at);
    stage.p(2.6, b * 0.16, 1.05, look);
    stage.film(dt, at, look, 50, 2.6, 2.6);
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
