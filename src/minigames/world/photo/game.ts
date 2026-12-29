import type { PerspectiveCamera } from 'three';
import { playSound } from '../../../systems/audio-events';
import { WEATHERS } from '../../../systems/weather';
import { loadedCampus } from '../../../world/campus';
import type { MiniGameContext, MiniGameHud } from '../../types';
import { bestOf, noteBest, stars, bestLine } from '../best';
import { WorldGame } from '../flow';
import {
  chooseSpots,
  FOR_ALL,
  closeness,
  HINT_COST,
  LENS,
  newRound,
  next,
  photoOfFriend,
  photoScore,
  PICTURES,
  screenLens,
  shoot,
  starsOf,
  totalOf,
  TRIES,
  turnBetween,
  warmth,
  ZOOM,
} from './rules';
import type { Match } from './rules';
import { photoHunt, pictureOf, spotsOf } from './spots';
import type { Spot } from './spots';

export const start = (ctx: MiniGameContext) => new PhotoHunt(ctx);

const KEY = 'photohunt';
/** Closer than this, direction and zoom begin to count (m). */
const HERE = 9;
const STEPS = ['choice1', 'choice2', 'choice3'] as const;

class PhotoHunt extends WorldGame {
  private readonly spots: Spot[];
  private readonly round = newRound();
  private readonly lens: PerspectiveCamera;
  private zoom = 1;
  private shots = 0;
  private match: Match = { distance: 99, turn: 3, zoom: 1 };
  /** After the last photograph the result waits a moment. */
  private leaving = 0;
  /** The pictures as all friends have them, and your good photographs for the others. */
  private readonly album: readonly Spot[];
  private readonly facts: number[] = [];
  private readonly kept = bestLine(KEY, (v) => `${v} points`);

  constructor(ctx: MiniGameContext) {
    const best = bestOf(KEY);
    super(ctx, {
      goal: `Take the same photo. ${PICTURES} pictures to find.`,
      steps: [
        'The photo is top right. Walk to where it was taken.',
        'Cold, warm, hot: the card at the left says how near.',
        `Frame it the same and click. ${TRIES} tries, the best counts.`,
      ],
      keys: [
        ['W A S D', 'walk (Shift: run)'],
        ['Mouse', 'aim the camera'],
        ['Click', 'take the photo'],
        ['Wheel', 'zoom (or 1 2 3)'],
        ['E', `show the way (−${HINT_COST})`],
        ['Right click', 'skip this picture'],
      ],
      ...(best ? { best: `Your best: ${best} of 500` } : {}),
    });
    this.view('first');
    this.lens = ctx.camera as PerspectiveCamera;
    this.undo.push(() => this.setLens(LENS));
    // The pictures were taken on a fine morning.
    this.pretend({
      minutes: photoHunt.minutes,
      weather: WEATHERS.fair,
      hold: true,
    });
    this.spots = chooseSpots(
      spotsOf(loadedCampus.campus),
      ctx.from ?? ctx.player.feet(),
      ctx.random,
    );
    this.album = [...this.spots];
    // Friends share one album: everybody begins with another picture.
    const { count, index } = ctx.friends ?? { count: 1, index: 0 };
    const first = Math.floor((index * this.spots.length) / count);
    this.spots.push(...this.spots.splice(0, first));
    ctx.listen(window, 'wheel', (e) => {
      if (this.phase !== 'play') return;
      this.zoom = Math.max(
        ZOOM.least,
        Math.min(ZOOM.most, this.zoom * Math.exp(-e.deltaY * 0.0012)),
      );
    });
  }
  private get spot(): Spot | undefined {
    return this.spots[this.round.scores.length];
  }
  private setLens(fov: number) {
    if (Math.abs(this.lens.fov - fov) < 0.01) return;
    this.lens.fov = fov;
    this.lens.updateProjectionMatrix();
  }

  protected play(dt: number) {
    if (this.leaving > 0) {
      this.leaving -= dt;
      if (this.leaving <= 0) this.end();
      return;
    }
    const { input, player } = this.ctx;
    STEPS.forEach((c, i) => {
      if (input.consume(c)) this.zoom = i + 1;
    });
    this.setLens(screenLens(this.zoom));
    const spot = this.spot!;
    this.match = {
      distance: this.away(spot.at),
      turn: turnBetween(player.yaw(), player.pitch(), spot.yaw, spot.pitch),
      zoom: this.zoom / spot.zoom,
    };
    if (input.consume('interact') && !this.round.hint) {
      this.round.hint = true;
      playSound('ui-toggle');
      this.say('The arrow shows the way', 'plain');
    }
    if (input.consume('secondary')) {
      next(this.round);
      playSound('ui-back');
      this.after(`That was: ${spot.title}`);
      return;
    }
    if (!input.consume('primary')) return;
    this.shots += 1;
    playSound('shutter');
    const score = photoScore(this.match);
    const on = shoot(this.round, score);
    const words =
      score >= 90
        ? 'Perfect!'
        : score >= 70
          ? 'Very close!'
          : score >= 40
            ? 'Nearly there'
            : 'Not this place yet';
    // The name comes with the last try: before that it would give the place away.
    this.say(
      on ? `${spot.title}: ${score}. ${words}` : `${words} ${score}`,
      score >= 70 ? 'good' : 'plain',
      2.4,
    );
    if (score >= 70) playSound('checkpoint', { delay: 0.2 });
    if (!on) return;
    const got = this.round.scores.at(-1)!;
    if (got >= FOR_ALL) this.facts.push(this.album.indexOf(spot) * 1000 + got);
    this.after();
  }
  private after(text?: string) {
    this.zoom = 1;
    if (text) this.say(text);
    if (!this.spot) this.leaving = 1.4;
  }

  forFriends() {
    return this.facts;
  }
  fromFriend(fact: number, name: string) {
    if (this.phase === 'brief') return false;
    const spot = this.album[Math.floor(fact / 1000)];
    if (!spot || !this.spot) return true;
    const score = fact % 1000;
    const now = photoOfFriend(
      this.round,
      this.spots,
      this.spots.indexOf(spot),
      score,
    );
    if (now) this.zoom = 1;
    this.say(`${name} took ${spot.title}: ${score} for all`, 'good', 2.4);
    if (!this.spot) this.leaving = 1.4;
    return true;
  }

  private end() {
    const total = totalOf(this.round),
      n = starsOf(total);
    const best = noteBest(KEY, total);
    playSound(n > 1 ? 'well-done' : 'checkpoint');
    this.finish({
      summary: `${stars(n)} ${total} of ${PICTURES * 100} points`,
      score: { total, stars: n, photos: this.shots },
      details: [
        this.spots
          .map((s, i) => `${s.title} ${this.round.scores[i] ?? 0}`)
          .join(' · '),
        best ? 'Your best so far!' : `Your best: ${bestOf(KEY)}`,
      ],
    });
  }

  protected score() {
    return `${totalOf(this.round)} points`;
  }
  protected status() {
    return `Picture ${Math.min(PICTURES, this.round.scores.length + 1)} of ${PICTURES} · try ${this.round.tries + 1} of ${TRIES}`;
  }
  protected help() {
    return `Click: photo · Wheel or 1 2 3: zoom · E: show the way (−${HINT_COST}) · Right click: skip · Esc: leave`;
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), keys: this.keys() };
  }
  /** Far away one walks; close by one aims, zooms and takes the photo. */
  private keys(): NonNullable<MiniGameHud['keys']> {
    if (!this.spot) return [];
    const { round, match } = this,
      left = TRIES - round.tries;
    const tries = `photo (${left} ${left === 1 ? 'try' : 'tries'} left)`;
    const way = round.hint
      ? []
      : ([['E', `show the way (−${HINT_COST})`]] as const);
    const skip = ['Right click', 'skip this picture'] as const;
    if (match.distance >= HERE)
      return [
        ['W A S D', round.hint ? 'follow the arrow' : 'walk to the place'],
        ['Shift', 'run'],
        ['Click', tries],
        ...way,
        skip,
      ];
    return [
      ['W A S D', 'small steps'],
      ['Mouse', 'aim like the picture'],
      ['Wheel', 'zoom (or 1 2 3)'],
      ['Click', photoScore(match) >= 90 ? 'now: take it!' : tries],
      ...way,
      skip,
    ];
  }
  protected extra() {
    const { spot, match, round } = this;
    const near = warmth(match.distance),
      c = closeness(match);
    const tone = (v: number) =>
      v > 0.85
        ? ('good' as const)
        : v > 0.4
          ? ('warn' as const)
          : ('bad' as const);
    // Direction and zoom would only confuse somebody at the wrong end of the campus.
    const here = match.distance < HERE;
    return {
      ...this.kept,
      // The last try for this picture.
      ...(round.tries === TRIES - 1 ? { urgent: 'status' as const } : {}),
      ...(spot
        ? {
            photo: {
              src: pictureOf(spot),
              title: 'Where is this?',
              frame: this.phase === 'play',
              zoom: `${this.zoom.toFixed(1)}×`,
              shutter: this.shots,
            },
          }
        : {}),
      meters: [
        { label: 'Place', value: near.value, tone: near.tone, note: near.text },
        {
          label: 'Direction',
          value: here ? c.direction : 0,
          tone: here ? tone(c.direction) : ('plain' as const),
          note: !here
            ? '—'
            : c.direction > 0.85
              ? 'Good'
              : `${Math.round((match.turn * 180) / Math.PI)}° off`,
        },
        {
          label: 'Zoom',
          value: here ? c.zoom : 0,
          tone: here ? tone(c.zoom) : ('plain' as const),
          note: !here
            ? '—'
            : c.zoom > 0.85
              ? 'Good'
              : match.zoom > 1
                ? 'Too near'
                : 'Too far',
        },
      ],
      marks: this.spots.map((_, i) => ({
        label: String(round.scores[i] ?? i + 1),
        state:
          i < round.scores.length
            ? ('on' as const)
            : i === round.scores.length
              ? ('now' as const)
              : ('next' as const),
      })),
      ...(round.hint && spot && match.distance > 1.2
        ? {
            arrow: {
              angle: this.toward(spot.at),
              text: `${Math.round(match.distance)} m`,
            },
          }
        : {}),
      state: `${this.phase} spot ${spot?.id ?? '-'} away ${match.distance.toFixed(1)} score ${photoScore(match)} total ${totalOf(round)}`,
    };
  }
}
