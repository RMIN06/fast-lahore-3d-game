import { panStage, teaIn, TIME } from './rules';
import type { Counter, Food } from './rules';

type Line = readonly [key: string, does: string];

/** In this order they stand on the sign, so that lines do not jump about. */
const ORDER = ['U / I / O / P', '1–4', 'Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D'];
const place = (key: string) => {
  const i = ORDER.indexOf(/^\d/.test(key) ? '1–4' : key);
  return i < 0 ? ORDER.length : i;
};

/**
 * The keys that bring one further at this moment, at most six: what is urgent
 * first, then what somebody waits for, then the next cup of tea.
 */
export function keysNow(c: Counter): Line[] {
  const all: Line[] = [];
  const { menu } = c.day;
  // What is still to be made: orders without what stands on the shelf.
  const open = new Map<Food, number>();
  for (const who of c.customers)
    if (who.state === 'waiting')
      who.order.forEach((f, i) => {
        if (!who.given[i]) open.set(f, (open.get(f) ?? 0) + 1);
      });
  const serve = c.customers
    .filter(
      (who) =>
        who.state === 'waiting' &&
        who.order.some((f, i) => !who.given[i] && c.shelf.includes(f)),
    )
    .map((who) => who.place + 1)
    .sort();
  for (const f of c.shelf) if (f) open.set(f, (open.get(f) ?? 0) - 1);
  const wanted = (f: Food) => (open.get(f) ?? 0) > 0;

  if (c.paying) all.push(['U / I / O / P', 'give 10, 20, 50, 100']);
  if (
    c.pans.some((p) => panStage(p) === 'burnt' || (p.lit && !teaIn(p))) ||
    (c.oil && c.oil.t >= TIME.samosaBurnt) ||
    (c.griddle && c.griddle.t >= TIME.sideBurnt)
  )
    all.push(['X', 'throw it away']);
  if (serve.length) all.push([serve.join(' / '), 'hand it over']);
  c.pans.forEach((p, i) => {
    if (panStage(p) === 'ready' && teaIn(p))
      all.push([i ? 'T' : 'R', 'pour the tea']);
  });
  const { oil, griddle } = c;
  if (oil && oil.t >= TIME.samosa && oil.t < TIME.samosaBurnt)
    all.push(['A', 'lift the samosas']);
  if (griddle && griddle.t >= TIME.side && griddle.t < TIME.sideBurnt)
    all.push(['S', griddle.side ? 'take the paratha' : 'turn the paratha']);
  if (wanted('drink')) all.push(['D', 'take a cold drink']);
  if (!oil && wanted('samosa')) all.push(['A', 'fry two samosas']);
  if (!griddle && wanted('paratha')) all.push(['S', 'bake a paratha']);

  // The pan that is being filled.
  const at = c.open;
  if (at !== undefined) {
    const p = c.pans[at]!,
      tea = teaIn(p);
    if (tea && menu.includes(tea))
      all.push([at ? 'T' : 'R', 'light the flame']);
    if (!p.milk) all.push(['Q', 'milk']);
    if (!p.leaves) all.push(['W', 'leaves']);
    else if (p.leaves === 1 && wanted('karak') && !wanted('chai'))
      all.push(['W', 'more leaves: karak']);
    if (!p.sugar && !(wanted('pheeki') && !wanted('chai') && !wanted('karak')))
      all.push(['E', 'sugar']);
  }
  return all.slice(0, 6).sort((a, b) => place(a[0]) - place(b[0]));
}
