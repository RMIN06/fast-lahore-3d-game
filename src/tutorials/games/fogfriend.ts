import {
  at,
  between,
  box,
  building,
  carry,
  chance,
  change,
  cheer,
  circle,
  clear,
  countDots,
  cup,
  during,
  ease,
  hills,
  ink,
  label,
  land,
  line,
  looks,
  meter,
  mist,
  mix,
  person,
  personAbove,
  pop,
  ring,
  shape,
  shout,
  sky,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  text,
  through,
  tree,
  walk,
  wash,
  wave,
  waves,
} from '../kit';
import type { C, Look } from '../kit';
import type { Tutorial } from '../types';

// Lost in the fog: nobody can be seen, but Zain can be heard. The whole film
// says one thing: turn until his voice is in front, then walk to it. ZAIN is
// the colour of his voice in every step; other voices are grey. The rules are
// those of src/minigames/world/fog/rules.ts.

const ZAIN = '#ff9a3c',
  OTHER = '#8794a0',
  FOG = '#d5dcda';
const GROUND = 474;
/** In the game everybody wears a winter colour: nobody is known from afar. */
const zain: Look = {
  wear: 'shirt',
  top: '#5a6572',
  bottom: '#343c4c',
  skin: '#c48a5e',
};
const chaiMan: Look = { ...looks.cook, vest: '#6d5c46' };
const CALL = 'Oye! Idhar!';
const listens = change(stand, { armR: [96, 26, 128], head: -4 });

// ---- shared pictures

/** The lawns in the fog, from the side. */
function lawns(c: C, t: number) {
  sky(c, 'fog', t, 392);
  hills(c, 392, '#a9b9b0', 5, 50);
  land(c, 390, '#8fa98a');
  building(c, 560, 402, 330, 190, {
    floors: 3,
    bays: 5,
    lit: 0.25,
    color: '#d8b79a',
  });
  tree(c, 420, 408, 190, { t });
  tree(c, 60, 414, 250, { t, kind: 'tall' });
  c.fillStyle = 'rgba(226,220,200,.7)';
  c.beginPath();
  c.ellipse(480, 484, 620, 34, 0, 0, Math.PI * 2);
  c.fill();
}
/** Fog that hides everything outside `near`..`far` px from x; `k` 0..1. */
function fogAround(c: C, x: number, near: number, far: number, k = 1) {
  if (k <= 0) return;
  for (const s of [-1, 1]) {
    const g = c.createLinearGradient(x + s * near, 0, x + s * far, 0);
    g.addColorStop(0, clear(FOG, 0));
    g.addColorStop(1, clear(FOG, 0.97 * k));
    c.fillStyle = g;
    if (s > 0) c.fillRect(x, 0, 1000 - x, 540);
    else c.fillRect(-40, 0, x + 40, 540);
  }
}
/** The same from above: a clear round spot in the fog. */
function fogAbove(c: C, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x, y, r * 0.75, x, y, r * 1.5);
  g.addColorStop(0, clear(FOG, 0));
  g.addColorStop(1, clear(FOG, 0.93));
  c.fillStyle = g;
  c.fillRect(-20, -20, 1000, 580);
}
/** Grass and a paved way from above. */
function lawnsAbove(c: C) {
  wash(c, 0, 0, 960, 540, '#8fae88', '#83a37d');
  for (let i = 0; i < 90; i += 1) {
    c.fillStyle = i % 2 ? 'rgba(60,96,66,.3)' : 'rgba(214,230,196,.35)';
    c.fillRect(chance(i) * 960, chance(i + 200) * 540, 11, 3);
  }
}
/** Headphones on somebody seen from above: they glow on the side that hears more. */
function headphones(
  c: C,
  x: number,
  y: number,
  size: number,
  turn: number,
  left: number,
  right: number,
) {
  at(c, x, y, { turn }, () => {
    const r = size * 0.33;
    line(c, 0, -r, 0, r, ink.dark, size * 0.13);
    line(c, 0, -r, 0, r, '#eef1f6', size * 0.07);
    for (const [s, k] of [
      [-1, left],
      [1, right],
    ] as const) {
      circle(c, 0, s * r * 1.1, size * (0.13 + 0.17 * k), clear(ZAIN, 0.5 * k));
      box(
        c,
        -size * 0.13,
        s * r * 1.1 - size * 0.075,
        size * 0.26,
        size * 0.15,
        size * 0.07,
        mix('#eef1f6', ZAIN, k),
        ink.dark,
        3,
      );
    }
  });
}
/** How loud each ear hears him: bars to both sides of a small head. */
function ears(c: C, x: number, y: number, left: number, right: number) {
  const same = Math.abs(left - right) < 0.08 && left > 0.5;
  box(c, x - 252, y - 34, 504, 74, 24, 'rgba(12,16,44,.25)');
  box(c, x - 252, y - 38, 504, 74, 24, ink.dark, ink.white, 2.5);
  for (const [s, k, word] of [
    [-1, left, 'LEFT'],
    [1, right, 'RIGHT'],
  ] as const) {
    text(c, word, x + s * 210, y, {
      size: 21,
      color: k > 0.6 ? (same ? '#8ff0ae' : ZAIN) : '#9aa5cc',
    });
    for (let i = 0; i < 6; i += 1) {
      const on = k * 6 - i;
      box(
        c,
        x + s * (50 + i * 20) - 7,
        y - 9 - i * 2.4,
        14,
        18 + i * 4.8,
        4,
        on > 0.4 ? (same ? ink.green : ZAIN) : '#3a4676',
      );
    }
  }
  // A face with headphones, from the front.
  circle(c, x, y + 1, 21, '#d39a6c', ink.dark, 2.5);
  c.beginPath();
  c.arc(x, y, 23, Math.PI, 0);
  c.strokeStyle = '#eef1f6';
  c.lineWidth = 6;
  c.stroke();
  for (const s of [-1, 1]) {
    box(c, x + s * 23 - 6, y - 7, 12, 20, 5, '#eef1f6', ink.dark, 2);
    circle(c, x + s * 7, y + 1, 2.6, ink.dark);
  }
  c.beginPath();
  c.arc(x, y + 5, 7, 0.3, Math.PI - 0.3);
  c.strokeStyle = ink.dark;
  c.lineWidth = 2.4;
  c.stroke();
}
/** Loudness in both ears of a voice at `to`, when one looks to `turn` (degrees). */
function hears(to: number, turn: number): [left: number, right: number] {
  const a = ((to - turn) * Math.PI) / 180,
    side = Math.sin(a),
    // Behind the head it is duller.
    loud = 0.68 + 0.17 * Math.cos(a);
  return [
    Math.min(1, Math.max(0.12, loud - 0.42 * side)),
    Math.min(1, Math.max(0.12, loud + 0.42 * side)),
  ];
}

// ---- 1: the idea

function idea(c: C, t: number) {
  lawns(c, t);
  const fog = between(t, 1.1, 2.3),
    from = 180,
    to = 640,
    x = through(
      t,
      [
        [4.9, from],
        [7.3, to],
      ],
      ease.linear,
    ),
    walks = t > 4.9 && t < 7.3;
  const calls = Math.max(during(t, 3, 4.7), during(t, 5.4, 7));
  const j = person(c, {
    x: 812,
    y: GROUND,
    h: 204,
    look: zain,
    turn: 150,
    t: t + 1,
    mood: 'happy',
    pose: calls > 0.3 || t < 1 ? wave : stand,
  });
  fogAround(c, x, 130, 330, fog);
  mist(c, t, fog);
  // The fog cannot stop his voice.
  if (calls > 0) {
    waves(c, 790, j.head[1], t, { to: 180, r: 230, color: ZAIN, show: calls });
    speech(c, CALL, 800, j.head[1] - 20, {
      show: calls,
      aside: -60,
      size: 26,
      back: ZAIN,
    });
  }
  const me = person(c, {
    x,
    y: GROUND,
    h: 214,
    look: looks.you,
    t,
    mood: t < 1.5 || t > 3.6 ? 'happy' : 'oh',
    turn:
      walks || t > 4
        ? 0
        : through(t, [
            [1.9, 0],
            [2.3, 60],
            [2.7, 120],
            [3.2, 0],
          ]),
    pose: walks
      ? walk(steps(x - from, 214))
      : t < 1
        ? wave
        : t > 3.3 && t < 4.8
          ? listens
          : t > 7.6
            ? cheer
            : stand,
  });
  if (t > 1.8 && t < 3.3)
    speech(c, 'Zain? Where are you?', me.head[0], me.head[1] - 18, {
      show: during(t, 1.9, 3.2),
      aside: 60,
      size: 24,
    });
  stamp(c, 'tick', 726, 130, pop(t, 7.7), 40);
  if (t > 7.7) sparkle(c, 726, 330, 150, t);
}

// ---- 2: two ears

function twoEars(c: C, t: number) {
  lawnsAbove(c);
  const x = 480,
    y = 318;
  // Where he stands: left, right, behind you.
  const shows = [
    [0.4, 2.9, 150, 318, 180, 'on your left'],
    [3.2, 5.7, 810, 318, 0, 'on your right'],
    [6, 8.7, 480, 494, 90, 'dull: behind you'],
  ] as const;
  const now = shows.find(([a, b]) => t >= a && t < b);
  const k = now ? during(t, now[0], now[1]) : 0;
  const [l, r] = now ? hears(now[4], 270) : [0, 0];
  if (now && now[4] !== 90)
    personAbove(c, {
      x: now[2],
      y: now[3],
      size: 84,
      look: zain,
      turn: now[4] + 180,
      pose: shout,
      alpha: k,
    });
  fogAbove(c, x, y, 170);
  if (now) {
    const [, , zx, zy, to, words] = now,
      behind = to === 90;
    if (behind) {
      personAbove(c, {
        x: zx,
        y: zy - 6,
        size: 84,
        look: zain,
        turn: 270,
        pose: shout,
        alpha: k * 0.6,
      });
      waves(c, zx, zy - 20, t, { to: 270, r: 90, color: OTHER, show: k });
    } else waves(c, zx, zy, t, { to: to + 180, r: 215, color: ZAIN, show: k });
    label(c, words, behind ? 690 : zx, behind ? 470 : 420, {
      show: pop(t, now[0] + 0.5) * (1 - between(t, now[1] - 0.2, now[1])),
      back: behind ? '#5c6aa0' : '#b85f12',
      size: 26,
    });
    if (!behind)
      speech(c, CALL, zx, zy - 34, { show: k, size: 22, up: 26, back: ZAIN });
  }
  personAbove(c, { x, y, size: 150, look: looks.you, turn: 270 });
  headphones(c, x, y - 8, 150, 270, l * k, r * k);
  ears(c, x, 72, l * k, r * k);
}

// ---- 3: turn, then walk

const TURN = [1, 3.7] as const,
  WALK = [4.4, 6.4] as const;
function turnAndWalk(c: C, t: number) {
  lawnsAbove(c);
  const zx = 800,
    y = 330;
  const x = through(
      t,
      [
        [WALK[0], 250],
        [WALK[1], 650],
      ],
      ease.linear,
    ),
    // A little too far, and back again.
    turn = through(t, [
      [TURN[0], 270],
      [2.4, 392],
      [2.7, 392],
      [TURN[1], 360],
    ]);
  const [l, r] = hears(0, turn - 360),
    right = Math.abs(turn - 360) < 5;
  personAbove(c, {
    x: zx,
    y,
    size: 92,
    look: zain,
    turn: 180,
    pose: t > 6.8 ? change(stand, { armR: [90, 30, 10] }) : shout,
  });
  fogAbove(c, x, y, 165);
  // What one sees: straight ahead.
  at(c, x, y, { turn }, () => {
    const g = c.createRadialGradient(0, 0, 40, 0, 0, 290);
    const color = right ? '#8ff0ae' : '#ffffff';
    g.addColorStop(0, clear(color, 0.75));
    g.addColorStop(1, clear(color, 0));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 290, -0.36, 0.36);
    c.closePath();
    c.fill();
  });
  if (t < WALK[1])
    waves(c, zx - 20, y, t, {
      to: 180,
      r: Math.max(90, 210 - (x - 250) * 0.3),
      color: ZAIN,
    });
  if (t > 0.3 && t < 5.6)
    speech(c, CALL, zx, y - 40, {
      show: during(t, 0.3, 5.6),
      size: 24,
      up: 26,
      back: ZAIN,
    });
  personAbove(c, {
    x,
    y,
    size: 116,
    look: looks.you,
    turn,
    pose: t > WALK[0] && t < WALK[1] ? walk(steps(x - 250, 116 / 0.3)) : stand,
  });
  const a = (turn * Math.PI) / 180;
  headphones(c, x + Math.cos(a) * 6, y + Math.sin(a) * 6, 116, turn, l, r);
  ears(c, 480, 72, l, r);
  label(c, 'both the same: he is in front', 480, 146, {
    show: pop(t, TURN[1]),
    back: ink.green,
    size: 24,
  });
  label(c, t < 2.2 ? 'more to the right' : 'too far', 480, 146, {
    show: t < 2.2 ? during(t, 0.5, 2.1) : during(t, 2.3, 3.4),
    back: '#b85f12',
    size: 24,
  });
  stamp(c, 'tick', 724, 210, pop(t, 6.7), 38);
}

// ---- 4: shout

function call(c: C, t: number) {
  lawns(c, t);
  const you = 560,
    zx = 150;
  const answer = during(t, 2.2, 4.6);
  const j = person(c, {
    x: zx,
    y: GROUND - 14,
    h: 168,
    look: zain,
    t: t + 1,
    pose: answer > 0.2 ? wave : stand,
    mood: 'happy',
    turn: 30,
  });
  fogAround(c, you, 150, 350);
  mist(c, t, 1);
  if (answer > 0) {
    waves(c, zx + 20, j.head[1], t, {
      to: 0,
      r: 260,
      color: ZAIN,
      show: answer,
    });
    speech(c, CALL, zx, j.head[1] - 16, {
      show: answer,
      size: 28,
      aside: 40,
      back: ZAIN,
    });
  }
  const shouts = during(t, 1, 1.9);
  const me = person(c, {
    x: you,
    y: GROUND,
    h: 224,
    look: looks.you,
    t,
    // He turns to where the answer came from.
    turn: through(t, [
      [2.6, 20],
      [3.2, 170],
    ]),
    mood: t < 1 ? 'sad' : shouts > 0 ? 'oh' : t > 2.6 ? 'happy' : 'plain',
    pose: shouts > 0 ? shout : t > 1.9 && t < 4 ? listens : stand,
  });
  if (t < 0.95)
    speech(c, '…', me.head[0], me.head[1] - 14, {
      show: during(t, 0.1, 0.95),
      size: 34,
      aside: 40,
    });
  if (shouts > 0) {
    for (const to of [0, 180])
      waves(c, me.head[0], me.head[1] + 6, t, {
        to,
        r: 170,
        color: '#7fe3e0',
        show: shouts,
      });
    speech(c, 'Zaaain!', me.head[0], me.head[1] - 14, {
      show: shouts,
      size: 38,
    });
  }
  // The bar at the left of the real screen: five seconds to breathe.
  const breath = t < 1 ? 1 : between(t, 1, 6, ease.linear);
  meter(c, {
    x: 800,
    y: 116,
    w: 210,
    value: breath,
    color: breath < 1 ? ink.orange : ink.green,
    words: breath < 1 ? 'Shout: breathe' : 'Shout: ready',
  });
  stamp(c, 'tick', 345, 150, pop(t, 3.4), 38);
}

// ---- 5: captions

/** One line as the game writes it, with its arrow (degrees, 0 is ahead). */
function caption(
  c: C,
  y: number,
  words: string,
  where: string,
  turn: number,
  show: number,
  his: boolean,
) {
  if (show <= 0) return;
  at(
    c,
    480,
    y,
    { size: 0.8 + 0.2 * Math.min(1.1, show), alpha: Math.min(1, show) },
    () => {
      box(c, -285, -27, 570, 54, 12, '#0a0f2c', his ? ZAIN : '#5b6796', 3);
      text(c, words, -262, 1, {
        size: 25,
        align: 'left',
        color: his ? ink.white : '#b9bfdc',
      });
      at(c, 82, 0, { turn }, () =>
        shape(
          c,
          [
            [0, -17],
            [13, 13],
            [0, 6],
            [-13, 13],
          ],
          '#ffc978',
        ),
      );
      text(c, where, 108, 1, { size: 23, align: 'left', color: '#ffc978' });
    },
  );
}
function words(c: C, t: number) {
  sky(c, 'fog', t, 300);
  hills(c, 300, '#b4c1ba', 8, 40);
  land(c, 298, '#93ab8f');
  // The view turns to the left with the player.
  const turned = between(t, 4.3, 5.3),
    move = turned * 330;
  tree(c, 700 + move, 340, 210, { t });
  tree(c, 120 + move, 326, 150, { t, kind: 'tall' });
  tree(c, -170 + move, 344, 220, { t });
  person(c, {
    x: 150 + move,
    y: 372,
    h: 118,
    look: zain,
    turn: 60,
    pose: wave,
    alpha: 0.5 + 0.5 * turned,
  });
  wash(c, 0, 0, 960, 540, clear(FOG, 0.5), clear(FOG, 0.32));
  mist(c, t, 1);
  if (t > 5.4)
    ring(c, 480, 372, 44, t, { color: ZAIN, show: between(t, 5.4, 5.8) });
  person(c, {
    x: 480 - 84 * turned,
    y: 524,
    h: 250,
    look: looks.you,
    t,
    turn: 270 - 28 * during(t, 4.3, 5.4, 0.4),
  });
  label(c, 'Captions on', 480, 60, { show: during(t, 1.1, 2.3), size: 28 });
  const first = during(t, 1.9, 5, 0.2),
    second = during(t, 2.9, 5.4, 0.2);
  caption(c, 118, 'Garam chai! Garam chai!', 'on your right', 90, first, false);
  caption(c, 184, CALL, 'on your left', -90, second, true);
  if (second > 0.8) stamp(c, 'tick', 806, 184, pop(t, 3.4), 26);
  const last = between(t, 5.6, 5.9);
  caption(c, 118, CALL, 'ahead', 0, last, true);
  stamp(c, 'tick', 806, 118, pop(t, 6.2), 30);
}

// ---- 6: ask

const ASK = [1.7, 6.3] as const;
function ask(c: C, t: number) {
  lawns(c, t);
  const x = through(
    t,
    [
      [0.3, 90],
      [1.4, 268],
      [4, 268],
      [6, 672],
    ],
    ease.linear,
  );
  const walks = (t > 0.3 && t < 1.4) || (t > 4 && t < 6),
    end = t > ASK[1] + 0.5;
  // Two of them; from afar both are only grey shapes.
  const man = person(c, {
    x: 392,
    y: GROUND - 20,
    h: 196,
    look: chaiMan,
    turn: 170,
    t: t + 2,
    pose: carry,
    mood: t > 2.1 && t < 3.8 ? 'oh' : 'plain',
  });
  cup(c, man.right[0] - 8, man.right[1] + 2, 34, t);
  const friend = person(c, {
    x: 806,
    y: GROUND,
    h: 206,
    look: zain,
    turn: end ? 140 : 160,
    t: t + 1,
    mood: end ? 'happy' : 'plain',
    pose: end ? wave : stand,
  });
  fogAround(c, x, 190, 370, 1 - 0.8 * between(t, 6.8, 7.6));
  mist(c, t, 1 - between(t, 6.8, 7.6));
  if (t > 3.9 && t < 6)
    waves(c, 780, friend.head[1], t, {
      to: 180,
      r: 210,
      color: ZAIN,
      show: during(t, 3.9, 6),
    });
  if (t > 3.9 && t < 6.2)
    speech(c, CALL, 806, friend.head[1] - 16, {
      show: during(t, 3.9, 6.1),
      size: 26,
      aside: -20,
      back: ZAIN,
    });
  const me = person(c, {
    x,
    y: GROUND + 8,
    h: 216,
    look: looks.you,
    t,
    mood: t > 2.3 && t < 3.8 ? 'oh' : end ? 'happy' : 'plain',
    turn: end ? 40 : 0,
    pose: walks ? walk(steps(x - 90, 216)) : end ? cheer : stand,
  });
  for (const when of ASK)
    speech(c, 'Zain?', me.head[0], me.head[1] - 16, {
      show: during(t, when, when + 0.75, 0.15),
      size: 28,
      aside: -30,
    });
  speech(c, 'No, I am the chai wala!', man.head[0], man.head[1] - 14, {
    show: during(t, 2.3, 4),
    size: 24,
    aside: 60,
    back: '#dfe4ea',
  });
  stamp(c, 'cross', 330, 86, during(t, 2.4, 4, 0.2), 34);
  label(c, '+10 s', 420, 86, {
    show: during(t, 2.5, 4, 0.2),
    back: ink.red,
    size: 28,
  });
  speech(c, 'Finally, yaar!', friend.head[0], friend.head[1] - 14, {
    show: during(t, 6.9, 8.9),
    size: 26,
    aside: -20,
    back: ZAIN,
  });
  stamp(c, 'tick', 740, 86, pop(t, 7), 38);
  countDots(c, 540, 60, 3, between(t, 7.2, 7.5), ZAIN);
  if (end) sparkle(c, 740, 330, 150, t);
  // Hot steam of the chai: he was never Zain.
  if (t < 4)
    ring(c, 392, GROUND - 16, 56, t, {
      color: ink.yellow,
      show: during(t, 1.2, 2.3),
    });
  else
    ring(c, 806, GROUND + 4, 56, t, {
      color: ink.yellow,
      show: during(t, 5.7, 6.9),
    });
}

const tutorial: Tutorial = {
  id: 'fogfriend',
  theme: { back: '#39454d', main: ZAIN, accent: '#ffe2a8' },
  steps: [
    {
      title: 'Find Zain by his voice',
      text: 'The fog hides your friend Zain. You cannot see him, but you can hear him call. Walk to his voice.',
      seconds: 9,
      draw: idea,
    },
    {
      title: 'Which ear is louder?',
      text: 'Put headphones on. Louder in the left ear: he is on your left. In the right ear: on your right. Dull: behind you.',
      seconds: 9,
      draw: twoEars,
    },
    {
      title: 'Turn first, then walk',
      text: 'Turn with the mouse until both ears hear him the same. Now he is in front of you: walk straight on.',
      seconds: 8,
      keys: [
        { key: 'Mouse', down: [TURN] },
        { key: 'W', down: [WALK] },
      ],
      draw: turnAndWalk,
    },
    {
      title: 'Too quiet? Shout!',
      text: 'Click to shout. Zain answers after one second, so listen where it comes from. Then you need five seconds to breathe.',
      seconds: 7.5,
      keys: [{ key: 'Left click', down: [[1, 1.25]] }],
      draw: call,
    },
    {
      title: 'No headphones? Read it',
      text: 'Press 1: every call is written on the screen, and an arrow shows its direction. Zain is the one who says “Oye! Idhar!”',
      seconds: 8,
      keys: [
        { key: '1', down: [[1, 1.25]] },
        { key: 'Mouse', down: [[4.3, 5.3]] },
      ],
      draw: words,
    },
    {
      title: 'Stand close and ask',
      text: 'Press E beside somebody. The wrong person costs you 10 seconds. Find Zain in all three rounds before he gives up.',
      seconds: 9,
      keys: [
        {
          key: 'WASD',
          down: [
            [0.3, 1.4],
            [4, 6],
          ],
        },
        { key: 'E', down: ASK.map((a) => [a, a + 0.25] as const) },
      ],
      draw: ask,
    },
  ],
};
export default tutorial;
