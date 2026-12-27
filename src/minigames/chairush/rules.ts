// Chai rush, the rules without pictures: pans, oil, griddle, what stands ready,
// who waits for what, and the money. Time in seconds, money in rupees.

export const TEAS = ['chai', 'karak', 'pheeki'] as const;
export type Tea = (typeof TEAS)[number];
export type Food = Tea | 'samosa' | 'paratha' | 'drink';

/** Invented prices. Everything is a multiple of ten. */
export const PRICE: Record<Food, number> = {
  chai: 50,
  karak: 60,
  pheeki: 50,
  samosa: 30,
  paratha: 70,
  drink: 80,
};
export const NAME: Record<Food, string> = {
  chai: 'chai',
  karak: 'karak chai',
  pheeki: 'chai without sugar',
  samosa: 'samosa',
  paratha: 'paratha',
  drink: 'cold drink',
};
export const CASH = [10, 20, 50, 100] as const;
export type Cash = (typeof CASH)[number];

export const TIME = {
  /** Milk tea comes to the boil, and then rises over the edge. */
  boil: 5.5,
  over: 16,
  samosa: 5,
  samosaBurnt: 12,
  /** One side of the paratha. */
  side: 3.2,
  sideBurnt: 8.5,
} as const;
/** One pan fills this many cups; one basket holds this many samosas. */
export const CUPS = 2,
  BASKET = 2,
  /** Places on the shelf. */
  SHELF = 8,
  PLACES = 4;

export interface Pan {
  milk: boolean;
  leaves: number;
  sugar: boolean;
  lit: boolean;
  /** Seconds over the flame. */
  heat: number;
  /** Cups still in it once it is ready. */
  cups: number;
}
export type Stage = 'raw' | 'ready' | 'burnt';

/** What the customers are like. */
export type Quirk =
  'hurry' | 'changes' | 'exact' | 'bignote' | 'story' | 'team';
export interface Guest {
  id: string;
  name: string;
  quirk?: Quirk;
  /** Orders this whenever it is on the menu. */
  likes?: Food;
}
export interface Customer {
  guest: Guest;
  place: number;
  order: Food[];
  given: boolean[];
  /** Seconds left, and how many there were. */
  patience: number;
  most: number;
  state: 'coming' | 'waiting' | 'paying' | 'gone';
  /** Until they stand at the counter. */
  coming: number;
  paid: number;
  due: number;
  back: number;
  /** Has thought of something else already. */
  changed: boolean;
  happy?: boolean;
}

export interface Day {
  name: string;
  seconds: number;
  /** Seconds between customers, at the start and at the end of the day. */
  gap: readonly [number, number];
  menu: readonly Food[];
  /** Most things in one order. */
  most: number;
  patience: number;
  goal: number;
  tip: string;
}
export const DAYS: readonly Day[] = [
  {
    name: 'Monday',
    seconds: 80,
    gap: [11, 8.5],
    menu: ['chai', 'drink'],
    most: 2,
    patience: 52,
    goal: 450,
    tip: 'Milk, one spoon of leaves, sugar, then light the flame. Cold drinks are ready at once.',
  },
  {
    name: 'Tuesday',
    seconds: 85,
    gap: [10, 7.5],
    menu: ['chai', 'samosa', 'drink'],
    most: 2,
    patience: 48,
    goal: 550,
    tip: 'New: samosas. Two go into the oil at once. Lift them when they are golden.',
  },
  {
    name: 'Wednesday',
    seconds: 90,
    gap: [9, 7],
    menu: ['chai', 'karak', 'samosa', 'drink'],
    most: 3,
    patience: 46,
    goal: 750,
    tip: 'New: karak chai. The same, with two spoons of leaves.',
  },
  {
    name: 'Thursday',
    seconds: 95,
    gap: [8.5, 6.2],
    menu: ['chai', 'karak', 'samosa', 'paratha', 'drink'],
    most: 3,
    patience: 44,
    goal: 950,
    tip: 'New: parathas. Turn them once, before the first side burns.',
  },
  {
    name: 'Friday',
    seconds: 100,
    gap: [7.5, 5.2],
    menu: ['chai', 'karak', 'pheeki', 'samosa', 'paratha', 'drink'],
    most: 3,
    patience: 42,
    goal: 1150,
    tip: 'Everybody is here. Pheeki chai is chai without sugar. Deep breath, and good luck!',
  },
];

export type Event =
  | { kind: 'comes' | 'orders' | 'changes' | 'angry' | 'thanks'; who: Customer }
  | { kind: 'gives'; who: Customer; food: Food; from: number; index: number }
  | { kind: 'pays'; who: Customer }
  | { kind: 'coin'; who: Customer; value: Cash }
  | { kind: 'toomuch'; who: Customer }
  | { kind: 'boils' | 'overflows'; pan: number }
  | { kind: 'golden' | 'burnt'; what: 'samosa' | 'paratha' }
  | { kind: 'turn' };

const emptyPan = (): Pan => ({
  milk: false,
  leaves: 0,
  sugar: false,
  lit: false,
  heat: 0,
  cups: 0,
});

/** Which tea is in the pan; undefined for a mixture nobody asks for. */
export function teaIn(p: Pan): Tea | undefined {
  if (!p.milk) return undefined;
  if (p.sugar)
    return p.leaves === 1 ? 'chai' : p.leaves === 2 ? 'karak' : undefined;
  return p.leaves === 1 ? 'pheeki' : undefined;
}
export const panStage = (p: Pan): Stage | 'cold' =>
  !p.lit
    ? 'cold'
    : p.heat >= TIME.over
      ? 'burnt'
      : p.heat >= TIME.boil
        ? 'ready'
        : 'raw';

export class Counter {
  readonly pans: [Pan, Pan] = [emptyPan(), emptyPan()];
  /** Samosas in the oil. */
  oil?: { n: number; t: number };
  griddle?: { side: 0 | 1; t: number };
  readonly shelf: (Food | undefined)[] = Array.from({ length: SHELF });
  readonly customers: Customer[] = [];
  clock = 0;
  earned = 0;
  tips = 0;
  served = 0;
  lost = 0;
  /** Served one after the other without losing anybody. */
  row = 0;
  bestRow = 0;
  private next = 1.2;
  private recent: string[] = [];
  private readonly events: Event[] = [];

  constructor(
    readonly day: Day,
    private readonly guests: readonly Guest[],
    private readonly random: () => number,
    /** Nobody loses patience. */
    readonly calm = false,
    /** What they pay with; apart from `random`, it does not change who comes next. */
    private readonly coins = random,
  ) {}

  /** What happened since the last call. */
  take(): Event[] {
    return this.events.splice(0);
  }
  get left() {
    return Math.max(0, this.day.seconds - this.clock);
  }
  /** Shut, and everybody has gone. */
  get over() {
    return this.left === 0 && this.customers.length === 0;
  }
  get income() {
    return this.earned + this.tips;
  }
  at(place: number): Customer | undefined {
    return this.customers.find((c) => c.place === place && c.state !== 'gone');
  }
  /** What is heard at the counter changes how long the others wait. */
  mood(by: number) {
    for (const c of this.customers)
      c.patience = Math.max(1, Math.min(c.most, c.patience + by));
  }
  /** The one whose change is being counted. */
  get paying(): Customer | undefined {
    return this.customers.find((c) => c.state === 'paying');
  }

  // ---------------------------------------------------------------- cooking

  /** The pan things go into: the first that is not on the flame yet. */
  get open(): number | undefined {
    const i = this.pans.findIndex(
      (p) => !p.lit && (p.milk || p.leaves || p.sugar),
    );
    if (i >= 0) return i;
    const free = this.pans.findIndex((p) => !p.lit);
    return free < 0 ? undefined : free;
  }
  add(what: 'milk' | 'leaves' | 'sugar', pan = this.open): string | undefined {
    if (pan === undefined) return 'Both pans are on the flame.';
    const p = this.pans[pan]!;
    if (p.lit) return 'That pan is on the flame already.';
    if (what === 'milk') {
      if (p.milk) return 'There is milk in it already.';
      p.milk = true;
    } else if (what === 'sugar') {
      if (p.sugar) return 'There is sugar in it already.';
      p.sugar = true;
    } else {
      if (p.leaves === 2) return 'Two spoons are plenty.';
      p.leaves += 1;
    }
    return undefined;
  }
  light(pan: number): string | undefined {
    const p = this.pans[pan]!;
    if (p.lit) return 'It is lit already.';
    if (!p.milk) return 'Milk first.';
    if (!p.leaves) return 'Tea needs leaves.';
    p.lit = true;
    p.heat = 0;
    p.cups = CUPS;
    return undefined;
  }
  /** Fills cups on the shelf; the number of cups, or why not. */
  pour(pan: number): number | string {
    const p = this.pans[pan]!;
    const s = panStage(p);
    if (s === 'cold') return 'There is no hot tea in this pan.';
    if (s === 'raw') return 'It has to boil first.';
    if (s === 'burnt') return 'It boiled over. Throw it away.';
    const tea = teaIn(p);
    if (!tea) return 'Nobody drinks this. Throw it away.';
    let n = 0;
    while (p.cups > 0 && this.put(tea)) {
      p.cups -= 1;
      n += 1;
    }
    if (!n) return 'The shelf is full.';
    if (!p.cups) this.pans[pan] = emptyPan();
    return n;
  }
  /** In with the samosas, or out when they are golden. */
  fry(): string | undefined {
    if (!this.oil) {
      this.oil = { n: BASKET, t: 0 };
      return undefined;
    }
    if (this.oil.t < TIME.samosa) return 'Not golden yet.';
    if (this.oil.t >= TIME.samosaBurnt) return 'Burnt. Throw them away.';
    while (this.oil.n && this.put('samosa')) this.oil.n -= 1;
    if (this.oil.n) return 'The shelf is full.';
    this.oil = undefined;
    return undefined;
  }
  /** On the griddle, turned over, or taken off. */
  bake(): string | undefined {
    const g = this.griddle;
    if (!g) {
      this.griddle = { side: 0, t: 0 };
      return undefined;
    }
    if (g.t >= TIME.sideBurnt) return 'Burnt. Throw it away.';
    if (g.t < TIME.side) return g.side ? 'Almost.' : 'This side is still pale.';
    if (g.side === 0) {
      g.side = 1;
      g.t = 0;
      return undefined;
    }
    if (!this.put('paratha')) return 'The shelf is full.';
    this.griddle = undefined;
    return undefined;
  }
  drink(): string | undefined {
    return this.put('drink') ? undefined : 'The shelf is full.';
  }
  private put(food: Food): boolean {
    const i = this.shelf.findIndex((f) => !f);
    if (i < 0) return false;
    this.shelf[i] = food;
    return true;
  }
  /**
   * Throws away what is spoilt; if nothing is, a wrong mixture, and then the
   * first thing on the shelf that nobody waits for. Says what it was.
   */
  bin(): string | undefined {
    for (const [i, p] of this.pans.entries())
      if (panStage(p) === 'burnt' || (p.lit && !teaIn(p))) {
        this.pans[i] = emptyPan();
        return 'the tea';
      }
    if (this.oil && this.oil.t >= TIME.samosaBurnt) {
      this.oil = undefined;
      return 'the burnt samosas';
    }
    if (this.griddle && this.griddle.t >= TIME.sideBurnt) {
      this.griddle = undefined;
      return 'the burnt paratha';
    }
    const cold = this.pans.findIndex(
      (p) => !p.lit && (p.milk || p.leaves || p.sugar) && !teaIn(p) && p.milk,
    );
    if (cold >= 0) {
      this.pans[cold] = emptyPan();
      return 'the mixture';
    }
    const need = new Map<Food, number>();
    for (const c of this.customers)
      if (c.state !== 'gone')
        c.order.forEach((f, i) => {
          if (!c.given[i]) need.set(f, (need.get(f) ?? 0) + 1);
        });
    for (let i = 0; i < SHELF; i += 1) {
      const f = this.shelf[i];
      if (!f) continue;
      const n = need.get(f) ?? 0;
      if (!n) {
        this.shelf[i] = undefined;
        return `a ${NAME[f]}`;
      }
      need.set(f, n - 1);
    }
    const filled = this.pans.findIndex(
      (p) => !p.lit && (p.milk || p.leaves || p.sugar),
    );
    if (filled >= 0) {
      this.pans[filled] = emptyPan();
      return 'the mixture';
    }
    return undefined;
  }

  // -------------------------------------------------------------- customers

  /** Hands over all that fits this order. */
  serve(place: number): string | undefined {
    const c = this.at(place);
    if (!c || c.state === 'coming') return 'Nobody stands there.';
    if (c.state === 'paying')
      return `${c.guest.name} waits for ${c.due - c.back} rupees change.`;
    let n = 0;
    c.order.forEach((food, index) => {
      if (c.given[index]) return;
      const from = this.shelf.indexOf(food);
      if (from < 0) return;
      this.shelf[from] = undefined;
      c.given[index] = true;
      n += 1;
      this.events.push({ kind: 'gives', who: c, food, from, index });
    });
    if (!n)
      return `Still to come: ${c.order
        .filter((_, i) => !c.given[i])
        .map((f) => NAME[f])
        .join(', ')}.`;
    // Something to hold makes waiting easier.
    c.patience = Math.min(c.most, c.patience + 4 * n);
    if (c.given.every(Boolean)) this.bill(c);
    return undefined;
  }
  private bill(c: Customer) {
    const sum = c.order.reduce((s, f) => s + PRICE[f], 0);
    const { quirk } = c.guest;
    const next = (step: number) => Math.ceil(sum / step) * step;
    if (quirk === 'exact') c.paid = sum;
    else if (quirk === 'bignote') c.paid = sum < 500 ? 500 : next(1000);
    else {
      const r = this.coins();
      c.paid = r < 0.25 ? sum : r < 0.65 ? next(50) : next(100);
    }
    c.due = c.paid - sum;
    c.back = 0;
    this.earned += sum;
    this.events.push({ kind: 'pays', who: c });
    if (c.due === 0) this.finish(c, true);
    else c.state = 'paying';
  }
  /** A coin or note of change on the tray of whoever pays first. */
  coin(value: Cash): string | undefined {
    const c = this.paying;
    if (!c) return 'Nobody waits for change.';
    if (c.back + value > c.due) {
      c.back = 0;
      c.patience -= 3;
      this.events.push({ kind: 'toomuch', who: c });
      return `That is too much. ${c.guest.name} gets ${c.due} back. Count again.`;
    }
    c.back += value;
    this.events.push({ kind: 'coin', who: c, value });
    if (c.back === c.due) this.finish(c, true);
    return undefined;
  }
  private finish(c: Customer, happy: boolean) {
    c.state = 'gone';
    c.happy = happy;
    if (happy) {
      this.served += 1;
      this.row += 1;
      this.bestRow = Math.max(this.bestRow, this.row);
      const mood = c.patience / c.most;
      if (mood > 0.55 && !this.calm)
        this.tips += c.guest.quirk === 'hurry' ? 20 : 10;
      this.events.push({ kind: 'thanks', who: c });
    } else {
      this.lost += 1;
      this.row = 0;
      this.events.push({ kind: 'angry', who: c });
    }
    this.customers.splice(this.customers.indexOf(c), 1);
  }

  private invite() {
    const taken = new Set(this.customers.map((c) => c.place));
    const free = Array.from({ length: PLACES }, (_, i) => i).filter(
      (i) => !taken.has(i),
    );
    if (!free.length) return;
    const here = new Set(this.customers.map((c) => c.guest.id));
    const idle = this.guests.filter((g) => !here.has(g.id));
    // Whoever has just been here lets the others go first.
    const pool = idle.filter((g) => !this.recent.includes(g.id));
    const from = pool.length ? pool : idle;
    const guest = from[Math.floor(this.random() * from.length)];
    if (!guest) return;
    this.recent = [...this.recent, guest.id].slice(-3);
    const { menu, most } = this.day;
    const pick = () => menu[Math.floor(this.random() * menu.length)]!;
    const n = 1 + Math.floor(this.random() * most);
    let order = Array.from({ length: n }, pick);
    if (guest.quirk === 'team')
      order = Array.from({ length: 3 }, () => 'chai' as Food);
    else if (guest.likes && menu.includes(guest.likes)) order[0] = guest.likes;
    const patience =
      this.day.patience *
      (guest.quirk === 'hurry' ? 0.6 : guest.quirk === 'story' ? 1.7 : 1) *
      (1 + 0.12 * (order.length - 1));
    const c: Customer = {
      guest,
      place: free[Math.floor(this.random() * free.length)]!,
      order,
      given: order.map(() => false),
      patience,
      most: patience,
      state: 'coming',
      coming: 2.6,
      paid: 0,
      due: 0,
      back: 0,
      changed: false,
    };
    this.customers.push(c);
    this.events.push({ kind: 'comes', who: c });
  }

  update(dt: number) {
    const before = this.clock;
    this.clock += dt;
    if (this.clock < this.day.seconds) {
      this.next -= dt;
      // An empty counter fills sooner.
      if (!this.customers.length) this.next = Math.min(this.next, 1.5);
      if (this.next <= 0) {
        const [a, b] = this.day.gap,
          t = before / this.day.seconds;
        this.next = (a + (b - a) * t) * (0.8 + 0.4 * this.random());
        this.invite();
      }
    }
    this.pans.forEach((p, i) => {
      if (!p.lit) return;
      const was = panStage(p);
      p.heat += dt;
      const now = panStage(p);
      if (was !== now)
        this.events.push({
          kind: now === 'ready' ? 'boils' : 'overflows',
          pan: i,
        });
    });
    if (this.oil) {
      const was = this.oil.t;
      this.oil.t += dt;
      if (was < TIME.samosa && this.oil.t >= TIME.samosa)
        this.events.push({ kind: 'golden', what: 'samosa' });
      if (was < TIME.samosaBurnt && this.oil.t >= TIME.samosaBurnt)
        this.events.push({ kind: 'burnt', what: 'samosa' });
    }
    if (this.griddle) {
      const was = this.griddle.t;
      this.griddle.t += dt;
      if (was < TIME.side && this.griddle.t >= TIME.side)
        this.events.push(
          this.griddle.side === 0
            ? { kind: 'turn' }
            : { kind: 'golden', what: 'paratha' },
        );
      if (was < TIME.sideBurnt && this.griddle.t >= TIME.sideBurnt)
        this.events.push({ kind: 'burnt', what: 'paratha' });
    }
    for (const c of [...this.customers]) {
      if (c.state === 'coming') {
        c.coming -= dt;
        if (c.coming <= 0) {
          c.state = 'waiting';
          this.events.push({ kind: 'orders', who: c });
        }
        continue;
      }
      if (
        c.guest.quirk === 'changes' &&
        !c.changed &&
        c.state === 'waiting' &&
        c.patience < c.most - 7
      )
        this.change(c);
      if (this.calm) continue;
      // After closing time nobody waits for ever, and counting money is a pause.
      c.patience -=
        dt * (c.state === 'paying' ? 0.5 : 1) * (this.left === 0 ? 1.4 : 1);
      if (c.patience <= 0) {
        if (c.state === 'paying') {
          // Leaves without the change: served, but not a happy face.
          c.patience = 0;
          c.state = 'gone';
          c.happy = false;
          this.row = 0;
          this.events.push({ kind: 'angry', who: c });
          this.customers.splice(this.customers.indexOf(c), 1);
        } else this.finish(c, false);
      }
    }
  }
  private change(c: Customer) {
    c.changed = true;
    const i = c.given.findIndex((g) => !g);
    if (i < 0) return;
    const others = this.day.menu.filter((f) => f !== c.order[i]);
    if (!others.length) return;
    c.order[i] = others[Math.floor(this.random() * others.length)]!;
    c.patience = Math.min(c.most, c.patience + 6);
    this.events.push({ kind: 'changes', who: c });
  }
}

export interface Week {
  day: number;
  total: number;
  served: number;
  lost: number;
  bestRow: number;
}
export function verdict(w: Week, days: number): string {
  const share = w.served / Math.max(1, w.served + w.lost);
  if (w.day < days) return 'The counter closes early';
  if (share > 0.96) return 'A counter people will talk about for years';
  if (share > 0.85) return 'A very good counter';
  if (share > 0.65) return 'A decent counter, sometimes a loud one';
  return 'The queue went to find biscuits elsewhere';
}
