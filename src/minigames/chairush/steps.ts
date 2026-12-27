import { panStage, TIME } from './rules';
import type { Food, Pan, Tea } from './rules';

// What tea and bread look like at every step, as numbers: the counter paints
// with them, the tests ask whether two neighbouring steps can be told apart.

type RGB = number;
export const TEA_COLOR: Record<Tea, RGB> = {
  chai: 0xbb7434,
  karak: 0x6e3010,
  pheeki: 0xe2b984,
};
export const SAUCER: Record<Tea, RGB> = {
  chai: 0xf2efe6,
  karak: 0xc33a26,
  pheeki: 0x3f8f5a,
};
export const ENAMEL = 0x1b2024,
  MILK = 0xfdf9ee,
  /** Brown that runs out of the leaves into the cold milk. */
  STREAK = 0x8a5226,
  OVER = 0x2a130a;

export type PanStep = 'empty' | 'milk' | 'leaves' | 'heats' | 'boils' | 'over';
export const panStep = (p: Pan): PanStep => {
  const s = panStage(p);
  if (s === 'burnt') return 'over';
  if (s === 'ready') return 'boils';
  if (s === 'raw') return 'heats';
  return p.milk ? (p.leaves ? 'leaves' : 'milk') : 'empty';
};
/** The word on the pot. */
export const PAN_WORD: Record<PanStep, string> = {
  empty: '',
  milk: 'milk',
  leaves: '+ leaves',
  heats: 'wait',
  boils: 'pour!',
  over: 'too late',
};
export const panWord = (p: Pan) => {
  const step = panStep(p);
  return step === 'leaves' && p.leaves > 1 ? '2 leaves' : PAN_WORD[step];
};

/** Share of the milk that brown streaks cover while it is cold. */
export const STREAKS = 0.45;
const part = (a: RGB, b: RGB, s: number, t: number) => {
  const x = (a >> s) & 255;
  return Math.round(x + (((b >> s) & 255) - x) * t) << s;
};
export const mixed = (a: RGB, b: RGB, t: number): RGB =>
  part(a, b, 16, t) | part(a, b, 8, t) | part(a, b, 0, t);
/** Colour of the tea without its streaks. */
export function teaColor(p: Pan, tea: Tea | undefined): RGB {
  if (panStep(p) === 'over') return OVER;
  const done = p.lit && p.leaves ? Math.min(1, p.heat / TIME.boil) : 0;
  return mixed(MILK, TEA_COLOR[tea ?? (p.leaves > 1 ? 'karak' : 'chai')], done);
}
/** What the eye sees from a distance at this step. */
export function panColor(step: PanStep, tea: Tea = 'chai'): RGB {
  if (step === 'empty') return ENAMEL;
  if (step === 'milk') return MILK;
  if (step === 'leaves') return mixed(MILK, STREAK, STREAKS);
  if (step === 'over') return OVER;
  return step === 'boils' ? TEA_COLOR[tea] : mixed(MILK, TEA_COLOR[tea], 0.5);
}

/** How well done one face of the bread is: 0 dough, 1 golden, 2 coal. */
export type Bread = { top: number; under: number };
const done = (t: number) =>
  t < TIME.side
    ? t / TIME.side
    : t < TIME.sideBurnt
      ? 1 + 0.35 * ((t - TIME.side) / (TIME.sideBurnt - TIME.side)) ** 2
      : 2;
/** `top` is the face one sees. The side that lies down cooks. */
export function breadOf(g: { side: 0 | 1; t: number }, out: Bread): Bread {
  const now = done(g.t);
  if (g.side) {
    // The face from before goes on browning a little.
    out.top = now >= 2 ? 2 : 1 + 0.6 * (now - 1) * Number(now > 1);
    out.under = now;
  } else {
    // Heat comes through: the raw face stays pale, until it is too late.
    out.top = now >= 2 ? 1.7 : 0.22 * Math.min(1, now);
    out.under = now;
  }
  return out;
}
export const DOUGH = 0xfaf0d6,
  GOLD = 0xdf9a3c,
  SPOT = 0x7c3d14,
  COAL = 0x17100d;
export const breadColor = (done: number): RGB =>
  done < 1
    ? mixed(DOUGH, GOLD, done)
    : mixed(GOLD, COAL, Math.min(1, done - 1));

/** The word at the griddle and at the oil. */
export const breadWord = (g: { side: 0 | 1; t: number }) =>
  g.t >= TIME.sideBurnt
    ? 'burnt'
    : g.t < TIME.side
      ? 'wait'
      : g.side
        ? 'take!'
        : 'turn!';
export const oilWord = (t: number) =>
  t >= TIME.samosaBurnt ? 'burnt' : t < TIME.samosa ? 'wait' : 'lift!';

/** Distance of two colours, 0 … 441. */
export function apart(a: RGB, b: RGB): number {
  const d = (s: number) => ((a >> s) & 255) - ((b >> s) & 255);
  return Math.hypot(d(16), d(8), d(0));
}

/** Food on the shelf and the ledge is a little larger than life. */
export const GROWN: Record<Food, number> = {
  chai: 1.35,
  karak: 1.35,
  pheeki: 1.35,
  samosa: 1.2,
  paratha: 1,
  drink: 1,
};
/** How far it reaches from its middle (m). */
export const REACH: Record<Food, number> = {
  chai: 0.05 * GROWN.chai,
  karak: 0.05 * GROWN.karak,
  pheeki: 0.05 * GROWN.pheeki,
  samosa: 0.07 * GROWN.samosa,
  paratha: 0.095 * GROWN.paratha,
  drink: 0.029,
};
