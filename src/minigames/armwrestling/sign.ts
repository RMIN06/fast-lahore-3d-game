import { FONT } from '../free/tag';
import type { Hit, Round } from './rules';

// The sign over the hands: who is ahead, what to do now and how much strength
// is left. It shows the numbers of the round and nothing invented. Drawn on
// one canvas, only when something in it has changed.

export const SIGN = { w: 640, h: 268 } as const;
/** Width in a picture of 720 lines (px); a bigger picture gets a bigger sign. */
export const WIDE_AT_720 = 296;
/** Smallest letters on the canvas (px). */
export const LETTERS = 34;

export interface Reading {
  /** −1 your hand is on the table … 1 the other one is. */
  lean: number;
  /** Your strength, 0..1. */
  mine: number;
  /** What is left of the other one's push, 0..1; it fills while it warns. */
  theirs: number;
  word: 'PUSH' | 'HOLD' | '';
  /** The moment to push, or the button is held. */
  lit: boolean;
  /** How the last push went: a line of its own for a moment. */
  hit: Hit | undefined;
}

/** What the sign has to say about a round. */
export function read(
  round: Round,
  playing: boolean,
  holding: boolean,
): Reading {
  const { beat, opponent: o } = round;
  const hold = beat.kind === 'hold';
  return {
    lean: round.lean,
    mine: round.strength,
    theirs:
      !playing || !hold
        ? 0
        : round.attacked
          ? Math.max(0, 1 - (beat.t - beat.at) / o.seconds)
          : Math.min(1, beat.t / beat.at),
    word: !playing || beat.kind === 'rest' ? '' : hold ? 'HOLD' : 'PUSH',
    lit: hold
      ? holding
      : beat.kind === 'push' &&
        !beat.hit &&
        Math.abs(beat.t - beat.at) <= o.good,
    hit: playing && beat.kind === 'push' ? beat.hit : undefined,
  };
}

/** The same key: the picture on the canvas is still right. */
export const keyOf = (r: Reading, line: string, name: string) =>
  [
    Math.round(r.lean * 90),
    Math.round(r.mine * 60),
    Math.round(r.theirs * 40),
    r.word,
    r.lit,
    r.hit,
    line,
    name,
  ].join('|');

// The colours of the campus interface (src/ui/look.css): a canvas has no variables.
export const GREEN = '#8cf066',
  BLUE = '#3fdcd2',
  RED = '#ff7d94';
const PAPER = '#fff7ea',
  DIM = '#fff7ea33',
  DUSK = '#1d1335';
const DIAL = {
  x: 320,
  y: 212,
  r: 176,
  from: Math.PI * 1.17,
  to: Math.PI * 1.83,
};

/** Where the needle stands: your side is on the left. */
export const needle = (lean: number) =>
  (DIAL.from + DIAL.to) / 2 -
  (Math.max(-1, Math.min(1, lean)) * (DIAL.to - DIAL.from)) / 2;

export function drawSign(
  c: CanvasRenderingContext2D,
  r: Reading,
  line: string,
  name: string,
  colours: readonly [mine: string, theirs: string],
  /** Friends: only who sits on which side, no bars. */
  sides?: readonly [mine: string, theirs: string],
) {
  const { w, h } = SIGN;
  c.beginPath();
  c.roundRect(3, 3, w - 6, h - 6, 30);
  c.fillStyle = `${DUSK}d9`;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = r.word === 'PUSH' && r.lit ? GREEN : '#fff7ea40';
  c.stroke();

  // The arc: the part of whoever is ahead is filled from the middle.
  const now = needle(r.lean),
    middle = needle(0);
  const arc = (from: number, to: number, color: string, wide: number) => {
    c.beginPath();
    c.arc(DIAL.x, DIAL.y, DIAL.r, Math.min(from, to), Math.max(from, to));
    c.lineWidth = wide;
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.stroke();
  };
  arc(DIAL.from, DIAL.to, DIM, 20);
  if (Math.abs(r.lean) > 0.01)
    arc(middle, now, colours[r.lean > 0 ? 0 : 1], 20);
  c.beginPath();
  c.arc(
    DIAL.x + Math.cos(now) * DIAL.r,
    DIAL.y + Math.sin(now) * DIAL.r,
    19,
    0,
    Math.PI * 2,
  );
  c.fillStyle = PAPER;
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = DUSK;
  c.stroke();

  c.textBaseline = 'middle';
  c.textAlign = 'center';
  const fit = (text: string, size: number, room: number, weight = 700) => {
    let s = size;
    do c.font = `${weight} ${s}px ${FONT}`;
    while (c.measureText(text).width > room && (s -= 1) > LETTERS);
  };
  if (r.word) {
    fit(r.word, 74, 230);
    c.fillStyle = r.word === 'PUSH' ? GREEN : BLUE;
    c.globalAlpha = r.lit || r.word === 'HOLD' ? 1 : 0.72;
    c.fillText(r.word, DIAL.x, 102);
    c.globalAlpha = 1;
  }
  if (line) {
    fit(line, r.word ? 36 : 40, 300, 600);
    c.fillStyle =
      r.hit === 'early' || r.hit === 'late' ? RED : r.hit ? GREEN : PAPER;
    c.fillText(line, DIAL.x, r.word ? 160 : 156);
  }

  // Two short bars: strength in your colour, the push in theirs.
  const bar = (
    x: number,
    label: string,
    v: number,
    color: string,
    right: boolean,
  ) => {
    const wide = 270;
    c.textAlign = right ? 'right' : 'left';
    fit(label, LETTERS, wide, 600);
    c.fillStyle = PAPER;
    c.fillText(label, right ? x + wide : x, 204);
    c.beginPath();
    c.roundRect(x, 226, wide, 18, 9);
    c.fillStyle = DIM;
    c.fill();
    if (v < 0.02) return;
    const long = Math.max(18, wide * v);
    c.beginPath();
    c.roundRect(right ? x + wide - long : x, 226, long, 18, 9);
    c.fillStyle = color;
    c.fill();
  };
  if (sides) {
    c.fillStyle = PAPER;
    c.textAlign = 'left';
    fit(sides[0], 40, 270, 600);
    c.fillText(sides[0], 26, 222);
    c.textAlign = 'right';
    fit(sides[1], 40, 270, 600);
    c.fillText(sides[1], w - 26, 222);
    return;
  }
  bar(26, 'Your strength', r.mine, r.mine < 0.3 ? RED : colours[0], false);
  bar(w - 296, `${name}’s push`, r.theirs, colours[1], true);
}
