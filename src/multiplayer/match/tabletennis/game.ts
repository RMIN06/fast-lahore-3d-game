import { Vector3 } from 'three';
import { RallyGame, signOf } from '../rally-game';
import type { Launch, Meet, RallySport } from '../rally-game';
import { TABLE_TENNIS } from '../rally';
import type { MiniGameDef } from '../../../minigames/types';
import { TABLE, tableCourt } from '../../../minigames/sports/courts';
import {
  BALLS,
  Flight,
  heightAtPlane,
  meetPlane,
  solveLaunch,
} from '../../../minigames/sports/flight';
import type { Meeting } from '../../../minigames/sports/flight';
import { netLook } from '../../../minigames/sports/look';
import {
  BACKHAND_FLICK,
  FOREHAND,
  PADDLE_READY,
  TOSS_SERVE,
} from '../../../minigames/sports/motion';

// Table tennis in the C block basement: 1v1 against another student. Games to
// 11 (win by two, serve changes every two points), or a quick game to 5. The
// ball really bounces on the table; topspin makes it dip and kick forward.

const { top: TOP } = TABLE;
const L = TABLE.length / 2,
  W = TABLE.width / 2;
const NET_TOP = TOP + 0.1525;
/** How far behind the net the ball is taken. */
const TAKE = 1.86;

const at = new Vector3(),
  look = new Vector3();
const target: [number, number, number] = [0, 0, 0];
const plan = new Flight(BALLS.tabletennis);
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const v: [number, number, number] = [0, 0, 0];

/** Forward spin (rad/s) of a ball flying towards `s`. */
function topspin(g: RallyGame, s: number, amount: number, out: Launch['spin']) {
  const { u } = g.stage.court;
  out[0] = u[1] * s * amount;
  out[1] = 0;
  out[2] = -u[0] * s * amount;
}

/** Follows a launch over its bounce to where the player takes the ball. */
function follow(g: RallyGame, launch: Launch, s: number) {
  const { stage } = g;
  const { court } = stage;
  plan.copy(g.flight);
  plan.launch(...launch.v, ...launch.spin);
  plan.floor = court.y + TOP;
  stage.p(s * TAKE, 0, 0, at);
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

export const sport: RallySport = {
  name: 'tabletennis',
  rules: TABLE_TENNIS,
  window: 0.22,
  skill: 0.92,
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
  stance: PADDLE_READY,
  opponent: '#7d2f3a',
  serve: TOSS_SERVE,
  serveAt: [2.02, 0.3],
  home: 2.12,
  run: 3.4,
  nosed: false,
  readable: [2.6, 1.7],
  mark: [0.8, 0.52, TOP, 0.1],
  shot(g, to, across, hard, serve, out): Meet {
    const s = signOf(to);
    const { stage, flight, random } = g;
    const b = across * 0.52;
    if (serve) {
      // First bounce on the server's own half, then over the net.
      topspin(g, s, 40, out.spin);
      let best = Infinity;
      for (let i = 0; i < 5; i += 1)
        for (let j = 0; j < 5; j += 1) {
          stage
            .p(
              -s * (0.55 + i * 0.14),
              b * 0.2 + stage.b(flight.x, flight.z) * 0.6,
              TOP + 0.02,
              at,
            )
            .toArray(target);
          solveLaunch(flight, target, 0.13 + j * 0.03, v, out.spin);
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
            Math.abs(second - 0.85) +
            (clear < 0.04 ? 3 + (0.04 - clear) * 20 : clear * 0.9);
          if (bounces === 2 && cost < best) {
            best = cost;
            out.v[0] = v[0];
            out.v[1] = v[1];
            out.v[2] = v[2];
          }
        }
    } else {
      topspin(g, s, 45 + hard * 75, out.spin);
      stage.p(s * (0.62 + random() * 0.36), b, TOP + 0.02, at).toArray(target);
      let t = 0.47 - hard * 0.08;
      for (let i = 0; i < 8; i += 1) {
        solveLaunch(flight, target, t, out.v, out.spin);
        if (netHeight(g, out) > NET_TOP + 0.05) break;
        t *= 1.08;
      }
    }
    const m = follow(g, out, s);
    const a = s * TAKE;
    const player = g.players[to];
    const mb = m ? stage.b(m.x, m.z) : b,
      h = m ? m.y - stage.court.y : 0.95;
    const right = (mb - stage.b(player.at.x, player.at.z)) * -s;
    return {
      motion: right < 0.12 ? BACKHAND_FLICK : FOREHAND,
      a,
      b: mb,
      h,
      time: m?.time ?? 0.7,
    };
  },
  fault(g, from, across, kind, out) {
    const s = -signOf(from);
    const { stage } = g;
    topspin(g, s, 20, out.spin);
    if (kind === 'net') {
      stage
        .p(0, across * 0.4, TOP + 0.07 + g.random() * 0.05, at)
        .toArray(target);
      solveLaunch(g.flight, target, 0.26, out.v, out.spin);
    } else {
      stage.p(s * (L + 0.5), across * 0.7, TOP, at).toArray(target);
      solveLaunch(g.flight, target, 0.55, out.v, out.spin);
    }
  },
  touch(g, f) {
    const { stage, net } = g;
    const { court } = stage;
    const a = stage.a(f.x, f.z),
      b = stage.b(f.x, f.z);
    const onTable = Math.abs(a) < L + 0.01 && Math.abs(b) < W + 0.01;
    f.floor = onTable && f.y > court.y + TOP - 0.02 ? court.y + TOP : court.y;
    if (f.rolling && !onTable && f.floor > court.y) f.rolling = false;
    const was = stage.a(f.px, f.pz);
    const h = f.y - court.y;
    if (
      was * a <= 0 &&
      was !== a &&
      Math.abs(b) < 0.915 &&
      h < NET_TOP + 0.012 &&
      h > TOP
    ) {
      const speed = f.speed;
      net.shake(f.x, f.y, f.z, 0.22, f.vx * 1.6, 0, f.vz * 1.6);
      const back = was < 0 ? -1 : 1;
      if (h > NET_TOP - 0.012) {
        // Net cord: it trips over.
        f.vx *= 0.45;
        f.vz *= 0.45;
        f.vy = Math.abs(f.vy) * 0.4 + 0.5;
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
  struck(g, _side, hard) {
    g.stage.sound('paddle-hit', g.flight, { strength: 0.5 + hard * 0.5 });
  },
  camera(g, dt) {
    const { stage } = g;
    const b = stage.b(g.players[0].at.x, g.players[0].at.z);
    stage.p(-3.95, b * 0.3 + 0.95, 2.3, at);
    stage.p(0.55, b * 0.1 + 0.05, 0.72, look);
    stage.film(dt, at, look, 47, 2.6, 2.6);
  },
};

export const tabletennis: MiniGameDef = {
  id: 'tabletennis',
  title: 'Table tennis',
  modes: [
    { id: 'game', label: 'Game to 11' },
    { id: 'quick', label: 'Quick game to 5' },
  ],
  start: (ctx, mode) => new RallyGame(ctx, sport, mode === 'quick' ? 5 : 11),
};
