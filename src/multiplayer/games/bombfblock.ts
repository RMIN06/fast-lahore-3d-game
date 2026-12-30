import { z } from 'zod';
import { BombGame } from '../../minigames/bombfblock/game';
import type { Hidden } from '../../minigames/bombfblock/game';
import { bombData } from '../../minigames/bombfblock/data';
import { Guard } from '../../minigames/bombfblock/guard';
import { HOLDS } from '../../minigames/bombfblock/seeker';
import { NEED } from '../../minigames/bombfblock/rules';
import type { Step } from '../../minigames/bombfblock/rules';
import { ToyBox } from '../../minigames/bombfblock/toy';
import { ground, pointAlong } from '../../minigames/world/routes';
import type { Session, Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { fxPlay } from '../../fx/sound';
import { playSound } from '../../systems/audio-events';
import type { SharedContext } from '../contract';
import { FriendSeeker, placeToSeek } from './bomb-seeker';
import type { Thief } from './bomb-seeker';
import { Onlooker } from './onlooker';
import { named } from './turns';

// Bomb F Block for a group: one mission, not one for each. A box that one finds
// is found for all, a box that one puts down stands for all, and there are more
// guards. One of them stands at an open corner and does not go away: somebody
// has to talk to him while another puts the box behind his back.
//
// What has happened only ever grows (boxes found, corners ready, button, cup),
// and everybody says all of it again and again: a lost word does no harm. The
// host moves the guards; whether a torch finds you, your own computer decides.
// From the first box on one of them looks for the boxes, too (bomb-seeker.ts).

const GUARD = 'Chacha Rafiq',
  FRIEND = 'Bilal';
/** So near one can talk to a guard, and so far away the talk is over (m). */
const NEAR = 5,
  AWAY = 7;
/** He listens so long, and then he wants to walk for so long (s). */
export const LISTENS = 18,
  TIRED = 9;
/** No answer after this time: he does not want to talk (s). */
const ANSWER = 1.5;
/** He runs after somebody for so long (s). */
const RUNS = 2.1;
/** So far in front of his corner the one who stays there stands (m). */
const POST = 3.4;
/** This near an open corner a guard minds you at once, elsewhere less (m). */
const HOT = 5.5,
  CALM = 0.15,
  RUNNER = 0.6;
/** Nobody waits longer than this at the line, or for the end (s). */
const PATIENCE = 45,
  LAST = 25;
/** Words: while the guards walk, otherwise, and the places of the guards (s). */
const OFTEN = 0.2,
  SELDOM = 1,
  WALKS = 1 / 7;
/** The host says what the clock shows, and so long the others wait for it (s). */
const CLOCK = 1,
  SILENT = 3;
/** From this on a friend says that the light is on him; so long that counts (s). */
const LIT = 0.12,
  STALE = 1;
/** A call or a whistle of the guard is heard so far (m). */
const EARSHOT = 40;

const m = z.number().min(-5000).max(5000);
const spot = z.tuple([m, m, m]);
const words = z.union([
  z.strictObject({
    k: z.literal('me'),
    at: spot,
    /** Boxes found and corners ready, as far as this friend knows. */
    f: z.array(z.string().max(20)).max(NEED),
    c: z.array(z.number().int().min(0).max(3)).max(NEED),
    /** At the safe line; the button is pressed; the cup is found; at the end. */
    line: z.boolean(),
    button: z.boolean(),
    cup: z.boolean(),
    end: z.boolean(),
    /** Talks to this guard; puts a box at this corner; −1: no. */
    talk: z.number().int().min(-1).max(9),
    works: z.number().int().min(-1).max(3),
    /** How often he was caught, and by whom the last time. */
    caught: z.number().int().min(0).max(999),
    by: z.number().int().min(0).max(9),
  }),
  z.strictObject({
    k: z.literal('guards'),
    g: z
      .array(z.tuple([m, m, m, z.number(), z.enum(['r', 'b', 'p', 't', 'a'])]))
      .max(9),
  }),
  // The guard who looks for the boxes, from the host.
  z.strictObject({
    k: z.literal('seek'),
    at: spot,
    yaw: z.number().min(-100).max(100),
    m: z.enum(['r', 'a', 'x']),
    who: z.string().max(40),
  }),
  // His light is on this friend, or he runs after him.
  z.strictObject({
    k: z.literal('thief'),
    at: spot,
    sure: z.number().min(0).max(1),
    rides: z.boolean(),
  }),
  // The one clock for all (a room with an older game does not know this word).
  z.strictObject({
    k: z.literal('clock'),
    step: z.enum(['find', 'plant']),
    left: z.number().min(0).max(3600),
  }),
]);
type Me = Omit<Extract<z.infer<typeof words>, { k: 'me' }>, 'k'>;
/** Round, looks back, at his post, talks, runs after somebody. */
type Mode = 'r' | 'b' | 'p' | 't' | 'a';

const round = (n: number) => Math.round(n * 100) / 100;
const turnTo = (from: number, to: number, k: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, k);
const TALK = [
  'Assalam o alaikum Chacha! Cold tonight, no?',
  'Chacha, how long have you been working here?',
  'And who drinks all the chai at night, Chacha?',
  'Chacha, did you see a cat? A big one!',
] as const;
const REPLY = [
  'Wa alaikum assalam, beta. Cold? You should have seen the winter of ninety-eight …',
  'Oh, long before your blocks, beta. All of this was fields …',
  'Chai? Sit, I tell you how it is really made …',
  'A cat? Every night the same cat! Listen …',
] as const;

/** A guard whose way the host says. */
class FriendGuard extends Guard {
  mode: Mode = 'r';
  /** Where he stays (and the yaw to his corner), whom he looks at, whom he runs after. */
  post: { at: Vec3; yaw: number } | undefined;
  target: readonly number[] = [0, 0, 0];
  /** Seconds he talks, runs, and wants to be left alone. */
  since = 0;
  tired = 0;
  /** The news from the host. */
  told: readonly [number, number, number, number, Mode] | undefined;

  private set(mode: Mode) {
    if (mode === this.mode) return;
    if (this.mode === 't') this.tired = TIRED;
    this.mode = mode;
    this.since = 0;
    if (mode === 'b') this.onCough?.();
  }
  talk(target: readonly number[]) {
    this.target = target;
    this.set('t');
  }
  hunt(target: readonly number[]) {
    this.target = target;
    this.set('a');
  }
  free() {
    if (this.mode === 't' || this.mode === 'a') this.set('r');
  }
  /** The host lets him walk. */
  private lead(dt: number) {
    const { body } = this;
    if (this.mode === 'a') {
      this.run(dt, this.target);
      if (this.since < RUNS) return;
      this.set('r');
      this.again(this.target);
      return;
    }
    if (this.mode === 't') {
      body.goto(undefined);
      body.face(this.target);
      const [x, , w] = body.at;
      this.yaw = turnTo(
        this.yaw,
        Math.atan2(x - this.target[0]!, w - this.target[2]!),
        dt * 5,
      );
      return;
    }
    const { post } = this;
    if (post) {
      this.set('p');
      const [x, y, w] = body.at,
        dx = post.at[0] - x,
        dz = post.at[2] - w,
        d = Math.hypot(dx, dz);
      let yaw = post.yaw + Math.sin(this.swing * 0.9) * 0.3;
      if (d > 0.3) {
        const k = Math.min(1, (this.plan.pace * dt) / d);
        body.goto(
          [
            [x, y, w],
            [x + dx * k, y, w + dz * k],
          ],
          this.plan.pace,
        );
        yaw = Math.atan2(-dx, -dz);
      } else body.face([x - Math.sin(post.yaw), 0, w - Math.cos(post.yaw)]);
      this.yaw = turnTo(this.yaw, yaw, dt * 3.2);
      return;
    }
    // He was somewhere else: on from the nearest place of his round.
    const now = pointAlong(this.round, this.along).at;
    if (Math.hypot(now[0] - body.at[0], now[2] - body.at[2]) > 3) {
      let far = Infinity;
      for (let i = 0; i < 80; i += 1) {
        const { at } = pointAlong(this.round, (i / 80) * this.long);
        const d = Math.hypot(at[0] - body.at[0], at[2] - body.at[2]);
        if (d >= far) continue;
        far = d;
        this.along = (i / 80) * this.long;
      }
    }
    this.walk(dt);
    // `walk` coughs by itself.
    this.mode = this.back > 0 ? 'b' : 'r';
  }
  /** On the other computers he goes where he was seen last. */
  private follow(dt: number) {
    if (!this.told) return;
    const [x, y, w, yaw, mode] = this.told,
      { body } = this,
      [bx, by, bz] = body.at,
      d = Math.hypot(x - bx, w - bz);
    this.set(mode);
    if (d > 7) body.put([x, y, w]);
    else if (d > 0.12) {
      const k = Math.min(1, dt * 4);
      body.goto(
        [
          [bx, by, bz],
          [bx + (x - bx) * k, by, bz + (w - bz) * k],
        ],
        Math.max(0.1, d * 4),
      );
    } else {
      body.goto(undefined);
      body.face([bx - Math.sin(yaw), 0, bz - Math.cos(yaw)]);
    }
    this.yaw = turnTo(this.yaw, yaw, dt * 8);
  }
  step(
    dt: number,
    player: readonly number[],
    leads: boolean,
    keen: number,
    lamp: boolean,
  ) {
    this.swing += dt;
    this.since += dt;
    this.tired = Math.max(0, this.tired - dt);
    if (leads) this.lead(dt);
    else this.follow(dt);
    const busy = this.mode === 't' || this.mode === 'a';
    this.watch(dt, player, busy ? 0 : keen);
    this.shine(dt, lamp);
  }
  get word(): [number, number, number, number, Mode] {
    const [x, y, w] = this.body.at;
    return [round(x), round(y), round(w), round(this.yaw), this.mode];
  }
}

export class SharedBomb extends BombGame {
  private readonly boxes = new Set<string>();
  private readonly ready4 = new Set<number>();
  private readonly friends = new Map<string, Me>();
  private readonly all: ReadonlySet<string>;
  private guards: FriendGuard[] = [];
  private readonly mine: Me = {
    at: [0, 0, 0],
    f: [],
    c: [],
    line: false,
    button: false,
    cup: false,
    end: false,
    talk: -1,
    works: -1,
    caught: 0,
    by: 0,
  };
  /** Seconds since the last words, at the line, at the end, in this talk. */
  private quiet = 0;
  private quiet4 = 0;
  private waits = 0;
  private ending = 0;
  private talked = 0;
  private line4 = 0;
  /** Where one stood a moment ago, for the speed. */
  private readonly was: [number, number] = [0, 0];
  private speed = 0;
  private hinted = false;
  private ticked = 0;
  private silent = 0;
  /** What friends said about the light on them, and when. */
  private readonly lit = new Map<string, Thief & { t: number }>();
  private place4 = 0;
  private sinceSeek = 0;
  private sinceLit = Infinity;

  constructor(private readonly room: SharedContext) {
    super(room);
    this.all = new Set(this.hidden.map((h) => h.hide.id));
    // No arrow leads all the way: there are more eyes and ears now.
    this.found1 = true;
    this.hidden.forEach((h) => (h.search.led = false));
    this.tell(
      'Four boxes, all of us together. Split up: what one finds, all have.',
      'Bilal',
      7,
    );
    room.onEvent((from, raw) => this.learn(from, raw));
  }

  // ---- what the game for one leaves open

  protected override hideouts() {
    return bombData.friendHides;
  }
  protected override held() {
    return 0;
  }
  /** Friends have won different numbers of evenings: all play the first one. */
  protected override evenings() {
    return 0;
  }
  /** Whoever is caught comes back; only the clock ends it. */
  protected override get patience() {
    return Infinity;
  }
  /** The host says when it is over; without a word from him the own clock counts. */
  protected override over(dt: number) {
    if (!this.fuse?.out) {
      this.silent = 0;
      return false;
    }
    this.silent += dt;
    return this.room.isHost() || this.silent > SILENT;
  }
  protected override lose(why: 'time' | 'caught') {
    const { step } = this;
    if (this.room.isHost() && (step === 'find' || step === 'plant'))
      this.room.send({ k: 'clock', step, left: 0 });
    super.lose(why);
  }
  protected override advice() {
    return [
      'Split up: everybody looks for another box.',
      'The guard runs after one of you: then the others are free.',
      'One talks to the guard while another puts the box down.',
    ];
  }
  /** The bombs of the own bag stay there: these four were found together. */
  protected override spend() {}
  protected override picks(h: Hidden) {
    this.boxes.add(h.hide.id);
    this.soon();
  }
  protected override bag() {
    this.recount();
    fxPlay('fx-bomb-set', { gain: 0.9, rate: 1.15 });
    this.say(`${this.have} of ${NEED}`, 'good', 1.6);
  }
  protected override hire() {
    const n = this.others().length + 1;
    this.guards = Array.from({ length: n > 3 ? 4 : 3 }, (_, i) => {
      const g = new FriendGuard(
        this.ctx,
        this.root,
        this.at.round,
        bombData.guard,
        (0.4 + i / (n > 3 ? 4 : 3)) % 1,
      );
      g.onCough = () => {
        if (this.away(g.at) < 40) this.cough(g);
      };
      return g;
    });
    this.guard = this.guards[0];
  }
  protected override get sure() {
    return this.guards?.reduce((most, g) => Math.max(most, g.sure), 0) ?? 0;
  }
  protected override patrol(dt: number, player: readonly number[]) {
    const leads = this.room.isHost();
    if (leads) this.command();
    const hot = this.at.corners.some(
      (c, i) => !this.placed[i] && this.away(c.at) < HOT,
    );
    const keen =
      this.chasing > 0 || this.mine.talk >= 0
        ? 0
        : hot
          ? 1
          : this.speed > 4
            ? RUNNER
            : CALM;
    let lamp = 0;
    this.guards.forEach((g, i) => {
      if (this.away(g.at) < this.away(this.guards[lamp]!.at)) lamp = i;
    });
    this.guards.forEach((g, i) => g.step(dt, player, leads, keen, i === lamp));
  }
  /** The host: who talks, who runs, who stands at which corner. */
  private command() {
    const { guards, friends, mine, room } = this;
    const here = room.present();
    const all = [
      mine,
      ...[...friends].filter(([id]) => here.has(id)).map(([, f]) => f),
    ];
    guards.forEach((g, i) => {
      const who = all.find((f) => f.talk === i);
      if (who && g.mode !== 'a' && g.tired <= 0)
        if (g.mode !== 't' || g.since < LISTENS) return g.talk(who.at);
      if (g.mode === 't') g.free();
    });
    // The last one stays where a box is still missing; alone nobody could
    // lure him away.
    const last = guards.at(-1)!;
    const open = [3, 2, 1, 0].find((i) => !this.placed[i]) ?? -1;
    if (here.size < 2 || open < 0) last.post = undefined;
    else if (last.post?.yaw !== this.at.corners[open]!.yaw) {
      const { at, yaw } = this.at.corners[open]!;
      const want: Vec3 = [
        at[0] + Math.sin(yaw) * POST,
        at[1],
        at[2] + Math.cos(yaw) * POST,
      ];
      last.post = { at: ground(walkMap.query!, want, 2) ?? want, yaw };
    }
  }
  protected override wonders() {
    this.guards.forEach((g) => g.suspect(Math.floor(this.ctx.random() * 3)));
  }
  protected override chases() {
    const g = this.guards.reduce((a, b) => (b.sure > a.sure ? b : a));
    this.mine.talk = this.mine.works = -1;
    this.mine.caught += 1;
    this.mine.by = this.guards.indexOf(g);
    g.sure = 0;
    this.hunts(this.mine);
    this.soon();
  }
  private hunts(who: Me) {
    if (this.room.isHost()) this.guards[who.by]?.hunt(who.at);
  }
  /** They find back by themselves (FriendGuard). */
  protected override resumes() {}
  protected override offDuty() {
    this.guards?.forEach((g) => g.dispose());
    this.guards = [];
    this.guard = undefined;
  }
  protected override go(step: Step) {
    if (step === 'dark') {
      this.chasing = 0;
      this.mine.talk = this.mine.works = -1;
      if (this.planting) {
        this.planting.box.dispose();
        this.up();
      }
    }
    super.go(step);
  }
  protected override stands() {
    this.placed.forEach((b, i) => b && this.ready4.add(i));
    this.recount();
    this.soon();
    super.stands();
  }
  /** A corner where a friend kneels already is his. */
  protected override next(): number {
    const best = super.next();
    if (best < 0 || !this.others().some((f) => f.works === best)) return best;
    let free = -1;
    this.at.corners.forEach((c, i) => {
      if (this.placed[i] || this.others().some((f) => f.works === i)) return;
      if (free < 0 || this.away(c.at) < this.away(this.at.corners[free]!.at))
        free = i;
    });
    return free < 0 ? best : free;
  }
  protected override gathered(there: boolean) {
    this.mine.line = there;
    if (!there) return false;
    return this.others().every((f) => f.line) || this.line4 > PATIENCE;
  }
  protected override push() {
    this.mine.button = this.mine.line = true;
    this.soon();
    super.push();
  }
  protected override drink() {
    this.mine.cup = true;
    this.soon();
    super.drink();
  }

  // ---- the others

  private others(): Me[] {
    // The game for one asks before this class is ready.
    if (!this.friends) return [];
    const here = this.room.present();
    return [...this.friends].filter(([id]) => here.has(id)).map(([, f]) => f);
  }
  private name = (id: string) => this.room.nameOf({ id });
  private soon() {
    this.quiet = Infinity;
  }
  private recount() {
    this.have = Math.max(0, this.boxes.size - this.ready4.size);
  }

  private learn(from: string, raw: unknown) {
    const parsed = words.safeParse(raw);
    if (!parsed.success || from === this.room.you) return;
    const w = parsed.data;
    if (w.k === 'guards') {
      if (from === this.room.match.host)
        w.g.forEach((g, i) => {
          if (this.guards[i]) this.guards[i].told = g;
        });
      return;
    }
    if (w.k === 'seek') {
      if (from === this.room.match.host && this.thief)
        this.thief.told = { at: w.at, yaw: w.yaw, m: w.m, who: w.who };
      return;
    }
    if (w.k === 'thief') {
      const { at, sure, rides } = w;
      this.lit.set(from, { id: from, at, sure, rides, t: this.t });
      return;
    }
    if (w.k === 'clock') {
      if (from !== this.room.match.host || w.step !== this.step) return;
      this.fuse?.follow(w.left);
      if (w.left <= 0) this.lose('time');
      return;
    }
    if (!this.room.match.teams.flat().some((o) => 'id' in o && o.id === from))
      return;
    const before = this.friends.get(from);
    this.friends.set(from, w);
    for (const id of w.f) {
      if (!this.all.has(id) || this.boxes.has(id)) continue;
      this.boxes.add(id);
      const h = this.hidden.find((o) => o.hide.id === id);
      if (!h) continue;
      this.hidden.splice(this.hidden.indexOf(h), 1);
      this.clearAway(h);
      this.recount();
      this.tell(
        `Found one ${h.hide.where}! ${this.boxes.size} of ${NEED}.`,
        this.name(from),
        5,
      );
      fxPlay('fx-bomb-beep', { rate: 1.2 });
    }
    for (const c of w.c) this.ready4.add(c);
    if (w.caught > (before?.caught ?? 0)) {
      if (this.step !== 'find') this.hunts(w);
      else if (this.thief?.who === from) this.thief.lose();
      this.lit.delete(from);
      if (before) this.tell('He got me! Go on without me!', this.name(from), 4);
    }
    if (w.talk >= 0 && (before?.talk ?? -1) < 0 && this.step === 'plant')
      this.tell(
        'I talk to the guard. Go, go, put the box!',
        this.name(from),
        5,
      );
    if (w.button) this.mine.button = true;
    if (w.cup) this.mine.cup = true;
  }

  // ---- every frame

  protected override play(dt: number) {
    const { mine } = this,
      [x, , w] = this.ctx.player.feet();
    if (dt > 0) {
      const now = Math.hypot(x - this.was[0], w - this.was[1]) / dt;
      this.speed += (now - this.speed) * Math.min(1, dt * 5);
    }
    this.was[0] = x;
    this.was[1] = w;
    this.line4 = mine.line ? this.line4 + dt : 0;
    super.play(dt);
    mine.works = this.planting?.corner ?? -1;
    this.speak(dt);
  }
  private speak(dt: number) {
    const { mine, room } = this;
    this.quiet += dt;
    if (this.quiet > (this.step === 'plant' ? OFTEN : SELDOM)) {
      this.quiet = 0;
      const [x, y, w] = this.ctx.player.feet();
      mine.at = [round(x), round(y), round(w)];
      mine.f = [...this.boxes];
      mine.c = [...this.ready4];
      room.send({ k: 'me', ...mine });
    }
    if (!room.isHost()) return;
    this.ticked += dt;
    if (this.fuse && (this.step === 'find' || this.step === 'plant')) {
      if (this.ticked >= CLOCK) {
        this.ticked = 0;
        room.send({
          k: 'clock',
          step: this.step,
          left: round(this.fuse.left),
        });
      }
    }
    if (!this.guards.length) return;
    this.quiet4 += dt;
    if (this.quiet4 < WALKS) return;
    this.quiet4 = 0;
    room.send({ k: 'guards', g: this.guards.map((g) => g.word) });
  }

  // ---- the guard who looks for the boxes

  private get thief() {
    return this.seeker as FriendSeeker | undefined;
  }
  /** He goes on while somebody is walked to the car park: `find` does it. */
  protected override searching() {}
  private comes(): FriendSeeker {
    const { easy, ...hard } = bombData.guard;
    const { you } = this.room;
    const s = new FriendSeeker(
      this.ctx,
      this.root,
      walkMap.query!,
      this.at.gate,
      { ...hard, ...easy },
      you,
    );
    const near = () => this.away(s.at) < EARSHOT;
    s.onRun = () => {
      if (near())
        playSound('whistle-long', {
          strength: 0.7,
          at: [s.at[0], s.at[1] + 1.5, s.at[2]],
        });
      if (s.who === you) {
        this.tell('Oye! Ruko! What do you have in that bag?', GUARD, 4);
        this.say('Run!', 'bad', 1.6);
      } else
        this.tell(
          `He runs after ${this.name(s.who)}! Now look for the boxes!`,
          FRIEND,
          4,
        );
    };
    s.onLost = () => {
      if (near()) this.tell('Hah … hah … these young people …', GUARD, 3);
    };
    this.tell(
      `${GUARD} has heard the beeping. He looks for the boxes too. Stay out of his light!`,
      FRIEND,
      7,
    );
    return (this.seeker = s);
  }
  /** Everybody who could be a thief, as the host knows it. */
  private thieves(own: Thief): Thief[] {
    const here = this.room.present();
    const others = [...this.friends].flatMap(([id, f]): Thief[] => {
      if (!here.has(id)) return [];
      const l = this.lit.get(id);
      return l && this.t - l.t < STALE
        ? [l]
        : [{ id, at: f.at, sure: 0, rides: false }];
    });
    return [own, ...others];
  }
  private seeks(dt: number) {
    // From the first find on.
    if (!this.boxes.size || !this.hidden.length) return;
    const s = this.thief ?? this.comes();
    const { room } = this;
    const { you } = room;
    const at = this.ctx.player.feet(),
      rides = this.car.riding,
      caught = this.chasing > 0;
    // Whoever is walked to the car park is no thief at this moment.
    const own: Thief = {
      id: you,
      at,
      sure: caught ? 0 : s.sure,
      rides: rides || caught,
    };
    const leads = room.isHost();
    if (leads) {
      const all = this.thieves(own);
      this.place4 -= dt;
      if (this.place4 <= 0) {
        this.place4 = 1;
        const place = placeToSeek(
          this.hidden.map((h) => h.hide.area),
          all,
          this.s,
        );
        if (place) s.seek(place, ...all.map((f) => f.at));
      }
      s.step(dt, at, own.rides, all);
      this.sinceSeek += dt;
      if (this.sinceSeek > WALKS) {
        this.sinceSeek = 0;
        room.send({ k: 'seek', ...s.word });
      }
    } else {
      // The end of the last hunt may still be on its way.
      if (caught && s.told?.who === you) s.told = undefined;
      s.step(dt, at, own.rides, undefined);
      this.sinceLit += dt;
      if ((s.sure > LIT || s.runs) && !caught && this.sinceLit > WALKS) {
        this.sinceLit = 0;
        room.send({
          k: 'thief',
          at: [round(at[0]), round(at[1]), round(at[2])],
          sure: round(s.sure),
          rides,
        });
      }
    }
    if (s.runs && !caught && !rides && !this.taking && this.away(s.at) < HOLDS)
      this.nabbed();
  }
  protected override nabbed() {
    super.nabbed();
    this.mine.caught += 1;
    this.mine.by = 0;
    this.soon();
  }

  protected override find(dt: number) {
    super.find(dt);
    if (this.step === 'find') this.seeks(dt);
    this.recount();
    if (this.step === 'find' && this.boxes.size >= NEED && !this.taking)
      this.go('plant');
  }
  protected override plant(dt: number) {
    for (const i of this.ready4) {
      if (this.placed[i] || this.step !== 'plant') continue;
      if (this.planting?.corner === i) {
        this.planting.box.dispose();
        this.up();
      }
      const { at, yaw } = this.at.corners[i]!;
      const box = (this.placed[i] = new ToyBox(this.root, this.kit));
      box.put(
        [at[0] - Math.sin(yaw) * 0.6, at[1], at[2] - Math.cos(yaw) * 0.6],
        yaw,
      );
      this.stands();
    }
    if (this.step !== 'plant') return;
    if (!this.hinted && this.s > 13) {
      this.hinted = true;
      this.tell(
        'One of them does not leave his corner. Somebody talk to him: E!',
        'Bilal',
        8,
      );
    }
    this.chat(dt);
    super.plant(dt);
  }
  /** The guard one could talk to now. */
  private listener(): number {
    let best = -1;
    if (this.planting || this.chasing) return best;
    this.guards.forEach((g, i) => {
      if (g.mode === 't' || g.mode === 'a' || g.tired > 0) return;
      const d = this.away(g.at);
      if (d < NEAR && (best < 0 || d < this.away(this.guards[best]!.at)))
        best = i;
    });
    return best;
  }
  private chat(dt: number) {
    const { mine } = this;
    if (mine.talk < 0) {
      const g = this.listener();
      // At a corner E puts the box down.
      const n = this.next();
      if (g < 0 || (n >= 0 && this.away(this.at.corners[n]!.at) < 2.6)) return;
      if (!this.pressed()) return;
      mine.talk = g;
      this.talked = 0;
      const line = Math.floor(this.ctx.random() * TALK.length);
      this.tell(TALK[line]!, 'You', 4);
      this.tell(REPLY[line]!, GUARD, 9);
      return this.soon();
    }
    const g = this.guards[mine.talk]!;
    this.talked += dt;
    const over =
      this.talked > ANSWER && g.mode !== 't'
        ? 'Bas, beta. I have to walk my round.'
        : this.away(g.at) > AWAY || this.planting || this.pressed()
          ? 'Accha, Khuda hafiz, beta.'
          : '';
    if (!over) return;
    mine.talk = -1;
    this.tell(over, GUARD, 3);
    this.soon();
  }

  protected override wait4(dt: number) {
    super.wait4(dt);
    if (this.step !== 'button' || !this.mine.button) return;
    // A friend was faster.
    this.turn = undefined;
    this.push();
  }
  protected override out(dt: number) {
    super.out(dt);
    if (this.step === 'out' && !this.own && this.mine.button) this.toButton();
  }
  protected override ruins(dt: number) {
    super.ruins(dt);
    if (this.walkable && this.cup && !this.sip && this.mine.cup) this.drink();
  }
  /** Everybody sees the end: the room closes the game with the first result. */
  protected override won() {
    const { mine } = this;
    if (!mine.end) this.soon();
    mine.end = true;
    this.ending ||= this.t;
    this.waits = this.t - this.ending;
    if (this.others().some((f) => !f.end) && this.waits < LAST) return;
    if (this.waits < 0.6) return;
    const seen =
      mine.caught + this.others().reduce((sum, f) => sum + f.caught, 0);
    const names = this.room.match.teams.flat().map(this.room.nameOf);
    this.finish({
      summary: `F Block is gone. ${named(names)} did it together and one cup of chai survived.`,
      score: { points: 50, caught: seen },
      details: [
        'Four boxes, four corners, one button.',
        seen
          ? `The guards caught you ${seen === 1 ? 'once' : `${seen} times`} in all.`
          : 'The guards never saw anybody.',
        'Nobody was inside. F Block stands again when you look the next time.',
      ],
    });
  }

  // ---- on the screen

  protected override goal(): string {
    const others = this.others();
    if (this.step === 'plant' && !this.chasing) {
      const { talk } = this.mine;
      if (talk >= 0)
        return `Keep him talking: ${Math.max(0, Math.ceil(LISTENS - this.talked))} s. E: goodbye`;
      const n = this.next(),
        c = this.at.corners[n];
      if (!c) return super.goal();
      const g = this.guards.find(
        (o) =>
          (o.mode === 'p' || o.mode === 't') &&
          Math.hypot(o.at[0] - c.at[0], o.at[2] - c.at[2]) < 7,
      );
      if (g?.mode === 'p')
        return `A guard stands at ${c.name}. One talks to him (E), another puts the box`;
      if (g) return `He is talking. Now! Put the box at ${c.name}: hold E`;
    }
    if (this.step === 'out' && this.mine.line && !this.inside) {
      const late = [...this.friends].filter(
        ([id, f]) => this.room.present().has(id) && !f.line,
      );
      if (late.length)
        return `Wait for ${named(late.map(([id]) => this.name(id)))} at the safe line`;
    }
    if (this.step === 'find' && this.hidden.length && others.length)
      return super.goal().replace('Find', 'Find together');
    return super.goal();
  }
  protected override status(): string {
    if (this.step === 'find')
      return `${this.boxes.size} of ${NEED} boxes found together`;
    return super.status();
  }
  protected override help() {
    if (this.step === 'plant' && !this.own) {
      if (this.mine.talk >= 0) return 'E: say goodbye · stay near him';
      if (this.listener() >= 0) return `E: talk to the guard · ${super.help()}`;
    }
    return super.help();
  }
}

export const startBomb = (ctx: SharedContext): Session =>
  ctx.watching ? new Onlooker() : new SharedBomb(ctx);
