# The drawing kit of the tutorials

One file per game: `src/tutorials/games/<id>.ts`. It draws its film with the helpers below on a stage of **960 x 540**. You need nothing else. The best way in: open `games/bombfblock.ts`, copy it, replace the scenes.

## Look at it while you draw

```sh
# pictures (through the queue, never directly)
node "C:/fast 3d game/fast-lahore-3d-game/reference/tools/heavy.mjs" gpu -- node scripts/tutorial-sheet.mjs "id=chess" reference/check/<you>/all.jpg "id=chess&step=2" reference/check/<you>/2.jpg "id=chess&step=2&t=1.4" reference/check/<you>/2b.jpg
```

- `id=chess`: every step at six moments. `&step=2`: one step at nine moments. `&step=2&t=1.4`: one picture, large.
- `kit=people`, `sides`, `still`, `moves`, `batting`, `above`, `hands`, `courts`, `places`, `things`, `signs`: all that the kit has.
- The queue can take minutes. Put all pictures that you need into **one** command.
- `npx vitest run src/tutorials` checks your file: name, length of the texts, numbers.
- The shared server on port 5290 keeps an old list of the files. To see a NEW tutorial inside the game, first run `touch src/tutorials/store.ts` (its content stays as it is). The pictures above need nothing.

## A step

```ts
import {
  between,
  ease,
  looks,
  path,
  person,
  ring,
  room,
  stamp,
  pop,
  steps,
  stand,
  through,
  walk,
} from '../kit';
import type { Tutorial } from '../types';

const tutorial: Tutorial = {
  id: 'chairush', // = the name of the file
  theme: { back: '#5a3a2c', main: '#c0503f', accent: '#ffc94a' },
  steps: [
    {
      title: 'Walk to the counter', // 2 to 5 words, at most 34 letters
      text: 'Go with WASD into the ring.', // 1 or 2 plain sentences, at most 150 letters
      seconds: 5, // 4 to 9
      keys: [{ key: 'WASD', down: [[0.4, 2.6]] }], // the player draws and presses them
      draw(c, t) {
        room(c, { floor: 400 });
        const x = through(
          t,
          [
            [0.4, 160],
            [2.6, 600],
          ],
          ease.linear,
        );
        ring(c, 600, 470, 50, t);
        person(c, {
          x,
          y: 470,
          h: 210,
          look: looks.you,
          t,
          pose: t > 0.4 && t < 2.6 ? walk(steps(x - 160, 210)) : stand,
        });
        stamp(c, 'tick', 600, 200, pop(t, 3));
      },
    },
  ],
};
export default tutorial;
```

**Rules**

1. 3 to 7 steps. **One idea in each step.** First what you want to reach, then the most important key, then the rest, at the end how you win or lose.
2. `draw` uses only `t`. No `Math.random()` (use `chance(n)`), no `Date`, no variables that remember. The film is paused, repeated and tested.
3. The picture must be right for the **real** game: read its code. Keys, colours of the teams, what the bars look like, how long one holds a key. Never guess.
4. Show the key and what it does **at the same moment**: the times in `down` are the times in `draw`. Leave half a second before the first key and a second at the end to look at the result.
5. Show the mistake as well when it helps: the wrong moment with a cross, then the right one with a tick.
6. Keys: `'WASD'`, `'Arrows'`, `'E'`, `'Hold E'`, `'Space'`, `'Shift'`, `'Enter'`, `'Q / E'`, `'← / →'`, `'1–4'`, `'Left click'`, `'Hold left mouse'`, `'Right click'`, `'Drag'`, `'Wheel'`, `'Mouse'` (moving). Letters are capitals. At most three in one step. Do not draw them on the stage too, unless the eye needs them exactly there.
7. Letters on the stage: never under 18 px, and few. The words belong into `text`. Do not put a title on the stage.
8. "You" are always `looks.you` (turquoise, dark waistcoat). In a team game wear the team's colour and get a `pointer`.
9. Women always have `woman: true` (scarf, long sleeves, loose clothes come with it). Nobody touches anybody of the other sex. No music, no notes, no dice, nothing funny about prayer. Invented names only.
10. Nothing at the upper right corner (60 px): the button "Close" is there.

**What makes it beautiful**

- Fill the whole stage: `sky` + `hills` + `land` + `building` + `tree`, or `room`, or `court`, or `tableTop`. Never a person on an empty colour.
- People are big: `h` 180 to 260 when one of them does the work, 60 to 120 for the others behind. Three sizes in one picture give depth. Draw from far to near.
- Everything starts and stops softly (`between`, `through`); hits get `burst` + `shake`; things that appear use `pop`. Something always moves a little: give `t` to `person`, `tree`, `sky`.
- One bright colour for the thing to look at (`ring`, `path`, `pointer`), everything else calmer.
- People react: `mood`, `cheer`, `sad`, somebody who watches.

## Time (`time.ts`)

```ts
between(t, 1, 2); // 0 before 1 s, 1 after 2 s, soft between. Fourth: ease.linear, in, out, back, bounce
during(t, 1, 2); // 0, then 1 from 1 s to 2 s, then 0
pop(t, 1.5); // 0, jumps to 1 at 1.5 s: for `size` and `show`
through(t, [
  [0, 100],
  [2, 500],
]); // a number that goes through values (seconds, value)
walkThrough(t, [
  [0, 100, 400],
  [2, 500, 420],
]); // a point: [x, y]
loop(t, 0.8); // 0..1 again and again
swing(t, 2); // softly between 0 and 1
fly(k, [100, 400], [600, 380], 150); // a throw at k 0..1, 150 px high: [x, y]
chance(7); // always the same number 0..1 for 7
const [dx, dy] = shake(t, 2);
c.translate(dx, dy); // a knock at 2 s, first line of draw
lerp(a, b, k);
clamp(v);
```

## Colours and shapes (`paint.ts`)

```ts
(ink.red,
  ink.green,
  ink.yellow,
  ink.orange,
  ink.teal,
  ink.dark,
  ink.white,
  ink.grass); // more in paint.ts
shade('#d8372b', -0.3);
mix(a, b, 0.5);
clear('#d8372b', 0.4); // darker; mixed; see-through
circle(c, x, y, r, fill, line, width);
oval(c, x, y, rx, ry, fill);
box(c, x, y, w, h, round, fill, line);
shape(
  c,
  [
    [x, y],
    [x, y],
    [x, y],
  ],
  fill,
  line,
);
line(c, x1, y1, x2, y2, color, width);
shadow(c, x, y, 60); // under everything that stands on the ground
glow(c, x, y, 90, '#ffd76a'); // light
text(c, 'Goal', x, y, { size: 30, color: ink.white, edge: ink.dark });
label(c, '2 of 4', x, y, { back: ink.red, show: pop(t, 2) }); // words on a plate
at(c, x, y, { turn: 20, size: 1.2, flip: true, alpha: 0.5 }, () => {
  /* 0, 0 is here now */
});
lookAt(c, 600, 300, 1.8, () => {
  /* the whole scene */
}); // closer
```

## People (`person.ts`, `poses.ts`)

```ts
const j = person(c, {
  x: 300, y: 470,        // the ground under the feet
  h: 210,                // height in px
  look: looks.you,       // you youGirl boy boyTwo boyThree girl girlTwo girlThree teacher teacherWoman guard cook
  pose: crouch,
  turn: 0,               // 0 looks right, 90 at us, 180 left, 270 we see the back; all between is right too
  mood: 'happy',         // plain oh angry sad
  t,                     // breathes, blinks
  inRight: (h) => torch(h, 26),            // in the right hand; x goes on along the arm
  hands: { right: [420, 380] },            // or: the hand goes to this point of the stage
  hip: [300, 420],                         // sits here instead of standing at y (chair, bike)
});
j.right; j.left; j.head; j.chest; j.hip; j.footR; j.footL   // where they are: put a ball there

team('#2f66c8', { number: '7' })          // jersey and track pants of a team
{ ...looks.boy, bag: '#8a5a3b', glasses: true }
```

**Still poses:** `stand ready crouch kneel sit sitFloor lie handsOnHips armsFolded sad cheer oneFistUp point wave carry onPhone shout push reachUp reachDown scoop`

**Steps** (they fit the way, so feet do not slide): `walk(steps(x - from, h))`, `run(steps(x - from, h, 'run'))`, `sneak(steps(x - from, h, 'sneak'))`. `x` must move with `ease.linear`.

**Actions**, 0..1 with the moment of the hit: `kick` 0.5, `throwOver` 0.55, `toss` 0.55, `bowl` 0.5, `smash` 0.5, `forehand` 0.5, `jumpShot` 0.6, `putDown` 0.55, `slam` 0.45, `dive`.

```ts
pose: kick(between(t, 1, 1.8, ease.linear)); // touches the ball at 1.4 s
pose: poses(t, [
  [0, stand],
  [0.6, crouch],
  [1.4, crouch],
  [1.8, reachUp],
]); // your own row
pose: upper(walk(k), carry); // legs of one, arms of the other
pose: change(stand, { armR: [90, 0, 5], lean: 10 }); // arm straight ahead: [swing, out, bend]
```

Swing: 0 hangs, 90 ahead, 180 up, -40 behind. Out: to the side. Bend: elbow or knee.

**From above:** `personAbove(c, { x, y, size: 56, look, pose, turn })`. `size` is the width of the shoulders; `turn` 0 right, 90 down the picture.

**Batsman** (`batting.ts`): bat and both hands together. Gives back the middle of the blade.

```ts
const [bx, by] = batsman(c, {
  x: 260,
  y: 450,
  h: 220,
  shot: 'drive',
  k: between(t, 1, 2, ease.linear),
  t,
});
// shots: drive loft pull block; 0.35 bat back, 0.55 meets the ball; flip: the ball comes from the left
```

**Hand, close up** (`hand.ts`), for boards, cards, papers, arm wrestling:

```ts
hand(c, {
  x,
  y,
  size: 140,
  turn: 200,
  shape: fingers.pinch,
  sleeve: '#1aa6b4',
}); // x, y is the wrist
// open rest fist point pinch grip flick; blendFingers(fingers.rest, fingers.flick, k); left, palm, hold
```

## Courts (`ground.ts`)

Metres: x to the right, y up, **z towards us**, 0, 0, 0 in the middle.

```ts
const cam = camera([0, 5, 14], [0, 0, 0], 45); // from where, to where, angle of the lens
court(c, cam, 'futsal', { color, around, net }); // cricket futsal basketball badminton tabletennis street yard
const [x, y] = cam.at(2, 0, -3);
person(c, { x, y, h: 1.75 * cam.px(2, 0, -3), look: team('#c03a3a') });
hoop(c, cam, -1, shaking);
stumps(c, x, y, 0.72 * cam.px(0, 0, 9), out);
cam.stripe(c, [0, 0, 0], [2, 0, 4], ink.yellow, 0.1);
cam.arc(c, 0, 0, 3, ink.white);

const cam = plan({ metres: 30, turned: true }); // straight from above: use personAbove
```

`COURTS.futsal` is [half width, half length]. `camera` puts sky where the ground ends: call `sky(c, 'day', t, horizon)` first.

## Places (`places.ts`)

```ts
sky(c, 'day', t, 392); // day evening night rain fog; the last is the horizon
hills(c, 392, '#8dbf9a', 5, 46);
land(c, 390, '#79b560');
rain(c, t);
mist(c, t);
cloud(c, x, y, 40);
room(c, { floor: 400, wall, tiles, window: true, board: true });
tableTop(c, '#8a5a3b'); // close up, from above
spotlight(c, x, y, 120, 0.5);
```

## Things (`things.ts`)

x, y is the ground under it, unless something else is said.

```ts
ball(c, 'football', x, y, 12, spin); // tennis cricket football basketball pingpong shuttle paper; middle
trail(c, (s) => wayOfTheBall(s), t, 12); // before the ball: its way as a function of time
bat(h, 90);
racket(h, 90, 'tabletennis');
torch(h, 26);
megaphone(h, 40); // in inRight
paper(c, x, y, 90, { mark: 'A+', turn: 5 });
cup(c, x, y, 40, t);
phone(c, x, y, 50, { screen: (g) => {} });
book(c, x, y, 60);
crate(c, x, y, 60);
table(c, x, y, 200, 90);
chair(c, x, y, 60);
computer(c, x, y, 150, (g) => {});
tree(c, x, y, 220, { kind: 'tall', t });
building(c, x, y, 360, 230, { name: 'F', floors: 3, bays: 5, lit: 0.6 }); // x left
car(c, x, y, 220, { way: x });
carAbove(c, x, y, 90, { kind: 'bike', turn: 90 });
beam(c, x, y, 0, 260);
bike(c, x, y, 170, { way: x });
person(c, { x, y, h: 190, ...bikeSeat(x, y, 170) }); // rides it
```

## Signs (`signs.ts`)

```ts
path(
  c,
  [
    [100, 400],
    [300, 300],
    [600, 420],
  ],
  { t, show: between(t, 0, 1), color: ink.yellow, head: true },
);
const [x, y] = curveAt(points, k); // a ball along the same line
arrow(c, [100, 300], [300, 300], { bow: 40 });
pointer(c, x, y, t);
ring(c, x, y, 50, t);
ring(c, x, y, 40, t, { flat: 1 });
aim(c, x, y, k);
timingBar(c, {
  x: 480,
  y: 90,
  at: k,
  from: 0.6,
  to: 0.8,
  hit: pop(t, 2),
  words: 'press in the green',
});
meter(c, {
  x,
  y,
  value: 0.6,
  color: ink.red,
  mark: 0.8,
  words: 'power',
  upright: true,
});
timer(c, x, y, 34, left);
countDots(c, x, y, 4, 2);
speech(c, 'Kaun hai?', j.head[0], j.head[1] - 14, { show: during(t, 1, 3) });
waves(c, x, y, t, { to: 0 }); // sound to the right
stamp(c, 'tick', x, y, pop(t, 2));
stamp(c, 'cross', x, y, pop(t, 1) * (1 - between(t, 1.8, 2)));
burst(c, x, y, between(t, 1, 1.4));
dust(c, x, y, between(t, 1, 1.6));
sparkle(c, x, y, 60, t);
confetti(c, t, 3);
shoutOut(c, 'Out!', 480, 200, during(t, 2, 3));
board(c, '12 : 8', 480, 50);
mouse(c, x, y, { left: during(t, 1, 2, 0.05), moved: [20, 0] });
keycap(c, 'E', x, y, { down: pressed(t, [[1, 2]]) });
```

## Before you say it is finished

Look at `id=<game>` and at least two large pictures of every step. Ask: do I know without the text what to do? Is anything cut off, too small, or in front of something important? Do feet slide or does a ball jump? Would I like to see it?
