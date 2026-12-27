import type { C } from './paint';
import { text } from './paint';
import { looks, person, personAbove, team } from './person';
import * as P from './poses';
import * as G from './ground';
import * as S from './signs';
import * as T from './things';
import * as L from './places';
import { batsman } from './batting';
import { blendFingers, fingers, hand } from './hand';
import { fly, loop, pop } from './time';

// Pages that show everything in the kit (preview.ts). Also a test: they must
// draw without an error.

type Page = (c: C, t: number) => void;
const name = (c: C, words: string, x: number, y: number) =>
  text(c, words, x, y, { size: 13, weight: 500 });

const people: Page = (c, t) => {
  Object.entries(looks).forEach(([n, look], i) => {
    const x = 60 + (i % 7) * 140,
      y = 215 + Math.floor(i / 7) * 250;
    person(c, {
      x,
      y,
      h: 190,
      look,
      turn: [90, 60, 30, 0, 90, 120, 70][i % 7]!,
      t,
    });
    name(c, n, x, y + 18);
  });
};
const sides: Page = (c, t) => {
  for (let i = 0; i < 8; i += 1) {
    const turn = i * 45,
      x = 60 + i * 120;
    person(c, {
      x,
      y: 170,
      h: 150,
      turn,
      pose: P.walk(0.25),
      look: looks.you,
      t,
    });
    person(c, {
      x,
      y: 345,
      h: 150,
      turn,
      pose: P.ready,
      look: { ...looks.girl, bag: '#8a5a3b' },
      t,
    });
    person(c, {
      x,
      y: 515,
      h: 150,
      turn,
      pose: P.throwOver(0.35),
      look: team('#2f66c8', { number: '7' }),
      t,
    });
    name(c, `turn ${turn}`, x, 530);
  }
};
const still: Page = (c, t) => {
  const all = {
    stand: P.stand,
    ready: P.ready,
    crouch: P.crouch,
    kneel: P.kneel,
    sit: P.sit,
    sitFloor: P.sitFloor,
    lie: P.lie,
    handsOnHips: P.handsOnHips,
    armsFolded: P.armsFolded,
    sad: P.sad,
    cheer: P.cheer,
    oneFistUp: P.oneFistUp,
    point: P.point,
    wave: P.wave,
    carry: P.carry,
    onPhone: P.onPhone,
    shout: P.shout,
    push: P.push,
    reachUp: P.reachUp,
    reachDown: P.reachDown,
    scoop: P.scoop,
  };
  Object.entries(all).forEach(([n, pose], i) => {
    const x = 70 + (i % 7) * 135,
      y = 158 + Math.floor(i / 7) * 178;
    const front = ['handsOnHips', 'cheer', 'wave', 'armsFolded'].includes(n);
    person(c, {
      x,
      y,
      h: 135,
      pose,
      turn: front ? 80 : 0,
      look: i % 2 ? looks.boy : looks.you,
      t,
    });
    name(c, n, x, y + 14);
  });
};
const moves: Page = (c) => {
  const all = {
    walk: P.walk,
    run: P.run,
    sneak: P.sneak,
    kick: P.kick,
    throwOver: P.throwOver,
    toss: P.toss,
    bowl: P.bowl,
    smash: P.smash,
    forehand: P.forehand,
    jumpShot: P.jumpShot,
    putDown: P.putDown,
    slam: P.slam,
    dive: P.dive,
  };
  Object.entries(all).forEach(([n, move], i) => {
    const row = i % 7,
      left = Math.floor(i / 7) * 480;
    for (let k = 0; k < 6; k += 1)
      person(c, {
        x: left + 110 + k * 70,
        y: 72 + row * 76,
        h: 62,
        pose: move(k / 6 + 0.02),
        look: team('#e0483c'),
      });
    text(c, n, left + 8, 45 + row * 76, { size: 14, align: 'left' });
  });
};
const above: Page = (c) => {
  [
    looks.you,
    looks.girl,
    looks.guard,
    looks.boy,
    team('#2f66c8'),
    { ...looks.teacher, bag: '#8a5a3b' },
  ].forEach((look, i) => {
    personAbove(c, {
      x: 90 + i * 155,
      y: 110,
      size: 100,
      look,
      turn: 0,
      pose: P.stand,
    });
    personAbove(c, {
      x: 90 + i * 155,
      y: 280,
      size: 80,
      look,
      turn: i * 60,
      pose: P.run(0.25),
    });
    personAbove(c, {
      x: 90 + i * 155,
      y: 440,
      size: 60,
      look,
      turn: 270,
      pose: [P.ready, P.push, P.throwOver(0.5), P.kick(0.5), P.point, P.carry][
        i
      ]!,
    });
  });
};
const part = (
  c: C,
  x: number,
  y: number,
  size: number,
  draw: (c: C) => void,
) => {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.beginPath();
  c.rect(0, 0, 960, 540);
  c.clip();
  draw(c);
  c.restore();
};
const courts: Page = (c) => {
  const kinds: G.Court[] = [
    'cricket',
    'futsal',
    'basketball',
    'badminton',
    'tabletennis',
    'street',
  ];
  const eyes: [G.Spot, G.Spot][] = [
    [
      [1.6, 2.6, 15],
      [0, 0.6, 0],
    ],
    [
      [0, 6, 27],
      [0, 0, 2],
    ],
    [
      [4, 3.4, 4],
      [0, 1.6, -13],
    ],
    [
      [0, 5, 12],
      [0, 0, 0],
    ],
    [
      [0.5, 1.9, 3.2],
      [0, 0.7, 0],
    ],
    [
      [0, 2.4, 10],
      [0, 1, 0],
    ],
  ];
  kinds.forEach((k, i) =>
    part(c, (i % 3) * 320, Math.floor(i / 3) * 180, 0.333, () => {
      const cam = G.camera(...eyes[i]!);
      G.court(c, cam, k);
      if (k === 'basketball') G.hoop(c, cam);
      const put = (
        x: number,
        z: number,
        turn: number,
        pose: P.Pose,
        color: string,
      ) => {
        const [px, py] = cam.at(x, 0, z);
        person(c, {
          x: px,
          y: py,
          h: 1.75 * cam.px(x, 0, z),
          look: team(color),
          turn,
          pose,
        });
      };
      if (k === 'badminton' || k === 'tabletennis') {
        put(-0.3, k[0] === 'b' ? -4 : -1.8, 90, P.ready, '#e0483c');
      }
      if (k === 'badminton') put(0.8, 4, 270, P.smash(0.45), '#2f66c8');
      if (k === 'futsal') {
        put(-2, 9, 300, P.kick(0.5), '#2f66c8');
        put(0, -19, 90, P.ready, '#ffc94a');
        put(5, 1, 270, P.run(0.3), '#2f66c8');
        put(2, -6, 100, P.run(0.7), '#e0483c');
      }
      if (k === 'basketball') put(1, -5, 270, P.jumpShot(0.6), '#e0483c');
      if (k === 'cricket') {
        const [sx, sy] = cam.at(0, 0, -10);
        G.stumps(c, sx, sy, 0.72 * cam.px(0, 0, -10));
      }
    }),
  );
  (
    [
      'cricket',
      'futsal',
      'basketball',
      'badminton',
      'tabletennis',
      'yard',
    ] as G.Court[]
  ).forEach((k, i) =>
    part(c, (i % 3) * 320, 360 + Math.floor(i / 3) * 90, 0.333, () => {
      const cam = G.plan({ metres: G.COURTS[k][1] * 2.6, turned: true });
      G.court(c, cam, k);
      if (k === 'basketball') G.hoop(c, cam);
    }),
  );
};
const signs: Page = (c, t) => {
  c.fillStyle = '#8fb9a4';
  c.fillRect(0, 0, 960, 540);
  S.path(
    c,
    [
      [40, 120],
      [120, 50],
      [220, 60],
      [300, 130],
    ],
    { t, head: true, show: 0.9 },
  );
  S.arrow(c, [40, 170], [180, 170], {});
  S.arrow(c, [200, 190], [320, 190], { bow: 40, color: '#e0483c' });
  S.pointer(c, 370, 110, t);
  S.ring(c, 430, 90, 40, t + 0.4);
  S.aim(c, 520, 80, 0.6);
  S.timingBar(c, {
    x: 750,
    y: 60,
    at: 0.62,
    from: 0.55,
    to: 0.72,
    words: 'press in the green',
  });
  S.meter(c, { x: 130, y: 265, value: 0.7, words: 'power' });
  S.meter(c, {
    x: 300,
    y: 290,
    value: 0.4,
    upright: true,
    w: 120,
    color: '#e0483c',
    mark: 0.7,
  });
  S.timer(c, 380, 240, 28, 0.7);
  S.speech(c, ['Oye! Kaun hai?'], 500, 260, { aside: 40 });
  S.waves(c, 640, 240, t + 0.3);
  S.stamp(c, 'tick', 770, 190);
  S.stamp(c, 'cross', 860, 190, pop(0.2, 0));
  S.burst(c, 760, 300, 0.4);
  S.sparkle(c, 870, 300, 40, t);
  S.dust(c, 640, 330, 0.3);
  S.shoutOut(c, 'Out!', 500, 330, 1);
  S.countDots(c, 130, 340, 4, 2);
  S.mouse(c, 80, 450, { left: 1 });
  S.mouse(c, 170, 450, { right: 1 });
  S.mouse(c, 320, 450, { moved: [20, 0], arrows: 'xy' });
  S.keycap(c, 'E', 460, 450);
  S.keycap(c, 'E', 540, 450, { down: 1 });
  S.keycap(c, 'Space', 640, 450, { down: 1 });
  S.board(c, '12 – 8', 780, 450);
  const [x, y] = fly(loop(t, 1), [0, 0], [10, 10], 5);
  c.fillRect(x, y, 2, 2);
};
const things: Page = (c, t) => {
  L.room(c, { floor: 505 });
  (
    [
      'tennis',
      'cricket',
      'football',
      'basketball',
      'pingpong',
      'shuttle',
      'paper',
    ] as const
  ).forEach((k, i) => T.ball(c, k, 40 + i * 62, 40, 20, 0.05));
  T.trail(c, (s) => [560 + s * 260, 60 - s * 30], 0.4, 13);
  T.ball(c, 'tennis', 664, 48, 13);
  c.save();
  c.translate(720, 40);
  T.bat(c, 200);
  c.translate(0, 60);
  T.racket(c, 190);
  c.translate(0, 60);
  T.racket(c, 110, 'tabletennis');
  c.restore();
  T.paper(c, 50, 130, 60, { mark: 'A+' });
  T.cup(c, 130, 165, 50, t + 0.5);
  T.phone(c, 200, 130, 40, { lit: 1 });
  T.book(c, 275, 130, 50);
  T.crate(c, 360, 165, 70);
  T.computer(c, 480, 170, 120, (g) =>
    text(g, 'print("hi")', 0, 0, { color: '#7fe3e0', size: 18 }),
  );
  T.table(c, 610, 300, 170, 70);
  T.chair(c, 480, 300, 48);
  T.car(c, 130, 300, 210, { way: 10 });
  const seat = T.bikeSeat(330, 300, 150);
  T.bike(c, 330, 300, 150, { smoke: 1, way: t * 80 });
  person(c, {
    x: 330,
    y: 300,
    h: 170,
    look: { ...looks.you, helmet: '#e0483c' },
    hip: seat.hip,
    hands: seat.hands,
    feet: seat.feet,
    t,
  });
  T.carAbove(c, 780, 250, 110);
  T.carAbove(c, 880, 250, 90, { kind: 'bike', turn: 90 });
  T.carAbove(c, 780, 320, 110, { kind: 'cart' });
  T.building(c, 20, 505, 330, 160, { name: 'B' });
  T.tree(c, 400, 505, 170);
  T.tree(c, 480, 505, 190, { kind: 'tall' });
  T.tree(c, 560, 505, 150, { kind: 'palm' });
  person(c, {
    x: 660,
    y: 505,
    h: 150,
    look: looks.guard,
    pose: P.point,
    t,
    inRight: (g) => {
      T.beam(g, 14, 0, 0, 220);
      T.torch(g, 26);
    },
  });
  person(c, {
    x: 880,
    y: 505,
    h: 150,
    look: looks.cook,
    turn: 180,
    pose: P.shout,
    mood: 'oh',
    t,
    inRight: (g) => T.megaphone(g, 40),
  });
};
const places: Page = (c, t) => {
  const all: ((g: C) => void)[] = [
    ...(['day', 'evening', 'night', 'rain', 'fog'] as const).map(
      (h) => (g: C) => {
        L.sky(g, h, t);
        L.hills(g, 400, h === 'night' ? '#26345f' : '#8fae9c');
        L.land(g, 398, h === 'night' ? '#2f4a5c' : '#6fae58');
        if (h === 'rain') L.rain(g, t);
        if (h === 'fog') L.mist(g, t);
      },
    ),
    (g) => L.room(g, { window: true }),
    (g) => L.room(g, { board: true, wall: '#dfe8e4', tiles: '#a9b2b8' }),
    (g) => L.tableTop(g),
    (g) => {
      L.tableTop(g, '#3b7f63');
      L.spotlight(g, 480, 270, 160);
    },
  ];
  all.forEach((draw, i) =>
    part(c, (i % 3) * 320, Math.floor(i / 3) * 180, 0.333, draw),
  );
};
const batting: Page = (c, t) => {
  (['drive', 'loft', 'pull', 'block'] as const).forEach((shot, row) => {
    [0, 0.2, 0.35, 0.48, 0.55, 0.65, 0.8, 1].forEach((k, i) => {
      const [bx, by] = batsman(c, {
        x: 60 + i * 112,
        y: 128 + row * 132,
        h: 104,
        shot,
        k,
        t,
      });
      if (k === 0.55) T.ball(c, 'tennis', bx + 6, by, 5);
    });
    name(c, shot, 924, 100 + row * 132);
  });
};
const hands: Page = (c) => {
  L.tableTop(c);
  Object.entries(fingers).forEach(([n, shape], i) => {
    const x = 130 + (i % 4) * 230;
    hand(c, { x, y: 110 + Math.floor(i / 4) * 130, size: 120, shape });
    name(c, n, x + 40, 172 + Math.floor(i / 4) * 130);
  });
  hand(c, { x: 130, y: 420, size: 150, shape: fingers.open, palm: true });
  hand(c, {
    x: 380,
    y: 420,
    size: 150,
    shape: fingers.fist,
    palm: true,
    sleeve: '#c8577a',
  });
  hand(c, {
    x: 600,
    y: 420,
    size: 150,
    left: true,
    shape: blendFingers(fingers.open, fingers.fist, 0.4),
  });
  hand(c, { x: 860, y: 500, size: 130, turn: 270, shape: fingers.pinch });
};
export const gallery = {
  people,
  sides,
  still,
  moves,
  above,
  courts,
  signs,
  things,
  places,
  hands,
  batting,
};
