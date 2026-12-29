import * as THREE from 'three';
import { takeAway } from '../../realism/furniture';
import { useAppStore } from '../../state/app-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { DEFAULT_AVATAR } from '../../systems/save';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { hideBody, Tag } from '../free/tag';
import { prefersStill } from '../../ui/motion';
import { Puffs } from '../board/puffs';
import { Athlete } from '../sports/athlete';
import { DISMAY, EASY } from '../sports/motion';
import { Players } from '../sports/players';
import { Watchers } from '../sports/watchers';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { BUBBLE, bubbleKey, drawBubble } from './bubble';
import { along, bow, Hands, ramp } from './hands';
import type { Way } from './hands';
import { CARRY, HURRAY, next, NO, NOD, SIP, TASTE } from './moods';
import { REGULARS } from './guests';
import { keysNow } from './keys';
import type { Regular } from './guests';
import {
  CASH,
  Counter,
  DAYS,
  NAME,
  panStage,
  PLACES,
  teaIn,
  TIME,
  verdict,
} from './rules';
import type { Cash, Customer, Event, Food, Pan, Tea, Week } from './rules';
import {
  AT,
  CARD,
  drawLabel,
  drawSign,
  LABEL_AT,
  labelCanvas,
  labelSize,
  LEDGE,
  LEDGE_X,
  LENS,
  PLACE_X,
  PLACE_Z,
  SHELF_TOP,
  signCanvas,
  SIGNS,
  signSize,
  TOP,
  usable,
} from './signs';
import type { Tone } from './signs';
import { GRIP, HOME, Stall } from './stall';
import {
  breadWord,
  GROWN,
  MILK,
  oilWord,
  OVER,
  panStep,
  panWord,
  TEA_COLOR,
  teaColor,
} from './steps';

// Chai rush: behind the counter of the cafe while everybody is hungry. The
// rules are in rules.ts; here is what one sees, hears and clicks.

type Phase = 'morning' | 'open' | 'evening' | 'done';
export type RushMode = 'week' | 'friday' | 'calm';

const VIEW: Shot = {
  at: new THREE.Vector3(...LENS.at),
  look: new THREE.Vector3(...LENS.look),
  fov: LENS.fov,
};

interface Spot {
  id: string;
  key: string;
  word: string;
  /** Middle and half size, for the mouse. */
  at: THREE.Vector3;
  half: THREE.Vector3;
  tag?: Tag;
  use: () => string | undefined;
}
/** Food that a customer has. */
interface Has {
  mesh: THREE.Mesh;
  who: string;
  slot: number;
  /** Taken from the ledge; `near`: it lies on the hand. */
  held: boolean;
  near?: boolean;
  food: Food;
  /** It has arrived on the ledge, and here it stands. */
  landed: boolean;
  home: THREE.Vector3;
}
/** Somebody takes what they were given and tries it. */
interface Taste {
  /** Seconds since the hand went out; below 0 it is still on its way to them. */
  t: number;
  what: Has;
  /** All is paid: afterwards they go, and are glad. */
  leaves: boolean;
  glad: boolean;
}
type XYZ = readonly [number, number, number];
const isTea = (f: Food): f is Tea => f in TEA_COLOR;
const FOOT = TOP + 0.046;
const none = () => ({ leaves: 0, sugar: 0 });

/** People who wait for a table behind the counter's customers (x, z, turn). */
const BEHIND = [
  [-0.62, -2.3, 0.25],
  [0.02, -2.42, -0.2],
] as const;
const Z = new THREE.Vector3(0, 0, 1),
  /** The middle of a hand is a little above what it holds. */
  HOLD = new THREE.Vector3(0, 0.012, 0);
/** How thick the cloud over something is. */
const STEAM = 0.62,
  WARM = 0.3;

/** Facts for friends: money below, lost guests from here on. */
const LOST = 50_000;

export class RushSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'morning';
  day: number;
  counter: Counter;
  private readonly facts: number[] = [];
  /** Money of the friends, own money they know of, and own guests lost. */
  private till = 0;
  private noted = 0;
  private gone = 0;
  readonly week: Week = { day: 0, total: 0, served: 0, lost: 0, bestRow: 0 };
  readonly root = new THREE.Group();
  private readonly stall = new Stall();
  private readonly pointing: Pointing;
  private readonly players = new Players();
  private readonly people = new Map<string, Athlete>();
  private readonly walks = new Map<
    Athlete,
    { to: THREE.Vector3; leaves: boolean; side: number; id: string }
  >();
  private readonly bubbles: Tag[] = [];
  private readonly labels: Tag[] = [];
  private readonly spots: Spot[] = [];
  private readonly puffs = new Puffs(90, '#f3f4f4', 0.35);
  private readonly smoke = new Puffs(40, '#4b4642', 0.35);
  private readonly flour = new Puffs(16, '#fbf6ea', 0.85);
  private readonly has: Has[] = [];
  /** What everybody who waits does next: seconds until then, and how often already. */
  private readonly idle = new Map<string, { wait: number; n: number }>();
  private readonly behind: Watchers;
  readonly hands: Hands;
  /** Places on the shelf where a hand has not put it down yet. */
  private readonly late: boolean[] = [];
  /** What the pans show, a moment behind the rules. */
  private readonly shown: [Pan, Pan];
  private readonly poured: (Pan | undefined)[] = [undefined, undefined];
  private readonly due = [none(), none()];
  private oilLate = false;
  private flip = 0;
  private way = 1;
  private readonly tastes = new Map<string, Taste>();
  private giving: Has[] = [];
  private readonly undo: (() => void)[] = [];
  private readonly toLocal = new THREE.Matrix4();
  private readonly look: Shot = {
    at: VIEW.at.clone(),
    look: VIEW.look.clone(),
    fov: VIEW.fov,
  };
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: VIEW.fov,
  };
  private hover?: string | undefined;
  private message = '';
  private until = 0;
  private time = 0;
  private hiss = 0;
  private steamIn = 0;
  private goalMet = false;
  private readonly box = new THREE.Box3();
  private readonly hit = new THREE.Vector3();
  private readonly shelfAt = new THREE.Vector3();

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: RushMode,
  ) {
    this.day = mode === 'friday' ? DAYS.length - 1 : 0;
    const spot = ctx.spot ?? {
      position: [
        ctx.venue.center[0],
        ctx.venue.y,
        ctx.venue.center[1],
      ] as const,
      yaw: 0,
    };
    this.root.name = 'chai-rush';
    this.root.position.set(...spot.position);
    this.root.rotation.y = spot.yaw;
    this.root.updateMatrixWorld(true);
    this.toLocal.copy(this.root.matrixWorld).invert();
    ctx.scene.add(this.root);
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.hands = new Hands(
      avatar.skinTone,
      avatar.outfitColor,
      this.stall.paint,
      typeof window !== 'undefined' && prefersStill(),
    );
    this.root.add(
      this.hands.root,
      this.stall.root,
      this.puffs.points,
      this.smoke.points,
      this.flour.points,
    );
    this.undo.push(
      takeAway('counter_food', spot.position[0], spot.position[2]),
      hideBody(ctx.scene),
    );
    for (const g of REGULARS) this.person(g);
    this.behind = new Watchers(
      ctx.scene,
      BEHIND.map(([x, z, turn]) => {
        const p = this.world(x, 0, z);
        return {
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: this.root.rotation.y + Math.PI + turn,
          group: 0,
        };
      }),
      'chai',
      { shadows: 0, close: true },
    );
    this.plan();
    this.pointing = new Pointing(ctx, {
      move: (ray) => (this.hover = this.under(ray)?.id),
      press: (ray) => this.use(this.under(ray)?.id),
      key: (code, again) => this.key(code, again),
    });
    this.counter = this.open();
    this.shown = [{ ...this.counter.pans[0] }, { ...this.counter.pans[1] }];
    this.film(0);
  }

  // ---------------------------------------------------------------- setting up

  private person(g: Regular) {
    const a = new Athlete(
      this.players.figure({ id: g.id, body: g.body, shirt: g.shirt }),
      EASY,
    );
    a.root.visible = false;
    this.people.set(g.id, a);
    this.ctx.scene.add(a.root);
  }

  private spot(
    id: string,
    [x, z]: readonly [number, number],
    half: readonly [number, number, number],
    use: Spot['use'],
  ) {
    const sign = SIGNS.find((s) => s.id === id)!,
      tag = new Tag(...signCanvas(sign), signSize(sign)[0]);
    tag.sprite.position.set(...sign.at);
    this.root.add(tag.sprite);
    this.spots.push({
      id,
      key: sign.key,
      word: sign.word,
      at: new THREE.Vector3(x, TOP + half[1], z),
      half: new THREE.Vector3(...half),
      use,
      tag,
    });
  }

  private plan() {
    const c = () => this.counter;
    this.spot('samosa', AT.oil, [0.18, 0.09, 0.17], () => this.samosas());
    this.spot('paratha', AT.griddle, [0.18, 0.07, 0.17], () => this.paratha());
    AT.pans.forEach((at, i) =>
      this.spot(`pan${i}`, at, [0.13, 0.09, 0.15], () => this.pan(i)),
    );
    this.spot('drink', AT.ice, [0.2, 0.12, 0.16], () => {
      const free = c().shelf.indexOf(undefined);
      const why = c().drink();
      if (why) return why;
      this.sound('tea-bottle', AT.ice, 0.8);
      this.toShelf('drink', free);
      return undefined;
    });
    this.spot('milk', AT.milk, [0.075, 0.09, 0.07], () => this.fill('milk'));
    this.spot('leaves', AT.leaves, [0.07, 0.08, 0.07], () =>
      this.fill('leaves'),
    );
    this.spot('sugar', AT.sugar, [0.07, 0.08, 0.07], () => this.fill('sugar'));
    CASH.forEach((value, i) =>
      this.spot(`cash${value}`, AT.cash[i]!, [0.065, 0.03, 0.1], () =>
        this.pay(value),
      ),
    );
    this.spot('bin', AT.bin, [0.08, 0.08, 0.08], () => this.bin());
    for (let i = 0; i < PLACES; i += 1) {
      this.spots.push({
        id: `place${i}`,
        key: String(i + 1),
        word: 'serve',
        at: new THREE.Vector3(PLACE_X[i]!, 1.62, PLACE_Z + 0.05),
        half: new THREE.Vector3(0.29, 0.62, 0.2),
        use: () => this.serve(i),
      });
      const bubble = new Tag(BUBBLE.w, BUBBLE.h, CARD.wide, 30 + i);
      bubble.sprite.position.set(PLACE_X[i]!, CARD.y, CARD.z);
      bubble.sprite.visible = false;
      this.bubbles.push(bubble);
      this.root.add(bubble.sprite);
    }
    for (const at of LABEL_AT) {
      const g = new Tag(...labelCanvas(), labelSize()[0], 25);
      g.sprite.position.set(...at);
      g.sprite.visible = false;
      this.labels.push(g);
      this.root.add(g.sprite);
    }
  }

  private open(): Counter {
    const day = DAYS[this.day]!;
    this.counter = new Counter(
      day,
      REGULARS,
      this.ctx.luck?.('guests') ?? this.ctx.random,
      this.mode === 'calm',
      this.ctx.luck?.('coins'),
    );
    this.goalMet = false;
    this.message = '';
    this.hands.finish();
    return this.counter;
  }

  // ------------------------------------------------------------------- acting

  // Every action counts at once in the rules; the hands follow it.

  private readonly shelfPoint = (i: number, up = 0): XYZ => {
    const [x, z] = AT.shelf(i);
    return [x, SHELF_TOP + up, z];
  };
  private fill(what: 'milk' | 'leaves' | 'sugar'): string | undefined {
    const c = this.counter,
      i = c.open;
    const why = c.add(what);
    if (why || i === undefined) return why;
    const { stall } = this,
      [px, pz] = AT.pans[i]!;
    if (what === 'milk') {
      this.sound('tea-pour', AT.milk, 0.6);
      const { jug } = stall.tools,
        over: XYZ = [px + 0.17, TOP + 0.24, pz];
      let lean = 0;
      this.hands.add({
        kind: 'milk',
        hand: 1,
        way: [
          [0, ...HOME.jug],
          [0.3, ...over],
          [0.82, ...over],
          [1, ...HOME.jug],
        ],
        grip: (_, out) =>
          out
            .set(...GRIP.jug)
            .applyAxisAngle(Z, lean)
            .add(HOLD),
        each: (u, at) => {
          lean = 1.25 * (ramp(u, 0.2, 0.36) - ramp(u, 0.78, 0.92));
          jug.position.copy(at);
          jug.rotation.z = lean;
          const lip = this.hit.set(-0.05, 0.166, 0).applyAxisAngle(Z, lean);
          stall.pour(
            at.x + lip.x,
            at.y + lip.y,
            at.z,
            FOOT + 0.03,
            MILK,
            u > 0.32 && u < 0.82 ? 1.25 : 0,
          );
        },
        done: () => stall.put('jug'),
      });
      return undefined;
    }
    this.sound('spoon', AT[what], 0.3);
    const due = this.due[i]!,
      spoon = stall.hold[0]!,
      [x, z] = AT[what];
    due[what] += 1;
    this.hands.add({
      kind: what,
      hand: 1,
      way: [
        [0, x, TOP + 0.1, z],
        [0.5, px, TOP + 0.24, pz + 0.03],
        [1, px, TOP + 0.24, pz + 0.03],
      ],
      grip: [0, 0.05, 0.15],
      each: (u, at) => {
        this.carry(0, stall.loose[what], at);
        spoon.rotation.z = 2.4 * ramp(u, 0.5, 0.75);
        stall.pour(
          at.x,
          at.y,
          at.z,
          FOOT + 0.05,
          what === 'leaves' ? 0x2a160c : 0xffffff,
          u > 0.6 && u < 0.92 ? 1.6 : 0,
        );
      },
      done: () => {
        due[what] = Math.max(0, due[what] - 1);
        spoon.visible = false;
        stall.pour(0, 0, 0, 0, 0, 0);
      },
    });
    return undefined;
  }
  /** A thing in the hand: one of the three that can be carried. */
  private carry(k: number, shape: THREE.BufferGeometry, at: THREE.Vector3) {
    const m = this.stall.hold[k]!;
    m.geometry = shape;
    m.position.copy(at);
    m.rotation.set(0, 0, 0);
    m.scale.setScalar(1);
    m.visible = true;
    return m;
  }
  private toShelf(food: Food, place: number) {
    const [x, z] = AT.ice;
    this.late[place] = true;
    this.hands.add({
      kind: 'drink',
      hand: 1,
      way: bow([x - 0.05, TOP + 0.03, z], this.shelfPoint(place), 0.14),
      grip: [0, 0.14, 0.035],
      each: (_, at) => this.carry(0, this.stall.foods[food], at),
      done: () => {
        this.stall.hold[0]!.visible = false;
        this.late[place] = false;
      },
    });
  }

  private pan(i: number): string | undefined {
    const p = this.counter.pans[i]!,
      [x] = AT.pans[i]!;
    if (!p.lit) {
      const why = this.counter.light(i);
      if (why) return why;
      this.sound('tea-flame', AT.pans[i]!, 0.8);
      this.hands.add({
        kind: 'light',
        hand: 1,
        way: [
          [0, x, TOP - 0.01, 0.43],
          [1, x, TOP - 0.01, 0.43],
        ],
        grip: [0, 0.035, 0.05],
        reach: 0.5,
      });
      return undefined;
    }
    const before = { ...p },
      free = this.counter.shelf.flatMap((f, k) => (f ? [] : [k]));
    const n = this.counter.pour(i);
    if (typeof n === 'string') return n;
    this.sound('tea-pour', AT.pans[i]!, 0.9);
    this.serveTea(i, before, free.slice(0, n));
    return undefined;
  }
  /** The pan goes from glass to glass, and the tea rises in them. */
  private serveTea(i: number, p: Pan, to: readonly number[]) {
    const { stall } = this,
      tea = teaIn(p)!,
      home: XYZ = [AT.pans[i]![0], FOOT, AT.pans[i]![1]];
    const over = to.map((k): XYZ => {
      const [x, y, z] = this.shelfPoint(k, 0.2);
      return [x + 0.147, y, z];
    });
    for (const k of to) this.late[k] = true;
    // Begin and end of each glass, as shares of the way.
    const spans =
      to.length > 1
        ? ([
            [0.24, 0.5],
            [0.58, 0.84],
          ] as const)
        : ([[0.26, 0.8]] as const);
    const way: Way = [
      [0, ...home],
      ...over.flatMap((at, k): Way => [
        [spans[k]![0], ...at],
        [spans[k]![1], ...at],
      ]),
      [1, ...home],
    ];
    const last = spans.at(-1)![1],
      cups = p.cups;
    let lean = 0;
    this.poured[i] = p;
    this.hands.add({
      kind: 'pour',
      hand: 1,
      way,
      grip: (_, out) =>
        out.set(0.045, 0.106, 0.2).applyAxisAngle(Z, lean).add(HOLD),
      each: (u, at) => {
        lean = 1 * (ramp(u, 0.12, spans[0]![0]) - ramp(u, last, last + 0.1));
        stall.lift(i, at, lean);
        let thick = 0,
          filled = 0;
        to.forEach((place, k) => {
          const [a, b] = spans[k]!,
            level = Math.min(1, Math.max(0, (u - a) / (b - a)));
          stall.fill(k as 0 | 1, place, tea, level);
          filled += level;
          if (u > a && u < b) thick = 1;
        });
        p.cups = cups - filled;
        stall.pour(
          at.x - 0.147,
          at.y - 0.034,
          at.z,
          SHELF_TOP + 0.02,
          TEA_COLOR[tea],
          thick,
        );
      },
      done: () => {
        stall.lift(i);
        to.forEach((place, k) => {
          this.late[place] = false;
          stall.fill(k as 0 | 1, undefined, tea, 0);
        });
        stall.pour(0, 0, 0, 0, 0, 0);
        if (this.poured[i] === p) this.poured[i] = undefined;
      },
    });
  }

  private samosas(): string | undefined {
    const c = this.counter,
      { stall } = this,
      out = c.oil?.n,
      free = c.shelf.flatMap((f, k) => (f ? [] : [k])),
      [x, z] = AT.oil;
    const why = c.fry();
    // With one free place one of them is lifted, and the other one waits.
    const lifted = out === undefined ? 0 : out - (c.oil?.n ?? 0);
    if (out === undefined && !why) {
      this.sound('tea-fry', AT.oil, 0.8);
      this.oilLate = true;
      this.hands.add({
        kind: 'fry',
        hand: 0,
        way: bow(
          [AT.tray[0], TOP + 0.03, AT.tray[1]],
          [x, TOP + 0.09, z],
          0.12,
        ),
        grip: [0, 0.075, 0.035],
        each: (_, at) => this.carry(0, stall.loose.rawPair, at),
        done: () => {
          stall.hold[0]!.visible = false;
          this.oilLate = false;
          this.burst(AT.oil, 0.11, 7, 0.3);
        },
      });
    } else if (lifted) {
      this.sound('plates', AT.oil, 0.8);
      const to = free.slice(0, lifted);
      this.fetch('skimmer', 'lift', stall.loose.pair, [x, TOP + 0.09, z], to);
    }
    return why;
  }
  /** A tool goes for something, and to the shelf with it. */
  private fetch(
    tool: 'skimmer' | 'turner',
    kind: 'lift' | 'take',
    shape: THREE.BufferGeometry,
    from: XYZ,
    to: readonly number[],
  ) {
    const { stall } = this,
      m = stall.tools[tool],
      small = kind === 'take' ? 0.65 : 1;
    for (const k of to) this.late[k] = true;
    this.hands.add({
      kind,
      hand: 1,
      way: [
        [0, ...HOME[tool]],
        [0.25, ...from],
        ...to.map(
          (k, i) => [i ? 0.85 : 0.65, ...this.shelfPoint(k, 0.05)] as const,
        ),
        [1, ...HOME[tool]],
      ],
      grip: GRIP[tool],
      reach: 0.15,
      each: (u, at) => {
        m.position.copy(at);
        const full = u > 0.25 && u < (to.length > 1 ? 0.85 : 0.65);
        if (full) {
          this.carry(0, shape, at).scale.setScalar(
            1 - (1 - small) * ramp(u, 0.25, 0.65),
          );
          stall.hold[0]!.position.y += 0.008;
        } else stall.hold[0]!.visible = false;
        if (u >= 0.65) this.late[to[0]!] = false;
      },
      done: () => {
        stall.put(tool);
        stall.hold[0]!.visible = false;
        for (const k of to) this.late[k] = false;
      },
    });
  }

  private paratha(): string | undefined {
    const c = this.counter,
      { stall } = this,
      before = c.griddle?.side,
      free = c.shelf.indexOf(undefined),
      [x, z] = AT.griddle;
    const why = c.bake();
    if (why) return why;
    this.sound(before === 1 ? 'plates' : 'tea-fry', AT.griddle, 0.6);
    if (before === undefined) {
      this.flip = this.way = 0;
      this.dust();
      this.hands.add({
        kind: 'bake',
        hand: 0,
        way: bow(
          [AT.dough[0], TOP + 0.063, AT.dough[1]],
          [x, TOP + 0.063, z],
          0.12,
        ),
        grip: [0, 0.045, 0.1],
        each: (u) => (this.way = u),
        done: () => {
          this.way = 1;
          this.spit(4);
        },
      });
    } else if (before === 0) {
      const { turner } = stall.tools;
      this.hands.add({
        kind: 'turn',
        hand: 1,
        way: [
          [0, ...HOME.turner],
          [0.2, x + 0.07, TOP + 0.075, z + 0.05],
          [0.5, x + 0.09, TOP + 0.17, z + 0.05],
          [1, ...HOME.turner],
        ],
        grip: GRIP.turner,
        reach: 0.12,
        each: (u, at) => {
          turner.position.copy(at);
          turner.rotation.z = 0.7 * (ramp(u, 0.2, 0.45) - ramp(u, 0.5, 0.8));
          // Flat on its new side a little before the hand is home.
          this.flip = Math.min(1, Math.max(0, (u - 0.2) / 0.7));
        },
        done: () => {
          this.flip = 1;
          stall.put('turner');
          this.sound('tea-fry', AT.griddle, 0.9);
          this.burst(AT.griddle, 0.09, 5, 0.25);
          this.spit(9);
        },
      });
    } else
      this.fetch(
        'turner',
        'take',
        stall.loose.bread,
        [x, TOP + 0.075, z],
        [free],
      );
    return undefined;
  }

  private bin(): string | undefined {
    const c = this.counter,
      { stall } = this,
      pans = c.pans.map((p) => ({ ...p })),
      { oil, griddle } = c,
      shelf = [...c.shelf];
    const what = c.bin();
    if (!what) return 'Nothing to throw away.';
    this.sound('tray', AT.bin, 0.5);
    this.tell(`Away with ${what}.`);
    const [bx, bz] = AT.bin,
      over: XYZ = [bx, TOP + 0.2, bz],
      i = pans.findIndex((p, k) => {
        const q = c.pans[k]!;
        return (
          (p.milk || p.leaves || p.sugar) && !q.milk && !q.leaves && !q.sugar
        );
      });
    if (i >= 0) {
      const p = pans[i]!,
        cups = p.lit ? p.cups : 2,
        home: XYZ = [AT.pans[i]![0], FOOT, AT.pans[i]![1]],
        color = teaColor(p, teaIn(p));
      let lean = 0;
      // Lit or not: in the hand it is a pan with so much in it.
      p.cups = cups;
      this.poured[i] = p;
      this.hands.add({
        kind: 'bin',
        hand: 1,
        way: [
          [0, ...home],
          [0.4, bx + 0.147, TOP + 0.24, bz - 0.06],
          [0.75, bx + 0.147, TOP + 0.24, bz - 0.06],
          [1, ...home],
        ],
        grip: (_, out) =>
          out.set(0.045, 0.106, 0.2).applyAxisAngle(Z, lean).add(HOLD),
        each: (u, at) => {
          lean = ramp(u, 0.2, 0.4) - ramp(u, 0.75, 0.9);
          stall.lift(i, at, lean);
          p.cups = cups * (1 - ramp(u, 0.38, 0.75));
          stall.pour(
            at.x - 0.147,
            at.y - 0.034,
            at.z,
            TOP + 0.05,
            p.milk ? color : OVER,
            u > 0.38 && u < 0.75 ? 1.8 : 0,
          );
        },
        done: () => {
          stall.lift(i);
          stall.pour(0, 0, 0, 0, 0, 0);
          if (this.poured[i] === p) this.poured[i] = undefined;
        },
      });
      return undefined;
    }
    const slot = shelf.findIndex((f, k) => f && !c.shelf[k]);
    const [shape, from] =
      oil && !c.oil
        ? [stall.loose.burntPair, [AT.oil[0], TOP + 0.09, AT.oil[1]] as const]
        : griddle && !c.griddle
          ? [
              stall.loose.burntBread,
              [AT.griddle[0], TOP + 0.07, AT.griddle[1]] as const,
            ]
          : [stall.foods[shelf[slot]!], this.shelfPoint(slot)];
    this.hands.add({
      kind: 'bin',
      hand: 0,
      way: [
        ...bow(from, over, 0.1).map(([u, ...at]) => [u * 0.75, ...at] as const),
        [1, bx, TOP + 0.06, bz],
      ],
      grip: [0, 0.07, 0.05],
      each: (u, at) =>
        this.carry(0, shape, at).scale.setScalar(1 - 0.55 * ramp(u, 0.4, 0.9)),
      done: () => (stall.hold[0]!.visible = false),
    });
    return undefined;
  }

  private pay(value: Cash): string | undefined {
    const who = this.counter.paying;
    const why = this.counter.coin(value);
    if (!who) return why;
    if (why) {
      // Too much: they shake their head and push it back.
      this.people.get(who.guest.id)?.play(NO);
      return why;
    }
    const i = CASH.indexOf(value),
      m = this.stall.money[i]!,
      [x, z] = AT.cash[i]!;
    this.hands.add({
      kind: 'coin',
      hand: 1,
      way: bow([x, TOP + 0.05, z], this.tray(who.place), 0.16),
      grip: [0, 0.035, 0.04],
      each: (_, at) => {
        m.visible = true;
        m.position.copy(at);
      },
      done: () => (m.visible = false),
    });
    return undefined;
  }
  /** Where money changes hands on the ledge. */
  private tray(place: number): XYZ {
    return [PLACE_X[place]! + 0.1, LEDGE.y + 0.012, LEDGE.z + 0.07];
  }

  private serve(place: number): string | undefined {
    const c = this.counter,
      who = c.at(place),
      why = c.serve(place);
    if (!why || who?.state !== 'waiting') return why;
    // Nothing that they want is there: what is there is offered, and refused.
    const slot = c.shelf.findIndex((f, k) => f && !this.late[k]);
    if (slot < 0) return why;
    const food = c.shelf[slot]!,
      home = this.shelfPoint(slot),
      there: XYZ = [PLACE_X[place]!, LEDGE.y, LEDGE.z + 0.05];
    this.people.get(who.guest.id)?.play(NO);
    this.late[slot] = true;
    this.hands.add({
      kind: 'offer',
      hand: place > 1 ? 1 : 0,
      way: [
        [0, ...home],
        [0.42, ...there],
        [0.6, ...there],
        [1, ...home],
      ],
      grip: [0, 0.09, 0.035],
      each: (_, at) =>
        this.carry(0, this.stall.foods[food], at).scale.setScalar(GROWN[food]),
      done: () => {
        this.stall.hold[0]!.visible = false;
        this.late[slot] = false;
      },
    });
    return why;
  }

  /** Something on the counter, or a customer, is used. */
  use(id: string | undefined) {
    if (this.phase !== 'open' || !id) return;
    const why = this.spots.find((s) => s.id === id)?.use();
    this.news();
    if (why) {
      this.tell(why);
      playSound('ui-error', { strength: 0.35 });
    }
  }

  private key(code: string, again: boolean): boolean {
    if (this.phase !== 'open') return false;
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      this.step(code === 'ArrowRight' ? 1 : -1);
      return true;
    }
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      // Up to the customers, down to the counter.
      const now = this.spots.find((s) => s.id === this.hover);
      const x = now?.at.x ?? 0;
      const up = code === 'ArrowUp';
      this.hover = this.spots
        .filter((s) => s.id.startsWith('place') === up)
        .sort((a, b) => Math.abs(a.at.x - x) - Math.abs(b.at.x - x))[0]!.id;
      return true;
    }
    if (again) return true;
    if (code === 'Enter' || code === 'Space') {
      this.use(this.hover);
      return true;
    }
    const key = code.replace(/^(Key|Digit|Numpad)/, '');
    const s = this.spots.find((x) => x.key === key);
    if (!s) return false;
    this.use(s.id);
    return true;
  }
  private step(by: number) {
    const up = this.hover?.startsWith('place') ?? false;
    const row = this.spots
      .filter((s) => s.id.startsWith('place') === up)
      .sort((a, b) => a.at.x - b.at.x || a.at.z - b.at.z);
    const i = row.findIndex((s) => s.id === this.hover);
    this.hover = row[i < 0 ? 0 : (i + by + row.length) % row.length]!.id;
  }

  private under(world: THREE.Ray): Spot | undefined {
    const ray = world.applyMatrix4(this.toLocal);
    let best: Spot | undefined,
      near = Infinity;
    for (const s of this.spots) {
      this.box.min.copy(s.at).sub(s.half);
      this.box.max.copy(s.at).add(s.half);
      const p = ray.intersectBox(this.box, this.hit);
      if (!p) continue;
      const d = p.distanceTo(ray.origin);
      if (d < near) {
        near = d;
        best = s;
      }
    }
    return best;
  }

  act(id: string) {
    this.use(id);
  }

  // ------------------------------------------------------------------- events

  private tell(text: string, seconds = 4) {
    this.message = text;
    this.until = this.time + seconds;
  }
  private sound(
    id: SoundId,
    [x, z]: readonly [number, number],
    strength: number,
  ) {
    const p = this.hit.set(x, TOP + 0.1, z).applyMatrix4(this.root.matrixWorld);
    playSound(id, { at: [p.x, p.y, p.z], strength });
  }
  private guest(c: Customer) {
    return REGULARS.find((r) => r.id === c.guest.id)!;
  }
  private line(from: readonly string[]) {
    return from[Math.floor(this.ctx.random() * from.length)] ?? '';
  }

  // One till for all friends: who is served anywhere fills it, and who leaves
  // hungry anywhere makes the others at the counter impatient.
  forFriends() {
    return this.facts;
  }
  fromFriend(fact: number, name: string) {
    if (this.phase !== 'open') return this.phase !== 'morning';
    if (fact < LOST) {
      this.till += fact % 1000;
      return true;
    }
    this.counter.mood(-3);
    this.tell(`Somebody left ${name} hungry. The others here have heard it.`);
    return true;
  }
  private get income() {
    return this.counter.income + this.till;
  }
  private get goal() {
    return this.counter.day.goal * (this.ctx.friends?.count ?? 1);
  }
  private note() {
    const { facts, counter: c } = this;
    const more = c.income - this.noted;
    // The number in front makes each of them another one.
    if (more > 0) facts.push((facts.length % 50) * 1000 + Math.min(999, more));
    this.noted = c.income;
    for (; this.gone < c.lost; this.gone += 1) facts.push(LOST + facts.length);
  }

  private news() {
    if (this.ctx.friends) this.note();
    for (const e of this.counter.take()) this.hear(e);
    if (this.giving.length)
      this.hand(
        this.counter.customers.find((c) => c.guest.id === this.giving[0]!.who)
          ?.place ?? 0,
      );
  }
  private hear(e: Event) {
    if ('who' in e) {
      const { who } = e,
        g = this.guest(who),
        body = this.people.get(g.id)!;
      const at = [PLACE_X[who.place]!, PLACE_Z] as const;
      if (e.kind === 'comes') {
        this.clear(g.id);
        this.idle.set(g.id, { wait: 2.5, n: 0 });
        this.enter(body, who.place, g.id);
      } else if (e.kind === 'orders') {
        this.tell(`${g.name}: “${this.line(g.say)}”`, 6);
        this.sound('talk-open', at, 0.5);
      } else if (e.kind === 'changes') {
        this.tell(`${g.name}: “${this.line(g.more ?? g.say)}”`, 6);
        this.sound('talk-open', at, 0.6);
      } else if (e.kind === 'gives') {
        this.give(e.food, e.from, who);
        this.sound('cup', at, 0.5);
      } else if (e.kind === 'pays') {
        this.sound(who.due ? 'tea-coins' : 'tea-till', at, 0.7);
        this.hand(who.place);
        this.takeNote(who);
        if (who.due)
          this.tell(
            `${g.name} pays ${who.paid} for ${who.paid - who.due}. Change: ${who.due}.`,
          );
      } else if (e.kind === 'coin') this.sound('tea-coins', at, 0.45);
      else if (e.kind === 'thanks') {
        this.tell(`${g.name}: “${this.line(g.thanks)}”`);
        this.sound('tea-till', at, 0.8);
        const glad = who.patience / who.most > 0.6,
          taste = this.tastes.get(g.id);
        if (taste) Object.assign(taste, { leaves: true, glad });
        else this.take(g.id, body, glad);
        if (this.counter.row && this.counter.row % 5 === 0)
          this.behind.applaud();
        this.leave(body, who.place, g.id);
      } else if (e.kind === 'angry') {
        this.tell(`${g.name}: “${this.line(g.angry)}”`);
        playSound('ui-error', { strength: 0.6 });
        this.tastes.delete(g.id);
        for (const h of this.has) if (h.who === g.id) h.held = false;
        body.play(DISMAY, 0, 1.2);
        this.behind.gasp();
        this.leave(body, who.place, g.id);
      }
      return;
    }
    if (e.kind === 'boils') this.sound('tea-boil', AT.pans[e.pan]!, 0.9);
    else if (e.kind === 'overflows') {
      this.tell('The tea boiled over! Throw it away (X).');
      this.sound('tea-fry', AT.pans[e.pan]!, 1);
    } else if (e.kind === 'burnt') {
      this.tell(`Something burns: the ${e.what}! (X)`);
      this.sound('tea-fry', e.what === 'samosa' ? AT.oil : AT.griddle, 1);
    } else if (e.kind === 'golden' || e.kind === 'turn')
      this.sound(
        'cup',
        e.kind === 'golden' && e.what === 'samosa' ? AT.oil : AT.griddle,
        0.35,
      );
  }

  private world(x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.root.matrixWorld);
  }
  private enter(body: Athlete, place: number, id: string) {
    const side = PLACE_X[place]! < 0 ? -1 : 1;
    // Two who have to wait there do not stand in each other.
    const far = Math.abs(PLACE_X[place]!) < 0.5 ? 3.6 : 2.9,
      from = this.world(side * far, 0, -2.3);
    body.root.visible = true;
    body.place(
      from.x,
      from.y,
      from.z,
      this.root.rotation.y + side * (Math.PI / 2),
    );
    body.stand(EASY);
    this.walks.set(body, {
      to: this.world(PLACE_X[place]!, 0, PLACE_Z),
      leaves: false,
      side,
      id,
    });
  }
  private leave(body: Athlete, place: number, id: string) {
    const side = PLACE_X[place]! < 0 ? -1 : 1;
    this.walks.set(body, {
      to: this.world(side * 3.3, 0, -3.4),
      leaves: true,
      side,
      id,
    });
  }
  /** How far to the right of the counter's middle they stand. */
  private across(body: Athlete) {
    return this.hit.copy(body.root.position).applyMatrix4(this.toLocal).x;
  }
  /** Somebody goes out on this side and has not passed yet. */
  private crossing(side: number) {
    for (const [body, w] of this.walks)
      if (w.leaves && w.side === side && this.across(body) * side < 2.2)
        return true;
    return false;
  }
  private walk(dt: number) {
    for (const [body, w] of this.walks) {
      if (
        !w.leaves &&
        this.across(body) * w.side > 2.7 &&
        this.crossing(w.side)
      ) {
        body.update(dt);
        continue;
      }
      // Glad or sad first, then away.
      if (w.leaves && (this.tastes.has(w.id) || (body.busy && body.t < 0.9))) {
        body.update(dt);
        continue;
      }
      const left = body.go(dt, w.to.x, w.to.z, w.leaves ? 1.7 : 1.9, 9);
      const moving = Math.hypot(body.vx, body.vz) > 0.25;
      body.face(
        dt,
        moving && left > 0.35
          ? Math.atan2(-body.vx, -body.vz)
          : this.root.rotation.y + Math.PI,
        6,
      );
      this.world(VIEW.at.x, 1.6, 0.6, body.look);
      if (w.leaves && left < 0.3) {
        body.root.visible = false;
        this.clear(w.id);
        this.walks.delete(body);
        continue;
      }
      body.update(dt);
    }
  }

  /** What somebody was given stands before them on the ledge until they go. */
  private give(food: Food, from: number, to: Customer) {
    const m = new THREE.Mesh(this.stall.foods[food], this.stall.paint);
    m.scale.setScalar(GROWN[food]);
    m.position.set(...this.shelfPoint(from));
    this.root.add(m);
    const id = to.guest.id,
      slot = this.has.filter((h) => h.who === id).length;
    const h: Has = {
      mesh: m,
      who: id,
      slot,
      held: false,
      landed: false,
      food,
      home: new THREE.Vector3(
        PLACE_X[to.place]! + LEDGE_X[slot % 3]!,
        LEDGE.y,
        LEDGE.z + 0.012,
      ),
    };
    this.has.push(h);
    this.giving.push(h);
  }
  /** All that was handed over with one key goes there in one movement. */
  private hand(place: number) {
    const all = this.giving;
    if (!all.length) return;
    this.giving = [];
    const ways = all.map((h) =>
        bow(h.mesh.position.toArray(), h.home.toArray(), 0.12),
      ),
      grip = (h: Has): XYZ => [
        0,
        isTea(h.food) ? 0.1 : h.food === 'drink' ? 0.14 : 0.055,
        0.04,
      ],
      id = all[0]!.who;
    // Whoever still tastes something goes on with that.
    if (!this.tastes.has(id))
      this.tastes.set(id, {
        t: -1,
        what: all.find((h) => isTea(h.food) || h.food === 'drink') ?? all[0]!,
        leaves: false,
        glad: false,
      });
    this.hands.add({
      kind: 'serve',
      hand: place > 1 ? 1 : 0,
      way: ways[0]!,
      grip: grip(all[0]!),
      ...(all[1] ? { other: { way: ways[1]!, grip: grip(all[1]) } } : {}),
      each: (u) => all.forEach((h, i) => along(ways[i]!, u, h.mesh.position)),
      done: () => {
        for (const h of all) h.landed = true;
        const taste = this.tastes.get(id);
        if (taste && taste.t < 0 && taste.what.landed) taste.t = 0;
      },
    });
  }
  /** What they pay with goes from the ledge into the tray. */
  private takeNote(who: Customer) {
    const i = who.paid >= 100 ? 3 : 2,
      { note, money } = this.stall,
      [x, z] = AT.cash[i]!;
    this.hands.add({
      kind: 'note',
      hand: 1,
      way: bow(this.tray(who.place), [x, TOP + 0.05, z], 0.14),
      grip: [0, 0.035, 0.04],
      each: (_, at) => {
        note.geometry = money[i]!.geometry;
        note.material = money[i]!.material;
        note.visible = true;
        note.position.copy(at);
      },
      done: () => (note.visible = false),
    });
  }
  /** The first thing goes on the flat hand; the rest is packed away. */
  private take(id: string, body: Athlete, glad: boolean) {
    body.play(glad ? HURRAY : CARRY);
    for (const h of this.has) if (h.who === id) h.held = true;
  }
  private taste(dt: number) {
    for (const [id, x] of this.tastes) {
      if (x.t < 0) continue;
      if (!x.t) {
        // Served on the way to the counter: first they arrive.
        const body = this.people.get(id)!,
          way = this.walks.get(body);
        if (way && !way.leaves && body.root.position.distanceTo(way.to) > 0.4)
          continue;
        const drinks = isTea(x.what.food) || x.what.food === 'drink';
        body.play(drinks ? SIP : NOD);
      }
      x.t += dt;
      if (x.t > TASTE.grab) x.what.held = true;
      if (x.t < TASTE.over) continue;
      this.tastes.delete(id);
      const body = this.people.get(id)!;
      if (x.leaves) this.take(id, body, x.glad);
      else {
        // They wait for more: back on the ledge with it.
        x.what.held = x.what.near = false;
        body.relax();
      }
    }
  }
  private clear(id: string) {
    this.tastes.delete(id);
    for (let i = this.has.length - 1; i >= 0; i -= 1) {
      const h = this.has[i]!;
      if (h.who !== id) continue;
      h.mesh.removeFromParent();
      this.has.splice(i, 1);
    }
  }
  private hold(dt: number) {
    const k = 1 - Math.exp(-dt * 13);
    for (const h of this.has) {
      if (!h.landed) continue;
      if (!h.held) {
        h.mesh.position.lerp(h.home, k);
        continue;
      }
      this.people.get(h.who)!.palm(1, this.hit).applyMatrix4(this.toLocal);
      this.hit.y += 0.02;
      if (h.near) h.mesh.position.copy(this.hit);
      else {
        h.mesh.position.lerp(this.hit, k);
        h.near = h.mesh.position.distanceTo(this.hit) < 0.02;
      }
      // One hand holds one thing.
      if (h.near && this.has.some((o) => o !== h && o.near && o.who === h.who))
        h.mesh.visible = false;
    }
  }

  /** Hands of those who wait: they tell how long it takes. */
  private waiting(dt: number) {
    for (const c of this.counter.customers) {
      const body = this.people.get(c.guest.id),
        idle = this.idle.get(c.guest.id);
      if (!body || !idle || c.state === 'coming' || body.busy) continue;
      idle.wait -= dt;
      if (idle.wait > 0) continue;
      const { does, rest } = next(c.patience / c.most, idle.n);
      body.play(does);
      idle.n += 1;
      idle.wait = rest * (0.7 + 0.6 * this.ctx.random());
    }
  }
  // -------------------------------------------------------------------- days

  private choose() {
    const { input } = this.ctx;
    const n = input.consume('choice1') ? 0 : input.consume('choice2') ? 1 : -1;
    if (n < 0) return;
    if (n === 1) {
      this.finish();
      return;
    }
    if (this.phase === 'morning') this.start();
    else {
      if (this.goalMet || this.mode === 'calm') this.day += 1;
      if (this.day >= DAYS.length) this.finish();
      else {
        this.open();
        this.phase = 'morning';
      }
    }
  }
  start() {
    this.phase = 'open';
    this.tell(DAYS[this.day]!.tip, 9);
    playSound('ui-confirm', { strength: 0.6 });
  }
  private finish() {
    this.phase = 'done';
  }
  private close() {
    const c = this.counter;
    this.phase = 'evening';
    this.goalMet = this.income >= this.goal;
    const w = this.week;
    w.served += c.served;
    w.lost += c.lost;
    w.bestRow = Math.max(w.bestRow, c.bestRow);
    if (this.goalMet || this.mode === 'calm') {
      w.total += c.income;
      w.day = this.day + 1;
    }
    playSound(this.goalMet ? 'applause' : 'talk-close', { strength: 0.6 });
  }

  // ------------------------------------------------------------- every frame

  update(dt: number) {
    this.time += dt;
    if (this.phase === 'open') {
      // The digits serve customers now; they must not answer the next question.
      for (const k of ['choice1', 'choice2'] as const)
        this.ctx.input.consume(k);
      this.counter.update(dt);
      this.news();
      if (this.counter.over) this.close();
    } else if (this.phase !== 'done') this.choose();
    this.hands.update(dt);
    this.draw(dt);
    this.taste(dt);
    this.waiting(dt);
    this.walk(dt);
    this.hold(dt);
    this.world(PLACE_X[1], TOP + 0.1, 0, this.shelfAt);
    this.behind.update(dt, this.shelfAt, this.ctx.camera);
    this.film(dt);
  }

  private film(dt: number) {
    const { pointer, still } = this.pointing;
    // The head turns a little with the mouse.
    const k = still || Math.abs(pointer.x) > 1 ? 0 : 1;
    this.look.at.copy(VIEW.at);
    this.look.at.x += 0.05 * k * pointer.x;
    this.look.look.copy(VIEW.look);
    this.look.look.x += 0.09 * k * pointer.x;
    this.look.look.y += 0.04 * k * pointer.y;
    this.world(this.look.at.x, this.look.at.y, this.look.at.z, this.shot.at);
    this.world(
      this.look.look.x,
      this.look.look.y,
      this.look.look.z,
      this.shot.look,
    );
    this.pointing.film(dt, this.shot, 4, LENS.width);
  }

  private draw(dt: number) {
    const { counter: c, stall } = this;
    const open = this.phase === 'open';
    stall.update(dt);
    stall.setShelf(c.shelf, this.late);
    for (let i = 0; i < 2; i += 1) {
      const p = this.shown[i]!,
        due = this.due[i]!;
      Object.assign(p, this.poured[i] ?? c.pans[i]!);
      const tea = teaIn(p);
      p.leaves = Math.max(0, p.leaves - due.leaves);
      p.sugar &&= !due.sugar;
      stall.setPan(i, p, tea);
    }
    stall.setOil(this.oilLate ? undefined : c.oil);
    stall.setGriddle(c.griddle, this.flip, this.way);
    for (const s of this.spots) {
      const { tag } = s;
      if (!tag) continue;
      const lit = open && s.id === this.hover,
        bright = open && usable(c, s.id);
      const word =
        s.id === 'pan0' || s.id === 'pan1'
          ? c.pans[s.id === 'pan0' ? 0 : 1].lit
            ? 'pour'
            : 'light'
          : s.word;
      // The bin has its word always: one looks for it in a hurry.
      const says = bright || lit || s.id === 'bin' ? word : '';
      tag.draw(`${says}|${bright}|${lit}`, (g) =>
        drawSign(g, tag.w, tag.h, s.key, says, bright, lit),
      );
    }
    this.pointing.cursor(open && this.hover ? 'pointer' : '');
    this.bubbles.forEach((b, i) => {
      const who = open ? c.at(i) : undefined;
      b.sprite.visible = Boolean(who && who.state !== 'coming');
      if (!who || who.state === 'coming') return;
      const lit = this.hover === `place${i}`;
      b.draw(bubbleKey(who, lit), (g) => drawBubble(g, who, lit));
      const worry = who.patience / who.most < 0.3 && !this.pointing.still;
      b.sprite.position.x =
        PLACE_X[i]! + (worry ? 0.008 * Math.sin(this.time * 24) : 0);
    });
    c.pans.forEach((p, i) => {
      const step = panStep(p),
        now = step === 'boils',
        late = this.poured[i] !== undefined;
      this.label(
        i,
        late ? '' : panWord(p),
        !p.lit || step === 'over'
          ? -1
          : now
            ? (p.heat - TIME.boil) / (TIME.over - TIME.boil)
            : p.heat / TIME.boil,
        step === 'over' ? 'spoilt' : now ? 'now' : 'plain',
      );
    });
    const { oil, griddle } = c;
    this.cooks(
      2,
      oil?.t,
      TIME.samosa,
      TIME.samosaBurnt,
      oil ? oilWord(oil.t) : '',
    );
    this.cooks(
      3,
      griddle?.t,
      TIME.side,
      TIME.sideBurnt,
      griddle ? breadWord(griddle) : '',
    );
    this.smells(dt);
  }
  private cooks(
    i: number,
    t: number | undefined,
    ready: number,
    burnt: number,
    word: string,
  ) {
    const now = t ?? 0;
    this.label(
      i,
      word,
      now >= burnt
        ? -1
        : now >= ready
          ? (now - ready) / (burnt - ready)
          : now / ready,
      now >= burnt ? 'spoilt' : now >= ready ? 'now' : 'plain',
    );
  }
  /** The word on a pot, and how far it is; no word: no label. */
  private label(i: number, word: string, share: number, tone: Tone) {
    const g = this.labels[i]!;
    g.sprite.visible = word !== '' && this.phase === 'open';
    if (!g.sprite.visible) return;
    g.draw(`${word}|${Math.round(share * 30)}|${tone}`, (c) =>
      drawLabel(c, g.w, g.h, word, share, tone),
    );
  }
  /** One cloud over something hot. */
  private rise(
    from: Puffs,
    x: number,
    y: number,
    z: number,
    r: number,
    thick: number,
  ) {
    const a = Math.random() - 0.5,
      b = Math.random() - 0.5;
    from.emit({
      x: x + a * r * 1.6,
      y,
      z: z + b * r * 1.6,
      vx: a * 0.05,
      vy: 0.19 + 0.08 * Math.random(),
      vz: b * 0.05,
      life: 1.5,
      from: 0.05,
      to: 0.17,
      thick,
    });
  }
  /** Something hot is poured or something wet falls into the fat. */
  private burst(
    [x, z]: readonly [number, number],
    r: number,
    n: number,
    thick: number,
  ) {
    for (let i = 0; i < n; i += 1)
      this.rise(this.puffs, x, TOP + 0.12, z, r, thick);
  }
  /** Oil spits when bread is slapped on the griddle. */
  private spit(n: number) {
    for (let i = 0; i < n; i += 1) {
      const a = i * 2.4;
      this.flour.emit({
        x: AT.griddle[0] + 0.12 * Math.cos(a),
        y: TOP + 0.07,
        z: AT.griddle[1] + 0.12 * Math.sin(a),
        vx: 0.3 * Math.cos(a),
        vy: 0.32 + 0.1 * (i % 3),
        vz: 0.3 * Math.sin(a),
        life: 0.4,
        from: 0.014,
        to: 0.008,
        thick: 1,
      });
    }
  }
  /** Dough is slapped on: flour flies. */
  private dust() {
    for (let i = 0; i < 8; i += 1) {
      const a = i * 0.785;
      this.flour.emit({
        x: -0.28 + 0.05 * Math.cos(a),
        y: TOP + 0.05,
        z: 0.28 + 0.04 * Math.sin(a),
        vx: 0.24 * Math.cos(a),
        vy: 0.14,
        vz: 0.16 * Math.sin(a),
        life: 1,
        from: 0.04,
        to: 0.16,
        thick: 0.5,
      });
    }
  }

  /** Steam, smoke and the quiet hiss of the oil. */
  private smells(dt: number) {
    const { counter: c } = this;
    this.steamIn -= dt;
    if (this.steamIn <= 0) {
      this.steamIn = 0.2;
      c.pans.forEach((p, i) => {
        const s = panStage(p);
        if (this.poured[i] || s === 'cold' || (s === 'raw' && p.heat < 2.5))
          return;
        const [x, z] = AT.pans[i]!;
        this.rise(
          s === 'burnt' ? this.smoke : this.puffs,
          x,
          TOP + 0.16,
          z,
          0.07,
          s === 'raw' ? WARM : STEAM,
        );
      });
      // Hot tea steams before those who have it.
      for (const h of this.has)
        if (h.landed && h.mesh.visible && isTea(h.food)) {
          const { x, y, z } = h.mesh.position;
          this.rise(this.puffs, x, y + 0.13, z, 0.02, 0.4);
        }
      if (c.oil)
        this.rise(
          c.oil.t > TIME.samosa * 1.6 ? this.smoke : this.puffs,
          AT.oil[0],
          TOP + 0.1,
          AT.oil[1],
          0.09,
          WARM * 1.3,
        );
      if (c.griddle)
        this.rise(
          c.griddle.t > TIME.side * 1.6 ? this.smoke : this.puffs,
          AT.griddle[0],
          TOP + 0.08,
          AT.griddle[1],
          0.1,
          WARM,
        );
    }
    this.puffs.update(dt);
    this.smoke.update(dt);
    this.flour.update(dt);
    this.hiss -= dt;
    if (this.phase === 'open' && this.hiss <= 0 && (c.oil || c.griddle)) {
      this.hiss = 1.25;
      this.sound('tea-fry', c.oil ? AT.oil : AT.griddle, 0.22);
    }
  }

  // ----------------------------------------------------------------- reading

  hud(): MiniGameHud {
    const { counter: c } = this,
      day = DAYS[this.day] ?? DAYS.at(-1)!;
    const left = Math.ceil(c.left);
    const clock = left
      ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
      : 'closing';
    const calm = this.mode === 'calm';
    let question: MiniGameHud['question'];
    if (this.phase === 'morning')
      question = {
        text: `${day.name}. ${calm ? 'Nobody is in a hurry today.' : `Earn ${this.goal} rupees${this.ctx.friends ? ' together' : ''} before the counter closes.`}\n${day.tip}`,
        options: ['Open the counter', 'Leave'],
      };
    else if (this.phase === 'evening') {
      const last = this.day === DAYS.length - 1;
      const on = this.goalMet || calm;
      question = {
        text: `${c.served} served, ${c.lost} left hungry, ${c.tips} rupees tips.\n${on ? 'Well done!' : this.income >= this.goal * 0.75 ? `The goal was ${this.goal}. So close!` : `The goal was ${this.goal}. Tomorrow you know the kitchen better.`}`,
        options: [
          on
            ? last
              ? 'Count the money'
              : `On to ${DAYS[this.day + 1]!.name}`
            : `${day.name} again`,
          'Leave',
        ],
      };
    }
    return {
      score:
        this.phase === 'morning'
          ? `${day.name} morning`
          : `Rs ${this.income}${calm ? '' : ` of ${this.goal}`}`,
      status:
        this.phase === 'open'
          ? this.time < this.until
            ? this.message
            : this.hint()
          : this.phase === 'morning'
            ? 'The flames are on. The first ones are looking through the glass.'
            : `${day.name} is over.`,
      help: 'Click things, or use the keys on the signs. Tea: Q milk, W leaves, E sugar, R light, R again pours. 1 to 4 serve. U I O P give change. X throws away. Arrows and Enter work too. Esc leaves.',
      keys:
        this.phase === 'open'
          ? keysNow(c)
          : question
            ? [['1 / 2', 'choose']]
            : [],
      ...(question ? { question } : {}),
      board: this.panel(clock),
    };
  }
  private hint() {
    const c = this.counter;
    const p = c.paying;
    if (p)
      return `${p.guest.name} waits for ${p.due - p.back} rupees change (U I O P).`;
    const ready = c.pans.findIndex((x) => panStage(x) === 'ready');
    if (ready >= 0) return `The tea boils: pour it (${ready ? 'T' : 'R'}).`;
    const i = c.pans.findIndex((x) => !x.lit && x.milk);
    if (i >= 0) {
      const t = teaIn(c.pans[i]!);
      return t
        ? `In the pan: ${NAME[t]}. Light it (${i ? 'T' : 'R'}).`
        : 'The pan needs leaves (W).';
    }
    return c.customers.length ? 'Who wants what?' : 'A quiet moment.';
  }

  private panel(clock: string): BoardHud {
    const { counter: c } = this;
    const waiting = c.customers
      .filter((x) => x.state !== 'coming')
      .sort((a, b) => a.place - b.place);
    return {
      players:
        this.phase === 'open'
          ? [
              {
                name: 'Clock',
                note: `${clock} · row of ${c.row}`,
                color: '#ffc978',
                active: false,
              },
              ...waiting.map((x) => ({
                name: `${x.place + 1} ${x.guest.name}`,
                note:
                  x.state === 'paying'
                    ? `change ${x.due - x.back}`
                    : x.order
                        .filter((_, i) => !x.given[i])
                        .map((f) => (f === 'drink' ? 'cold' : f))
                        .join(' · '),
                color:
                  x.patience / x.most < 0.3
                    ? '#d3341f'
                    : x.patience / x.most < 0.6
                      ? '#e8a127'
                      : '#3d9950',
                active: x === c.paying,
              })),
            ]
          : [],
      actions: [],
      say: this.message,
      state: [
        this.phase,
        this.day,
        c.income,
        c.served,
        c.lost,
        c.shelf.filter(Boolean).join('+'),
        c.pans.map((p) => panStage(p)).join(','),
        waiting
          .map(
            (x) =>
              `${x.place}:${x.state}:${x.order.filter((_, i) => !x.given[i]).join('+')}:${x.due - x.back}`,
          )
          .join(','),
      ].join('|'),
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const w = this.week;
    return {
      summary: w.served
        ? `${verdict(w, this.mode === 'week' ? DAYS.length : 1)}: ${w.served} served, Rs ${w.total}, best row ${w.bestRow}`
        : 'The counter stays shut today.',
      score: {
        rupees: w.total,
        served: w.served,
        lost: w.lost,
        days: w.day,
        row: w.bestRow,
      },
      // With lines of its own the card offers "Play again".
      details: [
        `Served: ${w.served}, left hungry: ${w.lost}`,
        this.mode === 'calm'
          ? 'Calm practice keeps no best.'
          : 'Quick hands and right change make the money.',
      ],
    };
  }

  dispose() {
    for (const fn of this.undo) fn();
    this.pointing.dispose();
    this.hands.dispose();
    for (const s of this.spots) s.tag?.dispose();
    for (const t of [...this.bubbles, ...this.labels]) t.dispose();
    for (const a of this.people.values()) a.root.removeFromParent();
    this.players.dispose();
    this.behind.dispose();
    for (const id of this.people.keys()) this.clear(id);
    for (const p of [this.puffs, this.smoke, this.flour]) p.dispose();
    this.stall.dispose();
    this.root.removeFromParent();
  }
}

export const chairush: MiniGameDef = {
  id: 'chairush',
  title: 'Chai rush',
  modes: [
    { id: 'week', label: 'A week at the counter' },
    { id: 'friday', label: 'Friday rush' },
    { id: 'calm', label: 'Calm practice' },
  ],
  start: (ctx, mode) => new RushSession(ctx, mode as RushMode),
};
