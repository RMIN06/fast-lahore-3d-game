import { z } from 'zod';
import type { PersonId } from '../../../realism/people';
import { playSound } from '../../../systems/audio-events';
import { pointInPolygon } from '../../../systems/campus-geometry';
import { readKept, writeKept } from '../../../systems/keep';
import { skyAt } from '../../../systems/sky';
import { WEATHERS } from '../../../systems/weather';
import { walkMap } from '../../../state/npc-store';
import { pretend, skyMinutes } from '../../../state/pretend';
import { loadedCampus } from '../../../world/campus';
import { outdoorBaseAt } from '../../../world/interiors';
import type { MiniGameContext, MiniGameHud, Vec3, WorldHud } from '../../types';
import { bestOf, clockText, noteBest, stars } from '../best';
import { placeAt, worldGames } from '../data';
import { WorldGame } from '../flow';
import { Somebody } from '../people';
import { ground, walk, wayLength } from '../routes';
import { fogKeys } from './keys';
import {
  ANSWER_S,
  castOf,
  FRIEND,
  pauseOf,
  placeAll,
  roundPoints,
  ROUNDS,
  SHOUT_EVERY_S,
  starsOf,
  NEAR,
  WRONG_S,
} from './rules';
import type { Voice } from './rules';

export const start = (ctx: MiniGameContext) => new FogFriend(ctx);

const KEY = 'fogfriend';
const MORNING = 8 * 60 + 20;
const captionsKept = z.boolean();
/** Everybody wears a winter colour: nobody can be told by it from afar. */
const CAST: readonly (readonly [PersonId, string])[] = [
  ['student_m2', '#4a4f57'],
  ['cafe', '#6d5c46'],
  ['student_m3', '#3d4a5a'],
  ['student_f2', '#5a4650'],
  ['student_m4', '#46505c'],
];

/** Places where people may stand: a net of points on the paths, no place of prayer. */
export function fogSpots(from: Vec3): Vec3[] {
  const { campus } = loadedCampus;
  const query = walkMap.query!;
  const closed = campus.areas.filter(
    (a) => a.polygon && /masjid|prayer|water/.test(a.kind),
  );
  const boundary = campus.boundary.polygon ?? [];
  const out: Vec3[] = [];
  for (const ref of worldGames.fog.around) {
    const middle = placeAt(campus, ref);
    for (let x = -24; x <= 24; x += 8)
      for (let dz = -24; dz <= 24; dz += 8) {
        const at = ground(query, [middle[0] + x, 0, middle[2] + dz], 2);
        if (!at) continue;
        const high = at[1] - outdoorBaseAt(at[0], at[2]);
        if (high > 0.6 || high < -0.3) continue;
        const p: [number, number] = [at[0], at[2]];
        if (!pointInPolygon(p, boundary)) continue;
        if (closed.some((a) => pointInPolygon(p, a.polygon!))) continue;
        if (out.some((o) => Math.hypot(o[0] - at[0], o[2] - at[2]) < 5))
          continue;
        const way = walk(query, from, at);
        // Not behind a wall with the way round being endless.
        if (!way || wayLength(way) > 220) continue;
        out.push(at);
      }
  }
  return out;
}

interface Caller {
  who: Somebody;
  voice: Voice;
  next: number;
  /** Asked already: keeps quiet. */
  known: boolean;
  /** The next sign is a clap, not a call. */
  clap: boolean;
}

class FogFriend extends WorldGame {
  private readonly from: Vec3;
  private readonly spots: Vec3[];
  private callers: Caller[] = [];
  private round = -1;
  private used = 0;
  private found = 0;
  private total = 0;
  private shout = 0;
  private strolled = false;
  private pause = 0;
  private lesson = 0;
  private captions = readKept('fog-captions', captionsKept, false);
  private lines: NonNullable<WorldHud['captions']> = [];
  private lineKey = 0;
  private lineEnds: number[] = [];
  private wrong = 0;

  constructor(ctx: MiniGameContext) {
    const best = bestOf(KEY);
    super(ctx, {
      goal: 'The fog hides your friend Zain. You cannot see him, but you can hear him: walk to his voice.',
      steps: [
        'Listen, this is Zain: he calls "Oye! Idhar!" or claps once, then twice quickly.',
        'Louder in the left ear: he is on your left. Louder in the right ear: on your right. Dull: behind you.',
        'Turn until both ears hear him the same. Now he is in front of you: walk there and ask him.',
        'Others call too. Ask the wrong person and you lose 10 seconds. Find Zain three times.',
      ],
      keys: [
        ['Mouse', 'turn to his voice'],
        ['W A S D', 'walk, Shift: run'],
        ['Click', 'shout: he answers'],
        ['E', 'stand close and ask: Zain?'],
        ['1', 'no sound? The calls as words with an arrow'],
      ],
      best: `Headphones help. ${best ? `Your best: ${best} points` : 'No sound? Switch on the captions (1).'}`,
    });
    this.pretend({
      weather: { ...WEATHERS.fog, sight: ROUNDS[0]!.sight },
      // At night one would see nothing at all: then it is a foggy morning.
      minutes: skyAt(skyMinutes()).day > 0.5 ? skyMinutes() : MORNING,
      hold: true,
      empty: true,
    });
    const query = walkMap.query!;
    this.from = ground(
      query,
      placeAt(loadedCampus.campus, worldGames.fog.start),
    )!;
    this.spots = fogSpots(this.from);
    this.place(this.from, this.spots[0] ?? [0, 0, 0]);
    this.undo.push(() => this.clear());
  }

  private clear() {
    for (const c of this.callers) c.who.dispose();
    this.callers = [];
  }

  /** While reading: the friend's call now and then, so that one knows it. */
  protected override wait(dt: number) {
    this.toggle();
    this.lesson -= dt;
    if (this.lesson > 0) return;
    this.lesson = 5.5;
    playSound('call-friend', { strength: 0.75 });
    playSound('clap-friend', { strength: 0.75, delay: 2.2 });
  }
  protected override begin() {
    this.newRound();
  }
  private toggle() {
    if (!this.ctx.input.consume('choice1')) return;
    this.captions = !this.captions;
    writeKept('fog-captions', this.captions);
    playSound('ui-toggle');
    this.say(this.captions ? 'Captions on' : 'Captions off');
  }

  private newRound() {
    this.clear();
    this.round += 1;
    this.used = 0;
    this.strolled = false;
    const plan = ROUNDS[this.round]!;
    const { random, player } = this.ctx;
    const feet = player.feet();
    let places: Vec3[] | undefined;
    for (let i = 0; i < 12 && !places; i += 1)
      places = placeAll(plan, feet, this.spots, random);
    // Somebody may have run to the far end of the campus: then from the start again.
    places ??= placeAll(plan, this.from, this.spots, random) ?? [this.from];
    // Thicker from round to round; the weather goes there by itself.
    pretend.weather = { ...WEATHERS.fog, sight: plan.sight };
    const cast = [FRIEND, ...castOf(plan)];
    this.callers = places.map((at, i) => {
      const [person, color] = CAST[i]!;
      return {
        who: new Somebody(this.root, person, color, at, random() * 6.28),
        voice: cast[i]!,
        next: i === 0 ? 1.5 : 3 + 3 * i * random() + i,
        known: false,
        clap: false,
      };
    });
    this.say(
      `Round ${this.round + 1} of ${ROUNDS.length}: where is Zain?`,
      'plain',
      2.4,
    );
  }

  private speak(c: Caller, why: 'time' | 'answer') {
    const { voice } = c;
    const clap = Boolean(voice.clap) && (why === 'time' ? c.clap : false);
    c.clap = !c.clap;
    const [x, y, z] = c.who.at;
    playSound(clap ? voice.clap! : voice.call, {
      at: [x, y + 1.6, z],
      strength: why === 'answer' ? 1 : 0.85,
    });
    c.next = pauseOf(voice === FRIEND, this.ctx.random);
    if (this.captions)
      this.caption(
        clap ? voice.clapWords! : voice.words,
        this.toward(c.who.at),
        voice === FRIEND && why === 'answer' ? 'Zain' : undefined,
      );
  }
  private caption(text: string, angle?: number, who?: string) {
    this.lines = [
      ...this.lines,
      {
        key: (this.lineKey += 1),
        text,
        ...(angle === undefined ? {} : { angle }),
        ...(who ? { who } : {}),
      },
    ].slice(-3);
    this.lineEnds = [...this.lineEnds, this.t + 4].slice(-3);
  }

  protected play(dt: number) {
    this.toggle();
    while (this.lineEnds.length && this.lineEnds[0]! < this.t) {
      this.lineEnds.shift();
      this.lines = this.lines.slice(1);
    }
    for (const c of this.callers) c.who.update(dt);
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause > 0) return;
      if (this.round + 1 >= ROUNDS.length) this.end();
      else this.newRound();
      return;
    }
    const plan = ROUNDS[this.round]!;
    this.used += dt;
    this.shout -= dt;
    const friend = this.callers[0]!;
    for (const c of this.callers) {
      if (c.known) continue;
      c.next -= dt;
      if (c.next <= 0) this.speak(c, 'time');
    }
    if (plan.strolls && !this.strolled && this.used > plan.strolls) {
      this.strolled = true;
      this.stroll(friend);
    }
    const { input } = this.ctx;
    if (input.consume('primary') && this.shout <= 0) {
      this.shout = SHOUT_EVERY_S;
      playSound('call-you', { strength: 0.7 });
      this.say('Zaaain!', 'plain', 0.9);
      friend.next = Math.min(friend.next, ANSWER_S);
      friend.clap = false;
      // The others think they are meant, a little later.
      for (const c of this.callers.slice(1))
        if (!c.known && this.ctx.random() < 0.45)
          c.next = Math.min(c.next, ANSWER_S + 1.6 + this.ctx.random() * 1.5);
    }
    if (input.consume('interact')) this.ask();
    if (this.used >= plan.limit) {
      this.say('Zain gave up and went for chai. Next round!', 'bad', 2.6);
      playSound('too-bad');
      this.pause = 2.8;
    }
  }
  /** The friend walks to a place nearby. */
  private stroll(friend: Caller) {
    const { at } = friend.who;
    const near = this.spots.filter((s) => {
      const d = Math.hypot(s[0] - at[0], s[2] - at[2]);
      return d > 9 && d < 26;
    });
    const to = near[Math.floor(this.ctx.random() * near.length)];
    const way = to && walk(walkMap.query!, at, to);
    if (way && wayLength(way) < 45) friend.who.goto(way, 1.35);
  }

  private nearest(): Caller | undefined {
    let best: Caller | undefined,
      least = NEAR;
    for (const c of this.callers) {
      const d = this.away(c.who.at);
      if (d < least && !c.known) {
        least = d;
        best = c;
      }
    }
    return best;
  }
  /** Close by, the player says the name; nobody is touched. */
  private ask() {
    const c = this.nearest();
    if (!c) return;
    c.who.goto(undefined);
    c.who.face(this.ctx.player.feet());
    c.known = true;
    if (c.voice === FRIEND) {
      const p = roundPoints(this.used, ROUNDS[this.round]!.limit);
      this.total += p;
      this.found += 1;
      playSound('well-done');
      this.say(`Zain: "Finally! I called ten times, yaar!" +${p}`, 'good', 2.8);
      this.pause = 3;
      return;
    }
    this.wrong += 1;
    this.used += WRONG_S;
    playSound('ui-error');
    this.say(`"${c.voice.oops}" +${WRONG_S} s`, 'bad', 3);
  }

  private end() {
    const n = starsOf(this.total, this.found);
    const best = noteBest(KEY, this.total);
    this.finish({
      summary: `${stars(n)} Found Zain ${this.found} of ${ROUNDS.length} times`,
      score: { points: this.total, found: this.found, stars: n },
      details: [
        `${this.total} of 300 points${best && this.total ? ' · your best so far' : ''}`,
        `${this.wrong} wrong ${this.wrong === 1 ? 'person' : 'people'} asked in ${clockText(this.t, false)}`,
      ],
    });
  }

  protected score() {
    return `${this.total} points`;
  }
  protected status() {
    const plan = ROUNDS[Math.max(0, this.round)]!;
    return `Round ${Math.max(1, this.round + 1)} of ${ROUNDS.length} · ${clockText(Math.max(0, plan.limit - this.used), false)} left`;
  }
  protected help() {
    return this.phase === 'play' && this.nearest()
      ? 'E: ask "Zain?"'
      : `Click: shout for Zain · E: ask somebody near you · 1: captions ${this.captions ? 'off' : 'on'} · Esc: leave`;
  }
  override hud(): MiniGameHud {
    return {
      ...super.hud(),
      keys: fogKeys({
        near: Boolean(this.nearest()),
        ready: this.shout <= 0,
        pause: this.pause > 0,
        captions: this.captions,
      }),
    };
  }
  protected extra() {
    const friend = this.callers[0];
    return {
      captions: this.lines,
      marks: ROUNDS.map((_, i) => ({
        label: `Round ${i + 1}`,
        state:
          i < this.round
            ? ('on' as const)
            : i === this.round
              ? ('now' as const)
              : ('next' as const),
      })),
      meters: [
        {
          label: 'Shout',
          value: 1 - Math.max(0, this.shout) / SHOUT_EVERY_S,
          tone: this.shout > 0 ? ('plain' as const) : ('good' as const),
          note: this.shout > 0 ? 'breathe' : 'ready',
        },
      ],
      state: `${this.phase} round ${this.round + 1} found ${this.found} friend ${friend ? friend.who.at.map((v) => v.toFixed(2)).join(',') : '-'} others ${this.callers.length - 1}`,
    };
  }
}
