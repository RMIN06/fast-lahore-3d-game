import * as THREE from 'three';
import { takeAway } from '../../realism/furniture';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { drawKey, hideBody, Puffs, Tag } from '../free/tag';
import { Athlete } from '../sports/athlete';
import { CHEER, DISMAY, EASY } from '../sports/motion';
import { Players } from '../sports/players';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { BUBBLE, bubbleKey, drawBubble, drawGauge } from './bubble';
import { REGULARS } from './guests';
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
import type { Cash, Customer, Event, Food, Week } from './rules';
import { AT, SHELF_TOP, Stall, TOP } from './stall';

// Chai rush: behind the counter of the cafe while everybody is hungry. The
// rules are in rules.ts; here is what one sees, hears and clicks.

type Phase = 'morning' | 'open' | 'evening' | 'done';
export type RushMode = 'week' | 'friday' | 'calm';

/** Where customers stand, to the right of the middle (m). */
const PLACE_X = [-0.86, -0.26, 0.34, 0.94] as const,
  PLACE_Z = -0.86;
/** Kitchen side, a little right of the middle: the panel covers the right edge. */
const VIEW: Shot = {
  at: new THREE.Vector3(0.44, 1.98, 1.3),
  look: new THREE.Vector3(0.44, 1.3, -0.6),
  fov: 62,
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
interface Flying {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  own: boolean;
}

const steam = new THREE.Color(0.12, 0.12, 0.12),
  smoke = new THREE.Color(0.09, 0.08, 0.075),
  hot = new THREE.Color(0.06, 0.06, 0.06);

export class RushSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'morning';
  day: number;
  counter: Counter;
  readonly week: Week = { day: 0, total: 0, served: 0, lost: 0, bestRow: 0 };
  readonly root = new THREE.Group();
  private readonly stall = new Stall();
  private readonly pointing: Pointing;
  private readonly players = new Players();
  private readonly people = new Map<string, Athlete>();
  private readonly walks = new Map<
    Athlete,
    { to: THREE.Vector3; leaves: boolean; side: number }
  >();
  private readonly bubbles: Tag[] = [];
  private readonly gauges: Tag[] = [];
  private readonly spots: Spot[] = [];
  private readonly puffs = new Puffs(80, 0.19);
  private readonly flying: Flying[] = [];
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
    this.root.add(this.stall.root, this.puffs.points);
    this.undo.push(
      takeAway('counter_food', spot.position[0], spot.position[2]),
      hideBody(ctx.scene),
    );
    for (const g of REGULARS) this.person(g);
    this.plan();
    this.pointing = new Pointing(ctx, {
      move: (ray) => (this.hover = this.under(ray)?.id),
      press: (ray) => this.use(this.under(ray)?.id),
      key: (code, again) => this.key(code, again),
    });
    this.counter = this.open();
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
    key: string,
    word: string,
    [x, z]: readonly [number, number],
    half: readonly [number, number, number],
    use: Spot['use'],
    tagAt?: readonly [number, number, number],
  ) {
    const s: Spot = {
      id,
      key,
      word,
      at: new THREE.Vector3(x, TOP + half[1], z),
      half: new THREE.Vector3(...half),
      use,
    };
    if (tagAt) {
      s.tag = new Tag(168, 46, 0.17);
      s.tag.sprite.position.set(...tagAt);
      this.root.add(s.tag.sprite);
    }
    this.spots.push(s);
  }

  private plan() {
    const front = 0.385,
      low = TOP + 0.005;
    const c = () => this.counter;
    this.spot(
      'samosa',
      'A',
      'samosa',
      AT.oil,
      [0.18, 0.09, 0.17],
      () => {
        const out = Boolean(c().oil);
        const why = c().fry();
        if (!why) this.sound(out ? 'plates' : 'tea-fry', AT.oil, 0.8);
        return why;
      },
      [AT.oil[0], TOP + 0.03, 0.175],
    );
    this.spot(
      'paratha',
      'S',
      'paratha',
      AT.griddle,
      [0.18, 0.07, 0.17],
      () => {
        const before = c().griddle?.side;
        const why = c().bake();
        if (!why)
          this.sound(before === 1 ? 'plates' : 'tea-fry', AT.griddle, 0.6);
        return why;
      },
      [AT.griddle[0], TOP + 0.03, 0.175],
    );
    AT.pans.forEach((at, i) =>
      this.spot(
        `pan${i}`,
        i ? 'T' : 'R',
        'light / pour',
        at,
        [0.13, 0.09, 0.15],
        () => this.pan(i),
        [at[0], TOP + 0.02, 0.175],
      ),
    );
    this.spot(
      'drink',
      'D',
      'cold drink',
      AT.ice,
      [0.2, 0.12, 0.16],
      () => {
        const why = c().drink();
        if (!why) this.sound('tea-bottle', AT.ice, 0.8);
        return why;
      },
      [AT.ice[0], TOP + 0.03, 0.165],
    );
    this.spot(
      'milk',
      'Q',
      'milk',
      AT.milk,
      [0.075, 0.09, 0.07],
      () => {
        const why = c().add('milk');
        if (!why) this.sound('tea-pour', AT.milk, 0.6);
        return why;
      },
      [AT.milk[0], low, front],
    );
    this.spot(
      'leaves',
      'W',
      'leaves',
      AT.leaves,
      [0.07, 0.08, 0.07],
      () => {
        const why = c().add('leaves');
        if (!why) this.sound('spoon', AT.leaves, 0.3);
        return why;
      },
      [AT.leaves[0], low, front],
    );
    this.spot(
      'sugar',
      'E',
      'sugar',
      AT.sugar,
      [0.07, 0.08, 0.07],
      () => {
        const why = c().add('sugar');
        if (!why) this.sound('spoon', AT.sugar, 0.3);
        return why;
      },
      [AT.sugar[0], low, front],
    );
    CASH.forEach((value, i) => {
      const at = AT.cash[i]!;
      this.spot(
        `cash${value}`,
        'UIOP'[i]!,
        String(value),
        at,
        [0.065, 0.03, 0.1],
        () => this.pay(value),
        [at[0], low, front + 0.02],
      );
      this.spots.at(-1)!.tag!.size(0.135);
    });
    this.spot(
      'bin',
      'X',
      'throw away',
      AT.bin,
      [0.08, 0.08, 0.08],
      () => {
        const what = c().bin();
        if (!what) return 'Nothing to throw away.';
        this.sound('tray', AT.bin, 0.5);
        this.tell(`Away with ${what}.`);
        return undefined;
      },
      [AT.bin[0], low, front],
    );
    for (let i = 0; i < PLACES; i += 1) {
      this.spots.push({
        id: `place${i}`,
        key: String(i + 1),
        word: 'serve',
        at: new THREE.Vector3(PLACE_X[i]!, 1.62, PLACE_Z + 0.05),
        half: new THREE.Vector3(0.29, 0.62, 0.2),
        use: () => c().serve(i),
      });
      const bubble = new Tag(BUBBLE.w, BUBBLE.h, 0.56, 30 + i);
      bubble.sprite.position.set(PLACE_X[i]!, 2.03, PLACE_Z + 0.12);
      bubble.sprite.visible = false;
      this.bubbles.push(bubble);
      this.root.add(bubble.sprite);
    }
    for (const [x, z] of [...AT.pans, AT.oil, AT.griddle]) {
      const g = new Tag(96, 96, 0.088, 25);
      g.sprite.position.set(x + 0.115, TOP + 0.17, z - 0.02);
      g.sprite.visible = false;
      this.gauges.push(g);
      this.root.add(g.sprite);
    }
  }

  private open(): Counter {
    const day = DAYS[this.day]!;
    this.counter = new Counter(
      day,
      REGULARS,
      this.ctx.random,
      this.mode === 'calm',
    );
    this.goalMet = false;
    this.message = '';
    return this.counter;
  }

  // ------------------------------------------------------------------- acting

  private pan(i: number): string | undefined {
    const p = this.counter.pans[i]!;
    if (!p.lit) {
      const why = this.counter.light(i);
      if (!why) this.sound('tea-flame', AT.pans[i]!, 0.8);
      return why;
    }
    const n = this.counter.pour(i);
    if (typeof n === 'string') return n;
    this.sound('tea-pour', AT.pans[i]!, 0.9);
    return undefined;
  }
  private pay(value: Cash): string | undefined {
    const who = this.counter.paying;
    const why = this.counter.coin(value);
    if (!who || why) return why;
    const i = CASH.indexOf(value);
    const [x, z] = AT.cash[i]!;
    this.fly(
      this.stall.money[i]!,
      new THREE.Vector3(x, TOP + 0.06, z),
      who,
      false,
    );
    return undefined;
  }

  /** Something on the counter, or a customer, is used. */
  use(id: string | undefined) {
    if (this.phase !== 'open' || !id) return;
    const why = this.spots.find((s) => s.id === id)?.use();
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

  private hear(e: Event) {
    if ('who' in e) {
      const { who } = e,
        g = this.guest(who),
        body = this.people.get(g.id)!;
      const at = [PLACE_X[who.place]!, PLACE_Z] as const;
      if (e.kind === 'comes') this.enter(body, who.place);
      else if (e.kind === 'orders') {
        this.tell(`${g.name}: “${this.line(g.say)}”`, 6);
        this.sound('talk-open', at, 0.5);
      } else if (e.kind === 'changes') {
        this.tell(`${g.name}: “${this.line(g.more ?? g.say)}”`, 6);
        this.sound('talk-open', at, 0.6);
      } else if (e.kind === 'gives') {
        const [x, z] = AT.shelf(e.from);
        this.hand(e.food, new THREE.Vector3(x, SHELF_TOP, z), who);
        this.sound('cup', at, 0.5);
      } else if (e.kind === 'pays') {
        this.sound(who.due ? 'tea-coins' : 'tea-till', at, 0.7);
        if (who.due)
          this.tell(
            `${g.name} pays ${who.paid} for ${who.paid - who.due}. Change: ${who.due}.`,
          );
      } else if (e.kind === 'coin') this.sound('tea-coins', at, 0.45);
      else if (e.kind === 'thanks') {
        this.tell(`${g.name}: “${this.line(g.thanks)}”`);
        this.sound('tea-till', at, 0.8);
        if (who.patience / who.most > 0.7) body.play(CHEER, 0, 1.3);
        this.leave(body, who.place);
      } else if (e.kind === 'angry') {
        this.tell(`${g.name}: “${this.line(g.angry)}”`);
        playSound('ui-error', { strength: 0.6 });
        body.play(DISMAY, 0, 1.2);
        this.leave(body, who.place);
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
  private enter(body: Athlete, place: number) {
    const side = PLACE_X[place]! < 0 ? -1 : 1;
    const from = this.world(side * 2.9, 0, -2.3);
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
    });
  }
  private leave(body: Athlete, place: number) {
    const side = PLACE_X[place]! < 0 ? -1 : 1;
    this.walks.set(body, {
      to: this.world(side * 3.3, 0, -2.6),
      leaves: true,
      side,
    });
  }
  private walk(dt: number) {
    for (const [body, w] of this.walks) {
      // Glad or sad first, then away.
      if (w.leaves && body.busy && body.t < 1.1) {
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
        this.walks.delete(body);
        continue;
      }
      body.update(dt);
    }
  }

  private hand(food: Food, from: THREE.Vector3, to: Customer) {
    const m = new THREE.Mesh(this.stall.foods[food], this.stall.paint);
    this.root.add(m);
    this.fly(m, from, to, true);
  }
  private fly(
    mesh: THREE.Mesh,
    from: THREE.Vector3,
    to: Customer,
    own: boolean,
  ) {
    const old = this.flying.find((f) => f.mesh === mesh);
    const f: Flying = {
      mesh,
      from,
      to: new THREE.Vector3(PLACE_X[to.place]! + 0.16, 1.12, PLACE_Z + 0.2),
      t: 0,
      own,
    };
    mesh.visible = true;
    mesh.position.copy(from);
    if (old) Object.assign(old, f);
    else this.flying.push(f);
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
    this.goalMet = c.income >= c.day.goal;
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
      for (const e of this.counter.take()) this.hear(e);
      if (this.counter.over) this.close();
    } else if (this.phase !== 'done') this.choose();
    this.draw(dt);
    this.walk(dt);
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
    this.pointing.film(dt, this.shot, 4, 1.02);
  }

  private draw(dt: number) {
    const { counter: c, stall } = this;
    const open = this.phase === 'open';
    stall.update(dt);
    stall.setShelf(c.shelf);
    c.pans.forEach((p, i) => stall.setPan(i, p, teaIn(p)));
    stall.setOil(c.oil);
    stall.setGriddle(c.griddle, dt);
    for (const s of this.spots)
      s.tag?.draw(`${s.word}|${s.id === this.hover}`, (g) =>
        drawKey(g, s.tag!.w, s.tag!.h, s.key, s.word, s.id === this.hover),
      );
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
    this.gauge(0, c.pans[0], c.pans[0].heat);
    this.gauge(1, c.pans[1], c.pans[1].heat);
    this.dial(2, c.oil?.t, TIME.samosa, TIME.samosaBurnt, 'oil');
    this.dial(
      3,
      c.griddle?.t,
      TIME.side,
      TIME.sideBurnt,
      c.griddle?.side ? 'done?' : 'turn',
    );
    for (let i = this.flying.length - 1; i >= 0; i -= 1) {
      const f = this.flying[i]!;
      f.t += dt / 0.42;
      const t = Math.min(1, f.t),
        s = t * t * (3 - 2 * t);
      f.mesh.position.lerpVectors(f.from, f.to, s);
      f.mesh.position.y += 0.16 * Math.sin(Math.PI * s);
      if (t < 1) continue;
      f.mesh.visible = false;
      if (f.own) f.mesh.removeFromParent();
      this.flying.splice(i, 1);
    }
    this.smells(dt);
  }
  private gauge(i: number, p: { lit: boolean }, heat: number) {
    const pan = this.counter.pans[i]!;
    const s = panStage(pan);
    this.dial(
      i,
      p.lit ? heat : undefined,
      TIME.boil,
      TIME.over,
      s === 'burnt' ? 'X' : s === 'ready' ? 'pour' : 'boil',
    );
  }
  private dial(
    i: number,
    now: number | undefined,
    ready: number,
    burnt: number,
    word: string,
  ) {
    const g = this.gauges[i]!;
    g.sprite.visible = now !== undefined && this.phase === 'open';
    if (now === undefined) return;
    const done =
      now >= burnt ? 'X' : i === 2 ? (now >= ready ? 'lift' : 'oil') : word;
    g.draw(`${Math.round(Math.min(now, burnt) * 6)}|${done}`, (c) =>
      drawGauge(c, 96, now, ready, burnt, done),
    );
  }
  /** Steam, smoke and the quiet hiss of the oil. */
  private smells(dt: number) {
    const { counter: c } = this;
    this.steamIn -= dt;
    if (this.steamIn <= 0) {
      this.steamIn = 0.16;
      c.pans.forEach((p, i) => {
        const s = panStage(p);
        if (s === 'cold' || (s === 'raw' && p.heat < 2.5)) return;
        const [x, z] = AT.pans[i]!;
        this.puffs.add(
          x + (Math.random() - 0.5) * 0.1,
          TOP + 0.17,
          z,
          s === 'burnt' ? smoke : s === 'ready' ? steam : hot,
        );
      });
      if (c.oil)
        this.puffs.add(
          AT.oil[0] + (Math.random() - 0.5) * 0.12,
          TOP + 0.12,
          AT.oil[1],
          c.oil.t > TIME.samosa * 1.6 ? smoke : hot,
        );
      if (c.griddle)
        this.puffs.add(
          AT.griddle[0],
          TOP + 0.1,
          AT.griddle[1],
          c.griddle.t > TIME.side * 1.6 ? smoke : hot,
        );
    }
    this.puffs.update(dt);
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
        text: `${day.name}. ${calm ? 'Nobody is in a hurry today.' : `Earn ${day.goal} rupees before the counter closes.`}\n${day.tip}`,
        options: ['Open the counter', 'Leave'],
      };
    else if (this.phase === 'evening') {
      const last = this.day === DAYS.length - 1;
      const on = this.goalMet || calm;
      question = {
        text: `${c.served} served, ${c.lost} left hungry, ${c.tips} rupees tips.\n${on ? 'Well done!' : c.income >= day.goal * 0.75 ? `The goal was ${day.goal}. So close!` : `The goal was ${day.goal}. Tomorrow you know the kitchen better.`}`,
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
          : `Rs ${c.income}${calm ? '' : ` of ${day.goal}`}`,
      status:
        this.phase === 'open'
          ? this.time < this.until
            ? this.message
            : this.hint()
          : this.phase === 'morning'
            ? 'The flames are on. The first ones are looking through the glass.'
            : `${day.name} is over.`,
      help: 'Click things, or use the keys on the signs. Tea: Q milk, W leaves, E sugar, R light, R again pours. 1 to 4 serve. U I O P give change. X throws away. Arrows and Enter work too. Esc leaves.',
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
    };
  }

  dispose() {
    for (const fn of this.undo) fn();
    this.pointing.dispose();
    for (const f of this.flying) f.mesh.removeFromParent();
    this.flying.length = 0;
    for (const s of this.spots) s.tag?.dispose();
    for (const t of [...this.bubbles, ...this.gauges]) t.dispose();
    for (const a of this.people.values()) a.root.removeFromParent();
    this.players.dispose();
    this.puffs.dispose();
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
