/**
 * Kites the way a patang flies: it goes where its nose points while the line is
 * pulled, and hangs loose, turns easily and drifts away while line is given.
 * Lines that cross saw at each other; the one that runs faster cuts. Pure rules.
 *
 * A kite is described from the hand that holds it: `side` is the angle to the
 * right of the wind, `up` the angle over the ground (radians), `line` metres.
 */
export interface Kite {
  side: number;
  up: number;
  line: number;
  /** Where the nose points: 0 up, positive to the right (radians). */
  nose: number;
  /** Speed to the right and upwards on the sphere of the line (m/s). */
  vs: number;
  vu: number;
  /** Speed of the line through the fingers: negative while pulling in (m/s). */
  run: number;
  /** 0 slack .. 1 as much as the line can take. */
  tension: number;
  /** Seconds over the limit. */
  strain: number;
  /** What is left of the line, 1 .. 0. */
  health: number;
}
export interface Hands {
  /** -1 left .. 1 right */
  turn: number;
  pull: boolean;
  give: boolean;
}
export const REST: Hands = { turn: 0, pull: false, give: false };

export const LINE = { least: 24, most: 78 } as const;
/** Below this height a kite touches the ground (m). */
export const GROUND = 2.5;
/** Seconds a line stands too much pull. */
export const SNAP_S = 1.1;
/** The wind the kites are made for (m/s). */
const WIND = 6;
const PULL_SPEED = 9.5,
  CRUISE = 2,
  TURN = { pull: 1.5, free: 2.6, give: 3.6 } as const;

export const newKite = (side = 0, up = 0.75, line = 42): Kite => ({
  side,
  up,
  line,
  nose: 0,
  vs: 0,
  vu: 0,
  run: 0,
  tension: 0.3,
  strain: 0,
  health: 1,
});
export const heightOf = (k: Pick<Kite, 'line' | 'up'>) =>
  k.line * Math.sin(k.up);

const ease = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

/** Wind in gusts: calm, then a push for some seconds. Smooth and without end. */
export const windAt = (t: number, base = WIND): number =>
  base *
  (1 +
    0.16 * Math.sin(t * 0.37) +
    0.11 * Math.sin(t * 0.91 + 1.3) +
    0.3 * Math.max(0, Math.sin(t * 0.23 + 0.6)) ** 6);

export type KiteEvent = 'snap' | 'ground' | undefined;

/** One frame of flying. `skill` scales how fast somebody turns (1: the player). */
export function fly(
  k: Kite,
  hands: Hands,
  wind: number,
  dt: number,
  skill = 1,
): KiteEvent {
  // At the edge of the wind a kite has no force left.
  const edge = Math.max(0, Math.cos(k.side * 1.15));
  const force = Math.min(1.5, wind / WIND) * (0.25 + 0.75 * edge);
  const { pull } = hands,
    give = hands.give && !pull && k.line < LINE.most;
  const rate = pull ? TURN.pull : give ? TURN.give : TURN.free;
  k.nose += hands.turn * rate * skill * dt;
  // Left alone the bridle lifts the nose again; a pull keeps the direction.
  if (!pull) k.nose -= Math.sin(k.nose) * (hands.turn ? 0.3 : 1.1) * dt;
  k.nose = Math.atan2(Math.sin(k.nose), Math.cos(k.nose));
  const speed = pull ? PULL_SPEED * force : give ? 0.6 : CRUISE * force;
  let ws = Math.sin(k.nose) * speed,
    wu = Math.cos(k.nose) * speed;
  // Its weight, and the wind that carries it back into its middle.
  wu -= give ? 1.9 : Math.max(0, 0.85 - force) * 5;
  ws -= Math.sin(k.side) * 1.6 * force;
  // Overhead the wind blows along the paper.
  if (k.up > 1.05) wu -= (k.up - 1.05) * 26;
  k.vs = ease(k.vs, ws, pull ? 4.2 : 2.6, dt);
  k.vu = ease(k.vu, wu, pull ? 4.2 : 2.6, dt);
  k.run = ease(
    k.run,
    pull && k.line > LINE.least ? -3.4 : give ? 7.5 : 0,
    8,
    dt,
  );
  k.line = Math.max(LINE.least, Math.min(LINE.most, k.line + k.run * dt));
  k.side += (k.vs * dt) / (k.line * Math.max(0.3, Math.cos(k.up)));
  k.up += (k.vu * dt) / k.line;
  k.side = Math.max(-1.15, Math.min(1.15, k.side));
  const quick = Math.hypot(k.vs, k.vu) / PULL_SPEED;
  const want = give
    ? 0.08
    : 0.3 * force + (pull ? 0.36 * force * force + 0.12 * quick : 0);
  k.tension = ease(k.tension, Math.min(1.25, want), pull ? 2.4 : 5, dt);
  k.strain = Math.max(0, k.strain + (k.tension > 0.93 ? dt : -dt * 1.5));
  if (k.strain > SNAP_S) return 'snap';
  return heightOf(k) < GROUND ? 'ground' : undefined;
}

/** Lower than this somebody should do something about it (m). */
const LOW = 8;
/** What the keys do for a kite right now, in words for the screen. */
export function handsNow(
  k: Kite,
  touching: boolean,
): (readonly [key: string, does: string])[] {
  const turn = 'A D',
    pull = 'W or click',
    give = 'S or right click';
  if (k.tension > 0.93) return [[`Let go of ${pull}`, 'before it snaps!']];
  const empty = k.line > LINE.most - 3;
  if (touching)
    return empty
      ? [[pull, 'pull: cut the line!']]
      : [
          [give, 'give fast: it cuts!'],
          [pull, 'or pull hard'],
        ];
  if (heightOf(k) < LOW)
    return Math.cos(k.nose) > 0.5
      ? [[pull, 'pull it up, quick!']]
      : [[turn, 'turn the nose up!']];
  return [
    [turn, 'turn the nose'],
    [pull, empty ? 'pull the line in' : 'pull: shoots ahead'],
    ...(empty ? [] : [[give, 'give line: turns fast'] as const]),
  ];
}

/** A point of the line seen along the wind: metres to the right and up. */
export const flat = (
  hand: number,
  k: Pick<Kite, 'side' | 'up' | 'line'>,
): [number, number] => [
  hand + k.line * Math.cos(k.up) * Math.sin(k.side),
  k.line * Math.sin(k.up),
];

/**
 * Do two lines cross? `handA` and `handB` are metres to the right. Returns how
 * far up each line, 0..1, or undefined.
 */
export function crossing(
  handA: number,
  a: Kite,
  handB: number,
  b: Kite,
): { a: number; b: number } | undefined {
  const [ax, ay] = flat(handA, a),
    [bx, by] = flat(handB, b);
  const rx = ax - handA,
    sx = bx - handB,
    d = rx * by - ay * sx;
  if (Math.abs(d) < 1e-6) return undefined;
  const q = handB - handA;
  const t = (q * by) / d,
    u = (q * ay) / d;
  return t > 0.12 && t <= 1 && u > 0.12 && u <= 1 ? { a: t, b: u } : undefined;
}

/**
 * How much a line saws (share of the other line per second): one that runs, and
 * better a tight one. But a tight line also parts sooner (`saw`): both ways of
 * fighting, pulling and giving, can win.
 */
export const bite = (k: Kite) =>
  (0.03 + 0.031 * (Math.abs(k.run) + 0.32 * Math.hypot(k.vs, k.vu))) *
  (0.45 + 0.7 * k.tension);
/** Lines that touch wear each other down; a tight line parts sooner. */
export function saw(a: Kite, b: Kite, dt: number, edgeA = 1, edgeB = 1): void {
  a.health = Math.max(
    0,
    a.health - bite(b) * edgeB * (0.7 + 0.6 * a.tension) * dt,
  );
  b.health = Math.max(
    0,
    b.health - bite(a) * edgeA * (0.7 + 0.6 * b.tension) * dt,
  );
}

export interface Rival {
  name: string;
  /** Turning speed against the player's. */
  turn: number;
  /** Share of the time in a crossing in which the line runs. */
  fierce: number;
  /** Sharpness of the line. */
  edge: number;
  /** Seconds between two decisions. */
  think: number;
  /** Seconds until the first attack, and between attacks. */
  calm: number;
  boast: string;
  beaten: string;
}
export const RIVALS: readonly Rival[] = [
  {
    name: 'Bunty',
    turn: 0.5,
    fierce: 0.12,
    edge: 0.55,
    think: 0.9,
    calm: 9,
    boast: 'My first Basant! Go easy, haan?',
    beaten: 'Arre! That was my favourite kite!',
  },
  {
    name: 'Mehru',
    turn: 0.8,
    fierce: 0.3,
    edge: 0.7,
    think: 0.45,
    calm: 6,
    boast: 'I have cut five today. You are six.',
    beaten: 'Wah! Not bad at all.',
  },
  {
    name: 'Ustad Kaka',
    turn: 1.05,
    fierce: 0.5,
    edge: 0.8,
    think: 0.22,
    calm: 4,
    boast: 'Forty years of Basant, beta. Come.',
    beaten: 'Shabash! Now you are the ustad.',
  },
];

export interface Mind {
  next: number;
  hands: Hands;
  /** Seconds until the next attack. */
  calm: number;
  attack: number;
}
export const newMind = (r: Rival): Mind => ({
  next: 0,
  hands: { ...REST },
  calm: r.calm,
  attack: 0,
});

/** One attack lasts this long (s). */
const ATTACK_S = 8;
/** What a rival does: hover on the own side, then sweep over the player's line. */
export function decide(
  r: Rival,
  mind: Mind,
  own: Kite,
  ownHand: number,
  other: Kite,
  otherHand: number,
  touching: boolean,
  dt: number,
  random: () => number,
): Hands {
  mind.next -= dt;
  mind.calm -= dt;
  mind.attack -= dt;
  if (mind.next > 0) return mind.hands;
  mind.next = r.think * (0.7 + 0.6 * random());
  const h = mind.hands;
  if (touching) {
    // In the crossing: pull or give, whoever stands still loses.
    const runs = random() < r.fierce;
    const tight = own.tension > 0.86;
    h.pull = runs && !tight && random() < 0.6;
    h.give = runs && !h.pull;
    h.turn = 0;
    return h;
  }
  const away = Math.sign(ownHand - otherHand) || 1;
  if (mind.calm <= 0 && mind.attack <= 0) {
    mind.attack = ATTACK_S;
    mind.calm = ATTACK_S + r.calm * (0.6 + 0.8 * random());
  }
  const [ox, oy] = flat(otherHand, other),
    [x, y] = flat(ownHand, own);
  // Attack: to the far side of the player's kite, a little lower than it.
  const gx = mind.attack > 0 ? ox - away * 9 : ownHand + away * 5,
    gy = mind.attack > 0 ? Math.max(12, oy - 4) : Math.max(20, oy + 2);
  const want = Math.atan2(gx - x, gy - y);
  const off = Math.atan2(Math.sin(want - own.nose), Math.cos(want - own.nose));
  h.turn = Math.abs(off) < 0.15 ? 0 : Math.sign(off);
  const far = Math.hypot(gx - x, gy - y);
  const low = heightOf(own) < 9;
  h.pull =
    far > 3 &&
    Math.abs(off) < (mind.attack > 0 ? 0.6 : 0.35) &&
    own.tension < 0.88 &&
    !(low && Math.cos(own.nose) < 0);
  if (low && Math.abs(own.nose) < 0.8) h.pull = own.tension < 0.9;
  // Pulling shortens the line: whoever wants to get there needs enough of it.
  const reach = Math.hypot(gx - ownHand, gy) + 3;
  h.give = own.line < Math.min(reach, LINE.most) && !low;
  if (h.give) h.pull = false;
  return h;
}

export const KITES = 3;
/** 100 for a cut, up to 50 more for a line that is still good. */
export const cutPoints = (health: number) => 100 + Math.round(50 * health);
export const starsOf = (cuts: number, left: number): 0 | 1 | 2 | 3 =>
  cuts === 3 ? (left === KITES ? 3 : 2) : cuts > 0 ? 1 : 0;
