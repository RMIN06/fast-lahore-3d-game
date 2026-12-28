import { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { z } from 'zod';
import {
  bowlerOf,
  chooseBall,
  chooseField,
  LEVELS,
  moveField,
  placeField,
  reachOf,
} from '../../minigames/cricket/ai';
import {
  delivery,
  KINDS,
  release,
  RUNUP,
} from '../../minigames/cricket/bowling';
import type { Delivery } from '../../minigames/cricket/bowling';
import { loadOwn, spotsOf } from '../../minigames/cricket/fields';
import { Cricket } from '../../minigames/cricket/game';
import type { Keys } from '../../minigames/cricket/keys';
import { now, overs, situation } from '../../minigames/cricket/match';
import type { Side } from '../../minigames/cricket/match';
import { isNight } from '../../minigames/cricket/night';
import { BOWLERS, US } from '../../minigames/cricket/people';
import type { BallKind, Batter } from '../../minigames/cricket/people';
import type { Light } from '../../minigames/cricket/night';
import { FIELDING } from '../../minigames/cricket/play';
import type { Play, Setup } from '../../minigames/cricket/play';
import { settled } from '../../minigames/cricket/review';
import type { Decision } from '../../minigames/cricket/review';
import type { Athlete } from '../../minigames/sports/athlete';
import { CRICKET } from '../../minigames/sports/courts';
import { STEP } from '../../minigames/sports/flight';
import { clamp } from '../../minigames/sports/stage';
import type { MiniGameHud, Session } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { setup as ROWS } from './setup/cricket';
import {
  LOG,
  LONGEST,
  codeOf,
  face,
  isOver,
  merge,
  resultOf,
  rolesOf,
  rulesFor,
  scoreAfter,
  scoreBefore,
  turn,
  viewOf,
  wordOf,
} from './cricket-rules';
import type { Roles, Rules, View } from './cricket-rules';
import { Names } from './names';
import { does } from './order';
import type { TurnSign } from './order';

// Cricket for two teams: the cricket game for one, and this puts in from
// outside what the friends do. The bowler's computer tells the run-up and the
// ball, the batter's computer tells the clicks and how far it has played. The
// others play the same ball from the same words, never further than the batter
// has got, so all see the same. His result counts; all agree on the log
// (cricket-rules.ts). The umpire sees the same on all screens; whoever lost his
// decision may ask for a review, and that word goes to everybody. Nothing waits for anybody for ever: the "chief", the host
// or the next friend who is heard, plays for those who are gone.

/** So far the others are behind the batter (s). */
const BEHIND = 0.15;
/** The run-up starts this much later for the batter: the ball is there in time. */
const BUFFER = 0.1;
/** How often the batter tells how far he is (s). */
const TELL = 0.1;
/** Time to bowl a ball; then the computer bowls it. */
const AIMING = 12;
const COMPUTER_THINKS = 1.2;
/** The bowler waits so long for a batter who is not at the crease yet. */
const READY = 12;
/** The same for the very first ball: some still watch the teams walk in. */
const WALKING = 30;
/** The bowler may set his field for so long (s). */
const EDITING = 40;
/** The chief gives the bowler this much more, for the line. */
const GRACE = 4;
/** He may still watch the last ball and the break: so long for his word that he can begin. */
const WATCHING = 15;
/** No word of the batter in the middle of a ball: the chief plays it on. */
const STALL = 5;
/** The run-up is over and no ball has come. */
const NO_BALL = 1.5;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 15;
/** A fielder walks to his place (m/s). */
const WALK = 5.5;
const HERE = 2;
/** Clicks and calls that one ball can need. */
const INPUTS = 60;

/** All friends run and hit alike. */
const FRIEND: Batter = US[0]!;
const TEAM: readonly Batter[] = US.map(() => FRIEND);

const ball = z
  .number()
  .int()
  .min(0)
  .max(LONGEST - 1);
const seconds = z.number().min(0).max(60);
/** The five places of the field: degrees and metres, as the batter sees them. */
const field = z
  .array(z.tuple([z.number().min(-180).max(180), z.number().min(0).max(200)]))
  .length(CRICKET.fields.normal.length);
const input = z.discriminatedUnion('do', [
  z.strictObject({
    at: seconds,
    do: z.literal('swing'),
    aim: z.number().min(-10).max(10),
    how: z.enum(['ground', 'loft', 'block']),
    foot: z.enum(['front', 'back']).optional(),
    special: z.boolean().optional(),
  }),
  z.strictObject({ at: seconds, do: z.enum(['run', 'back']) }),
  z.strictObject({
    at: seconds,
    do: z.literal('field'),
    man: z.number().int().min(0).max(12),
    said: seconds,
  }),
]);
/** Where a friend stands in the field; null: his usual place. */
const spot = z.tuple([
  z.number().min(-120).max(120),
  z.number().min(-120).max(120),
]);
export const cricketEvent = z.discriminatedUnion('k', [
  /** From the batter: he stands at the crease. */
  z.strictObject({ k: z.literal('set'), b: ball }),
  /** From the bowler: the ball is up on his screen, his time runs. */
  z.strictObject({ k: z.literal('up'), b: ball }),
  /** From the bowler: he runs in, or has stopped. */
  z.strictObject({ k: z.literal('run'), b: ball, on: z.boolean(), field }),
  /** From the bowler: the ball has left the hand. */
  z.strictObject({
    k: z.literal('bowl'),
    b: ball,
    field,
    kind: z.enum(KINDS.map((k) => k.id) as [BallKind, ...BallKind[]]),
    x: z.number().min(-20).max(20),
    z: z.number().min(-3).max(3),
    time: z.number().min(0.2).max(4),
    swing: z.number().min(-50).max(50),
    turn: z.number().min(-50).max(50),
    noball: z.boolean(),
    /** Where the last boundaries went: the computer moves its men there. */
    hits: z
      .array(
        z.strictObject({
          deg: z.number().min(-720).max(720),
          high: z.boolean(),
        }),
      )
      .max(2),
    /** Where the friends of the bowler stand, in the order of his team. */
    own: z.array(spot.nullable()).max(8),
    /** How far from the right moment (s). */
    slip: z.number().min(-0.6).max(0.5),
  }),
  /** From the batter: he has played until `t`, and these are his clicks. */
  z.strictObject({
    k: z.literal('bat'),
    b: ball,
    t: seconds,
    list: z.array(input).max(INPUTS),
  }),
  /** From the batter: what became of it. */
  z.strictObject({
    k: z.literal('ball'),
    b: ball,
    code: z.string().regex(/^[0-9a-y]$/),
  }),
  /** From the batter or the bowler: does he ask for a review? */
  z.strictObject({ k: z.literal('ask'), b: ball, yes: z.boolean() }),
  /** From a fielder: he stands there now. */
  z.strictObject({ k: z.literal('stand'), at: spot }),
  /** From a fielder: he clicked so far into the ball. */
  z.strictObject({ k: z.literal('field'), b: ball, said: seconds }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({ k: z.literal('here'), log: z.string().regex(LOG) }),
]);
type CricketEvent = z.infer<typeof cricketEvent>;
type Input = z.infer<typeof input>;

type Spot = z.infer<typeof spot>;
type Field = z.infer<typeof field>;
type Hits = { deg: number; high: boolean }[];
interface Bowl {
  delivery: Delivery;
  field: Field;
  hits: Hits;
  own: (Spot | null)[];
  slip: number;
}
/** What the batter has told about one ball. */
interface Told {
  t: number;
  heard: number;
  list: Input[];
  /** So many of them are in the play. */
  used: number;
}
const LEAVES = ['Esc', 'leave'] as const;
const WALKS: Keys = [['W A S D', 'walk to your place']];
const CATCHES: Keys = [['Left click', 'sure hands, quick throw']];

type Place = [team: 0 | 1, index: number];

const LEVEL_IDS = Object.keys(LEVELS) as (keyof typeof LEVELS)[];
/** Night with and without lamps; "as outside" goes by the clock. */
const LIGHTS: readonly (Light | undefined)[] = [undefined, 'dark', 'lit'];
/** What was chosen on the start screen, or the usual answer. */
export const chosenOf = (ctx: SharedContext, id: string): number =>
  ctx.choice?.(id) ?? ROWS.find((r) => r.id === id)!.first;

/** The figures of the game for one, for the friends beside you. */
const SPARE = ['ours-1', 'ours-2', 'theirs-1', 'theirs-2'];
const idOf = (i: number) => SPARE[i] ?? `friend-${i}`;

const placesOf = ({ match, you }: SharedContext) => {
  const all = match.teams.flatMap((t, side) =>
    t.map((_, i): Place => [side as 0 | 1, i]),
  );
  const isYou = ([t, i]: Place) => {
    const m = match.teams[t][i]!;
    return 'id' in m && m.id === you;
  };
  return { you: all.find(isYou), others: all.filter((p) => !isYou(p)) };
};

export class SharedCricket extends Cricket {
  /** Every ball that is decided, as far as this computer knows. */
  log = '';
  /** The ball on this screen. */
  at = 0;
  roles: Roles;
  readonly rules: Rules;
  /** The voices that were wanted last. */
  private spoken = '';
  private readonly sides: View;
  private time = 0;
  /** When the bowler could begin. */
  private since = 0;
  /** When this ball came up. */
  private came = 0;
  /** The batter is at the crease for this ball. */
  private set = -1;
  /** The bowler can begin with this ball. */
  private up = -1;
  private picks: Match['picks'];
  private readonly runs = new Map<number, Field>();
  /** The field of this ball, as the bowler has sent it. */
  private given: Field | undefined;
  /** What you had chosen for the ball before. */
  private mine: Cricket['field'] | undefined;
  /** Who has asked for a review, and who has not. */
  private readonly reviews = new Map<number, boolean>();
  private dice = () => 0.5;
  /** Since when the bowler sets his field. */
  private edits = 0;
  private nextUp = 0;
  private readonly deliveries = new Map<number, Bowl>();
  private readonly words = new Map<number, Told>();
  /** Taken over from a batter who went silent. */
  private taken = -1;
  /** Of your own batting: what the others have, and until when it was played. */
  private sent = 0;
  private sentAt = 0;
  private before = 0;
  /** When the ball left the hand here. */
  private leftAt = 0;
  /** The log with this ball, as it was counted on this screen. */
  private counted: string | undefined;
  /** What this computer has seen itself, for tests. */
  saw: string | undefined;
  /** Where friends stand in the field, by id; and as the bowler has seen it for this ball. */
  private readonly stands = new Map<string, Spot>();
  private own: (Spot | null)[] | undefined;
  private walked = false;
  private nextStand = 0;
  private clicked = -1;
  private readonly labels: Names;
  private readonly ringOfYou: Mesh;
  /** The men who have moved for this ball. */
  private moved: Hits = [];
  private readonly heard = new Map<string, number>();
  private nextHere = 0;
  private readonly hidden: string[];
  /** Everybody who plays, by team and place. */
  private readonly figures: [Athlete[], Athlete[]] = [[], []];
  /** Bats at the other end when a team has only one. */
  private readonly spare: Athlete;

  constructor(readonly room: SharedContext) {
    super(
      {
        ...room,
        cast: (id) => {
          const { you, others } = placesOf(room);
          const place =
            id === 'cricket-you'
              ? you
              : others.find((_, i) => id === `cricket-${idOf(i)}`);
          return place && room.lookOf(room.match.teams[place[0]][place[1]]!);
        },
      },
      'match',
    );
    this.rules = rulesFor(chosenOf(room, 'overs'), chosenOf(room, 'wickets'));
    this.level = LEVEL_IDS[chosenOf(room, 'level')] ?? 'normal';
    this.ownVoices();
    const { you, others } = placesOf(room);
    const { bodies } = this;
    const base = [...bodies.ours.slice(1), ...bodies.theirs];
    if (you) this.figures[you[0]][you[1]] = bodies.you;
    others.forEach(([team, i], n) => {
      this.figures[team][i] =
        base[n] ?? bodies.batter(idOf(n), '#5f86a8', 0x16324f);
    });
    this.spare = base[others.length] ?? bodies.keeper;
    this.sides = viewOf(
      room.match,
      you?.[0] ?? 0,
      room.nameOf,
      () => room.match.picks,
      this.rules,
    );
    this.labels = new Names(this.stage.root);
    const { shop } = this.stage;
    this.ringOfYou = new Mesh(
      shop.own(new RingGeometry(0.5, 0.62, 40).rotateX(-Math.PI / 2)),
      shop.material(
        'own-mark',
        () =>
          new MeshBasicMaterial({
            color: '#7be495',
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    );
    this.ringOfYou.renderOrder = 4;
    this.stage.root.add(this.ringOfYou);
    this.hidden = this.friends().filter((id) => id !== room.you);
    this.hidden.forEach((id) => hiddenFriends.add(id));
    this.roles = this.rolesAt('');
    if (room.renderer) this.comeIn();
    else this.nextBall();
    room.onEvent((id, event) => this.listen(id, event));
    aimWithMouse(room);
  }
  /** Both teams walk in and greet each other, on every computer by itself. */
  private comeIn() {
    this.next = delivery(this.ground, 'fast', 0, 0);
    this.play = this.newPlay();
    this.place();
    const { teams, rules } = this;
    const each = `${rules.overs} overs each`;
    this.walkIn(teams ? `${teams.you} v ${teams.them}: ${each}` : each, () =>
      this.nextBall(),
    );
  }
  protected override files(): [Athlete[], Athlete[], boolean] {
    const { teams } = this.room.match;
    const { fielders } = this.bodies;
    const own = this.ownTeam();
    const men = [own, own ? 0 : 1].map((t) => {
      const m = teams[t]![0];
      return !m || this.room.lookOf(m)?.body !== 'female';
    });
    // At least three on each side.
    const file = (t: 0 | 1, from: number) => {
      const team = this.figures[t];
      return [
        ...team,
        ...fielders.slice(from, from + Math.max(0, 3 - team.length)),
      ];
    };
    return [file(own, 0), file(own ? 0 : 1, 2), men.every(Boolean)];
  }
  /** The same light for everybody; "as outside" at night has the lamps on. */
  protected override lamps() {
    // While the game for one is being built, this one has no fields yet.
    const light = LIGHTS[chosenOf(this.ctx as SharedContext, 'light')];
    this.chosen = {
      ...this.chosen,
      light: light ?? (isNight() ? 'lit' : undefined),
    };
    super.lamps();
  }
  override get glides() {
    return true;
  }
  /** No questions: the seed has tossed, and the first ball is in the constructor. */
  protected override begin() {}

  /** Everybody for himself, and also during the match. */
  private ownVoices() {
    const { choice } = this.room;
    if (!choice) return;
    const voice = chosenOf(this.room, 'voice'),
      style = chosenOf(this.room, 'style');
    const want = `${voice}/${style}`;
    if (want === this.spoken) return;
    this.spoken = want;
    this.speak(voice, style);
  }
  protected override get teams() {
    const names = this.room.teamNames;
    if (!names) return undefined;
    const own = this.ownTeam();
    return { you: names[own], them: names[own ? 0 : 1] };
  }
  protected override opening() {
    const { teams } = this;
    if (!teams) return super.opening();
    const team = teams[now(this.match!).side];
    return this.at
      ? { word: `${team} bat now`, sub: this.need() }
      : { word: `${team} bat first`, sub: 'They won the toss' };
  }
  private need() {
    return situation(this.match!);
  }

  private rolesAt(log: string) {
    return rolesOf(this.room.match, log, this.rules);
  }
  private ends(log: string) {
    return isOver(log, this.rules);
  }
  private ownTeam(): 0 | 1 {
    const { teams } = this.room.match;
    return teams[1].some((m) => this.isYou(m)) ? 1 : 0;
  }
  // The commentators know no friends by name.
  override get named() {
    return false;
  }
  override get weBat() {
    return this.roles.side === this.ownTeam();
  }
  /** What to bowl at him is for the bowler to find out. */
  protected override get tip() {
    return undefined;
  }

  // ----------------------------------------------------------------- friends

  private friends = () =>
    this.room.match.teams.flatMap((t) =>
      t.flatMap((m) => ('id' in m ? m.id : [])),
    );
  private there(id: string) {
    const { you, present } = this.room;
    return (
      id === you ||
      (present().has(id) && this.time - (this.heard.get(id) ?? 0) < SILENT)
    );
  }
  /** The first who is there: the host, or whoever comes after him. */
  private chief(but?: string): string {
    const { match, you } = this.room;
    if (match.host !== but && this.there(match.host)) return match.host;
    for (const team of match.teams)
      for (const m of team)
        if ('id' in m && m.id !== but && this.there(m.id)) return m.id;
    return you;
  }
  private get isChief() {
    return this.chief() === this.room.you;
  }
  private isYou(m: Member) {
    return 'id' in m && m.id === this.room.you;
  }
  private plays(m: Member) {
    return 'id' in m && this.there(m.id);
  }
  /** You bowl this ball with your own hands. */
  private get youBowl() {
    const { bowler, helped } = this.roles;
    return this.isYou(bowler) && !helped;
  }
  /** This computer decides what the batter does. */
  private get decides() {
    if (this.log.length !== this.at) return false;
    const { batter } = this.roles;
    return (
      this.taken === this.at ||
      (this.plays(batter) ? this.isYou(batter) : this.isChief)
    );
  }
  protected override get yours() {
    return this.isYou(this.roles.batter);
  }
  protected override get robotBats() {
    return this.decides && !this.yours;
  }

  private send(event: CricketEvent) {
    this.room.send(event);
  }

  private listen(id: string, raw: unknown) {
    const parsed = cricketEvent.safeParse(raw);
    if (!parsed.success || !this.friends().includes(id)) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    const { you } = this.room;
    const chief = this.chief();
    // After a pause the chief himself has to hear what happened without him.
    const trusted = id === chief || (chief === you && id === this.chief(you));
    if (e.k === 'stand') {
      this.stands.set(id, e.at);
      this.moves(id, e.at);
      return;
    }
    if (e.k === 'field') {
      const man = this.manOf(id);
      if (man === undefined || !this.decides || e.b !== this.at) return;
      this.play.field(this.play.t, man, e.said);
      return;
    }
    // Everybody decides the ball after the last one that is known.
    const next = this.log.length;
    const roles = this.ends(this.log) ? undefined : this.rolesAt(this.log);
    const his = (m: Member | undefined) => m && 'id' in m && m.id === id;
    if (e.k === 'ask') {
      if (roles && e.b === next && (his(roles.batter) || his(roles.bowler)))
        this.reviews.set(e.b, e.yes);
      return;
    }
    if (e.k === 'here') {
      if (trusted)
        this.log =
          id === chief
            ? merge(this.log, e.log, this.rules)
            : merge(e.log, this.log, this.rules);
      // One ball more from its own batter: his word was lost on the way.
      else if (
        his(roles?.batter) &&
        e.log.length > next &&
        e.log.startsWith(this.log)
      )
        this.log += e.log[next]!;
      return;
    }
    if (!roles || e.b !== next) return;
    const bowls = e.k === 'up' || e.k === 'run' || e.k === 'bowl';
    if (!trusted && !his(bowls ? roles.bowler : roles.batter)) return;
    switch (e.k) {
      case 'set':
        this.set = e.b;
        break;
      case 'up':
        this.up = e.b;
        if (this.at === e.b) this.since = this.time;
        break;
      case 'run':
        if (e.on) this.runs.set(e.b, e.field);
        else this.runs.delete(e.b);
        break;
      case 'bowl': {
        const { x, z, kind, time, swing, turn, noball } = e;
        const { field, hits, own, slip } = e;
        if (this.deliveries.has(e.b) || x < release(this.ground)[0] + 1) return;
        this.deliveries.set(e.b, {
          delivery: { kind, x, z, time, swing, turn, noball },
          field,
          hits,
          own,
          slip,
        });
        break;
      }
      case 'bat': {
        const told = this.toldOf(e.b);
        told.t = Math.max(told.t, e.t);
        told.heard = this.time;
        if (told.list.length < INPUTS) told.list.push(...e.list);
        break;
      }
      case 'ball':
        this.log += e.code;
    }
  }
  private toldOf(b: number): Told {
    let told = this.words.get(b);
    if (!told) {
      told = { t: 0, heard: this.time, list: [], used: 0 };
      this.words.set(b, told);
    }
    return told;
  }

  // ------------------------------------------------------------------- balls

  /** The first ball that is not decided comes up on this screen. */
  protected override nextBall() {
    const { room, log } = this;
    if (this.ends(log)) {
      this.at = log.length - 1;
      this.counted = log;
      this.match = scoreAfter(log, this.sides);
      return super.onwards();
    }
    this.at = log.length;
    for (const m of [this.runs, this.deliveries, this.words, this.reviews])
      for (const b of m.keys()) if (b < this.at) m.delete(b);
    this.match = scoreBefore(log, this.sides);
    this.asking.close();
    if (this.editor.open) this.editor.leave();
    this.edits = 0;
    if (now(this.match).marks.length === 0) {
      this.past = [];
      this.hits = [];
      this.asking.innings(this.match.rules.overs);
    }
    this.roles = this.rolesAt(log);
    this.batting = !this.youBowl;
    this.field = this.batting
      ? chooseField(this.state)
      : (this.mine ??= loadOwn(this.ground) ? 'own' : 'normal');
    this.given = undefined;
    this.moved = [];
    this.own = undefined;
    this.balls += 1;
    this.live.begin();
    this.announcer.before(this.match);
    this.counted = this.saw = undefined;
    this.since = this.came = this.time;
    this.mark.x = this.markX(0);
    this.mark.z = -0.15;
    this.next = this.myBall();
    const { batter, bowler, helped } = this.roles;
    const who = (m: Member) => (this.isYou(m) ? 'you' : room.nameOf(m));
    this.bowlerNow = {
      ...BOWLERS[0]!,
      name: helped ? 'The computer' : room.nameOf(bowler),
      note: `to ${who(batter)}`,
    };
    this.prepare();
    if (helped) this.word = 'Two extras: the computer bowls this ball';
    else if (this.batting)
      this.word = this.isYou(batter)
        ? `${who(bowler)} bowls to you`
        : `${who(bowler)} bowls to ${who(batter)}`;
  }

  /** The same for everybody: only what came over the line may differ. */
  protected override setup(): Setup {
    return {
      ground: this.ground,
      delivery: this.next!,
      field: this.stood(
        placeField(
          this.ground,
          moveField(this.given ?? spotsOf(this.field, this.ground), this.moved),
        ),
      ),
      legs: [FRIEND.legs, FRIEND.legs],
      // A friend plays by the rules of the player in the game for one.
      ...('id' in this.roles.batter
        ? {
            power: 1,
            aid: {
              window: LEVELS[this.level].window,
              luck: rng(this.room.match.seed * 31 + this.at)(),
            },
          }
        : { power: FRIEND.power }),
      skill: FIELDING[this.level],
    };
  }
  protected override team() {
    return TEAM;
  }
  protected override seat() {
    const { side, bat } = this.roles;
    const team = this.figures[side];
    this.bodies.pair = [
      team[bat]!,
      team.length > 1 ? team[(bat + 1) % team.length]! : this.spare,
    ];
  }
  /** The friends in the field stand where they have gone to. */
  private stood(field: readonly (readonly [number, number])[]) {
    const own = this.own ?? this.standing();
    const { bowl } = this.roles;
    const men = own.filter((_, i) => i !== bowl);
    return field.map((f, k) => {
      const at = men[k];
      return at ? this.fit(at) : f;
    });
  }
  private get fielding(): 0 | 1 {
    return this.roles.side === 0 ? 1 : 0;
  }
  private standing(): (Spot | null)[] {
    return this.room.match.teams[this.fielding].map(
      (m) => ('id' in m && this.stands.get(m.id)) || null,
    );
  }
  /** Inside the ground, and not in the way of those on the pitch. */
  private fit([x, z]: Spot): Spot {
    const { ground } = this;
    const dx = ground.crease - x,
      dz = -z;
    const angle = Math.atan2(dz, dx);
    const d = clamp(Math.hypot(dx, dz), 9, reachOf(ground, angle) - 1.5);
    const to: Spot = [
      ground.crease - Math.cos(angle) * d,
      -Math.sin(angle) * d,
    ];
    if (Math.abs(to[0]) < ground.half + 2 && Math.abs(to[1]) < 5)
      to[1] = to[1] < 0 ? -5 : 5;
    return to;
  }
  /** Number of your own man in the field, if your team fields. */
  private get myMan(): number | undefined {
    return this.manOf(this.room.you);
  }
  /** Number of a friend among the men in the field, if his team fields. */
  private manOf(id: string): number | undefined {
    const { bowl } = this.roles;
    const i = this.room.match.teams[this.fielding].findIndex(
      (m) => 'id' in m && m.id === id,
    );
    if (i < 0) return undefined;
    return i === bowl ? this.play.bowler : i < bowl ? i : i - 1;
  }
  /** He has gone to another place, and is seen walking there. */
  private moves(id: string, at: Spot) {
    const k = this.manOf(id);
    if (k === undefined || k === this.play.bowler || this.own) return;
    if (this.phase === 'ready') this.play.stand(k, ...this.fit(at));
  }
  /** Before the ball you walk to where you want to stand. */
  private walk(dt: number) {
    const k = this.myMan;
    if (k === undefined || k === this.play.bowler) return;
    const { forward, right } = this.ctx.input.axes();
    const man = this.play.men[k]!;
    if (forward || right) {
      // Seen from behind the bat: forward is towards the bowler.
      const to = this.fit([
        man.x - forward * WALK * dt,
        man.z - right * WALK * dt,
      ]);
      this.play.stand(k, ...to);
      this.stands.set(this.room.you, to);
      this.walked = true;
    }
    if (!this.walked || this.time < this.nextStand) return;
    this.walked = false;
    this.nextStand = this.time + 0.1;
    this.send({ k: 'stand', at: this.stands.get(this.room.you)! });
  }
  /** Your man runs for the ball: a click in time makes his hands sure and quick. */
  private help() {
    const k = this.myMan;
    const { play, at } = this;
    if (k === undefined || play.phase !== 'live') return;
    if (k !== play.chaser && k !== play.holder) return;
    if (this.clicked === at) return;
    this.clicked = at;
    if (this.decides) play.field(play.t, k, play.t);
    else this.send({ k: 'field', b: at, said: play.t });
  }

  /** The friends of the bowler field first, then the others. */
  protected override crew() {
    const { side, bowl } = this.roles;
    const team = this.figures[side === 0 ? 1 : 0];
    return [
      ...team.filter((_, i) => i !== bowl),
      ...this.bodies.fielders.slice(team.length - 1),
      this.bodies.keeper,
      team[bowl]!,
    ];
  }
  /** Only the side that bats wears pads (see `update`). */
  protected override dress() {
    for (const who of this.figures[this.roles.side])
      for (const o of this.bodies.kit.get(who)!) o.visible = true;
  }

  // -------------------------------------------------------------- the bowler

  /** Before the run-up: the bowler sets his mark, or somebody bowls for him. */
  protected override ready() {
    if (this.taking && this.takesField()) return;
    const { at, roles, time } = this;
    const { batter, bowler } = roles;
    if (this.yours && this.wait < 0 && this.set !== at) {
      this.set = at;
      this.send({ k: 'set', b: at });
    }
    if (
      this.set !== at &&
      this.plays(batter) &&
      !this.yours &&
      time - this.came < (at ? READY : WALKING)
    ) {
      this.since = time;
      this.wait = Math.max(this.wait, 0.05);
    }
    const mine = this.youBowl && !this.deliveries.has(at);
    if (mine) {
      if (this.since < time && this.up !== at) {
        this.up = at;
        this.send({ k: 'up', b: at });
      }
      super.ready();
      if (this.isReady) {
        if (time - this.since > AIMING) this.robotBowls();
      } else if (this.isRunning) this.tellRun(true);
      return;
    }
    this.ctx.input.consume('primary');
    if (this.deliveries.has(at) || this.runs.has(at)) {
      if (this.wait >= 0) return;
      const b = this.deliveries.get(at);
      this.given = b?.field ?? this.runs.get(at)!;
      this.moved = b?.hits ?? [];
      this.own = b?.own;
      // His men take their places while he runs in: the batter looks for gaps.
      this.play = this.newPlay();
      this.phase = 'runup';
      this.clock = -RUNUP - (this.decides ? BUFFER : BUFFER + BEHIND);
    } else if (
      this.isChief &&
      time - this.since >
        (this.plays(bowler) && !roles.helped
          ? AIMING + GRACE + (this.up === at ? 0 : WATCHING)
          : COMPUTER_THINKS)
    )
      this.robotBowls();
  }
  /** Asked after calls that may change the phase. */
  private get isReady() {
    return this.phase === 'ready';
  }
  private get isRunning() {
    return this.phase === 'runup';
  }
  private tellRun(on: boolean) {
    this.mine = this.field;
    this.send({ k: 'run', b: this.at, on, field: this.spots() });
  }
  private spots(): Field {
    return spotsOf(this.field, this.ground).map(([deg, m]) => [deg, m]);
  }
  /** The bowler draws his field: the others wait for him, but not for ever. */
  private draws(dt: number) {
    const { editor, time, at } = this;
    if (!editor.open) return;
    this.since = time;
    this.edits += dt;
    if (this.edits > EDITING) editor.leave();
    if (time < this.nextUp) return;
    this.nextUp = time + 3;
    this.send({ k: 'up', b: at });
  }

  private robotBowls() {
    const { ground, state, past, roles } = this;
    const over = Math.floor(now(this.match!).balls / 6);
    this.field = chooseField(state);
    this.putBowl({
      delivery: roles.helped
        ? delivery(ground, 'fast', this.markX(0), -0.15)
        : chooseBall(
            ground,
            bowlerOf(over, BOWLERS),
            this.level,
            state,
            past,
            this.ctx.random,
          ),
      field: this.spots(),
      hits: this.hits.slice(-2),
      own: this.standing(),
      slip: 0,
    });
  }
  private putBowl(b: Bowl) {
    this.deliveries.set(this.at, b);
    const { kind, x, z, time, swing, turn, noball } = b.delivery;
    this.send({
      k: 'bowl',
      b: this.at,
      field: b.field,
      kind,
      x,
      z,
      time,
      swing,
      turn,
      noball,
      hits: b.hits,
      own: b.own,
      slip: clamp(b.slip, -0.6, 0.5),
    });
  }

  protected override runup() {
    if (this.youBowl && !this.deliveries.has(this.at)) {
      super.runup();
      if (this.isReady) this.tellRun(false);
      return;
    }
    for (const a of ['primary', 'secondary', 'jump'] as const)
      this.ctx.input.consume(a);
    const b = this.deliveries.get(this.at);
    if (!b) {
      const late = this.clock > NO_BALL;
      if (late) this.runs.delete(this.at);
      if (this.runs.has(this.at)) return;
      // He has stopped.
      this.phase = 'ready';
      this.wait = 0.25;
      this.clock = -RUNUP;
      this.place(true);
      return;
    }
    if (this.clock < b.slip) return;
    // However long the word took: the ball begins now.
    this.clock = this.clock - b.slip > 0.1 ? 0 : this.clock - b.slip;
    this.next = b.delivery;
    this.given = b.field;
    this.moved = b.hits;
    this.own = b.own;
    this.slip = b.slip;
    this.play = this.newPlay();
    this.answer();
    this.leaves();
    this.go(this.clock);
  }

  protected override answer() {
    if (this.robotBats) super.answer();
  }

  /** The ball leaves the hand, on every screen. */
  protected override leaves() {
    if (!this.deliveries.has(this.at))
      this.putBowl({
        delivery: this.next!,
        field: this.spots(),
        hits: [],
        own: this.standing(),
        slip: this.slip,
      });
    this.sent = this.before = 0;
    this.sentAt = -1;
    this.leftAt = this.time;
    super.leaves();
  }

  // -------------------------------------------------------------- the batter

  protected override hands() {
    if (this.decides && this.yours) return super.hands();
    if (this.ctx.input.consume('primary')) this.help();
    for (const a of [
      'primary',
      'secondary',
      'jump',
      'moveForward',
      'moveBack',
    ] as const)
      this.ctx.input.consume(a);
  }

  /** Tells the others how far the ball is and what was done until then. */
  private tellBat(always = false) {
    const { play } = this;
    if (
      !always &&
      play.inputs.length === this.sent &&
      this.time - this.sentAt < TELL
    )
      return;
    const fresh = play.inputs.slice(this.sent);
    this.sent = play.inputs.length;
    this.sentAt = this.time;
    this.send({
      k: 'bat',
      b: this.at,
      t: play.t,
      // A call counts from the step in which it was heard here.
      list: fresh.map((i) =>
        i.do === 'swing' ? i : { ...i, at: Math.max(i.at, this.before) },
      ),
    });
  }

  /** Behind the batter: puts in his clicks, and never plays further than he. */
  private follow(dt: number) {
    const { play, at } = this;
    const told = this.toldOf(at);
    while (told.used < told.list.length) {
      const i = told.list[told.used++]!;
      if (i.do === 'swing') play.swing(i.at, i.aim, i.how, i);
      else if (i.do === 'field') play.field(i.at, i.man, i.said);
      else play.call(i.at, i.do);
    }
    this.sent = play.inputs.length;
    if (this.log.length > at) return; // decided: nothing more can come
    const quiet = this.time - Math.max(told.heard, this.leftAt);
    if (quiet > STALL && this.isChief) {
      this.taken = at;
      return;
    }
    // Until the ball is at the bat no click changes its way.
    const { bat } = play.plan;
    const most = Math.max(told.t, bat - 2 * STEP);
    const rate = told.t
      ? clamp(
          1 +
            (told.t + this.time - told.heard - this.clock - BEHIND) *
              (this.clock < bat ? 1 : 2),
          0.6,
          1.5,
        )
      : this.batting
        ? 1
        : 0.75;
    const step = clamp(most - this.clock, 0, dt * rate);
    // The game itself adds a whole frame.
    this.clock += step - dt;
  }

  // --------------------------------------------------------------- the result

  protected override over(play: Play) {
    if (this.decides) this.tellBat(true);
    // The umpire's eye is the same on every screen.
    this.dice = rng(this.room.match.seed * 131 + this.at * 7 + 1);
    super.over(play);
  }
  override chance() {
    return this.dice();
  }
  /** Whoever lost the decision may ask: the batter, or the bowler. */
  override asker(_side: Side, out: boolean) {
    const { batter, bowler, helped } = this.roles;
    const m = out ? batter : bowler;
    if (!out && helped) return 'nobody';
    if (this.isYou(m)) return 'you';
    if ('bot' in m) return 'computer';
    return this.there(m.id) ? 'friend' : 'nobody';
  }
  override askerName(out: boolean) {
    const { batter, bowler } = this.roles;
    return `${this.room.nameOf(out ? batter : bowler)} asks`;
  }
  override says(yes: boolean) {
    this.send({ k: 'ask', b: this.at, yes });
  }
  override asked() {
    return this.reviews.get(this.at);
  }
  override settle(play: Play, decision?: Decision) {
    if (decision) play.done = settled(play.done!, decision);
    const seen = (this.saw = codeOf(play.done!));
    if (this.decides) {
      this.log += seen;
      this.send({ k: 'ball', b: this.at, code: seen });
    }
    // The word of the batter counts, whatever this computer has seen.
    const code = this.log[this.at] ?? seen;
    if (code !== seen) {
      const r = resultOf(code);
      play.done = { ...r, word: wordOf(r) };
    }
    this.counted = this.log.slice(0, this.at) + code;
    super.settle(play, code === seen ? decision : undefined);
    face(this.match!, this.sides, this.at + 1);
  }
  /** His word came after the ball was over here, and it is another one. */
  private correct() {
    const { counted, log, at } = this;
    if (counted === undefined || log.length <= at || log.startsWith(counted))
      return;
    this.counted = log.slice(0, at + 1);
    if (this.phase === 'break' || this.phase === 'end') return this.nextBall();
    this.match = scoreAfter(this.counted, this.sides);
    this.told = { word: wordOf(resultOf(log[at]!)), sub: '', tone: 'plain' };
  }

  protected override onwards() {
    if (this.log.length <= this.at) {
      this.word = 'One moment…';
      // The batter has gone silent after his last word.
      if (this.isChief && this.counted !== undefined) {
        const code = this.counted[this.at]!;
        this.log += code;
        this.send({ k: 'ball', b: this.at, code });
      }
      return;
    }
    this.correct();
    if (this.ends(this.log)) this.send({ k: 'here', log: this.log });
    super.onwards();
  }
  /** A captain has put somebody in for this very ball: it begins again. */
  private heed() {
    const { picks } = this.room.match;
    if (picks === this.picks || !this.match) return;
    this.picks = picks;
    if (this.log.length !== this.at || this.ends(this.log)) return;
    const { bat, bowl } = this.rolesAt(this.log);
    if (bat === this.roles.bat && bowl === this.roles.bowl) return;
    this.runs.delete(this.at);
    this.deliveries.delete(this.at);
    this.words.delete(this.at);
    this.set = this.up = -1;
    this.nextBall();
  }
  /** Not after the last ball: all see the end together. */
  override skips() {
    return super.skips() && !this.ends(this.log);
  }

  // ------------------------------------------------------------------- frame

  override update(dt: number) {
    if (this.result()) return;
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + HERE;
      this.send({ k: 'here', log: this.log });
    }
    this.ownVoices();
    this.draws(dt);
    this.correct();
    this.heed();
    // The others are a whole ball further, or it was over before it came here.
    const waits =
      this.phase === 'ready' || this.phase === 'runup' || !this.match;
    if (
      this.phase !== 'end' &&
      (this.log.length > this.at + 1 ||
        this.log.length < this.at ||
        (waits && this.log.length > this.at))
    )
      this.nextBall();
    if (this.phase === 'play' && !this.decides) this.follow(dt);
    else if (this.phase === 'play') this.before = this.play.t;
    if (this.phase === 'ready' && !this.runs.has(this.at)) this.walk(dt);
    super.update(dt);
    this.label();
    if (!this.match) return;
    if (this.phase === 'play' && this.decides) this.tellBat();
    for (const who of this.figures[this.roles.side === 0 ? 1 : 0])
      for (const o of this.bodies.kit.get(who)!) o.visible = false;
  }

  /** Names over the friends, and a ring round your own feet. */
  private label() {
    const { teams } = this.room.match;
    for (const t of [0, 1] as const)
      teams[t].forEach((m, i) => {
        const man = this.figures[t][i];
        if (!man) return;
        this.labels.put(man.root, 'id' in m ? this.room.nameOf(m) : 'Computer');
        if (!this.isYou(m)) return;
        this.ringOfYou.visible = man.root.visible;
        this.ringOfYou.position.set(
          man.at.x,
          this.stage.court.y + 0.015,
          man.at.z,
        );
      });
    this.labels.update(this.ctx.camera);
  }

  // --------------------------------------------------------------------- hud

  override hud(): MiniGameHud {
    const { roles, room, phase } = this;
    const base = super.hud();
    if (!this.match) return base;
    const who = (m: Member, does: string) =>
      this.isYou(m) ? `you ${does}` : `${room.nameOf(m)} ${does}s`;
    const waits = phase === 'ready' && this.youBowl && this.set === this.at;
    const left = Math.ceil(Math.max(0, AIMING - this.time + this.since));
    return {
      ...base,
      status: [
        `Over ${overs(now(this.match!).balls)} of ${this.rules.overs}`,
        `${who(roles.batter, 'bat')}, ${roles.helped ? 'the computer bowls' : who(roles.bowler, 'bowl')}`,
        waits
          ? `your ball: ${left} s`
          : this.phase === 'play' &&
              this.play.phase === 'live' &&
              this.play.chaser === this.myMan
            ? this.clicked === this.at
              ? 'your ball: you are ready for it'
              : 'YOUR BALL! Click now for sure hands and a quick throw'
            : situation(this.match!),
      ].join(' · '),
      help:
        this.yours || !this.batting
          ? base.help?.replace('Esc: pause', 'Esc: leave')
          : this.myMan === undefined
            ? 'Your team bats: watch your friends · Esc exit'
            : 'You field. W A S D before the ball: walk to your place. When your man runs for the ball, click: sure hands and a quick throw · Esc exit',
    };
  }
  protected override keys(): Keys {
    const { phase } = this;
    if (phase === 'play' && this.batting && !this.yours)
      return this.play.chaser === this.myMan ? CATCHES : [];
    if ((phase === 'ready' || phase === 'runup') && !this.taking) {
      if (this.yours) return super.keys();
      if (this.batting) return this.myMan === undefined ? [] : WALKS;
    }
    return super.keys().map((k) => (k[0] === 'Esc' ? LEAVES : k));
  }
  /** All the others play on: no pause. Only the plan of the field closes. */
  override escape() {
    return this.editor.open && super.escape();
  }

  /** Who bats and bowls now, and what changes with the next ball. */
  turnSign(): TurnSign | undefined {
    const { log, at, room } = this;
    if (this.ends(log)) return undefined;
    // After a ball the sign is already about the next one.
    const r = this.rolesAt(log);
    let later = log,
      then: Roles | undefined,
      balls = 0;
    // The first ball at which somebody else plays, if no more wickets fall.
    do {
      later += '0';
      balls += 1;
      then = this.ends(later) ? undefined : this.rolesAt(later);
    } while (
      then?.side === r.side &&
      then.bat === r.bat &&
      then.bowl === r.bowl
    );
    const name = (m: Member) => room.nameOf(m);
    const change = !then
      ? 'the match ends'
      : then.side !== r.side
        ? 'the teams change sides'
        : [
            then.bat !== r.bat && does(name(then.batter), 'bat'),
            then.bowl !== r.bowl && does(name(then.bowler), 'bowl'),
          ]
            .filter(Boolean)
            .join(', ');
    const own = room.match.teams.findIndex((t) => t.some((m) => this.isYou(m)));
    const bats = own === r.side;
    const size = room.match.teams[own === 1 ? 1 : 0].length;
    const m = scoreBefore(log, this.sides);
    const undecided = log.length === at;
    return {
      now: `${does(name(r.batter), 'bat')}, ${r.helped ? 'the computer bowls' : does(name(r.bowler), 'bowl')}`,
      next: `${change} ${balls > 1 ? `in ${balls} balls` : 'after this ball'}`,
      you:
        this.isYou(r.batter) || this.isYou(r.bowler)
          ? 'now'
          : then && (this.isYou(then.batter) || this.isYou(then.bowler))
            ? 'next'
            : undefined,
      pick: {
        does: bats ? 'bats' : 'bowls',
        who: bats ? r.bat : r.bowl,
        size,
        open:
          !undecided ||
          (this.phase === 'ready' &&
            !this.runs.has(at) &&
            !this.deliveries.has(at)),
        order: {
          team: own === 1 ? 1 : 0,
          role: bats ? 'bat' : 'bowl',
          from: log.length,
          n: turn(size, now(m).balls, this.rules),
        },
      },
    };
  }

  override dispose() {
    this.hidden.forEach((id) => hiddenFriends.delete(id));
    this.labels.dispose();
    super.dispose();
  }
}

export const startCricket = (ctx: SharedContext): Session =>
  new SharedCricket(ctx);
