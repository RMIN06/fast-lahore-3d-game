import { CircleGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { z } from 'zod';
import { Batting } from '../../minigames/cricket/game';
import type { Delivery } from '../../minigames/cricket/game';
import { BALLS, overs } from '../../minigames/cricket/rules';
import { CRICKET } from '../../minigames/sports/courts';
import type {
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../minigames/types';
import { InputState } from '../../systems/input-map';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import {
  GOOD,
  LENGTH,
  LINE,
  RATE,
  TOUCH,
  aim,
  bar,
  bowled,
  chanceOf,
  placed,
} from './bowling';
import type { Bowl, Chance, Mark } from './bowling';
import {
  LAST_BALL,
  TEAM,
  add,
  codeAt,
  codeOf,
  inningsOf,
  labelOf,
  merge,
  nextBall,
  resultOf,
  rolesOf,
  targetOf,
  until,
} from './cricket-rules';
import type { Code, Log, Roles } from './cricket-rules';

// Cricket for two teams. Every computer plays the cricket game for one, ball by
// ball, and this session puts in from outside what the friends do: the ball of
// the bowler, then the click of the batter. The batter's computer sees the
// ball first and decides it; the others see the same a moment later. All agree
// on the log (cricket-rules.ts), and nothing waits for anybody for ever: the
// "chief", the host or the next friend who is heard, plays for those who are gone.

/** The others are behind the batter, so that his click is there in time (s). */
const BEHIND = 0.5;
/** Time to bowl a ball; then the computer bowls it. */
const AIMING = 8;
const COMPUTER_THINKS = 1.2;
/** Longer than a ball can take: then the chief decides it. */
const LOST = 6;
const BREAK = 5;
/** The bowler looks through a longer lens (degrees) than the game's own camera. */
const LENS = 17,
  GAME_LENS = 40;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 15;
const HERE = 2;
/** Metres of the mark for a pixel of the mouse, and a second of the keys. */
const MOUSE = { line: 0.003, length: 0.008 };
const KEYS = { line: 0.7, length: 2.2 };

const ball = z.number().int().min(0).max(LAST_BALL);
const range = (r: { min: number; max: number }) =>
  z.number().min(r.min).max(r.max);
const code = z.enum(['0', '1', '2', '4', '6', 'b', 'c']);
const played = z.string().regex(/^[01246bc]{0,12}$/);
export const cricketEvent = z.discriminatedUnion('k', [
  /** From the bowler. */
  z.strictObject({
    k: z.literal('bowl'),
    b: ball,
    line: range(LINE),
    length: range(LENGTH),
    rate: range(RATE),
  }),
  /** From the batter: seconds of play after the release. */
  z.strictObject({
    k: z.literal('swing'),
    b: ball,
    at: z.number().min(0).max(3),
  }),
  /** From the batter: what became of it. */
  z.strictObject({ k: z.literal('ball'), b: ball, code }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({ k: z.literal('here'), log: z.tuple([played, played]) }),
]);
type CricketEvent = z.infer<typeof cricketEvent>;

const COMPUTER_LOOK: Avatar = {
  ...DEFAULT_AVATAR,
  outfitColor: OUTFIT_COLORS[3],
};
const from = new Vector3(),
  to = new Vector3();
const nothing = () => undefined;

export class SharedCricket implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  /** Every ball that is decided, as far as this computer knows. */
  log: Log = ['', ''];
  /** The ball on this screen. */
  at = 0;
  batting!: Batting;
  private cast = '';
  /** Of the game for one, when this ball came up. */
  private readonly before = { runs: 0, wickets: 0 };
  private roles!: Roles;
  private chance!: Chance;
  private time = 0;
  /** When this ball came up, and when it was bowled here. */
  private since = 0;
  private begun: number | undefined;
  private clicked = false;
  /** Seen to its end; the next one waits for the word of the batter. */
  private ended = false;
  /** What this computer has seen, if nobody can tell. */
  private seen: Code | undefined;
  private readonly bowls = new Map<number, Bowl & { heard: number }>();
  private readonly swings = new Map<number, number>();
  private readonly heard = new Map<string, number>();
  private nextHere = 0;
  private done: MiniGameResult | undefined;
  /** What Batting reads instead of the mouse. */
  private readonly hands = new InputState();
  private picks = 0;
  private readonly delivery: Delivery = { luck: 0, ...GOOD };
  private readonly mark: Mark = { ...GOOD };
  private held: number | undefined;
  private readonly spot = new Mesh(
    new CircleGeometry(0.28, 28).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ transparent: true, opacity: 0.8 }),
  );
  private readonly hidden: string[];

  constructor(readonly ctx: SharedContext) {
    this.hands.setContext('minigame');
    this.spot.name = 'cricket-mark';
    this.hidden = this.friends().filter((id) => id !== ctx.you);
    this.hidden.forEach((id) => hiddenFriends.add(id));
    this.come(0);
    ctx.listen(window, 'mousemove', (e) => {
      if (!this.aiming) return;
      const { movementX, movementY } = e as MouseEvent;
      this.move(movementX * MOUSE.line, -movementY * MOUSE.length);
    });
    ctx.onEvent((id, event) => this.hear(id, event));
  }

  // ----------------------------------------------------------------- friends

  private friends = () =>
    this.ctx.match.teams.flatMap((t) =>
      t.flatMap((m) => ('id' in m ? m.id : [])),
    );

  private there(id: string) {
    const { you, present } = this.ctx;
    return (
      id === you ||
      (present().has(id) && this.time - (this.heard.get(id) ?? 0) < SILENT)
    );
  }
  /** The first who is there: the host, or whoever comes after him. */
  private chief(but?: string): string {
    const { match, you } = this.ctx;
    if (match.host !== but && this.there(match.host)) return match.host;
    for (const team of match.teams)
      for (const m of team)
        if ('id' in m && m.id !== but && this.there(m.id)) return m.id;
    return you;
  }
  /** This computer moves this player. */
  private mine(m: Member) {
    return 'id' in m && this.there(m.id)
      ? m.id === this.ctx.you
      : this.chief() === this.ctx.you;
  }
  private isYou(m: Member | undefined) {
    return m !== undefined && 'id' in m && m.id === this.ctx.you;
  }

  private send(event: CricketEvent) {
    this.ctx.send(event);
  }

  private hear(id: string, raw: unknown) {
    const parsed = cricketEvent.safeParse(raw);
    if (!parsed.success || !this.friends().includes(id)) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    const { you } = this.ctx;
    const chief = this.chief();
    // After a pause the chief himself has to hear what happened without him.
    const trusted = id === chief || (chief === you && id === this.chief(you));
    if (e.k === 'here') {
      if (trusted) {
        this.log =
          id === chief ? merge(this.log, e.log) : merge(e.log, this.log);
        return;
      }
      // One ball more from its own batter: his word was lost on the way.
      const next = nextBall(this.log);
      const c = next === undefined ? undefined : codeAt(e.log, next);
      if (c && this.turnOf(next!, 'batter') === id)
        this.log = add(this.log, c as Code);
      return;
    }
    if (
      e.b < this.at ||
      (!trusted &&
        this.turnOf(e.b, e.k === 'bowl' ? 'bowler' : 'batter') !== id)
    )
      return;
    if (e.k === 'bowl') {
      if (!this.bowls.has(e.b)) this.bowls.set(e.b, { ...e, heard: this.time });
    } else if (e.k === 'swing') {
      if (!this.swings.has(e.b)) this.swings.set(e.b, e.at);
    } else if (nextBall(this.log) === e.b) this.log = add(this.log, e.code);
  }
  private turnOf(b: number, role: 'batter' | 'bowler') {
    const m = rolesOf(this.ctx.match.teams, b)[role];
    return 'id' in m ? m.id : undefined;
  }

  // ------------------------------------------------------------------- balls

  /** The next ball comes up on this screen. */
  private come(b: number) {
    const { ctx } = this;
    const change = b >= BALLS && this.at < BALLS;
    this.at = b;
    this.since = this.time + (change ? BREAK : 0);
    this.begun = this.seen = this.held = undefined;
    this.clicked = this.ended = false;
    this.chance = chanceOf(ctx.match.seed, b);
    this.delivery.luck = this.chance.luck;
    Object.assign(this.mark, GOOD);
    // Nobody finds the good place by doing nothing.
    aim(this.mark, 0.35, 1.3);
    this.roles = rolesOf(ctx.match.teams, b);
    const { side, batter, bowler } = this.roles;
    const key = JSON.stringify([side, batter, bowler]);
    if (key !== this.cast || !this.batting || this.batting.result()) {
      this.cast = key;
      this.dress();
    }
    // The game for one counts too, for its own end after the last ball.
    const { runs, wickets, balls, log } = inningsOf(
      until(this.log, b)[b < BALLS ? 0 : 1],
    );
    Object.assign(this.batting.innings, { runs, wickets, balls, log });
    this.before.runs = runs;
    this.before.wickets = wickets;
    ctx.input.consume('primary');
  }

  /** The people on the field: who bats, who bowls, who stands where. */
  private dress() {
    const { ctx, roles } = this;
    this.batting?.dispose();
    const [keeper, ...field] = roles.fielders;
    const wears = new Map<string, Avatar | undefined>([
      ['cricket-bowler', ctx.lookOf(roles.bowler)],
      ['cricket-keeper', keeper && ctx.lookOf(keeper)],
      ['cricket-partner', roles.partner && ctx.lookOf(roles.partner)],
      ...field.map(
        (m, i) => [`cricket-field-${i + 1}`, ctx.lookOf(m)] as const,
      ),
    ]);
    this.batting = new Batting({
      ...ctx,
      input: this.hands,
      // The walking player stays where he is: many play here at once.
      player: { ...ctx.player, teleport: nothing, setYaw: nothing },
      random: () => {
        const { more } = this.chance;
        this.picks += 1;
        return more[this.picks % more.length]!;
      },
      look: ctx.lookOf(roles.batter) ?? COMPUTER_LOOK,
      cast: (id) => wears.get(id),
      delivery: () => (this.running ? this.delivery : undefined),
    });
    this.batting.stage.root.add(this.spot);
  }

  private get running() {
    return this.begun !== undefined && this.time >= this.begun && !this.ended;
  }
  /** You bowl, and the ball is still in your hand. */
  private get aiming() {
    return (
      this.isYou(this.roles.bowler) &&
      !this.bowls.has(this.at) &&
      this.time >= this.since &&
      !this.done
    );
  }

  private bowl(b: Bowl) {
    const { line, length, rate } = b;
    this.bowls.set(this.at, { line, length, rate, heard: this.time });
    this.send({ k: 'bowl', b: this.at, line, length, rate });
  }

  private move(line: number, length: number) {
    const { u, v } = this.batting.stage.court;
    // To the right of somebody who looks along the pitch.
    const right = Math.sign(v[1] * u[0] - v[0] * u[1]);
    aim(this.mark, line * right, -length);
  }

  /** Before the run-up: the bowler aims, or somebody bowls for him. */
  private wait(dt: number) {
    const { input } = this.ctx;
    const waited = this.time - this.since;
    if (this.aiming) {
      const { forward, right } = input.axes();
      this.move(right * dt * KEYS.line, forward * dt * KEYS.length);
      if (this.held === undefined) {
        if (input.consume('primary')) this.held = 0;
      } else if (input.isHeld('primary')) this.held += dt;
      else if (this.held < TOUCH) this.held = undefined;
      else return this.bowl(bowled(this.mark, this.held));
      if (waited > AIMING) this.bowl(this.chance.bowl);
      return;
    }
    const { bowler } = this.roles;
    if (this.chief() !== this.ctx.you) return;
    const plays = 'id' in bowler && this.there(bowler.id);
    if (waited > (plays ? AIMING + 3 : COMPUTER_THINKS))
      this.bowl(this.chance.bowl);
  }

  /** The game for one goes on by dt, with the click exactly where it belongs. */
  private play(dt: number) {
    const { batting: game, at, ctx, chance } = this;
    const before = game.phase;
    if (before !== 'delivery') {
      ctx.input.consume('primary');
      game.update(dt);
      if (before !== 'result') return;
      this.ended = game.phase !== before || game.result() !== undefined;
      return;
    }
    // Every frame from the start: the shot is then the same on every computer,
    // however many frames it has drawn before.
    this.picks = 0;
    const { batter } = this.roles;
    if (!this.swings.has(at) && this.mine(batter)) {
      const click = this.isYou(batter)
        ? ctx.input.consume('primary')
          ? game.t
          : undefined
        : chance.swing;
      if (click !== undefined) {
        this.swings.set(at, click);
        this.send({ k: 'swing', b: at, at: click });
      }
    }
    const rate = this.bowls.get(at)!.rate;
    const step = dt * rate;
    const left = (this.swings.get(at) ?? Infinity) - game.t;
    if (this.clicked || left > step) game.update(step);
    else {
      if (left > 0) game.update(left);
      this.clicked = true;
      this.hands.down('Mouse0');
      this.hands.up('Mouse0');
      game.update(Math.max(0, step - Math.max(0, left)));
    }
    if ((game.phase as string) === 'result') this.decide();
  }

  /** The ball is over on this screen. */
  private decide() {
    const { innings } = this.batting;
    const { before } = this;
    const runs = (innings.runs - before.runs) as 0;
    const caught = innings.log.at(-1)?.startsWith('Caught');
    this.seen =
      innings.wickets > before.wickets
        ? caught
          ? 'c'
          : 'b'
        : codeOf({ runs, label: '' });
    if (this.mine(this.roles.batter)) this.tell(this.seen);
  }
  private tell(c: Code) {
    if (nextBall(this.log) !== this.at) return;
    this.log = add(this.log, c);
    this.send({ k: 'ball', b: this.at, code: c });
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    if (this.done) return;
    const { ctx, at } = this;
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + HERE;
      this.send({ k: 'here', log: [...this.log] });
    }
    const known = codeAt(this.log, at) !== undefined;
    if (this.begun === undefined) {
      const b = this.bowls.get(at);
      if (b) {
        this.delivery.line = b.line;
        this.delivery.length = b.length;
        this.begun =
          Math.max(this.time, this.since) +
          (this.mine(this.roles.batter) ? 0 : BEHIND);
      } else if (known)
        this.ended = true; // came back when it was over
      else this.wait(dt);
    } else if (
      !known &&
      this.time > this.begun + LOST &&
      this.chief() === ctx.you
    )
      this.tell(this.seen ?? '0');
    // The game draws a far ball larger; through the long lens it is near.
    if (this.behind)
      ctx.camera.position.lerp(this.batting.ball, 1 - LENS / GAME_LENS);
    this.play(dt);
    this.film();
    if (!this.ended || codeAt(this.log, at) === undefined) return;
    const next = nextBall(this.log);
    this.bowls.delete(at);
    this.swings.delete(at);
    if (next !== undefined) this.come(next);
    else {
      const [a, b] = this.log.map(inningsOf);
      this.send({ k: 'here', log: [...this.log] });
      this.done = {
        summary: resultOf(this.log),
        score: { a: a!.runs, b: b!.runs },
        details: [a!, b!].map(
          (i, k) =>
            `${TEAM[k]}: ${i.runs}/${i.wickets} from ${overs(i.balls)} overs`,
        ),
      };
    }
  }

  /** You look from behind your own run-up. */
  private get behind() {
    return (
      this.isYou(this.roles.bowler) &&
      this.batting.phase !== 'result' &&
      !this.ended
    );
  }
  /** The bowler sees the pitch from behind his own run-up. */
  private film() {
    const { batting: game, ctx, spot } = this;
    spot.visible = this.aiming;
    if (!this.behind) return;
    const { stage } = game;
    const half = stage.court.length / 2;
    stage.p(-half - 13.5, -0.25, 3.1, from);
    stage.p(half - 6, -0.2, 0.2, to);
    const camera = ctx.camera as PerspectiveCamera;
    camera.position.copy(from);
    camera.lookAt(to);
    camera.fov = LENS;
    camera.updateProjectionMatrix();
    if (!spot.visible) return;
    const bat = half - CRICKET.crease.popping - 0.16;
    stage.p(bat - this.mark.length, this.mark.line, 0.02, spot.position);
    spot.material.color.setHSL(placed(this.mark) * 0.33, 0.9, 0.5);
  }

  // --------------------------------------------------------------------- hud

  hud(): MiniGameHud {
    const { ctx, at, roles, batting: game } = this;
    const over = game.phase === 'result' || this.ended;
    const seen = over ? codeAt(this.log, at) : undefined;
    const shown = until(this.log, seen === undefined ? at : at + 1);
    const [a, b] = shown.map(inningsOf);
    const team = (i: typeof a) => `${i!.runs}/${i!.wickets}`;
    const who = (m: Member, does: string) =>
      this.isYou(m) ? `you ${does}` : `${ctx.nameOf(m)} ${does}s`;
    const now =
      this.time < this.since
        ? 'The teams change sides'
        : over
          ? seen === undefined
            ? 'One moment…'
            : labelOf(seen)
          : game.phase === 'delivery'
            ? this.isYou(roles.batter)
              ? 'Swing!'
              : 'The ball is on its way'
            : this.running
              ? 'Bowler running in…'
              : this.aiming
                ? `Your ball: ${Math.ceil(Math.max(0, AIMING - this.time + this.since))} s`
                : 'The bowler takes aim';
    const n = (at % BALLS) + (seen === undefined ? 0 : 1);
    return {
      score: `A ${team(a)} – B ${team(b)}`,
      status: [
        `${TEAM[roles.side]} bats, over ${overs(n)} of 2.0`,
        ...(roles.side ? [`Target ${targetOf(this.log)}`] : []),
        `${who(roles.batter, 'bat')}, ${who(roles.bowler, 'bowl')}`,
        now,
      ].join(' · '),
      help: `${this.help()} · Esc exit`,
      ...(this.aiming ? { charge: bar(this.held ?? 0) } : {}),
    };
  }

  private help(): string {
    const { roles, ctx, at } = this;
    if (this.isYou(roles.bowler))
      return 'You bowl. Mouse: where the ball bounces, green is best. Hold the left button and let go when the bar is full';
    if (this.isYou(roles.batter))
      return 'You bat. Left mouse to swing as the ball reaches you';
    // The next turn of yours in this innings.
    for (let b = at + 1; b % BALLS !== 0; b += 1) {
      const r = rolesOf(ctx.match.teams, b);
      if (this.isYou(r.batter)) return 'You bat next';
      if (this.isYou(r.bowler)) return 'You bowl next';
    }
    return roles.side
      ? 'Watch your friends play'
      : 'Your team changes sides soon';
  }

  result() {
    return this.done;
  }

  dispose() {
    this.hidden.forEach((id) => hiddenFriends.delete(id));
    this.batting.dispose();
    this.spot.geometry.dispose();
    this.spot.material.dispose();
  }
}

export const startCricket = (ctx: SharedContext): Session =>
  new SharedCricket(ctx);
