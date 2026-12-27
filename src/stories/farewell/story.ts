import { Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import { yawTo } from '../../minigames/kit';
import type { Vec3 } from '../../minigames/types';
import { bearing } from '../../minigames/world/routes';
import { CHEER, DISMAY, EASY, THROW } from '../../minigames/sports/motion';
import {
  ARGUE,
  CALL_FOR_IT,
  HANDS_ON_HEAD,
  HUG,
  LEAP,
  WAVE_OFF,
} from '../../minigames/sports/motion-futsal';
import {
  CLAP,
  EXPLAIN,
  GIGGLE,
  NOD,
  POINT,
} from '../../minigames/classroom/poses';
import { clearFx, lookTo, shake, slowMotion } from '../../fx/screen';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { reward } from '../../state/conduct-store';
import { npcCurtain } from '../../state/npc-store';
import { FAIR } from '../../systems/weather';
import { loadedCampus } from '../../world/campus';
import { Ducking, duckUnder } from '../kit/duck';
import { isClear, openPlace } from '../kit/ground';
import { capture, polaroid } from '../kit/photo';
import type { Script, Stage, Step } from '../kit/stage';
import type { StoryStart } from '../defs';
import { Blots, Clouds, Drops } from '../live/fx3d';
import { LiveSession } from '../live/session';
import type { Live } from '../live/session';
import { PropShop } from '../live/shop';
import { BACK, CREAM, EGG, INK_HIGH, INK_WIDE, POWDER } from '../live/stains';
import { ownBody, Troupe } from '../live/troupe';
import type { Person } from '../live/troupe';
import { farewellData } from './data';
import type { FarewellData } from './data';
import { Fray } from './fray';
import type { Landing } from './fray';
import { Glass, GLASS_H, GLASS_W } from './glass';
import {
  bowl,
  bus as makeBus,
  BUS_FLOOR,
  BUS_LONG,
  cake,
  eggTray,
  flags,
  bustOf,
  garlandWorn,
  lunch,
  marker,
  phone,
  pie,
  pillow,
  pole,
  table,
  tripod,
  welcome,
} from './props';
import type { Bus, Bust } from './props';
import {
  carries,
  eats,
  PHONES,
  RIDES,
  SLEEPS,
  STILL,
  waves,
  WRITES,
} from './poses';
import {
  EGGS,
  FULL,
  looksAt,
  MERCY,
  PATIENCE,
  photoWord,
  stirs,
  Tally,
} from './rules';

// Farewell day: the last afternoon with friends on the lawn. Colour, eggs, cake,
// a shirt to write on, prizes, a photo, and the last bus. Everything is done by
// hand: aim, strength, timing, and a pen that follows the mouse. What lands on a
// shirt stays there to the end.

/** Late afternoon light, some time before sunset. */
const DAY = 3,
  AFTERNOON = 15 * 60 + 58,
  LATE = 16 * 60 + 22;
const ROOM = 7.4;
const PACE = { walk: 3, sprint: 4.8 },
  /** Down on bent knees. */
  LOW = { walk: 1.7, sprint: 2.3 };
/** So far the camera comes down with somebody who ducks (m). */
const DIP = 0.42;
const MAN = 'fx-laughs-man',
  WOMAN = 'fx-laughs-woman';

const v = new Vector3(),
  u = new Vector3(),
  w = new Vector3();
const vec = (p: Vector3): Vec3 => [p.x, p.y, p.z];

const cache = new Map<string, Vec3>();
function open({ area, at }: FarewellData['place'], radius: number): Vec3 {
  const known = cache.get(area);
  if (known) return known;
  const a = loadedCampus.campus.areas.find((x) => x.id.endsWith(area));
  if (!a?.polygon) throw new Error(`There is no area "${area}"`);
  const xs = a.polygon.map((p) => p[0]),
    zs = a.polygon.map((p) => p[1]);
  const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * at[0],
    z = Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * at[1];
  const free = openPlace([x, 0, z], radius, 34) ?? openPlace([x, 0, z], 5, 40);
  if (!free) throw new Error(`No open ground in "${area}"`);
  cache.set(area, free);
  return free;
}

type Mode = 'powder' | 'egg';
interface Mind {
  next: number;
  wind: number;
  roam: number;
  dye: string;
}

class Farewell {
  readonly shop = new PropShop();
  readonly troupe: Troupe;
  readonly you: Person;
  readonly friends: Person[];
  readonly glass: Glass;
  readonly fray: Fray;
  readonly at: Vec3;
  readonly her: boolean;
  private readonly clouds: Clouds | undefined;
  private readonly drops: Drops | undefined;
  private readonly blots: Blots | undefined;
  private readonly minds = new Map<Person, Mind>();
  private mode: Mode | undefined;
  /** So long nobody throws at you: a breath after each throw, a longer one after a hit (s). */
  private calm = 0;
  tally = new Tally();
  private curtain: Vec3;
  private readonly loops = new Set<FxLoop>();
  private spoke = 0;
  /** Splashes and eggs in all, for the end. */
  private readonly sum = { hits: 0, got: 0, eggs: 0, prizes: 0 };
  private tray: ReturnType<typeof eggTray> | undefined;
  private cake: Object3D | undefined;
  private camera3: ReturnType<typeof tripod> | undefined;
  private readonly party: Object3D[] = [];
  private photo: HTMLCanvasElement | undefined;
  /** Movement of the mouse since it was asked last. */
  private readonly mouse = { x: 0, y: 0 };

  constructor(
    readonly s: Stage,
    readonly live: Live,
    readonly data: FarewellData,
  ) {
    const { drawn, ctx } = s;
    fxWant('farewell', 'laughs', 'rumours');
    this.at = open(data.place, ROOM);
    this.curtain = this.at;
    this.her = ownBody() === 'female';
    this.troupe = new Troupe(drawn);
    s.add(this.troupe.group);
    const body = ownBody();
    this.friends = (this.her ? data.women : data.men).map((f) =>
      this.troupe.add({ ...f, body, shirt: '#f3f1ea' }),
    );
    this.you = this.troupe.addYou('#f6f4ee');
    for (const p of this.friends)
      this.minds.set(p, { next: 3, wind: 0, roam: 0, dye: data.colours[0]! });
    if (drawn) {
      this.clouds = new Clouds(s.group, s.random);
      this.drops = new Drops(s.group, s.random);
      this.blots = new Blots(s.group);
    }
    this.glass = new Glass(drawn, s.random);
    this.fray = new Fray(ctx, drawn, s.group, this.shop, this.troupe, (l) =>
      this.landed(l),
    );
    if (drawn) this.dress();
    const before = npcCurtain.current;
    const mine = (at: readonly [number, number, number]) =>
      Math.hypot(at[0] - this.curtain[0], at[2] - this.curtain[2]) < 22;
    npcCurtain.current = mine;
    if (typeof window !== 'undefined')
      ctx.listen(window, 'mousemove', (e) => {
        this.mouse.x += (e as MouseEvent).movementX || 0;
        this.mouse.y += (e as MouseEvent).movementY || 0;
      });
    s.each((dt) => this.frame(dt));
    s.onEnd(() => {
      if (npcCurtain.current === mine) npcCurtain.current = before;
      for (const l of this.loops) l.stop(0.2);
      this.fray.dispose();
      this.troupe.dispose();
      this.clouds?.dispose();
      this.drops?.dispose();
      this.blots?.dispose();
      this.shop.dispose();
      clearFx();
    });
  }

  /** Flags, table, bowls, cake and camera on the lawn. */
  private dress(): void {
    const { shop, s, at, data } = this;
    const put = (o: Object3D, x: number, y: number, z: number, yaw = 0) => {
      o.position.set(at[0] + x, at[1] + y, at[2] + z);
      o.rotation.y = yaw;
      s.add(o);
      this.party.push(o);
      return o;
    };
    const corners: [number, number][] = [
      [-5.6, -5.2],
      [0, -6.6],
      [5.6, -5.2],
    ];
    for (const [x, z] of corners) put(pole(shop, 3), x, 0, z);
    const top = (i: number) => new Vector3(corners[i]![0], 2.9, corners[i]![1]);
    put(flags(shop, top(0), top(1), data.colours), 0, 0, 0);
    put(flags(shop, top(1), top(2), data.colours), 0, 0, 0);
    put(welcome(shop), 0, 2.05, -6.5);
    put(table(shop), 0, 0, -4.6);
    data.colours.forEach((dye, i) =>
      put(bowl(shop, dye), -0.85 + i * 0.2, 0.76, -4.42 - (i % 2) * 0.22),
    );
    this.tray = put(eggTray(shop), 0.42, 0.76, -4.6) as ReturnType<
      typeof eggTray
    >;
    this.cake = put(cake(shop), 0.8, 0.76, -4.62);
    this.camera3 = put(tripod(shop), 5.4, 0, 1.5, 0.9) as ReturnType<
      typeof tripod
    >;
  }

  private readonly duck = new Ducking();
  private get high(): number {
    return this.s.ctx.renderer?.domElement.height ?? 720;
  }
  private moved(): { x: number; y: number } {
    const { x, y } = this.mouse;
    this.mouse.x = this.mouse.y = 0;
    return { x, y };
  }
  private frame(dt: number): void {
    const { s } = this;
    const yaw = s.ctx.player.yaw();
    this.troupe.update(dt, s.feet, yaw);
    this.think(dt);
    this.fray.update(dt);
    this.clouds?.update(dt, this.high);
    this.drops?.update(dt);
    this.glass.update(dt);
    this.live.glass = this.glass.used ? this.glass.canvas : undefined;
  }
  /** Runs this in every frame until it says true; at most so long. */
  private *until(fn: (dt: number) => boolean, most = PATIENCE): Step<boolean> {
    let t = 0;
    while (t < most) {
      const dt = yield;
      t += dt;
      if (fn(dt)) return true;
    }
    return false;
  }
  private sound(
    name: string,
    p: Vector3 | undefined,
    gain = 1,
    rate = 1,
  ): void {
    fxPlay(name, { gain, rate, ...(p ? { at: vec(p) } : {}) });
  }
  private laugh(p: Person, gain = 0.8): void {
    fxPlay(this.her ? WOMAN : MAN, {
      at: [p.at.x, p.head, p.at.z],
      gain,
      rate: 0.92 + this.s.random() * 0.16,
    });
  }
  /** Lines in a fight come now and then, not with every splash. */
  private chatter(p: Person, list: readonly string[]): void {
    if (this.s.clock - this.spoke < 2.6) return;
    this.spoke = this.s.clock;
    this.live.say(p.name, this.s.pick(list), 2.1);
  }

  // ---- the friends in a fight ----

  private think(dt: number): void {
    const { mode, at, s, you } = this;
    if (!mode) return;
    this.calm -= dt;
    let winding = 0;
    for (const m of this.minds.values()) if (m.wind > 0) winding += 1;
    for (const [p, m] of this.minds) {
      if (p.hidden) continue;
      if (m.wind > 0) {
        m.wind -= dt;
        p.see(you);
        if (m.wind <= 0) {
          // Where you will be, with the hand of a friend who laughs.
          const { vx, vz } = you.athlete;
          const far = p.far(you.at.x, you.at.z);
          const time = far / 10 + 0.11;
          v.set(
            you.at.x + vx * time * 0.55 + (s.random() - 0.5) * 0.55,
            you.at.y + 1.25 + (s.random() - 0.5) * 0.5,
            you.at.z + vz * time * 0.55 + (s.random() - 0.5) * 0.55,
          );
          // Who has had enough hears every other one fly past.
          if (this.tally.got >= MERCY && s.random() < 0.5) {
            const side = s.random() < 0.5 ? -0.95 : 0.95;
            v.x += Math.cos(p.yaw) * side;
            v.z -= Math.sin(p.yaw) * side;
          }
          this.fray.throwAt(p, mode, m.dye, v, 9.5 + s.random() * 2);
          this.fray.hold(p, undefined);
          m.next = 7 + s.random() * 6;
          this.calm = Math.max(this.calm, 2.4);
        }
        continue;
      }
      m.next -= dt;
      m.roam -= dt;
      if (m.next < 0 && !winding && this.calm < 0 && !p.athlete.busy) {
        winding += 1;
        m.wind = 0.85;
        m.dye = mode === 'egg' ? '#ffffff' : s.pick(this.data.colours);
        p.way = undefined;
        this.fray.hold(p, mode, m.dye);
        p.athlete.windUp(THROW, 0.12);
        continue;
      }
      if (m.roam < 0) {
        m.roam = 2.4 + s.random() * 2.6;
        const a = s.random() * Math.PI * 2,
          r = 3.4 + s.random() * 2.6;
        let x = you.at.x + Math.sin(a) * r,
          z = you.at.z + Math.cos(a) * r;
        const out = Math.hypot(x - at[0], z - at[2]);
        if (out > ROOM - 1.3) {
          x = at[0] + ((x - at[0]) / out) * (ROOM - 1.3);
          z = at[2] + ((z - at[2]) / out) * (ROOM - 1.3);
        }
        // The table is not for running through.
        if (z < at[2] - 3.4) z = at[2] - 3.4;
        const crowded = this.friends.some(
          (q) => q !== p && Math.hypot(q.at.x - x, q.at.z - z) < 1.1,
        );
        if (!crowded && Math.hypot(x - you.at.x, z - you.at.z) > 2.6)
          p.go(x, z, 1.9 + s.random() * 1.2);
      }
      if (!p.way) p.see(you);
      else p.athlete.look.set(you.at.x, you.head, you.at.z);
    }
  }

  private landed({ kind, dye, by, at, v: speed, hit }: Landing): void {
    const { s, data, live, tally } = this;
    const p = at.clone();
    const target = hit?.person;
    if (kind === 'powder') {
      this.clouds?.burst(p, dye, speed, target ? 26 : 16, target ? 1 : 0.8);
      this.sound('fx-farewell-puff', p, target ? 1 : 0.6);
      if (!hit) this.blots?.put(p.x, p.y, p.z, 0.3 + s.random() * 0.25, dye);
    } else if (kind === 'egg') {
      const floor = this.you.at.y;
      this.drops?.splash(
        p,
        ['#fff6e0', '#ffb21a', '#ffc648'],
        20,
        2.6,
        0.018,
        floor,
        speed,
      );
      this.drops?.splash(p, ['#ead0b0'], 9, 2.2, 0.022, floor, speed);
      this.sound('fx-farewell-egg', p, 1.1);
      if (!hit) {
        this.blots?.put(p.x, p.y, p.z, 0.2, '#f4efdc');
        this.blots?.put(p.x + 0.02, p.y + 0.004, p.z, 0.08, '#ffb01c');
      }
    } else {
      this.flowers(p, hit);
      return;
    }
    if (!target || !hit) return;
    if (kind === 'powder') {
      target.stains.add(POWDER, hit.rest, 0.17 + s.random() * 0.07, dye);
      // The cloud finds more of the shirt than the hand did.
      w.copy(hit.rest);
      w.x += (s.random() - 0.5) * 0.24;
      w.y += (s.random() - 0.5) * 0.3;
      target.stains.add(POWDER, w, 0.1 + s.random() * 0.06, dye);
    } else {
      target.stains.add(EGG, hit.rest, 0.1 + s.random() * 0.03);
      fxPlay('fx-farewell-drip', { at: vec(p), delay: 0.6, gain: 0.8 });
    }
    if (target.id === 'you') {
      tally.got += 1;
      this.calm = 5 + Math.min(4, tally.got);
      this.sum.got += 1;
      if (kind === 'powder') this.glass.powder(dye);
      else this.glass.egg();
      shake(0.03, 0.25);
      target.play(DISMAY, 1.5);
      by.play(CHEER, 1.1);
      this.laugh(by);
      this.chatter(by, kind === 'egg' ? data.eggedYou : data.gotYou);
      return;
    }
    if (by.id !== 'you') return;
    const n = tally.add(target.id);
    if (kind === 'egg') this.sum.eggs += 1;
    else this.sum.hits += 1;
    const m = this.minds.get(target);
    if (m) {
      // Startled: an arm that was up comes down.
      if (m.wind > 0) this.fray.hold(target, undefined);
      m.wind = 0;
      m.next = Math.max(m.next, 1.6);
    }
    target.way = undefined;
    target.play(s.pick(hit.head ? [HANDS_ON_HEAD] : [DISMAY, LEAP, ARGUE]));
    this.sound('fx-laughs-yelp', target.at, 0.7, 0.95 + s.random() * 0.15);
    if (hit.head) live.big('Right on the head!', 'good');
    else if (kind === 'powder' && n === FULL)
      live.big(`${target.name} is full!`, 'good');
    const other = s.pick(this.friends.filter((f) => f !== target));
    if (!other.athlete.busy) {
      other.see(target, false);
      other.play(GIGGLE);
    }
    this.laugh(other);
    this.chatter(target, kind === 'egg' ? data.egged : data.hit);
  }

  // ---- the day ----

  *play(skip = 0): Script {
    const { s, live, at, data } = this;
    s.at(DAY, AFTERNOON, FAIR);
    s.put([at[0], at[1], at[2] + 3.4], [at[0], at[1], at[2] - 4]);
    this.circle();
    let turn = -0.5;
    live.card = (dt) => {
      turn += dt * 0.06;
      this.frame(dt);
      s.time.tick(dt);
    };
    s.still = true;
    live.film((eye, target) => {
      eye.set(
        at[0] + Math.sin(turn) * 7.6,
        at[1] + 1.75,
        at[2] + Math.cos(turn) * 7.6,
      );
      target.set(at[0], at[1] + 1.25, at[2] - 0.6);
    });
    yield;
    live.card = undefined;
    const day = [
      () => this.powder(),
      () => this.eggs(),
      () => this.cakes(),
      () => this.shirts(),
      () => this.prizes(),
      () => this.group(),
      () => this.bus(),
    ];
    for (const part of day.slice(skip)) yield* part();
    reward({
      mission: 'farewell',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
    const { hits, got, eggs, prizes } = this.sum;
    return {
      summary: 'The shirt will not get clean again. Good.',
      score: { hits, eggs, prizes, got },
      details: [
        `Colour that found a friend: ${hits}`,
        `Eggs that found a friend: ${eggs}`,
        `Colour and egg that found you: ${got}`,
        ...data.last.slice(1),
      ],
    };
  }

  /** Friends in a half circle, talking. */
  private circle(): void {
    const { at } = this;
    this.friends.forEach((p, i) => {
      const a = -1.35 + i * 0.68;
      p.hidden = false;
      p.stand(EASY);
      p.put(at[0] + Math.sin(a) * 2.5, at[2] - 0.6 - Math.cos(a) * 1.9, 0);
      p.watch(at[0], at[1] + 1.5, at[2] + 1.4);
    });
  }
  /** Behind the player, hands on. */
  private free(goal: string, glide = 0.9): void {
    const { s, live } = this;
    s.still = false;
    live.pace = PACE;
    live.shoulder({ glide });
    // The view goes down with the head.
    const { camera } = s.ctx,
      over = s.camera;
    s.camera = () => {
      over?.();
      camera.position.y -= DIP * this.duck.depth;
    };
    live.goal = goal;
    this.fray.charger.reset(s.ctx.input);
    for (const a of ['interact', 'primary', 'jump', 'tackle'] as const)
      s.ctx.input.consume(a);
  }
  /** Duck while F is held; keeps the player on the lawn. */
  private body(dt: number): void {
    const { s, you, at, duck, live } = this;
    // Whoever throws has to come up for it.
    const low = s.ctx.input.isHeld('tackle') && !you.athlete.waiting;
    let danger = this.fray.comesTo(you);
    for (const m of this.minds.values()) if (m.wind > 0) danger = true;
    duck.update(dt, low, danger);
    you.stand(duck.stance);
    live.pace = low ? LOW : PACE;
    const f = s.feet;
    const dx = f[0] - at[0],
      dz = f[2] - at[2],
      r = Math.hypot(dx, dz);
    if (r > ROOM)
      s.ctx.player.teleport([
        at[0] + (dx / r) * (ROOM - 0.1),
        f[1],
        at[2] + (dz / r) * (ROOM - 0.1),
      ]);
  }

  /** Upright again, for whatever comes next. */
  private upright(): void {
    this.duck.update(9, false, false);
    this.you.stand(EASY);
  }
  /** Friends beside the one who is meant duck when something flies past them. */
  private flinch(): void {
    const { fray, you, friends, s } = this;
    const x = fray.goal.x - you.at.x,
      z = fray.goal.z - you.at.z,
      long = Math.hypot(x, z) || 1;
    for (const p of friends) {
      if (p === fray.meant || p.hidden || p.athlete.busy) continue;
      const px = p.at.x - you.at.x,
        pz = p.at.z - you.at.z;
      const along = (px * x + pz * z) / long,
        off = (px * z - pz * x) / long;
      if (along < 0.8 || along > long + 1.6 || Math.abs(off) > 1.5) continue;
      // The arm on the side it comes past.
      const side = Math.sin(p.yaw - Math.atan2(-x, -z)) * off > 0 ? 1 : 0;
      p.play(duckUnder(side, 1.15 + s.random() * 0.3), 1, -0.05 * along);
    }
  }

  /** A: colour. */
  private *powder(): Step {
    const { s, live, data, fray, friends, at } = this;
    live.chapter('Farewell day', 'Colour');
    const [a, b] = [friends[2]!, friends[3]!];
    // A cut: a glide from the start card would go through the head of the player.
    live.film((eye, target) => {
      eye.set(at[0] + 1.2, at[1] + 1.6, at[2] + 2.2);
      target.set(at[0] + 0.3, at[1] + 1.4, at[2] - 2);
    });
    yield* s.wait(1);
    a.play(EXPLAIN);
    yield* live.says(a.name, data.begin[0]!);
    // The first one comes without warning.
    fray.targets = [...friends, this.you];
    v.set(this.you.at.x, this.you.at.y + 1.3, this.you.at.z);
    b.see(this.you);
    b.athlete.windUp(THROW, 0.12);
    fray.hold(b, 'powder', data.colours[0]);
    yield* live.says(b.name, data.begin[1]!, -0.4);
    v.set(this.you.at.x, this.you.at.y + 1.3, this.you.at.z);
    fray.throwAt(b, 'powder', data.colours[0]!, v, 9);
    fray.hold(b, undefined);
    yield* s.wait(0.75);
    this.tally = new Tally();
    this.free('Colour every friend: hold the click, aim, let go.');
    live.keys = [
      ['Hold click', 'throw: longer, farther'],
      ['W A S D', 'Run'],
      ['Hold F', 'duck'],
    ];
    fray.load = 'powder';
    let dye = 0;
    fray.dye = data.colours[dye]!;
    fray.hold(this.you, 'powder', fray.dye);
    this.mode = 'powder';
    this.calm = 3;
    let thrown = fray.thrown;
    const ids = friends.map((f) => f.id);
    yield* this.until((dt) => {
      this.body(dt);
      const power = fray.aimed();
      if (fray.thrown > thrown) {
        thrown = fray.thrown;
        this.flinch();
        dye = (dye + 1) % data.colours.length;
        fray.dye = data.colours[dye]!;
        fray.hold(this.you, 'powder', fray.dye);
      }
      live.aim = { power: power ?? 0, on: this.under() !== undefined };
      const full = this.tally.full(ids);
      live.chips = [
        ['Full of colour', `${full} of ${friends.length}`],
        ['On you', `${this.tally.got}`],
      ];
      // Point to one who is still white.
      const white = friends
        .filter((f) => this.tally.of(f.id) < FULL)
        .sort((p, q) => this.near(p) - this.near(q))[0];
      live.over = white && !this.under() ? undefined : this.under()?.name;
      if (full >= 3 && white) live.goal = `${white.name} is still white!`;
      return full >= friends.length;
    });
    this.mode = undefined;
    this.upright();
    live.aim = undefined;
    live.over = undefined;
    live.keys = [];
    fray.rest();
    // All of it into the air at once.
    live.goal = '';
    live.chips = [];
    live.say(friends[0]!.name, data.together, 2.6);
    this.ring(1.7);
    s.still = true;
    live.film((eye, target) => {
      eye.set(at[0] + 0.6, at[1] + 0.95, at[2] + 6.2);
      target.set(at[0], at[1] + 1.9, at[2]);
    }, 0.9);
    yield* s.wait(2);
    for (const [i, word] of ['3', '2', '1'].entries()) {
      live.big(word);
      s.sound('go-tick', 0.7);
      if (i === 2)
        for (const p of this.troupe.people) p.athlete.windUp(CHEER, 0.3);
      yield* s.wait(0.6);
    }
    s.sound('go-start', 0.8);
    slowMotion(0.45, 1.6);
    for (const [i, p] of this.troupe.people.entries()) {
      p.play(LEAP);
      v.set(p.at.x, p.at.y + 2.1, p.at.z);
      for (let k = 0; k < 2; k += 1) {
        this.clouds?.burst(
          v,
          data.colours[(i + k * 3) % 6]!,
          u.set(0, 8, 0),
          30,
          1.5,
        );
        v.y += 0.5;
      }
      w.set((s.random() - 0.5) * 0.2, 1.3, -0.12);
      p.stains.add(POWDER, w, 0.24, data.colours[(i + 2) % 6]!);
      this.sound('fx-farewell-puff', p.at, 1);
    }
    fxPlay('fx-laughs-cheer', {
      at: at as [number, number, number],
      vital: true,
    });
    yield* s.wait(2.6);
  }
  private near(p: Person): number {
    const f = this.s.feet;
    return p.far(f[0], f[2]);
  }
  /** Everybody round the middle of the lawn, looking in. */
  private ring(r: number): void {
    const { at, s } = this;
    const all = this.troupe.people;
    all.forEach((p, i) => {
      const a = (i / all.length) * Math.PI * 2 + 0.3;
      const x = at[0] + Math.sin(a) * r,
        z = at[2] + Math.cos(a) * r;
      if (p === this.you) {
        s.ctx.player.teleport([x, at[1], z]);
        s.ctx.player.setYaw(yawTo([x, 0, z], at));
      } else {
        p.go(x, z, 3.4);
        p.heading = yawTo([x, 0, z], at);
        p.athlete.look.set(at[0], at[1] + 1.7, at[2]);
      }
    });
  }
  /** The friend under the point. */
  private under(): Person | undefined {
    const { camera } = this.s.ctx;
    camera.getWorldDirection(u);
    v.copy(camera.position).addScaledVector(u, 15);
    return this.friends.find(
      (p) => !p.hidden && p.touches(camera.position, v, 0.12),
    );
  }

  /** B: eggs. */
  private *eggs(): Step {
    const { s, live, data, fray, friends, at, you } = this;
    this.mode = undefined;
    live.chapter('Farewell day', 'Eggs');
    const [a, b] = [friends[0]!, friends[4]!];
    a.put(at[0] - 0.55, at[2] - 3.7, Math.PI);
    b.put(at[0] + 0.75, at[2] - 3.75, Math.PI);
    for (const p of [a, b]) p.watch(at[0], at[1] + 1.4, at[2]);
    s.still = true;
    live.film((eye, target) => {
      eye.set(at[0] + 0.1, at[1] + 1.45, at[2] - 1.4);
      target.set(at[0] + 0.15, at[1] + 1.15, at[2] - 4.2);
    }, 0.7);
    yield* s.wait(0.8);
    yield* live.says(a.name, data.eggs[0]!);
    fray.hold(b, 'egg');
    b.play(NOD);
    yield* live.says(b.name, data.eggs[1]!);
    fray.hold(b, undefined);
    this.tally = new Tally();
    s.ctx.player.teleport([at[0], at[1], at[2] + 1.2]);
    s.ctx.player.setYaw(0);
    this.free('Hit your friends with six eggs. They fly in a high arc!');
    fray.targets = [...friends, you];
    fray.load = 'egg';
    fray.hold(you, 'egg');
    this.mode = 'egg';
    live.keys = [
      ['Hold click', 'Throw an egg'],
      ['Hold F', 'duck'],
      ['W A S D', 'Dodge'],
    ];
    let eggs = 30;
    const begun = fray.thrown;
    yield* this.until((dt) => {
      this.body(dt);
      const power = fray.aimed();
      const gone = Math.min(30, fray.thrown - begun);
      if (30 - gone !== eggs) {
        eggs = 30 - gone;
        this.flinch();
        if (this.tray) this.tray.left.count = Math.max(0, eggs);
      }
      live.aim = { power: power ?? 0, on: this.under() !== undefined };
      live.chips = [
        ['Eggs that hit', `${Math.min(EGGS, this.tally.total)} of ${EGGS}`],
        ['On you', `${this.tally.got}`],
      ];
      return this.tally.total >= EGGS;
    });
    this.mode = undefined;
    this.upright();
    fray.rest();
    live.aim = undefined;
    live.keys = [];
    live.goal = '';
    live.chips = [];
    live.big('Omelette for everybody!', 'good');
    fxPlay('fx-laughs-crowd', {
      at: at as [number, number, number],
      vital: true,
    });
    for (const p of friends) if (!p.athlete.busy) p.play(GIGGLE);
    yield* s.wait(1.7);
  }

  /** C: the cake finds a face, and then another one. */
  private *cakes(): Step {
    const { s, live, data, friends, at, you, shop } = this;
    const { player, input } = s.ctx;
    const poor = friends[1]!;
    live.chapter('Farewell day', 'Cake');
    lookTo({ black: 1 }, 0.25);
    yield* s.wait(0.3);
    this.glass.clear();
    // He speaks to three of them, his back to you.
    const z0 = at[2] - 2.6;
    poor.stand(EASY);
    poor.put(at[0], z0, 0);
    [friends[0]!, friends[2]!, friends[3]!].forEach((p, i) => {
      p.stand(EASY);
      p.put(at[0] - 1.3 + i * 1.3, z0 - 1.55 + (i === 1 ? -0.25 : 0), Math.PI);
      p.see(poor);
    });
    const mate = friends[4]!;
    mate.stand(EASY);
    mate.put(at[0] + 1.3, at[2] + 4.3, 0.3);
    player.teleport([at[0] + 0.4, at[1], at[2] + 4.4]);
    player.setYaw(0);
    if (this.cake) {
      // In front of the speaker, so that everybody sees what is missing.
      this.cake.position.set(at[0] + 0.8, at[1] + 0.76, at[2] - 4.62);
    }
    const plate = s.drawn ? s.add(pie(shop)) : undefined;
    const stance = carries();
    you.stand(stance);
    const carried = s.each(() => {
      if (!plate || smashed) return;
      you.athlete.palm(1, plate.position);
      plate.rotation.set(
        you.athlete.waiting ? 0.2 : Math.PI / 2 - 0.25,
        you.yaw,
        0,
        'YXZ',
      );
      plate.position.y += 0.03;
    });
    let smashed = false;
    this.free('', 0);
    const him = this.her ? 'her' : 'him',
      he = this.her ? 'she' : 'he';
    lookTo({ black: 0 }, 0.4);
    live.pace = { walk: 1.7, sprint: 2.6 };
    mate.see(poor);
    mate.play(POINT);
    live.say(mate.name, data.cake[this.her ? 1 : 0]!, 3.4);
    live.keys = [
      ['W', `Behind ${him}`],
      ['Hold click', 'raise, let go: smash'],
    ];
    let t = 0,
      part = 0,
      angry = 0,
      seen = 0,
      line = 0,
      raised = 0;
    yield* this.until((dt) => {
      angry = Math.max(0, angry - dt);
      if (!angry) t += dt;
      const looks = angry > 0 || looksAt(t);
      if (looks || stirs(t)) {
        poor.heading = looks ? yawTo([poor.at.x, 0, poor.at.z], s.feet) : 0.7;
        poor.athlete.look.set(you.at.x, you.head, you.at.z);
      } else {
        poor.heading = 0;
        poor.athlete.look.set(at[0], at[1] + 1.5, z0 - 3);
        line -= dt;
        if (line < 0) {
          line = 6.4;
          poor.play(EXPLAIN);
          live.say(
            poor.name,
            data.cakeSpeech[part % data.cakeSpeech.length]!,
            2.7,
          );
          part += 1;
        }
      }
      const fast = Math.hypot(you.athlete.vx, you.athlete.vz);
      const far = this.near(poor);
      if (looks && fast > 0.45 && !angry && far > 1.2) {
        angry = 1.7;
        seen += 1;
        live.say(poor.name, data.seen[(seen - 1) % data.seen.length]!, 1.8);
        live.big('Seen!', 'bad');
        s.sound('too-bad', 0.4);
        poor.play(WAVE_OFF);
        // A few steps back; that is the whole punishment.
        const back = Math.min(at[2] + 4.4, s.feet[2] + 1.3);
        player.teleport([s.feet[0], at[1], back]);
        t = Math.ceil(t / 6.4) * 6.4;
        line = 0.6;
      }
      if (far < 0.75)
        player.teleport([
          poor.at.x - Math.sin(player.yaw() + Math.PI) * 0.8,
          at[1],
          poor.at.z - Math.cos(player.yaw() + Math.PI) * 0.8,
        ]);
      live.goal = looks
        ? `${this.her ? 'She' : 'He'} looks round. Do not move!`
        : far < 1.9
          ? 'Now! Hold the click and let go.'
          : `Go behind ${him} while ${he} talks.`;
      live.meter = {
        label: looks ? 'Looks round' : 'Talks',
        value: looks ? 1 : ((t % 6.4) / 3.7) % 1,
        tone: looks ? 'bad' : stirs(t) ? 'warn' : 'good',
      };
      live.aim = { power: raised, on: far < 1.9 };
      const hold = input.isHeld('primary');
      if (hold) {
        raised = Math.min(1, raised + dt * 2.4);
        if (!you.athlete.waiting) you.athlete.windUp(THROW, 0.14);
      } else {
        const go = raised > 0.35;
        raised = 0;
        if (go && far < 2) return true;
        you.athlete.relax();
      }
      return false;
    });
    // He turns round, because somebody breathes behind him. Smash.
    live.meter = live.aim = undefined;
    live.keys = [];
    live.goal = '';
    s.still = true;
    const side = 1;
    const face = yawTo(vec(poor.at), s.feet);
    const fx = -Math.sin(face),
      fz = -Math.cos(face);
    player.teleport([poor.at.x + fx * 0.86, at[1], poor.at.z + fz * 0.86]);
    player.setYaw(face + Math.PI);
    poor.way = undefined;
    poor.heading = face;
    poor.athlete.yaw = face;
    poor.athlete.look.set(poor.at.x + fx * 2, at[1] + 1.6, poor.at.z + fz * 2);
    live.film((eye, target) => {
      eye.set(
        poor.at.x + fx * 0.5 + Math.cos(face) * 1.75 * side,
        at[1] + 1.62,
        poor.at.z + fz * 0.5 - Math.sin(face) * 1.75 * side,
      );
      target.set(poor.at.x + fx * 0.3, at[1] + 1.48, poor.at.z + fz * 0.3);
    });
    if (!you.athlete.waiting) you.athlete.windUp(THROW, 0.14);
    live.say(poor.name, 'Hm? Who is...', 1);
    yield* s.wait(0.5);
    slowMotion(0.3, 1.5);
    you.athlete.playFor(THROW, 0.16);
    smashed = true;
    const from = plate?.position.clone() ?? new Vector3();
    yield* this.fly(plate, from, poor, face, 0.17);
    this.smack(poor, 1);
    for (const p of friends)
      if (p !== poor) p.play(this.s.pick([LEAP, CHEER, GIGGLE]));
    yield* s.wait(0.9);
    poor.play(HANDS_ON_HEAD);
    // The plate slides off.
    let drop = 0;
    yield* this.until((dt) => {
      drop += dt * 5;
      if (plate) {
        plate.position.y -= drop * dt;
        plate.rotation.x += dt * 2;
      }
      return !plate || plate.position.y < at[1] + 0.03;
    }, 1.2);
    fxPlay('fx-laughs-crowd', { at: vec(poor.at), vital: true });
    yield* live.says(poor.name, data.caked);
    carried();
    if (plate) plate.visible = false;

    // And back again.
    yield* s.wait(0.2);
    const [one, two] = [friends[2]!, friends[3]!];
    you.hidden = true;
    const eyes = new Vector3(you.at.x, at[1] + 1.6, you.at.z);
    const dirX = Math.sin(face),
      dirZ = Math.cos(face);
    one.put(
      eyes.x + 1.35 * Math.cos(face) - dirX * -0.2,
      eyes.z - 1.35 * Math.sin(face) - dirZ * -0.2,
      0,
    );
    one.watch(eyes.x, eyes.y, eyes.z);
    two.put(
      eyes.x - dirX * 1.0 + 0.1 * Math.cos(face),
      eyes.z - dirZ * 1.0 - 0.1 * Math.sin(face),
      0,
    );
    let round = 0;
    poor.put(poor.at.x, poor.at.z, face);
    two.put(eyes.x + fx * 1.0, eyes.z + fz * 1.0, face);
    two.watch(eyes.x, eyes.y, eyes.z);
    two.stand(carries());
    const second = plate;
    if (second) second.visible = true;
    const holdIt = s.each(() => {
      if (!second || round > 90) return;
      two.athlete.palm(1, second.position);
      second.position.y += 0.03;
      second.rotation.set(0.2, two.yaw, 0, 'YXZ');
    });
    live.film((eye, target) => {
      const k = Math.min(1, round / 0.55);
      const a = face + Math.PI + k * k * (3 - 2 * k) * Math.PI;
      eye.copy(eyes);
      target.set(
        eyes.x - Math.sin(a) * 3,
        eyes.y - 0.1,
        eyes.z - Math.cos(a) * 3,
      );
    });
    live.say(one.name, data.revenge, 1.9);
    yield* s.wait(1.4);
    two.athlete.windUp(THROW, 0.14);
    yield* this.until((dt) => {
      round += dt;
      return round > 0.95;
    });
    two.athlete.playFor(THROW, 0.18);
    yield* s.wait(0.17);
    round = 99;
    holdIt();
    if (second) second.visible = false;
    this.glass.cream();
    lookTo({ white: 0.6 }, 0);
    lookTo({ white: 0 }, 0.3);
    shake(0.08, 0.4);
    fxPlay('fx-farewell-cake', { vital: true, gain: 1.2 });
    fxPlay('fx-laughs-crowd', { vital: true, gain: 1, delay: 0.25 });
    you.stains.cream(you.faceAt(v), 0.13);
    for (const [i, p] of friends.entries()) {
      p.stand(EASY);
      const a = face + ((i - 2) / 5) * 1.5;
      p.put(eyes.x - Math.sin(a) * 1.9, eyes.z - Math.cos(a) * 1.9, 0);
      p.watch(eyes.x, eyes.y, eyes.z);
      p.play(i % 2 ? GIGGLE : POINT);
    }
    live.goal = 'Wipe your eyes: move the mouse.';
    live.keys = [['Mouse', 'Wipe']];
    this.moved();
    let hx = GLASS_W / 2,
      hy = GLASS_H * 0.8,
      quiet = 0,
      left = 1,
      ask = 0;
    yield* this.until((dt) => {
      const { x, y } = this.moved();
      const way = Math.hypot(x, y);
      quiet -= dt;
      ask -= dt;
      if (way > 0) {
        const steps = Math.max(1, Math.ceil(way / 30));
        for (let i = 0; i < steps; i += 1) {
          hx = Math.min(GLASS_W, Math.max(0, hx + (x / steps) * 0.9));
          hy = Math.min(GLASS_H, Math.max(0, hy + (y / steps) * 0.9));
          this.glass.wipe(hx, hy, 58);
        }
        if (quiet < 0 && way > 6) {
          quiet = 0.24;
          fxPlay('fx-farewell-wipe', {
            gain: 0.8,
            rate: 0.9 + s.random() * 0.2,
          });
        }
      }
      if (ask < 0) {
        ask = 0.25;
        left = this.glass.covered();
      }
      live.meter = { label: 'Cream', value: left, tone: 'warn' };
      return left < 0.32;
    }, 26);
    live.meter = undefined;
    live.keys = [];
    this.glass.clear();
    live.goal = '';
    live.big('There they are!', 'good');
    for (const p of friends) p.play(this.s.pick([GIGGLE, CLAP, CHEER]));
    fxPlay('fx-laughs-crowd', { vital: true });
    yield* s.wait(1.6);
    you.hidden = false;
    if (plate) plate.visible = false;
  }
  /** The plate on its way into a face. */
  private *fly(
    plate: Object3D | undefined,
    from: Vector3,
    to: Person,
    face: number,
    seconds: number,
  ): Step {
    let t = 0;
    while (t < seconds) {
      t += yield;
      if (!plate) continue;
      const k = Math.min(1, t / seconds);
      to.faceNow(v, 0.13);
      plate.position.lerpVectors(from, v, k);
      plate.rotation.set(0.2 * (1 - k), face + Math.PI, 0, 'YXZ');
    }
  }
  private smack(p: Person, gain: number): void {
    p.stains.cream(p.faceAt(v), 0.135);
    v.set(0.06, 1.38, -0.12);
    p.stains.add(CREAM, v, 0.09);
    p.faceNow(v, 0.12);
    this.drops?.splash(
      v,
      ['#fff6ea', '#ffe3ea', '#fffaf2'],
      60,
      3.2,
      0.024,
      this.at[1],
    );
    this.clouds?.burst(v, '#fff4e4', undefined, 14, 0.5);
    fxPlay('fx-farewell-cake', { at: vec(v), gain, vital: true });
    shake(0.05, 0.4);
    p.play(DISMAY, 1.3);
    this.live.big('SMASH!', 'good');
  }

  /** D: one writes on the back of a friend with the mouse, and gets five lines back. */
  private *shirts(): Step {
    const { s, live, data, friends, you, at, shop } = this;
    const { player, input } = s.ctx;
    const mate = friends[1]!;
    live.chapter('Farewell day', 'Shirts');
    lookTo({ black: 1 }, 0.3);
    yield* s.wait(0.35);
    // Everybody wiped the cream off; a little stays on the cheek.
    for (const p of [you, ...friends])
      if (p.stains.creamed) {
        p.faceAt(v);
        p.stains.cream(v.set(v.x + 0.045, v.y - 0.08, v.z + 0.01), 0.04);
      }
    this.circle();
    mate.stand(STILL);
    mate.put(at[0], at[2] + 1.2, 0);
    you.hidden = true;
    s.still = true;
    player.teleport([at[0], at[1], at[2] + 2.3]);
    player.setYaw(0);
    const ink = s.drawn ? document.createElement('canvas') : undefined;
    const pen = s.drawn ? s.add(marker(shop, '#1c3fb0')) : undefined;
    if (ink) {
      ink.width = INK_WIDE;
      ink.height = INK_HIGH;
    }
    const g = ink?.getContext('2d') ?? undefined;
    const map = ink && mate.stains.write(ink);
    live.film((eye, target) => {
      mate.athlete.world(u.set(0.12, 1.36, 1.02), eye);
      mate.athlete.world(u.set(0.02, 1.24, 0), target);
    });
    lookTo({ black: 0 }, 0.4);
    live.say(mate.name, data.sign, 3.6);
    live.goal = 'Write on the shirt: hold the click and move the mouse.';
    let x = INK_WIDE * 0.25,
      y = INK_HIGH * 0.35,
      long = 0,
      colour = 0,
      down = false;
    const dyes = ['#1c3fb0', '#b3122c', '#0d7a3e', '#1a1a1a'];
    const scratch = s.drawn
      ? fxLoop('fx-farewell-pen', { gain: 0 })
      : undefined;
    if (scratch) this.loops.add(scratch);
    this.moved();
    for (const a of ['interact', 'primary', 'tackle'] as const)
      input.consume(a);
    yield* this.until(() => {
      const m = this.moved();
      const nx = Math.min(INK_WIDE - 12, Math.max(12, x + m.x * 0.85)),
        ny = Math.min(INK_HIGH - 12, Math.max(12, y + m.y * 0.85));
      const way = Math.hypot(nx - x, ny - y);
      down = input.isHeld('primary');
      if (down && g && map) {
        g.strokeStyle = dyes[colour]!;
        g.lineWidth = 9 - Math.min(3.5, way * 0.06);
        g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny + 0.01);
        g.stroke();
        map.needsUpdate = true;
      }
      if (down) long += way;
      x = nx;
      y = ny;
      scratch?.set({
        gain: down && way > 0.4 ? Math.min(1, 0.3 + way / 24) : 0,
        rate: 0.9 + Math.min(0.3, way / 90),
      });
      if (pen) {
        const px = (x / INK_WIDE - 0.5) * BACK.x * 2,
          py = BACK.high - (y / INK_HIGH) * (BACK.high - BACK.low);
        mate.athlete.world(
          u.set(px, py, 0.128 + (down ? 0 : 0.02)),
          pen.position,
        );
        pen.rotation.set(0.75, mate.yaw, -0.5, 'YXZ');
      }
      if (input.consume('tackle')) colour = (colour + 1) % dyes.length;
      const enough = long > 160;
      live.keys = [
        ['Hold click', 'Write'],
        ['F', 'Another colour'],
        ...(enough ? ([['E', 'Finished']] as [string, string][]) : []),
      ];
      if (enough)
        live.goal = 'Write as much as you like. E when you are finished.';
      return enough && input.consume('interact');
    }, 90);
    scratch?.stop(0.1);
    if (pen) pen.visible = false;
    live.keys = [];
    mate.stand(EASY);
    mate.play(CHEER);
    live.goal = '';
    live.big('Signed!', 'good');
    this.sound('fx-laughs-cheer', mate.at, 0.8);
    yield* s.wait(1.1);

    // Now yours.
    lookTo({ black: 1 }, 0.25);
    yield* s.wait(0.3);
    you.hidden = false;
    you.stand(STILL);
    player.teleport([at[0], at[1], at[2] + 1.2]);
    player.setYaw(0);
    you.put(at[0], at[2] + 1.2, 0);
    const mine = s.drawn ? document.createElement('canvas') : undefined;
    if (mine) {
      mine.width = INK_WIDE;
      mine.height = INK_HIGH;
    }
    const h = mine?.getContext('2d') ?? undefined;
    const back = mine && you.stains.write(mine);
    live.film((eye, target) => {
      you.athlete.world(u.set(-0.32, 1.42, 1.28), eye);
      you.athlete.world(u.set(0.02, 1.24, 0), target);
    });
    lookTo({ black: 0 }, 0.35);
    live.goal = 'Stand still. Everybody signs yours.';
    for (const [i, p] of friends.entries()) {
      const left = i % 2 === 0;
      p.stand(WRITES);
      p.put(at[0] + (left ? 0.5 : -0.62), at[2] + 1.72, left ? 0.95 : -0.75);
      for (const q of friends.slice(i + 1)) q.hidden = true;
      p.hidden = false;
      const text = data.signed[i]!;
      const loop = s.drawn
        ? fxLoop('fx-farewell-pen', { gain: 0.8 })
        : undefined;
      if (loop) this.loops.add(loop);
      live.say(p.name, text, 1.7);
      let t = 0;
      const keep = copyOf(h);
      while (t < 1.35) {
        t += yield;
        if (!h || !mine || !back) continue;
        h.clearRect(0, 0, INK_WIDE, INK_HIGH);
        if (keep) h.drawImage(keep, 0, 0);
        h.save();
        h.translate(
          INK_WIDE * (0.5 + (i % 2 ? 0.02 : -0.02)),
          INK_HIGH * (0.12 + i * 0.19),
        );
        h.rotate([-0.07, 0.05, -0.04, 0.08, -0.05][i]!);
        h.font = `700 ${i % 2 ? 40 : 45}px "Segoe Print", "Comic Sans MS", cursive`;
        h.textAlign = 'center';
        h.textBaseline = 'middle';
        h.fillStyle = dyes[(i + 1) % dyes.length]!;
        h.beginPath();
        h.rect(-INK_WIDE / 2, -60, INK_WIDE * Math.min(1, t / 1.25), 120);
        h.clip();
        h.strokeStyle = h.fillStyle;
        h.lineWidth = 3.5;
        h.strokeText(text, 0, 0, INK_WIDE * 0.94);
        h.fillText(text, 0, 0, INK_WIDE * 0.94);
        h.restore();
        back.needsUpdate = true;
        loop?.set({ gain: 0.45 + 0.4 * Math.abs(Math.sin(t * 14)) });
      }
      loop?.stop(0.05);
      p.stand(EASY);
      if (i < friends.length - 1) p.hidden = true;
    }
    // The others wrote on the same two spots: they come back in the dark of the next part.
    yield* s.wait(0.5);
    live.goal = '';
    you.stand(EASY);
  }

  /** E: prizes, thrown over the right neck. */
  private winner: Person | undefined;
  private crowned: Person | undefined;
  private wrong: Person | undefined;
  private flowers(p: Vector3, hit: Landing['hit']): void {
    this.drops?.splash(
      p,
      ['#f59b0b', '#ffc21a', '#b3122c'],
      16,
      1.4,
      0.02,
      this.at[1],
    );
    this.sound('fx-farewell-garland', p, 1);
    if (!hit) return;
    if (hit.person === this.winner) {
      this.crowned = hit.person;
      this.crown(hit.person);
    } else this.wrong = hit.person;
  }
  /** Over the head and down on the shoulders. */
  private crown(p: Person): void {
    const { s, shop } = this;
    if (!s.drawn) return;
    let bust: Bust | undefined;
    const { joints, scale: size } = p.athlete.solver;
    const neck = joints.get('neck_01'),
      chest = joints.get('spine_03');
    p.athlete.root.traverse((o) => {
      if (neck && o.name.startsWith('person:'))
        bust = bustOf((o as Mesh).geometry, neck.rest, size);
    });
    // It lies on the chest: a head that nods does not move it.
    const at = new Vector3();
    if (neck && chest) at.subVectors(neck.rest, chest.rest).divideScalar(size);
    const g = garlandWorn(shop, bust),
      rests = at.y;
    p.athlete.wear(g, 'spine_03', undefined, at);
    let t = 0;
    const falls = s.each((dt) => {
      t = Math.min(1, t + dt / 0.3);
      const up = (1 - t) * (1 - t);
      at.y = rests + 0.34 * up;
      // Still open like in the air, then it hangs.
      g.scale.set(size * (1 + 0.5 * up), size * (1 - 0.7 * up), size);
      if (t === 1) falls();
    });
  }
  private *prizes(): Step {
    const { s, live, data, friends, fray, at, shop, you } = this;
    const { player } = s.ctx;
    live.chapter('Farewell day', 'Prizes');
    lookTo({ black: 1 }, 0.3);
    yield* s.wait(0.35);
    const host = friends[4]!;
    const [sleeper, caller, eater] = [friends[0]!, friends[3]!, friends[2]!];
    const row = [caller, friends[1]!, sleeper, eater];
    row.forEach((p, i) => {
      p.stand(EASY);
      p.hidden = false;
      p.put(at[0] - 1.65 + i * 1.12, at[2] - 0.5 - (i % 2) * 0.22, Math.PI);
    });
    host.stand(EASY);
    host.put(at[0] + 2.95, at[2] - 0.75, 1.1);
    host.watch(at[0], at[1] + 1.4, at[2] - 2);
    player.teleport([at[0] - 0.35, at[1], at[2] + 1.75]);
    player.setYaw(0);
    // What each of them always does.
    const eat = eats();
    sleeper.stand(SLEEPS);
    caller.stand(PHONES);
    eater.stand(eat);
    const things = s.drawn
      ? {
          pillow: s.add(pillow(shop)),
          phone: s.add(phone(shop)),
          tin: s.add(lunch(shop)),
        }
      : undefined;
    let clock = 0,
      snore = 1;
    const act = s.each((dt) => {
      clock += dt;
      const bite = Math.max(0, Math.sin(clock * 2.1));
      eat.tracks.handR[0] = [
        0,
        0.1 - 0.06 * bite,
        1.24 + 0.27 * bite,
        -0.3 + 0.1 * bite,
      ];
      snore -= dt;
      if (snore < 0 && !sleeper.athlete.busy) {
        snore = 3.4;
        this.sound('fx-rumours-coo', sleeper.at, 0.8, 0.5);
      }
      if (!things) return;
      sleeper.athlete.world(u.set(-0.13, 1.53, -0.04), things.pillow.position);
      things.pillow.rotation.set(0.2, sleeper.yaw, 0.7, 'YXZ');
      caller.athlete.palm(1, things.phone.position);
      caller.athlete.palm(0, u);
      things.phone.position.lerp(u, 0.35);
      things.phone.rotation.set(-0.9, caller.yaw, 0, 'YXZ');
      eater.athlete.palm(0, things.tin.position);
      things.tin.position.y += 0.02;
    });
    this.free('', 0);
    s.still = true;
    // Nearer than in a fight: here one looks at what each of them does.
    const near = { far: 1.45, side: 0.92, up: 1.6 };
    live.shoulder(near);
    lookTo({ black: 0 }, 0.4);
    fray.targets = row;
    const winners = { sleep: sleeper, phone: caller, eat: eater };
    live.keys = [
      ['Mouse', 'aim'],
      ['Hold click', 'throw the garland'],
    ];
    // First the name of the chapter, then the first prize.
    yield* s.wait(1.9);
    for (const [i, prize] of data.awards.entries()) {
      this.winner = winners[prize.does];
      this.crowned = this.wrong = undefined;
      host.play(EXPLAIN);
      s.sound('checkpoint', 0.6);
      live.goal = 'Listen: who gets this prize?';
      live.big(prize.prize);
      live.say(
        host.name,
        `${prize.prize} goes to the one who ${prize.for}!`,
        60,
      );
      fray.load = 'garland';
      fray.hold(you, 'garland');
      fray.charger.reset(s.ctx.input);
      yield* this.until(() => {
        const power = fray.aimed();
        live.aim = { power: power ?? 0, on: this.under() !== undefined };
        live.over = this.under()?.name;
        live.chips = [['Prizes', `${i} of ${data.awards.length}`]];
        live.goal = 'Throw the garland over the right neck.';
        fray.hold(you, 'garland');
        if (this.wrong) {
          const p = this.wrong;
          this.wrong = undefined;
          p.play(WAVE_OFF);
          this.laugh(p);
          live.say(p.name, s.pick(data.wrongAward), 1.7);
          fray.later(1.8, () =>
            live.say(
              host.name,
              `${prize.prize} goes to the one who ${prize.for}!`,
              60,
            ),
          );
        }
        return this.crowned !== undefined;
      }, 60);
      const p = this.crowned ?? this.winner;
      fray.rest();
      live.aim = undefined;
      live.over = undefined;
      if (this.crowned) this.sum.prizes += 1;
      else this.crown(p);
      live.goal = '';
      p.play(CHEER);
      for (const q of [...row, host])
        if (q !== p && !q.athlete.busy) q.play(CLAP);
      s.sound('applause', 0.7);
      this.laugh(host);
      live.big('And the prize goes to... yes!', 'good');
      // The winner fills the picture for the words of thanks.
      const px = p.at.x,
        pz = p.at.z;
      live.film((eye, target) => {
        eye.set(px + 0.4, at[1] + 1.55, pz + 1.9);
        target.set(px + 0.05, at[1] + 1.32, pz);
      }, 0.45);
      yield* live.says(p.name, data.awarded[i]!, 0.2);
      if (i < data.awards.length - 1) live.shoulder({ ...near, glide: 0.5 });
    }
    act();
    if (things) for (const o of Object.values(things)) o.visible = false;
    this.winner = undefined;
    live.keys = [];
    live.chips = [];
  }

  /** F: the photo with the timer. */
  private *group(): Step {
    const { s, live, data, friends, at, you, camera3 } = this;
    const { player, input } = s.ctx;
    live.chapter('Farewell day', 'One photo');
    lookTo({ black: 1 }, 0.3);
    yield* s.wait(0.35);
    const z = at[2] - 2.6;
    const slots = [-1.75, -1.05, 0.72, 1.42, 2.1];
    friends.forEach((p, i) => {
      p.stand(EASY);
      p.put(at[0] + slots[i]!, z - (i % 2) * 0.25, Math.PI);
      p.watch(at[0], at[1] + 1.5, at[2] + 3);
    });
    const cam: Vec3 = [at[0], at[1], at[2] + 2.7];
    if (camera3) {
      camera3.position.set(...cam);
      camera3.rotation.y = 0;
    }
    for (let round = 0; round < 2; round += 1) {
      player.teleport([cam[0] + 0.45, at[1], cam[2] + 0.75]);
      player.setYaw(0.12);
      this.free('Press E: the timer starts. Then run into the gap!', 0);
      lookTo({ black: 0 }, 0.35);
      if (!round) live.say(friends[2]!.name, data.photo, 3.4);
      live.keys = [['E', 'Start the timer']];
      yield* this.until(() => input.consume('interact'), 40);
      fxPlay('fx-farewell-beep', { at: [cam[0], at[1] + 1.4, cam[2]] });
      live.goal = 'Run into the gap! Space: jump when it flashes.';
      live.keys = [
        ['W + Shift', 'Run'],
        ['Space', 'Jump'],
      ];
      const LONG = 6.5;
      let t = 0,
        beep = 0.8;
      const gap: Vec3 = [at[0] - 0.17, at[1], z];
      s.mark(gap);
      for (const p of friends) p.play(CALL_FOR_IT);
      while (t < LONG) {
        const dt = yield;
        t += dt;
        beep -= dt;
        if (beep < 0) {
          beep = t > LONG - 2 ? 0.2 : 0.8;
          fxPlay('fx-farewell-beep', {
            at: [cam[0], at[1] + 1.4, cam[2]],
            rate: t > LONG - 2 ? 1.25 : 1,
          });
        }
        if (camera3) camera3.lamp.emissiveIntensity = beep > 0.1 ? 0 : 6;
        const f = s.feet;
        live.chips = [['Timer', `${Math.ceil(LONG - t)}`]];
        live.way = {
          metres: Math.round(Math.hypot(gap[0] - f[0], gap[2] - f[2])),
          turn: bearing(f, player.yaw(), gap),
        };
        if (input.consume('jump') && !you.athlete.busy) {
          you.play(LEAP);
          this.sound('fx-farewell-throw', you.at, 0.4);
        }
        if (t > LONG - 0.42 && t - dt <= LONG - 0.42) {
          for (const p of friends) p.play(LEAP);
          // Seen through the lens for the last moment.
          player.setYaw(Math.PI);
          live.film((eye, target) => {
            // Nearer than the phone: faces matter more than grass.
            eye.set(at[0] + 0.12, at[1] + 1.45, z + 2.75);
            target.set(at[0] + 0.1, at[1] + 1.4, z);
          });
          s.still = true;
        }
      }
      s.mark(undefined);
      live.way = undefined;
      live.keys = [];
      live.goal = '';
      const f = s.feet;
      const word = photoWord(
        you.athlete.hop,
        Math.abs(f[0] - gap[0]) < 1.3 && Math.abs(f[2] - gap[2]) < 1.3,
      );
      s.sound('shutter', 1);
      slowMotion(0.15, 0.5);
      live.hush();
      const shot = yield* capture(s, 960, 540);
      lookTo({ white: 1 }, 0);
      lookTo({ white: 0 }, 0.5);
      const text = word === 'good' ? data.photoGood : data.photoLate;
      if (shot) {
        this.photo = polaroid(shot, 'Farewell Day');
        live.photo = { canvas: this.photo, label: '', large: true };
      }
      fxPlay('fx-laughs-crowd', { vital: true, gain: 0.9 });
      live.say(friends[2]!.name, text, 3);
      yield* s.wait(3.1);
      live.photo = undefined;
      live.chips = [];
      if (word === 'good' || round) break;
      live.goal = 'E: one more photo. Click: this one is perfect.';
      live.keys = [
        ['E', 'One more'],
        ['Click', 'Keep it'],
      ];
      input.consume('primary');
      let more = false;
      yield* this.until(
        () => (more = input.consume('interact')) || input.consume('primary'),
        8,
      );
      if (!more) break;
    }
    live.keys = [];
  }

  /** G: the last bus. */
  private *bus(): Step {
    const { s, live, data, friends, you, shop } = this;
    const { player, input } = s.ctx;
    live.chapter('Farewell day', 'The last bus');
    lookTo({ black: 1 }, 0.5);
    yield* s.wait(0.6);
    this.glass.clear();
    s.at(DAY, LATE, FAIR);
    const at = open(data.road, 7);
    this.curtain = at;
    // It drives where the way is free for longest.
    let best = 0,
      far = 0;
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      let d = 0;
      while (
        d < 46 &&
        isClear(
          [at[0] - Math.sin(a) * (d + 4), at[1], at[2] - Math.cos(a) * (d + 4)],
          1.35,
        )
      )
        d += 1.5;
      if (d > far) [best, far] = [a, d];
    }
    const dir = new Vector3(-Math.sin(best), 0, -Math.cos(best));
    // Its left side with the door looks to the player.
    const left = new Vector3(-Math.cos(best), 0, Math.sin(best));
    const place = (x: number, z: number): Vec3 => [
      at[0] + left.x * x - dir.x * z,
      at[1],
      at[2] + left.z * x - dir.z * z,
    ];
    const wagon: Bus | undefined = s.drawn ? makeBus(shop) : undefined;
    if (wagon) {
      s.add(wagon.group);
      wagon.group.position.set(...at);
      wagon.group.rotation.y = best;
    }
    const engine = s.drawn
      ? fxLoop('fx-farewell-engine', { gain: 0.5, rate: 0.8, at, ref: 6 })
      : undefined;
    if (engine) this.loops.add(engine);
    let gone = 0,
      speed = 0;
    const inside = new Set<Person>();
    const seats = [-1.35, -0.28, 0.76, 1.8, 2.85];
    const drive = s.each((dt) => {
      gone += speed * dt;
      const x = at[0] + dir.x * gone,
        z = at[2] + dir.z * gone;
      if (wagon) {
        const rock = Math.sin(s.clock * 21) * 0.004;
        wagon.group.position.set(x, at[1] + Math.abs(rock), z);
        wagon.group.rotation.z =
          rock * 0.5 + Math.sin(gone * 0.7) * 0.012 * Math.min(1, speed / 4);
        for (const wheel of wagon.wheels)
          wheel.rotation.x -= (speed * dt) / 0.455;
      }
      engine?.set({
        gain: 0.5 + Math.min(0.6, speed * 0.09),
        rate: 0.8 + Math.min(0.7, speed * 0.085),
        at: [x, at[1] + 0.6, z],
      });
      for (const p of inside) {
        const i = friends.indexOf(p);
        const q = place(0.62, seats[i]!);
        p.athlete.at.set(
          q[0] + dir.x * gone,
          at[1] + BUS_FLOOR + 0.04,
          q[2] + dir.z * gone,
        );
      }
    });
    // Everybody at the door.
    const door: Vec3 = place(1.95, -BUS_LONG / 2 + 1.18);
    const spot = place(4.1, -0.9);
    friends.forEach((p, i) => {
      p.stand(EASY);
      const q = place(2.5 + (i % 2) * 0.55, -2.4 + i * 0.85);
      p.put(q[0], q[2], 0);
      p.watch(spot[0], spot[1] + 1.5, spot[2]);
    });
    player.teleport(spot);
    player.setYaw(yawTo(spot, place(0, -0.6)));
    you.stand(EASY);
    s.still = true;
    live.shoulder({ far: 2.4, side: 0.7, up: 1.72 });
    fxPlay('fx-farewell-horn', { at: place(0, -4), vital: true, gain: 0.8 });
    lookTo({ black: 0 }, 0.9);
    yield* s.wait(1.6);
    live.goal = 'The last bus is here.';
    yield* live.says(friends[0]!.name, data.bus[0]!);
    // One hug, among men or among women.
    const near = friends[1]!;
    const hold = place(3.42, -0.9);
    near.go(hold[0], hold[2], 1.6);
    yield* s.wait(0.9);
    near.see(you);
    near.play(HUG);
    you.play(HUG);
    live.say(near.name, data.bus[1]!, 2.8);
    yield* s.wait(2.6);
    // One after the other gets in.
    if (wagon) fxPlay('fx-farewell-door', { at: door, gain: 0.8 });
    let slide = 0;
    const doors = s.each((dt) => {
      slide = Math.min(1, slide + dt * 1.6);
      if (wagon) wagon.door.position.z = wagon.shut + slide * 1.12;
    });
    for (const p of friends) {
      p.heading = undefined;
      p.go(door[0], door[2], 1.7);
    }
    const waiting = new Set(friends);
    yield* this.until(() => {
      for (const p of waiting)
        if (p.far(door[0], door[2]) < 0.55) {
          waiting.delete(p);
          const i = friends.indexOf(p);
          fxPlay('fx-rumours-tap', { at: door, gain: 0.7, rate: 0.8 });
          const q = place(0.62, seats[i]!);
          p.floor = at[1];
          p.lift = BUS_FLOOR + 0.04;
          p.stand(RIDES);
          p.put(q[0], q[2], yawTo([0, 0, 0], [left.x, 0, left.z]));
          p.quiet = true;
          p.athlete.at.y = at[1] + BUS_FLOOR;
          inside.add(p);
          break;
        }
      return waiting.size === 0;
    }, 11);
    for (const p of waiting) {
      const i = friends.indexOf(p);
      const q = place(0.62, seats[i]!);
      p.floor = at[1];
      p.lift = BUS_FLOOR + 0.04;
      p.stand(RIDES);
      p.put(q[0], q[2], yawTo([0, 0, 0], [left.x, 0, left.z]));
      inside.add(p);
    }
    doors();
    slide = 1;
    if (wagon) fxPlay('fx-farewell-door', { at: door, gain: 1 });
    const shut = s.each((dt) => {
      slide = Math.max(0, slide - dt * 1.7);
      if (wagon) wagon.door.position.z = wagon.shut + slide * 1.12;
    });
    yield* s.wait(0.7);

    // Wave with the mouse.
    const arm = waves();
    you.stand(arm);
    live.goal = 'Wave: move the mouse from side to side.';
    live.keys = [['Mouse', 'Wave']];
    this.moved();
    for (const a of ['primary', 'interact'] as const) input.consume(a);
    let waved = 0,
      energy = 0,
      swing = 0,
      t = 0,
      flap = 0;
    live.say(friends[2]!.name, data.bus[2]!, 3);
    const most = Math.max(9, Math.min(far + 4, 34));
    yield* this.until((dt) => {
      t += dt;
      const m = this.moved();
      swing += m.x * 0.004;
      swing *= Math.exp(-dt * 5);
      swing = Math.min(1, Math.max(-1, swing));
      energy +=
        (Math.min(1, Math.abs(m.x) / 24) - energy) * Math.min(1, dt * 4);
      waved = Math.min(1, waved + energy * dt * 0.4);
      arm.tracks.handR[0] = [
        0,
        0.32 + swing * 0.26,
        1.98 - Math.abs(swing) * 0.12,
        -0.14,
      ];
      flap -= dt;
      if (flap < 0 && energy > 0.15) {
        flap = 0.5;
        for (const p of friends)
          if (!p.athlete.busy && s.random() < 0.7) p.play(CALL_FOR_IT);
        fxPlay('fx-farewell-throw', { gain: 0.18, rate: 0.8 });
      }
      live.meter = { label: 'Waving', value: waved, tone: 'good' };
      // It waits for the first wave, then rolls off slowly.
      if (waved > 0.12 || t > 9)
        speed = Math.min(
          gone > most * 0.6 ? 6.5 : 2.4,
          speed + dt * (gone > most * 0.6 ? 1.6 : 0.7),
        );
      player.setYaw(
        yawTo(s.feet, [
          at[0] + dir.x * gone * 0.92,
          at[1],
          at[2] + dir.z * gone * 0.92,
        ]),
      );
      return gone > most - 3;
    }, 40);
    live.meter = undefined;
    live.keys = [];
    live.goal = '';
    fxPlay('fx-farewell-horn', {
      at: [at[0] + dir.x * gone, at[1], at[2] + dir.z * gone],
      gain: 0.7,
    });
    lookTo({ black: 1 }, 1.3);
    yield* s.wait(1.4);
    shut();
    drive();
    engine?.stop(0.6);
    if (wagon) wagon.group.visible = false;
    for (const p of friends) p.hidden = true;

    // The empty lawn, and a shirt with five lines on it.
    const home = this.at;
    this.curtain = home;
    if (this.camera3) this.camera3.visible = false;
    player.teleport([home[0], home[1], home[2] + 2.4]);
    player.setYaw(0);
    you.stand(EASY);
    you.put(home[0], home[2] + 2.4, 0);
    const start = s.clock;
    live.film((eye, target) => {
      const k = Math.min(1, (s.clock - start) / 9);
      const e = k * k * (3 - 2 * k);
      eye.set(
        home[0] - 0.25 - e * 0.6,
        home[1] + 1.36 + e * 1.1,
        home[2] + 3.5 + e * 3.6,
      );
      target.set(home[0], home[1] + 1.25 - e * 0.1, home[2] + 2 - e * 2);
    });
    lookTo({ black: 0 }, 1.3);
    yield* s.wait(2);
    yield* live.says('You', data.last[0]!, 0.3);
    you.play(NOD, 0.7);
    if (this.photo)
      live.photo = { canvas: this.photo, label: '', large: false };
    s.sound('well-done', 0.7);
    yield* live.says('You', data.last[1]!, 0.8);
    yield* s.wait(1.2);
  }
}

/** What is on a canvas now, to draw over it again. */
function copyOf(
  g: CanvasRenderingContext2D | undefined,
): HTMLCanvasElement | undefined {
  if (!g) return undefined;
  const c = document.createElement('canvas');
  c.width = g.canvas.width;
  c.height = g.canvas.height;
  c.getContext('2d')?.drawImage(g.canvas, 0, 0);
  return c;
}

/** The day that runs, for looking into it during development and tests. */
export const now: { it: Farewell | undefined } = { it: undefined };

export const start: StoryStart = (ctx, mode) =>
  new LiveSession(ctx, (s, live) => {
    now.it = new Farewell(s, live, farewellData);
    s.onEnd(() => (now.it = undefined));
    // `day-3` begins with the fourth part (for looking at one of them).
    return now.it.play(Number(mode.split('-')[1]) || 0);
  });
