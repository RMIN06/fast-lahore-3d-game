import type { Hurt } from '../state/health-store';
import type { Vec3 } from '../systems/npc';
import type { ActName } from '../realism/acts';
import { Opponent } from './brain';
import { behindCorner, Guard, nearestGuard } from './guards';
import type { Bout, Foe, OwnPart } from './hook';
import type { Mover, Ring } from './mover';
import { LOOKS, Onlooker } from './onlooker';
import {
  BLOWS,
  DODGE,
  FAR,
  GUARD_AFTER,
  mayUseHands,
  meets,
  PAUSE,
  REST,
  safeAt,
  spared,
} from './rules';
import type { Blow, Person } from './rules';

// One fight from the first blow to the notice. Plain logic on plain numbers:
// FightScene.tsx tells it what is around and draws what comes out.

/** The friends in the room; nothing of it when one plays alone. */
export interface Company {
  foes(): readonly Foe[];
  strike(id: string, blow: Blow): void;
}
const ALONE: Company = { foes: () => [], strike: () => undefined };
/** Without a blow for so long the two have made peace (s). */
const PEACE = 8;
/** Farther apart than this nobody fights any more (m). */
const APART = 7;
/** After one of them was down there is no fight with a friend for this long (s). */
export const CALM = 15;
/** A blow over the line counts from a little farther: both have moved meanwhile (m). */
const LINE = 1.6;
/** How long one is pushed back by it (s). */
const PUSHED = 0.25;

/** What the fight does to the rest of the game. */
export interface Deeds {
  hurt(h: Hurt): 'taken' | 'dodged' | 'safe';
  /** One for one fight, never one for each blow. */
  notice(reason: string): void;
  say(text: string): void;
}
export interface Surroundings extends Omit<Ring, 'strike'> {
  /** From where a guard comes when none is near: the way from a gate to here. */
  fromGate(to: Vec3): readonly Vec3[] | undefined;
  /** No wall between the two. */
  open(x: number, y: number, z: number, fromX: number, fromZ: number): boolean;
}
export interface Me {
  x: number;
  y: number;
  z: number;
  /** The way the player looks. */
  yaw: number;
  body: 'male' | 'female';
}
export interface Keys {
  punch: boolean;
  kick: boolean;
  dodge: boolean;
  /** The keys of walking, for the side of the jump. */
  forward: number;
  right: number;
}

export const REASON = 'Hit a student';
/** The guard who has no place in the plan of the day. */
export const EXTRA = 'fight-guard';
/** If he has not come by then, he does not come (s). */
const PATIENCE = 40;
/** A guard cannot be there before the notice is read: it comes a moment later (s). */
const THEN = 0.9;
/** The player keeps his fists up while the opponent is this near (m). */
const FISTS = 3.2;
const FLINCH = 0.4;
const CALLS = 13;

export class Fight {
  /** The man of this fight; he may be on his way home already. */
  opponent: Opponent | undefined;
  guard: Guard | undefined;
  /** Seconds since the first blow that hit; undefined: no fight. */
  since: number | undefined;
  /** Seconds until there may be another one. */
  rest = 0;
  own: OwnPart | undefined;
  /** Blows of the player that hit, in this fight. */
  struck = 0;

  /** The friend of this fight, and seconds until it is over by itself. */
  private spar: { id: string; left: number; x: number; z: number } | undefined;
  private calm = 0;
  private push: OwnPart['move'];

  private readonly leaving = new Map<string, Opponent>();
  private readonly others = new Map<string, Onlooker>();
  private placeX = 0;
  private placeZ = 0;
  private blow:
    { kind: Blow; left: boolean; t: number; done: boolean } | undefined;
  private left = false;
  private jump: { t: number; forward: number; right: number } | undefined;
  private flinch: number | undefined;
  private pause = 0;
  private jumpAgain = 0;
  private stance = 0;
  /** Seconds until the notice, once it is sure. */
  private due: number | undefined;
  private called = false;
  private shouted = false;
  private quiet = 0;
  private readonly ring: Ring;
  private me: Me = { x: 0, y: 0, z: 0, yaw: 0, body: 'male' };

  constructor(
    private readonly world: Surroundings,
    private readonly deeds: Deeds,
    private readonly company: Company = ALONE,
  ) {
    this.ring = {
      free: (...a) => world.free(...a),
      height: (...a) => world.height(...a),
      way: (...a) => world.way(...a),
      seen: (...a) => world.seen(...a),
      sound: (...a) => world.sound(...a),
      strike: (blow, x, z) => void this.struckBy(blow, x, z),
    };
  }

  /** Two men stand against each other now. */
  get on(): boolean {
    return this.since !== undefined;
  }
  /** He fights with a friend. */
  get spars(): string | undefined {
    return this.spar?.id;
  }
  /** Something moves that `update` must go on with. */
  get busy(): boolean {
    return (
      this.on ||
      this.spar !== undefined ||
      this.calm > 0 ||
      this.own !== undefined ||
      this.guard !== undefined ||
      this.leaving.size > 0 ||
      this.others.size > 0 ||
      this.due !== undefined ||
      this.rest > 0 ||
      this.pause > 0 ||
      this.jumpAgain > 0 ||
      this.quiet > 0
    );
  }
  /** Hands and feet are free: a press counts now, or waits a moment. */
  get free(): boolean {
    return !this.blow && !this.jump && this.pause <= 0;
  }
  /** Fists were used just now, also in the air. */
  get swings(): boolean {
    return this.blow !== undefined;
  }
  /** For `guard` of the health store: does this one go past the player? */
  dodges(h: Hurt): boolean {
    return (h.by === 'punch' || h.by === 'kick') && safeAt(this.jump?.t);
  }

  /** The man, the guard and those on their way home, for friends in a room. */
  cast(): Mover[] {
    const { opponent, guard } = this;
    return [opponent, guard, ...this.leaving.values()].filter(
      (m) => m !== undefined,
    );
  }

  /** Those who stand round it. */
  lookers(): Mover[] {
    return [...this.others.values()];
  }

  person(
    id: string,
    plan: readonly [number, number, number],
  ): Bout | undefined {
    const m =
      (this.opponent?.id === id && this.opponent) ||
      (this.guard?.id === id && this.guard) ||
      this.leaving.get(id) ||
      this.others.get(id);
    return m ? m.beside(plan) : undefined;
  }

  /** `why`: from `mayFight`, asked only when it matters. */
  update(
    dt: number,
    me: Me,
    keys: Keys,
    people: () => Iterable<Person>,
    why: () => string | undefined,
  ): void {
    this.me = me;
    this.rest = Math.max(0, this.rest - dt);
    this.calm = Math.max(0, this.calm - dt);
    this.pause = Math.max(0, this.pause - dt);
    this.jumpAgain = Math.max(0, this.jumpAgain - dt);
    this.quiet = Math.max(0, this.quiet - dt);
    const pressed = keys.punch || keys.kick || keys.dodge;
    if (!pressed && !this.busy) return;
    const reason = why();
    if (pressed) this.press(keys, people, reason);
    this.ownBody(dt, people);
    // A place of peace, a game, a car: from here on nobody hits.
    if (this.on && reason !== undefined) this.opponent?.end();
    this.goOn(dt, reason);
    this.move(dt, people);
    this.caught(dt, people);
  }

  // ---- a friend ----

  /** The blow of a friend has met this player; `me` is where he stands now. */
  hitBy(me: Me, id: string, kind: Blow, why: string | undefined): void {
    const foe = this.company.foes().find((f) => f.id === id);
    if (!foe || this.calm > 0 || why !== undefined) return;
    if (!mayUseHands(me.body) || foe.no !== undefined) return;
    const dx = me.x - foe.x,
      dz = me.z - foe.z,
      d = Math.hypot(dx, dz);
    if (d > BLOWS[kind].reach + LINE || Math.abs(me.y - foe.y) >= 1) return;
    this.me = me;
    if (!this.on) this.spar = { id, left: PEACE, x: foe.x, z: foe.z };
    if (!this.struckBy(kind, foe.x, foe.z) || d < 0.05) return;
    // Away from him, along the own look and across it.
    const sin = Math.sin(me.yaw),
      cos = Math.cos(me.yaw);
    this.push = {
      forward: (-dx * sin - dz * cos) / d,
      right: (dx * cos - dz * sin) / d,
      speed: BLOWS[kind].back / PUSHED,
    };
  }
  private goOn(dt: number, reason: string | undefined): void {
    const { spar, me } = this;
    if (!spar) return;
    spar.left -= dt;
    const foe = this.company.foes().find((f) => f.id === spar.id);
    if (foe) [spar.x, spar.z] = [foe.x, foe.z];
    if (foe && foe.health <= 0) {
      this.spar = undefined;
      this.calm = CALM;
      this.deeds.say(`${foe.name} is down. Enough.`);
    } else if (
      !foe ||
      foe.no !== undefined ||
      reason !== undefined ||
      spar.left <= 0 ||
      Math.hypot(foe.x - me.x, foe.z - me.z) > APART
    )
      this.spar = undefined;
  }
  /** The nearest friend before the fist. */
  private foeBefore(rule: { reach: number; side: number }): Foe | undefined {
    const { me } = this;
    let best: Foe | undefined,
      least = Infinity;
    for (const f of this.company.foes()) {
      const d = Math.hypot(f.x - me.x, f.z - me.z);
      if (d >= least || Math.abs(f.y - me.y) >= 1) continue;
      if (meets(rule, me.x, me.z, me.yaw, f.x, f.z)) [best, least] = [f, d];
    }
    return best;
  }

  // ---- the player ----

  private press(
    keys: Keys,
    people: () => Iterable<Person>,
    reason: string | undefined,
  ): void {
    if (!mayUseHands(this.me.body)) return;
    if (reason !== undefined) {
      if (reason && !keys.dodge) this.say(reason);
      return;
    }
    if (this.blow || this.jump) return;
    if (keys.dodge) {
      if (this.jumpAgain > 0) return;
      const some = keys.forward !== 0 || keys.right !== 0;
      const n = Math.hypot(keys.forward, keys.right) || 1;
      this.jump = {
        t: 0,
        forward: some ? keys.forward / n : -1,
        right: some ? keys.right / n : 0,
      };
      this.jumpAgain = DODGE.again;
      this.sound('fx-fight-shoe', 0.1);
      return;
    }
    if (this.pause > 0) return;
    const kind: Blow = keys.punch ? 'punch' : 'kick';
    // Somebody in front whom nobody hits: the fist does not even start.
    const { reach, side } = BLOWS[kind];
    const wide = { reach: reach + 0.35, side: side + 0.2 };
    const foe = this.on ? undefined : this.foeBefore(wide);
    if (foe?.no !== undefined) {
      this.say(foe.no);
      return;
    }
    const enough = foe || this.spar ? this.calm > 0 : this.rest > 0;
    if (enough && !this.on) {
      this.say('That was enough for now.');
      return;
    }
    for (const p of people()) {
      const no = spared(p);
      if (no && this.inFront(p, wide)) {
        this.say(no);
        return;
      }
    }
    this.left = kind === 'punch' && !this.left;
    this.blow = { kind, left: this.left, t: 0, done: false };
    this.sound('fx-fight-cloth', 1.2);
  }

  private inFront(p: Person, rule: { reach: number; side: number }): boolean {
    const { me } = this;
    const beside = this.person(p.id, p.at);
    const x = p.at[0] + (beside?.x ?? 0),
      y = p.at[1] + (beside?.y ?? 0),
      z = p.at[2] + (beside?.z ?? 0);
    return Math.abs(y - me.y) < 1 && meets(rule, me.x, me.z, me.yaw, x, z);
  }

  private ownBody(dt: number, people: () => Iterable<Person>): void {
    const { me, blow, jump } = this;
    this.own = undefined;
    if (this.flinch !== undefined && (this.flinch += dt) > FLINCH)
      this.flinch = this.push = undefined;
    if (jump) {
      jump.t += dt;
      const moves = jump.t < DODGE.move;
      const name: ActName =
        jump.right > 0.5
          ? 'fight.dodgeR'
          : jump.right < -0.5
            ? 'fight.dodgeL'
            : 'fight.dodgeB';
      this.show(name, jump.t, true);
      this.own!.move = moves
        ? {
            forward: jump.forward,
            right: jump.right,
            speed: DODGE.way / DODGE.move,
          }
        : undefined;
      if (jump.t >= DODGE.whole) this.jump = undefined;
      return;
    }
    if (blow) {
      const rule = BLOWS[blow.kind];
      blow.t += dt;
      if (!blow.done && blow.t >= rule.hits) {
        blow.done = true;
        this.land(blow.kind, people());
      }
      this.show(
        blow.kind === 'kick'
          ? 'fight.kick'
          : blow.left
            ? 'fight.jab'
            : 'fight.cross',
        blow.t,
        true,
      );
      if (blow.t >= rule.whole) {
        this.blow = undefined;
        this.pause = PAUSE;
      }
      return;
    }
    if (this.flinch !== undefined) {
      const pushed = this.push !== undefined && this.flinch < PUSHED;
      this.show('fight.hit', this.flinch, pushed);
      if (pushed) this.own!.move = this.push;
      return;
    }
    const o = this.on && !this.opponent?.tame ? this.opponent : this.spar;
    if (o && Math.hypot(o.x - me.x, o.z - me.z) < FISTS) {
      this.stance += dt;
      this.show('fight.ready', this.stance, false);
    } else this.stance = 0;
  }

  private show(act: ActName, time: number, still: boolean): void {
    this.own = { act, time, yaw: this.me.yaw, still, move: undefined };
  }

  /** The fist or the foot is out: one blow hits one man. */
  private land(kind: Blow, people: Iterable<Person>): void {
    const rule = BLOWS[kind];
    const { me } = this;
    let target = this.on ? this.opponent : undefined;
    const foe = this.on ? undefined : this.foeBefore(rule);
    if (foe && foe.no === undefined && this.calm <= 0) {
      if (!this.world.open(foe.x, foe.y, foe.z, me.x, me.z)) return;
      this.spar = { id: foe.id, left: PEACE, x: foe.x, z: foe.z };
      this.sound(kind === 'kick' ? 'fx-fight-thud' : 'fx-fight-tup', 1.2);
      this.company.strike(foe.id, kind);
      return;
    }
    // Two friends: the fist looks for nobody else, and rests from the campus.
    if (!target && (this.spar || this.rest > 0)) return;
    if (target) {
      if (
        Math.abs(target.y - me.y) >= 1 ||
        !meets(rule, me.x, me.z, me.yaw, target.x, target.z)
      )
        return;
    } else {
      let best: Person | undefined,
        least = Infinity;
      for (const p of people) {
        // Who comes from the last fight is left alone.
        if (spared(p) || this.leaving.has(p.id) || !this.inFront(p, rule))
          continue;
        const d = Math.hypot(p.at[0] - me.x, p.at[2] - me.z);
        if (d < least) [best, least] = [p, d];
      }
      if (
        !best ||
        !this.world.open(best.at[0], best.at[1], best.at[2], me.x, me.z)
      )
        return;
      this.others.delete(best.id);
      target = new Opponent(best.id, best.at, best.yaw, this.ring);
    }
    if (!target.hit(kind, me.x, me.z)) return;
    this.sound(kind === 'kick' ? 'fx-fight-thud' : 'fx-fight-tup', 1.2);
    this.struck += 1;
    if (this.on) return;
    this.opponent = target;
    this.since = 0;
    this.called = false;
    this.placeX = me.x;
    this.placeZ = me.z;
    this.world.sound('fx-laughs-yelp', target.x, target.y + 1.5, target.z, 0.8);
  }

  private struckBy(blow: Blow, x: number, z: number): boolean {
    const got = this.deeds.hurt({
      amount: BLOWS[blow].mine,
      by: blow,
      from: [x, z],
    });
    if (got !== 'taken') return false;
    this.sound(blow === 'kick' ? 'fx-fight-thud' : 'fx-fight-tup', 1.2);
    this.flinch = 0;
    return true;
  }

  // ---- the others ----

  private move(dt: number, people: () => Iterable<Person>): void {
    const { me, opponent: o } = this;
    const { spar } = this;
    if (!o && !spar && !this.leaving.size && !this.others.size) return;
    const other = o ?? spar,
      goes = this.on || spar !== undefined;
    const mx = other ? (me.x + other.x) / 2 : me.x,
      mz = other ? (me.z + other.z) / 2 : me.z;
    let here = false;
    for (const p of people()) {
      if (o?.id === p.id) {
        here = true;
        o.update(dt, me, [...p.at], p.sits);
        continue;
      }
      const gone = this.leaving.get(p.id);
      if (gone) {
        gone.update(dt, me, [...p.at], p.sits);
        if (gone.home) this.leaving.delete(p.id);
        else seenNow.add(p.id);
        continue;
      }
      if (this.guard?.id === p.id) continue;
      let w = this.others.get(p.id);
      if (
        !w &&
        goes &&
        p.still &&
        !p.sits &&
        !p.prays &&
        Math.abs(p.at[1] - me.y) < 1.2 &&
        Math.hypot(p.at[0] - mx, p.at[2] - mz) < LOOKS
      ) {
        w = new Onlooker(p.id, p.at[0], p.at[1], p.at[2], p.yaw, this.ring);
        this.others.set(p.id, w);
      }
      if (!w) continue;
      w.update(dt, p, goes ? mx : undefined, goes ? mz : undefined);
      if (w.home) this.others.delete(p.id);
      else seenNow.add(p.id);
    }
    // Who is not drawn any more needs no way back.
    for (const list of [this.leaving, this.others])
      for (const id of list.keys()) if (!seenNow.has(id)) list.delete(id);
    seenNow.clear();
    if (!o) return;
    if (!here || o.home) {
      this.opponent = undefined;
      // Gone home while it still ran: he has told it all the same.
      if (this.on) this.finish(0);
    }
  }

  private caught(dt: number, people: () => Iterable<Person>): void {
    const { me } = this;
    if (this.since !== undefined) {
      this.since += dt;
      const ran = Math.hypot(me.x - this.placeX, me.z - this.placeZ) > FAR;
      if (!this.called && this.since >= GUARD_AFTER) this.call(people());
      if (ran || this.since > GUARD_AFTER + PATIENCE) {
        this.guard?.giveUp();
        this.finish(0);
      }
    }
    const g = this.guard;
    if (g) {
      const o = this.opponent;
      const near = g.phase === 'run' && !this.shouted;
      if (near && Math.hypot(g.x - me.x, g.z - me.z) < CALLS) {
        this.shouted = true;
        this.deeds.say('Guard: “Bas! Stop it!”');
        this.world.sound('fx-drive-oye-m', g.x, g.y + 1.5, g.z, 1);
      }
      if (g.update(dt, me, o && !o.out ? o : undefined)) this.finish(THEN);
      if (g.home) this.guard = undefined;
    }
    if (this.due !== undefined && (this.due -= dt) <= 0) {
      this.due = undefined;
      this.deeds.notice(REASON);
    }
  }

  private call(people: Iterable<Person>): void {
    this.called = true;
    this.shouted = false;
    const { me } = this;
    const p = nearestGuard(people, me.x, me.z);
    if (p) {
      this.guard = new Guard(p.id, p.at, p.yaw, this.ring);
      return;
    }
    const way = this.world.fromGate([me.x, me.y, me.z]);
    const from = way && behindCorner(way, (...a) => this.world.seen(...a));
    // No way for him: the notice comes when the patience is over.
    if (from) this.guard = new Guard(EXTRA, from, 0, this.ring, true);
  }

  /** It is over: hands down, one notice, and a while without another fight. */
  private finish(wait: number): void {
    if (!this.on) return;
    this.since = undefined;
    this.rest = REST;
    if (this.struck > 0) this.due = wait;
    this.struck = 0;
    const o = this.opponent;
    if (o) {
      o.end();
      this.leaving.set(o.id, o);
      this.opponent = undefined;
    }
  }

  /** The player is down, or somewhere else at once: nobody stands there any more. */
  stop(): void {
    this.blow = this.jump = undefined;
    this.flinch = this.push = undefined;
    this.own = undefined;
    if (this.spar) {
      this.spar = undefined;
      this.calm = CALM;
    }
    this.guard?.giveUp();
    this.finish(0);
  }

  private say(text: string): void {
    if (this.quiet > 0) return;
    this.quiet = 1.5;
    this.deeds.say(text);
  }
  private sound(name: string, up: number): void {
    const { me } = this;
    this.world.sound(name, me.x, me.y + up, me.z);
  }
}
/** Who was there in this picture; reused. */
const seenNow = new Set<string>();
