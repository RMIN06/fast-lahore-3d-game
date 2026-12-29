import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { MeshStandardMaterial } from 'three';
import { audioEngine } from '../../../state/audio-store';
import { walkMap } from '../../../state/npc-store';
import { playSound } from '../../../systems/audio-events';
import { sunTimes } from '../../../systems/time';
import { WEATHERS } from '../../../systems/weather';
import { loadedCampus } from '../../../world/campus';
import type { MiniGameContext, MiniGameHud, WorldHud } from '../../types';
import { bestOf, noteBest, stars, bestLine } from '../best';
import { placeAt, worldGames } from '../data';
import { WorldGame } from '../flow';
import { Somebody } from '../people';
import { ground } from '../routes';
import { DESIGN_NAMES, kiteShape, paper } from './paper';
import {
  crossing,
  cutPoints,
  decide,
  fly,
  handsNow,
  heightOf,
  KITES,
  LINE,
  newKite,
  newMind,
  REST,
  RIVALS,
  saw,
  starsOf,
  windAt,
} from './rules';
import type { Kite, Mind } from './rules';
import { FarKites, kiteAt, PaperKite } from './sky';
import type { Wind } from './sky';

export const start = (ctx: MiniGameContext, mode: string) =>
  new KiteDuel(ctx, mode === 'dusk' ? 'dusk' : 'day');

/** The rival stands this far to the side (m). */
export const APART = 15;
const EYES = 1.75,
  LENS = 60;
const v = new Vector3(),
  look = new Vector3(),
  meetA = new Vector3(),
  meetB = new Vector3();

/** Where the flyers stand on the line across the wind, metres to the right. */
export interface Row {
  you: number;
  rival: number;
  /** The invented rival and the people who watch are there. */
  people: boolean;
}

export class KiteDuel extends WorldGame {
  override readonly freeMovement = false;
  override readonly ownsCamera = true;
  protected readonly wind: Wind;
  protected readonly hand: Vector3;
  private readonly rivalHand: Vector3;
  private readonly lens: PerspectiveCamera;
  protected readonly papers: MeshStandardMaterial[];
  protected readonly mine: PaperKite;
  protected his: PaperKite;
  private readonly far: FarKites;
  private readonly rivalMan?: Somebody;
  protected readonly shape = kiteShape();
  private readonly friends: Somebody[] = [];
  private readonly key: string;
  private readonly flutter = audioEngine.loop('kite-flutter');
  protected me: Kite = newKite(-0.05, 0.7, 40);
  protected he: Kite = newKite(0.2, 0.7, 40);
  private mind: Mind = newMind(RIVALS[0]!);
  private at = 0;
  private lives: number = KITES;
  private points = 0;
  private cuts = 0;
  protected touching = false;
  protected rub = 0;
  protected reel = 0;
  /** A pause after a cut: who comes next. */
  private wait4 = 0;
  private then: 'rival' | 'kite' | 'end' = 'rival';
  private readonly eye = new Vector3();
  private readonly target = new Vector3();
  protected settled = false;
  protected clock = 0;

  constructor(
    ctx: MiniGameContext,
    private readonly mode: 'day' | 'dusk',
    row: Row = { you: 0, rival: APART, people: true },
  ) {
    const best = bestOf(`kites:${mode}`);
    super(ctx, {
      goal: 'Basant: cut the kites of three rivals.',
      steps: [
        'Pull: the kite shoots where its nose points. Give: it turns fast.',
        'Cross his line. Then pull hard or give fast: a still line is cut.',
        'Do not pull too hard in a gust, the line snaps.',
      ],
      keys: [
        ['A D', 'turn the nose'],
        ['W or click', 'pull'],
        ['S or right click', 'give line'],
      ],
      best: `You have ${KITES} kites.${best ? ` Your best: ${best} points.` : ' Cotton line only: glass-coated line is dangerous.'}`,
    });
    this.key = `kites:${mode}`;
    const { campus } = loadedCampus;
    const query = walkMap.query!;
    const plan = worldGames.kites;
    const stand = placeAt(campus, plan.stand),
      toward = placeAt(campus, plan.toward);
    const along = new Vector3(
      toward[0] - stand[0],
      0,
      toward[2] - stand[2],
    ).normalize();
    this.wind = { along, right: new Vector3(-along.z, 0, along.x) };
    const { along: far, right } = this.wind;
    const own = v.set(...stand).addScaledVector(right, row.you);
    const feet = ground(query, [own.x, stand[1], own.z], 6)!;
    this.hand = new Vector3(feet[0], feet[1] + 1.35, feet[2]);
    const side = v.copy(this.hand).addScaledVector(right, row.rival - row.you);
    const spot = ground(query, [side.x, 0, side.z], 6) ?? [side.x, 0, side.z];
    this.rivalHand = new Vector3(spot[0], spot[1] + 1.35, spot[2]);
    this.view('third');
    this.pretend({
      minutes: mode === 'dusk' ? sunTimes().set - 14 : 15 * 60 + 20,
      weather: {
        ...WEATHERS.fair,
        cloud: mode === 'dusk' ? 0.42 : 0.34,
        wind: [along.x * 4.2, along.z * 4.2],
      },
      hold: true,
    });
    this.place(feet, [feet[0] + along.x, 0, feet[2] + along.z]);
    const { shape } = this;
    this.papers = DESIGN_NAMES.map(paper);
    this.undo.push(() => {
      shape.dispose();
      this.papers.forEach((m) => m.dispose());
      this.flutter.free();
    });
    this.mine = new PaperKite(this.root, shape, this.papers[0]!, this.hand, 1);
    this.his = new PaperKite(
      this.root,
      shape,
      this.papers[2]!,
      this.rivalHand,
      2,
    );
    this.far = new FarKites(
      this.root,
      shape,
      this.papers.slice(1),
      this.wind,
      this.hand,
      ctx.random,
      4,
    );
    const f = far;
    if (row.people)
      this.rivalMan = new Somebody(
        this.root,
        'student_m4',
        '#6b4fa0',
        spot,
        Math.atan2(-f.x, -f.z),
      );
    for (const [person, color, a, b] of [
      ['student_f1', '#e0352f', -3.2, -1.5],
      ['student_m1', '#2f7d5b', 5.5, -2.6],
      ['student_f3', '#ffb020', 7.2, -1.9],
    ] as const) {
      if (!row.people) break;
      const p = ground(
        query,
        [
          feet[0] + this.wind.right.x * a + f.x * b,
          0,
          feet[2] + this.wind.right.z * a + f.z * b,
        ],
        3,
      );
      if (p)
        this.friends.push(
          new Somebody(this.root, person, color, p, Math.atan2(-f.x, -f.z)),
        );
    }
    this.undo.push(() => {
      this.rivalMan?.dispose();
      this.friends.forEach((x) => x.dispose());
    });
    this.lens = ctx.camera as PerspectiveCamera;
    const { fov } = this.lens;
    this.undo.push(() => {
      this.lens.fov = fov;
      this.lens.updateProjectionMatrix();
    });
    this.show(0.016);
  }

  private get rival() {
    return RIVALS[Math.min(this.at, RIVALS.length - 1)]!;
  }

  protected override wait(dt: number) {
    // The kites already dance while one reads.
    this.clock += dt;
    const w = windAt(this.clock);
    fly(
      this.me,
      { turn: Math.sin(this.clock * 0.7) * 0.4, pull: false, give: false },
      w,
      dt,
    );
    fly(this.he, REST, w, dt);
    this.show(dt);
  }
  protected override begin() {
    playSound('go-start');
    this.greet();
  }
  private greet() {
    this.say(`${this.rival.name}: “${this.rival.boast}”`, 'plain', 3.2);
  }

  protected play(dt: number) {
    this.clock += dt;
    const wind = windAt(this.clock);
    if (this.wait4 > 0) {
      this.wait4 -= dt;
      if (this.wait4 <= 0) this.goOn();
    }
    if (this.outcomeKnown) return this.show(dt);
    const { input } = this.ctx;
    const axes = input.axes();
    const hands = {
      turn: axes.right,
      pull: axes.forward > 0 || input.isHeld('primary'),
      give: axes.forward < 0 || input.isHeld('secondary'),
    };
    if (!this.mine.loose) {
      const e = fly(this.me, hands, wind, dt);
      this.reel -= dt;
      if (Math.abs(this.me.run) > 2.4 && this.reel <= 0) {
        this.reel = 0.36;
        playSound('reel', { strength: this.me.run > 0 ? 0.6 : 0.4 });
      }
      if (e)
        this.lose(
          e === 'snap'
            ? 'Too much pull: your line snapped!'
            : 'Your kite came down!',
        );
    }
    if (!this.his.loose && !this.mine.loose) this.duel(dt, wind);
    else if (!this.his.loose) fly(this.he, REST, wind, dt);
    this.show(dt);
  }
  private get outcomeKnown() {
    return this.wait4 > 0 && this.then === 'end' && this.lives === 0;
  }

  private duel(dt: number, wind: number) {
    const r = this.rival;
    const sideways = APART;
    const met = crossing(0, this.me, sideways, this.he);
    const h = decide(
      r,
      this.mind,
      this.he,
      sideways,
      this.me,
      0,
      Boolean(met),
      dt,
      this.ctx.random,
    );
    const e = fly(this.he, h, wind, dt, r.turn);
    // A rival who loses the kite alone gets it up again: a duel is won by cutting.
    if (e) this.he = newKite(0.25, 0.6, 40);
    if (met && !this.touching)
      this.say('Lines touch! Pull or give!', 'plain', 1.1);
    this.touching = Boolean(met);
    this.meet = met;
    if (!met) return;
    saw(this.me, this.he, dt, 1, r.edge);
    this.rub -= dt;
    if (this.rub <= 0) {
      this.rub = 0.3;
      playSound('line-rub', {
        strength: 0.35 + 0.5 * Math.min(1, Math.abs(this.me.run) / 7),
      });
    }
    if (this.he.health <= 0) this.win();
    else if (this.me.health <= 0) this.lose(`${r.name} cut your line!`);
  }
  protected meet: { a: number; b: number } | undefined;

  private win() {
    this.cuts += 1;
    const p = cutPoints(this.me.health);
    this.points += p;
    this.his.cut(this.wind);
    this.meet = undefined;
    this.touching = false;
    playSound('line-cut');
    playSound('duff-win', { delay: 0.25 });
    this.say(`Bo kata! +${p}`, 'good', 2.2);
    this.wait4 = 4.6;
    this.then = this.at + 1 < RIVALS.length ? 'rival' : 'end';
    this.spoken = false;
  }
  private spoken = true;
  private lose(why: string) {
    this.lives -= 1;
    this.mine.cut(this.wind);
    this.meet = undefined;
    this.touching = false;
    playSound('line-cut');
    playSound('too-bad', { delay: 0.4 });
    this.say(
      `${why} ${this.lives ? `${this.lives} ${this.lives === 1 ? 'kite' : 'kites'} left` : ''}`,
      'bad',
      2.8,
    );
    // Both lines at once: the rival's end comes first.
    if (this.wait4 > 0 && this.then === 'end' && this.cuts === RIVALS.length)
      return;
    this.wait4 = 3.4;
    this.then = this.lives ? 'kite' : 'end';
  }
  private goOn() {
    if (this.then === 'end') return this.end();
    if (this.mine.loose) {
      this.me = newKite(-0.05, 0.6, 36);
      this.mine.hang(this.papers[(KITES - this.lives) % 2 ? 1 : 3]!);
      this.settled = false;
    }
    if (this.his.loose) {
      this.at += 1;
      this.he = newKite(0.25, 0.6, 40);
      this.mind = newMind(this.rival);
      this.his.hang(this.papers[2 + this.at * 2] ?? this.papers[5]!);
      // A worn line is changed for a fresh one between two duels.
      this.me.health = Math.min(1, this.me.health + 0.5);
    } else this.he.health = Math.min(1, this.he.health + 0.25);
    this.mind.calm = this.rival.calm;
    this.greet();
  }

  /** Kites, lines, people and the camera. */
  protected show(dt: number) {
    const m = this.meet;
    if (m && !this.mine.loose && !this.his.loose) {
      this.mine.point(m.a, meetA);
      this.his.point(m.b, meetB);
      meetA.lerp(meetB, 0.5);
    }
    if (this.mine.loose) this.mine.fall(dt);
    else
      this.mine.update(this.wind, this.me, dt, m && { at: meetA, share: m.a });
    if (this.his.loose) {
      this.his.fall(dt);
      if (!this.spoken && this.wait4 < 2.3) {
        this.spoken = true;
        this.say(`${this.rival.name}: “${this.rival.beaten}”`, 'plain', 2.2);
      }
    } else
      this.his.update(this.wind, this.he, dt, m && { at: meetA, share: m.b });
    this.far.update(dt);
    this.rivalMan?.update(dt);
    for (const f of this.friends) f.update(dt);
    this.flutter.bed(
      0.25 + 0.9 * Math.min(1, this.me.tension),
      2200 + 5000 * this.me.tension,
    );
    this.film(dt);
  }

  private film(dt: number) {
    const { along, right } = this.wind;
    if (this.phase === 'brief') {
      // From behind the flyer, up along the line.
      v.copy(this.hand)
        .addScaledVector(along, -5.2)
        .addScaledVector(right, 1.7 + 0.5 * Math.sin(this.clock * 0.25));
      v.y = this.hand.y + 0.75;
      look.copy(this.hand).lerp(this.mine.at, 0.3);
    } else {
      // Beside the line, some way below the kite; further back when the other one is near.
      kiteAt(this.wind, this.hand, this.me, v);
      if (this.mine.loose) v.copy(this.mine.at);
      look.copy(v);
      const gap = v.distanceTo(this.his.at);
      const both = this.his.loose
        ? 0.25
        : MathUtils.smoothstep(46 - gap, 0, 30);
      look.lerp(this.his.at, 0.42 * both);
      const back = 13 + 9 * both + 0.09 * this.me.line;
      const d = v.distanceTo(this.hand);
      v.lerp(this.hand, Math.min(0.94, back / Math.max(d, 1)));
      v.addScaledVector(right, -2.2);
      // High enough that the campus lies under the sky in the picture.
      v.y = Math.max(this.hand.y + EYES, v.y + 5.6);
      look.y -= back * 0.2;
    }
    if (this.reduced()) dt = Math.max(dt, 0.4);
    const k = this.settled ? 1 - Math.exp(-dt * 2.6) : 1;
    this.eye.lerp(v, k);
    this.target.lerp(look, this.settled ? 1 - Math.exp(-dt * 4.2) : 1);
    this.settled = true;
    // Changing the view sets the lens of the walking camera a moment later.
    if (this.lens.fov !== LENS) {
      this.lens.fov = LENS;
      this.lens.updateProjectionMatrix();
    }
    this.lens.position.copy(this.eye);
    this.lens.up.set(0, 1, 0);
    this.lens.lookAt(this.target);
  }
  private kept?: { best?: string };
  private readonly still =
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
    false;
  /** With less motion the camera follows stiffly instead of swinging. */
  private reduced() {
    return this.still && this.phase !== 'brief';
  }

  private end() {
    const n = starsOf(this.cuts, this.lives);
    const best = this.points > 0 && noteBest(this.key, this.points);
    playSound(n > 1 ? 'well-done' : 'checkpoint');
    this.finish({
      summary:
        this.cuts === RIVALS.length
          ? `${stars(n)} Bo kata! The sky is yours`
          : `${stars(n)} ${this.cuts} of ${RIVALS.length} rivals cut`,
      score: {
        points: this.points,
        cuts: this.cuts,
        kites: this.lives,
        stars: n,
      },
      details: [
        `${this.points} points${best ? ' · your best so far' : ''}`,
        this.lives === KITES
          ? 'You did not lose a single kite.'
          : `${KITES - this.lives} of your ${KITES} kites sailed over the wall.`,
      ],
    });
  }

  protected score() {
    return `${this.points} points`;
  }
  protected status() {
    return this.phase === 'brief'
      ? ''
      : `Against ${this.rival.name} (${this.at + 1} of ${RIVALS.length})`;
  }
  protected help() {
    return 'A D: turn the nose · W or click: pull · S or right click: give line · Esc: leave';
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), keys: this.keys() };
  }
  /** The three keys of a kite, with what they are good for at this moment. */
  private keys(): NonNullable<MiniGameHud['keys']> {
    // The line is cut: nothing to hold until the next kite is up.
    if (this.mine.loose) return [];
    return handsNow(this.me, this.touching);
  }
  protected extra(): Omit<WorldHud, 'brief' | 'flash'> {
    const { me, he } = this;
    const tone = (x: number) => (x > 0.6 ? 'good' : x > 0.3 ? 'warn' : 'bad');
    return {
      low: true,
      ...(this.kept ??= bestLine(this.key, (v) => `${v} points`)),
      // The last kite: the line "Against ..." warns.
      ...(this.lives === 1 && this.phase === 'play'
        ? { urgent: 'status' as const }
        : {}),
      meters: [
        {
          label: 'Pull on the line',
          value: me.tension,
          tone: me.tension > 0.93 ? 'bad' : me.tension > 0.75 ? 'warn' : 'good',
          note:
            me.tension > 0.93
              ? 'Let go!'
              : `${Math.round(heightOf(me))} m high`,
        },
        {
          label: 'Line on the spool',
          value: 1 - (me.line - LINE.least) / (LINE.most - LINE.least),
          tone: me.line > LINE.most - 6 ? 'warn' : 'plain',
          note:
            me.line > LINE.most - 3
              ? 'Empty: pull!'
              : `${Math.round(me.line)} m out`,
        },
        { label: 'Your line', value: me.health, tone: tone(me.health) },
        { label: `${this.rival.name}'s line`, value: he.health, tone: 'plain' },
      ],
      marks: Array.from({ length: KITES }, (_, i) => ({
        label: `Kite ${i + 1}`,
        state: i < this.lives ? 'on' : 'off',
      })),
      state: `${this.phase} ${this.mode} rival ${this.at} cuts ${this.cuts} lives ${this.lives} touch ${this.touching} me ${me.side.toFixed(2)},${me.up.toFixed(2)},${me.nose.toFixed(2)},${me.health.toFixed(2)} he ${he.side.toFixed(2)},${he.up.toFixed(2)},${he.health.toFixed(2)}`,
    };
  }
}
