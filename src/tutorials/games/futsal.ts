import {
  ball,
  between,
  burst,
  camera,
  change,
  cheer,
  circle,
  confetti,
  court,
  dive,
  during,
  dust,
  ease,
  ink,
  kick,
  label,
  lerp,
  line,
  looks,
  path,
  person,
  pointer,
  pop,
  poses,
  ready,
  ring,
  run,
  sad,
  shade,
  shape,
  shoutOut,
  stamp,
  stand,
  steps,
  team,
  through,
  timingBar,
  walk,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Futsal from the side line, as src/minigames/futsal shows it: blue plays to
// the right, the arrow is over the one you move, a green ring lies under the
// one who would get the pass, and the bar of the shot is green from 42 % on.

/** The shirts of src/minigames/futsal/colors.ts. */
const US = team('#2f6fb0', { number: '7' }),
  MATE = team('#2f6fb0', { number: '10', hair: '#2a1c14' }),
  THEM = team('#8f352c', { number: '9' }),
  THEM_TWO = team('#8f352c', { number: '4' }),
  KEEPER = team('#4a7d5b', { number: '1' });
/** The goal the blue ones attack (m along the court). */
const GOAL = 20;
/** The ring under the one who gets the pass (src/minigames/futsal/marks.ts). */
const GREEN = '#8dffb4';

/** Metres: `s` along the court to the right, `d` away from us. */
type Place = readonly [s: number, d: number];
interface Scene {
  cam: Camera;
  /** The point on the stage, `up` metres above the ground. */
  to(s: number, d: number, up?: number): Point;
  px(s: number, d: number): number;
}

/** The camera of the match beside the court; `near` metres away from the middle. */
function scene(c: C, t: number, s: number, near = 13, wide = 42): Scene {
  const cam = camera([near, near * 0.42, -s], [0, 0.75, -s], wide);
  court(c, cam, 'futsal', { color: '#3d9a63', around: '#7c6a55' });
  const to = (a: number, d: number, up = 0) => cam.at(-d, up, -a);
  // The fence at the far side, and people who watch.
  const from = Math.floor(s - 14),
    end = s + 14;
  for (let a = from; a < end; a += 1) {
    const wall = (up: number, color: string, high: number) => {
      const p = to(a, 12.5, up),
        q = to(a + 1.02, 12.5, up),
        k = high * cam.px(-12.5, up, -a);
      shape(c, [p, q, [q[0], q[1] - k], [p[0], p[1] - k]], color);
    };
    wall(0, '#6d5c4b', 0.5);
    wall(0.5, '#4f7a58', 3.6);
  }
  for (let a = Math.ceil(from / 3) * 3; a < end; a += 3)
    line(c, ...to(a, 12.4, 0), ...to(a, 12.4, 4), '#c9ced6', 4);
  const crowd: readonly Look[] = [
    looks.boy,
    looks.girl,
    looks.boyTwo,
    looks.teacher,
    looks.girlTwo,
    looks.boyThree,
  ];
  for (let i = -8; i < 9; i += 1) {
    const a = Math.round(s / 2.3) * 2.3 + i * 2.3;
    if ((Math.round(a / 2.3) + 40) % 4 === 0) continue;
    const [x, y] = to(a, 11.6);
    const n = (Math.round(a / 2.3) + 60) % crowd.length;
    person(c, {
      x,
      y,
      h: 1.7 * cam.px(-11.6, 0, -a),
      look: crowd[n]!,
      turn: 90,
      t: t + i,
    });
  }
  return { cam, to, px: (a, d) => cam.px(-d, 0, -a) };
}

interface Player {
  look: Look;
  at: Place;
  /** Metres run since the start of the step: the feet fit. */
  way?: number;
  pose?: Pose;
  turn?: number;
  mood?: Mood;
}
/** A player on the court; gives back the place of the feet and the height. */
function player(c: C, view: Scene, t: number, p: Player) {
  const [s, d] = p.at,
    k = view.px(s, d),
    h = 1.75 * k,
    [x, y] = view.to(s, d);
  person(c, {
    x,
    y,
    h,
    look: p.look,
    t,
    turn: p.turn ?? 0,
    ...(p.mood ? { mood: p.mood } : {}),
    pose:
      p.pose ?? (p.way === undefined ? ready : run(steps(p.way * k, h, 'run'))),
  });
  return { x, y, h };
}
/** The ball, `up` metres above the ground. */
function football(c: C, view: Scene, s: number, d: number, up = 0, spin = s) {
  const r = 0.14 * view.px(s, d),
    [x, y] = view.to(s, d, up);
  const [gx, gy] = view.to(s, d);
  c.save();
  c.globalAlpha *= 0.28;
  c.beginPath();
  c.ellipse(gx, gy, r * 1.2, r * 0.45, 0, 0, Math.PI * 2);
  c.fillStyle = '#101430';
  c.fill();
  c.restore();
  ball(c, 'football', x, y - r, r, spin);
  return [x, y - r] as const;
}
/** The one you are: ring under him, arrow over him. */
function you(
  c: C,
  view: Scene,
  t: number,
  [s, d]: Place,
  part: 'ring' | 'arrow',
  show = 1,
) {
  if (show <= 0) return;
  const [x, y] = view.to(s, d),
    k = view.px(s, d);
  c.save();
  c.globalAlpha *= show;
  if (part === 'ring') ring(c, x, y, 0.55 * k, t, { color: ink.yellow });
  else pointer(c, x, y - 1.8 * k, t, ink.yellow, 0.8);
  c.restore();
}

/** Where a run through places is at `t`, how far it was, and which way it looks. */
function runOf(
  t: number,
  stops: readonly (readonly [number, number, number])[],
) {
  const s = through(
      t,
      stops.map(([at, a]) => [at, a] as const),
      ease.linear,
    ),
    d = through(
      t,
      stops.map(([at, , b]) => [at, b] as const),
      ease.linear,
    );
  let way = 0,
    turn = 0,
    moves = false;
  for (let i = 1; i < stops.length; i += 1) {
    const [t0, s0, d0] = stops[i - 1]!,
      [t1, s1, d1] = stops[i]!;
    if (t <= t0) break;
    const k = Math.min(1, (t - t0) / (t1 - t0)),
      l = Math.hypot(s1 - s0, d1 - d0);
    way += l * k;
    if (l < 0.05) {
      moves = false;
      continue;
    }
    moves = t < t1;
    // 0 looks right, 90 at us, 270 away.
    turn = (Math.atan2(-(d1 - d0), s1 - s0) * 180) / Math.PI;
  }
  return { at: [s, d] as Place, way, turn: (turn + 360) % 360, moves };
}

const tutorial: Tutorial = {
  id: 'futsal',
  theme: { back: '#1f5a40', main: '#2f6fb0', accent: '#ffd23f' },
  steps: [
    {
      title: 'Score more goals',
      text: 'You are blue and always play to the right. The arrow over a head shows which player is yours.',
      seconds: 6,
      draw(c, t) {
        const view = scene(
          c,
          t,
          through(t, [
            [0, 10.5],
            [2.6, 14.6],
          ]),
          14.5,
          46,
        );
        const r = runOf(t, [
          [0, 8, -0.6],
          [2.3, 14, -0.2],
        ]);
        const fly = between(t, 2.75, 3.3, ease.linear);
        player(c, view, t, {
          look: MATE,
          ...runOf(t, [
            [0, 7.5, 5],
            [2.6, 13, 4.4],
          ]),
          ...(t > 2.6 ? { pose: t > 3.4 ? cheer : stand } : {}),
        });
        player(c, view, t, {
          look: KEEPER,
          at: [19.4, lerp(0, -0.8, between(t, 2.9, 3.4))],
          turn: 180 - 90 * between(t, 2.85, 3),
          pose: dive(between(t, 2.9, 3.7, ease.linear) * 0.98),
        });
        you(c, view, t, r.at, 'ring');
        player(c, view, t, {
          look: US,
          at: r.at,
          way: r.way,
          ...(t > 2.3
            ? {
                pose: t > 3.5 ? cheer : kick(between(t, 2.3, 3.2, ease.linear)),
              }
            : {}),
          ...(t > 3.4 ? { mood: 'happy' as const, turn: 50 } : {}),
        });
        player(c, view, t, {
          look: THEM,
          ...runOf(t, [
            [0, 7.2, -2.6],
            [2.6, 12.2, -2],
          ]),
          ...(t > 2.6 ? { pose: t > 3.6 ? sad : ready } : {}),
        });
        if (fly > 0) {
          const s = lerp(14.6, 20.7, fly),
            d = lerp(-0.3, 1, fly);
          football(c, view, s, d, 0.9 * Math.sin(fly * 2), s);
        } else football(c, view, r.at[0] + 0.55, r.at[1] - 0.05);
        you(c, view, t, r.at, 'arrow');
        if (t > 3.3) {
          confetti(c, t, 3.3);
          shoutOut(c, 'GOAL!', 480, 130, between(t, 3.3, 3.7));
        }
      },
    },
    {
      title: 'Run where the key points',
      text: 'WASD or the arrow keys. D is right on the screen, W is up. The ball stays at your foot.',
      seconds: 7,
      keys: [
        {
          key: 'D',
          down: [
            [0.6, 2.4],
            [4.2, 6],
          ],
        },
        { key: 'W', down: [[2.4, 4.2]] },
      ],
      draw(c, t) {
        const r = runOf(t, [
          [0, -3, -2],
          [0.6, -3, -2],
          [2.4, 1, -2],
          [4.2, 1, 2.2],
          [6, 5, 2.2],
        ]);
        const view = scene(c, t, 0.9, 11.5, 48);
        const ways: Point[] = [
          view.to(-3, -2),
          view.to(-1, -2),
          view.to(1, -2),
        ];
        path(c, ways, { t, color: ink.white, head: true });
        path(c, [view.to(1, -1.6), view.to(1, 0.4), view.to(1, 2)], {
          t,
          color: ink.white,
          head: true,
        });
        path(c, [view.to(1.5, 2.2), view.to(3.2, 2.2), view.to(5, 2.2)], {
          t,
          color: ink.white,
          head: true,
        });
        you(c, view, t, r.at, 'ring');
        const a = (r.turn * Math.PI) / 180;
        const s = r.at[0] + Math.cos(a) * 0.5,
          d = r.at[1] - Math.sin(a) * 0.5;
        const behind = d > r.at[1] + 0.1;
        if (behind) football(c, view, s, d, 0, r.way);
        player(c, view, t, {
          look: US,
          at: r.at,
          way: r.way,
          turn: r.turn,
          ...(r.moves ? {} : { pose: ready }),
        });
        if (!behind) football(c, view, s, d, 0, r.way);
        you(c, view, t, r.at, 'arrow');
        stamp(c, 'tick', 780, 130, pop(t, 6));
      },
    },
    {
      title: 'Pass with J',
      text: 'Hold a direction: the green ring shows who gets the ball. Tap J. Hold J a little longer and the ball goes into the run in front of them.',
      seconds: 7,
      keys: [
        { key: 'W', down: [[0.8, 3]] },
        { key: 'D', down: [[0.8, 3]] },
        { key: 'J', down: [[2.4, 2.75]] },
      ],
      draw(c, t) {
        const view = scene(c, t, 0.3 + 2.8 * between(t, 3.6, 6.6), 11, 46);
        const me = runOf(t, [
          [0, -3.4, -1.6],
          [0.8, -3.4, -1.6],
          [2.4, -1.6, -0.9],
        ]);
        const mate = runOf(t, [
          [0, 3.4, 3],
          [3.8, 3.6, 3],
          [4.2, 3.6, 3],
          [6.4, 7.4, 2.6],
        ]);
        const chosen = pop(t, 0.95) * (1 - between(t, 3.3, 3.5));
        const mine = 1 - between(t, 2.8, 2.9),
          his = between(t, 2.8, 2.9);
        const [mx, my] = view.to(...mate.at),
          k = view.px(...mate.at);
        if (chosen > 0) {
          ring(c, mx, my, 0.8 * k, t, { color: GREEN, show: chosen });
          path(c, [view.to(...me.at), view.to(...mate.at)], {
            t,
            color: GREEN,
            width: 7,
            show: between(t, 1, 1.4) * mine,
          });
        }
        you(c, view, t, mate.at, 'ring', his);
        player(c, view, t, {
          look: MATE,
          at: mate.at,
          way: mate.way,
          turn: t < 4.2 ? 150 : mate.turn,
          ...(t < 4.2 ? { pose: ready } : {}),
        });
        const fly = between(t, 2.75, 3.75, ease.linear);
        if (fly >= 1)
          football(c, view, mate.at[0] + 0.55, mate.at[1] - 0.05, 0, mate.way);
        // The red one is too late.
        player(c, view, t, {
          look: THEM,
          ...runOf(t, [
            [0, 0.8, -3],
            [2.7, 0.6, -2],
            [4.4, 0.4, -0.4],
          ]),
          ...(t > 4.4 ? { pose: sad, mood: 'sad' as const } : {}),
          turn: 170,
        });
        you(c, view, t, me.at, 'ring', mine);
        player(c, view, t, {
          look: US,
          at: me.at,
          way: me.way,
          turn: me.way > 0 ? 340 : 0,
          ...(t < 0.8 ? { pose: ready } : {}),
          ...(t > 2.4
            ? { pose: kick(between(t, 2.35, 3.15, ease.linear)) }
            : {}),
        });
        if (fly < 1) {
          const from: Place = [me.at[0] + 0.5, me.at[1] + 0.05];
          football(
            c,
            view,
            lerp(from[0], 3, fly),
            lerp(from[1], 2.95, fly),
            0,
            me.way + fly * 5,
          );
        }
        you(c, view, t, me.at, 'arrow', mine);
        you(c, view, t, mate.at, 'arrow', his);
      },
    },
    {
      title: 'Shoot with K',
      text: 'Hold K and let go in the green. W is the far corner, S the near one. Space while you hold K lifts it over the keeper.',
      seconds: 7,
      keys: [
        { key: 'Hold K', down: [[1.2, 1.85]] },
        { key: 'W', down: [[0.9, 2]] },
      ],
      draw(c, t) {
        const view = scene(c, t, 16.6, 12, 42);
        const power = between(t, 1.2, 2.23, ease.linear),
          shown = t < 1.85 ? power : 0.63;
        const [kx, ky] = view.to(GOAL, 1.2, 0.7);
        const mark = pop(t, 0.95) * (1 - between(t, 2.6, 2.7));
        const fly = between(t, 1.98, 2.55, ease.linear),
          s = lerp(13.6, 20.8, fly),
          d = lerp(-0.6, 1.3, fly);
        if (fly > 0.85) football(c, view, s, d, 0.75, s);
        player(c, view, t, {
          look: KEEPER,
          at: [19, lerp(0, 0.5, between(t, 2.2, 2.7))],
          turn: 180 + 115 * between(t, 2.12, 2.3),
          pose: dive(between(t, 2.2, 3, ease.linear) * 0.98),
        });
        if (mark > 0) {
          circle(c, kx, ky, 19 * mark, undefined, ink.dark, 9);
          circle(c, kx, ky, 19 * mark, undefined, ink.yellow, 5);
          circle(c, kx, ky, 4 * mark, ink.yellow);
        }
        you(c, view, t, [13, -0.7], 'ring');
        const me = player(c, view, t, {
          look: US,
          at: [13, -0.7],
          turn: t > 2.9 ? 60 : 350,
          pose:
            t > 2.9
              ? cheer
              : t < 1.2
                ? ready
                : kick(
                    t < 1.85
                      ? 0.3 * between(t, 1.2, 1.6)
                      : 0.3 + 0.7 * between(t, 1.85, 2.5, ease.linear),
                  ),
          ...(t > 2.9 ? { mood: 'happy' as const } : {}),
        });
        if (fly <= 0.85) football(c, view, s, d, 0.75 * fly, s);
        if (t > 1.15 && t < 2.7)
          timingBar(c, {
            x: Math.max(150, me.x),
            y: me.y - me.h - 46,
            w: 230,
            at: shown,
            from: 0.42,
            to: 0.84,
            hit: during(t, 1.85, 2.4),
          });
        else you(c, view, t, [13, -0.7], 'arrow');
        if (t > 2.6) {
          burst(c, ...view.to(20.6, 1.3, 0.8), between(t, 2.55, 3));
          confetti(c, t, 2.8);
          shoutOut(c, 'GOAL!', 400, 120, between(t, 2.7, 3.1));
        }
      },
    },
    {
      title: 'Hold J to win the ball',
      text: 'When red has the ball, hold J: your player runs to it and takes it away.',
      seconds: 6,
      keys: [{ key: 'Hold J', down: [[0.9, 3.4]] }],
      draw(c, t) {
        const view = scene(c, t, -0.2, 10.5, 47);
        const foe = runOf(t, [
          [0, 3.6, 0.5],
          [3.2, 0.6, 0.2],
          [3.6, 0.6, 0.2],
        ]);
        const me = runOf(t, [
          [0, -4.2, -1],
          [0.9, -4.2, -1],
          [3.1, -0.7, -0.05],
          [3.9, -0.7, -0.05],
          [5.6, 3.2, -1.1],
        ]);
        const won = t > 3.3;
        player(c, view, t, {
          look: THEM,
          at: foe.at,
          way: foe.way,
          turn: 180,
          ...(t > 3.2 ? { pose: t > 3.7 ? sad : stand } : {}),
          mood: won ? 'oh' : 'plain',
        });
        if (!won) football(c, view, foe.at[0] - 0.55, foe.at[1] - 0.05);
        you(c, view, t, me.at, 'ring');
        player(c, view, t, {
          look: US,
          at: me.at,
          way: me.way,
          turn: t > 3.9 ? me.turn : 350,
          ...(t < 0.9 ? { pose: ready } : {}),
          ...(t > 3 && t < 3.9
            ? { pose: kick(0.25 + 0.6 * between(t, 3, 3.9, ease.linear)) }
            : {}),
          ...(t > 5.6 ? { pose: ready } : {}),
        });
        if (won)
          football(
            c,
            view,
            t < 3.9
              ? lerp(foe.at[0] - 0.55, me.at[0] + 0.5, between(t, 3.3, 3.8))
              : me.at[0] + 0.55,
            me.at[1] - 0.12,
            0,
            me.way,
          );
        burst(c, ...view.to(0, -0.05, 0.2), between(t, 3.3, 3.7));
        you(c, view, t, me.at, 'arrow');
        stamp(c, 'tick', 480, 120, pop(t, 4));
      },
    },
    {
      title: 'Trick and sprint',
      text: 'Space right in front of somebody can send them the wrong way. Then hold Shift and run past.',
      seconds: 6.5,
      keys: [
        { key: 'D', down: [[0.5, 5.6]] },
        { key: 'Space', down: [[2.1, 2.4]] },
        { key: 'Shift', down: [[2.9, 5.6]] },
      ],
      draw(c, t) {
        const view = scene(
          c,
          t,
          through(t, [
            [0, -1],
            [2.8, -0.4],
            [5.6, 2.4],
          ]),
          11,
          44,
        );
        const me = runOf(t, [
          [0, -4.4, -0.3],
          [0.5, -4.4, -0.3],
          [2.1, -1.4, -0.3],
          [2.9, -0.8, -0.5],
          [3.6, 0.8, -1],
          [5.6, 6, -0.8],
        ]);
        const fooled = between(t, 2.4, 2.9);
        player(c, view, t, {
          look: THEM_TWO,
          at: [0.9, lerp(-0.2, 0.9, fooled)],
          turn: 180 + 70 * fooled,
          mood: fooled > 0.5 ? 'oh' : 'angry',
          pose:
            fooled > 0
              ? poses(t, [
                  [2.4, ready],
                  [2.8, change(ready, { lean: 28, tilt: 24 })],
                  [4, change(ready, { lean: 20, tilt: 10 })],
                  [4.6, stand],
                ])
              : ready,
        });
        dust(c, ...view.to(0.9, 0.6), between(t, 2.5, 3.2));
        you(c, view, t, me.at, 'ring');
        const side = during(t, 2.1, 2.8, 0.2);
        player(c, view, t, {
          look: US,
          at: me.at,
          way: me.way,
          ...(t < 0.5 || t > 5.6 ? { pose: ready } : {}),
          ...(t > 2.1 && t < 2.8
            ? {
                pose: change(walk(steps(me.way * 90, 170)), {
                  tilt: 13 * side,
                  lean: 16,
                }),
              }
            : {}),
        });
        football(c, view, me.at[0] + 0.55, me.at[1] - 0.06, 0, me.way);
        you(c, view, t, me.at, 'arrow');
        stamp(c, 'tick', 480, 120, pop(t, 4.2));
      },
    },
    {
      title: 'Take another player',
      text: 'Without the ball the game gives you the nearest player. Press L for another one. K slides for the ball.',
      seconds: 6,
      keys: [
        {
          key: 'L',
          down: [
            [1.5, 1.8],
            [3.6, 3.9],
          ],
        },
      ],
      draw(c, t) {
        const view = scene(c, t, 0.6, 10.5, 46);
        const far: Place = [-3.4, 2.6],
          near: Place = [-1.2, -1.8];
        const second = t > 1.55 && t < 3.65 ? 1 : 0;
        you(c, view, t, far, 'ring', second);
        player(c, view, t, { look: MATE, at: far });
        const foe = runOf(t, [
          [0, 5.4, 0.6],
          [6, 3.2, 0.4],
        ]);
        player(c, view, t, {
          look: THEM,
          at: foe.at,
          pose: walk(steps(foe.way * 88, 155)),
          turn: 180,
        });
        football(c, view, foe.at[0] - 0.55, foe.at[1] - 0.05, 0, -foe.way);
        you(c, view, t, near, 'ring', 1 - second);
        player(c, view, t, { look: US, at: near });
        you(c, view, t, near, 'arrow', 1 - second);
        you(c, view, t, far, 'arrow', second);
        const [x, y] = view.to(...(second ? far : near)),
          k = view.px(...(second ? far : near));
        label(c, 'You', x, y + 0.42 * k, {
          back: shade('#2f6fb0', -0.15),
          show: 1,
        });
      },
    },
  ],
};
export default tutorial;
