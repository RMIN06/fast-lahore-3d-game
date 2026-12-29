import { Vector3 } from 'three';
import type { Athlete } from '../sports/athlete';
import { clamp } from '../sports/stage';
import { DEG } from './batting';
import { runLeft } from './bodies';
import { RUNUP } from './bowling';
import { reachOf } from './fields';
import type { Stroke } from './batting';
import type { Cricket } from './game';

// Where the picture is taken from.

/** Seconds in which the field is taken before the first ball. */
export const TAKE = 3.4;

const at = new Vector3(),
  look = new Vector3(),
  ball = new Vector3();

/** From this height only somebody near hides a catch at the rope (m). */
const OVER = 4.6;
/** Below the leaves behind the wicket (m). */
const UNDER = 2.3;
/** Steps to the side the camera may take for it (m). */
const ASIDE = [0, 1.4, -1.4, 2.8, -2.8, 4.2, -4.2] as const;

/** The camera of the broadcast: behind the bowler's stumps, above the ground (m). */
const TV = { back: 15, high: 6.4, fov: 26, frame: 8.5 };

export class Lens {
  /** Seconds since the game was started: the camera flies in. */
  flown = 0;
  cutIn = Infinity;
  /** The field is being taken: another place for the camera. */
  took = false;
  /** Where it looks from the man it goes with, along and across the pitch. */
  private a = 0;
  private b = 0;
  private with: Athlete | undefined;
  /** Who the camera looks at after a boundary or a wicket. */
  starred: Athlete | undefined;

  /** How hard the last blow still shakes the picture, 0..1. */
  private blow = 0;
  private shakes = 0;
  /** The camera at the rope that waits for a sure four or six. */
  private rope = 0;

  constructor(private readonly g: Cricket) {}

  /** Bat, stumps: the picture jumps a little and is still again at once. */
  jolt(strength: number) {
    this.blow = Math.max(this.blow, strength);
  }
  private shaken(dt: number, fov: number) {
    const { blow } = this;
    if (blow < 0.02) return fov;
    this.shakes += dt;
    this.blow = blow * Math.exp(-9 * dt);
    at.y += 0.035 * blow * Math.sin(this.shakes * 71);
    look.y += 0.05 * blow * Math.sin(this.shakes * 83);
    return fov - 3.5 * blow;
  }
  /** Low at the rope, a few steps beside the place where the ball goes over it. */
  private atRope(s: Stroke) {
    const { stage, ground, play, shown } = this.g;
    if (!s.sure || play.phase === 'flight') return false;
    const reach = reachOf(ground, s.angle);
    if (reach < 27) return false;
    const c = Math.cos(s.angle),
      n = Math.sin(s.angle);
    const gone = Math.hypot(play.ball.x - ground.crease, play.ball.z);
    if (this.rope !== this.g.balls && gone < reach - 15) return false;
    // To the side that is nearer the middle of the ground.
    const side = n > 0 ? 1 : -1;
    const d = reach - 3.2;
    stage.p(
      ground.crease - c * d + n * side * 5.5,
      -n * d - c * side * 5.5,
      1.15,
      at,
    );
    look.copy(shown.position);
    look.y = Math.max(look.y, stage.court.y + 0.5);
    if (this.rope !== this.g.balls) {
      this.rope = this.g.balls;
      stage.cutTo(at, look);
    }
    return true;
  }

  /** Your player beside the menu, which has the left of the picture. */
  portrait(from: Vector3, to: Vector3) {
    const { stage, ground, batting } = this.g;
    const t = Math.min(1, this.flown / 9);
    const drift = 0.4 * (1 - (1 - t) ** 2);
    const [a, b] = batting
      ? [ground.crease - 0.02, 0.36]
      : [-ground.crease - runLeft(RUNUP), -0.75];
    if (batting) {
      stage.p(a - 3.6 + drift, b + 2.3 - drift, 1.05, from);
      stage.p(a + 0.35, b - 1.1, 1.12, to);
    } else {
      stage.p(a + 3.6 - drift, b - 2.1 + drift, 1.2, from);
      stage.p(a - 0.4, b + 1.1, 1.2, to);
    }
  }

  /** The place the ball is played from: behind the striker or the bowler. */
  view(from: Vector3, to: Vector3) {
    const { stage, ground } = this.g;
    const { half } = ground;
    if (this.g.taking && this.g.phase === 'ready') {
      // Over the stumps: the batters come towards us, the others run out.
      const k = clamp((this.g.wait - this.g.pauseBefore) / TAKE, 0, 1);
      stage.p(half + 3.6, 2.9 - 1.2 * k, 1.35 + 0.5 * k, from);
      stage.p(half - 7, 0.7, 1.3, to);
    } else if (this.g.phase === 'menu') this.portrait(from, to);
    else if (this.g.intro) this.g.entrance.view(from, to);
    else if (this.g.phase === 'replay') {
      const out = this.g.play.done?.out ?? this.g.last?.word;
      if (out === 'BOWLED!' || out === 'bowled') {
        stage.p(half + 2.2, 1.5, 1, from);
        stage.p(half - 3, 0, 0.7, to);
      } else if (out === 'runout' || out === 'RUN OUT!')
        this.byTheLine(from, to);
      else if (
        (out === 'caught' || out === 'CAUGHT!') &&
        !(this.g.play.done?.by ?? this.g.last?.by)
      ) {
        // From the middle of the ground, low, with him in the whole picture.
        const { x, z } = this.g.scene;
        const l = Math.max(1, Math.hypot(x, z));
        stage.p(
          x - (x / l) * 5.4 + (z / l) * 1.6,
          z - (z / l) * 5.4 - (x / l) * 1.6,
          1.15,
          from,
        );
        stage.p(x, z, 0.9, to);
      } else {
        stage.p(half - 6.5, 4.6, 1.5, from);
        // The gloves are further back than the bat.
        const behind = this.g.play.done?.by ?? this.g.last?.by;
        stage.p(half + (behind ? 1.5 : -1), 0, 1, to);
      }
    } else if (this.g.tv) {
      // High behind the bowler: both wickets are in the picture.
      stage.p(-half - TV.back, -1.6, TV.high, from);
      stage.p(half - 6, -0.1, 0.9, to);
    } else if (this.g.batting) {
      // Over the keeper's head at a spinner, before him at a quick one.
      // Before the leaves that hang down behind him.
      stage.p(half + 4, 0.92, 2.75, from);
      stage.p(half - 9.5, -0.1, 0.35, to);
    } else {
      stage.p(-half - 6.4, -1.5, 3.7, from);
      stage.p(half - 5.5, -0.1, 0.4, to);
    }
  }

  /** Low beside the line where the wicket falls: bat, line and stumps in one picture. */
  private byTheLine(from: Vector3, to: Vector3) {
    const { stage, ground, scene } = this.g;
    const end = Math.sign(scene.x) || 1;
    stage.p(end * (ground.crease + 0.5), -5.2, 0.8, from);
    stage.p(end * (ground.crease - 0.2), 0.5, 0.62, to);
  }
  /** How far to the side the camera went for this catch (m). */
  private aside: number | undefined;
  /** The smallest step to the side from which nobody stands before the catcher. */
  private freeSight(from: Vector3, to: Vector3, high: number): number {
    const { stage, play } = this.g;
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const catcher = this.g.bodies.men[play.chaser];
    let best = 0,
      least = Infinity;
    for (const step of ASIDE) {
      const x = from.x + ((to.z - from.z) / far) * step,
        z = from.z - ((to.x - from.x) / far) * step;
      const dx = to.x - x,
        dz = to.z - z,
        l = Math.hypot(dx, dz);
      let hides = 0;
      for (const who of stage.athletes) {
        if (who === catcher || !who.root.visible) continue;
        const k = ((who.at.x - x) * dx + (who.at.z - z) * dz) / (l * l);
        if (k < 0.02 || k > 0.96) continue;
        const beside = Math.abs((who.at.x - x) * dz - (who.at.z - z) * dx) / l;
        if (beside < 0.9 && high * (1 - k) + 0.3 * k < 2) hides += 1;
      }
      const cost = hides * 10 + Math.abs(step);
      if (cost < least) {
        least = cost;
        best = step;
      }
    }
    return best;
  }
  /** The place of a run-out that is just coming. */
  private atLine = false;

  /** Behind your own man, with the ball before him. */
  private goesWith(dt: number, who: Athlete) {
    const { stage, play, ground, shown, phase } = this.g;
    const x = stage.a(who.at.x, who.at.z),
      z = stage.b(who.at.x, who.at.z);
    // Until it is hit he looks at the bat; with the ball in his hand at the pitch.
    const has = this.g.bodies.men[play.holder] === who;
    const live = phase !== 'runup' && play.phase !== 'flight' && !has;
    const tx = live
      ? stage.a(shown.position.x, shown.position.z)
      : has
        ? 0
        : ground.crease;
    const tz = live ? stage.b(shown.position.x, shown.position.z) : 0;
    // Never nothing: the ball can lie exactly at his feet.
    const far = Math.max(0.01, Math.hypot(tx - x, tz - z));
    const cuts = this.with !== who;
    this.with = who;
    // Under a ball at his feet the picture does not spin.
    if (far > 2.5 || cuts) {
      const k = cuts ? 1 : 1 - Math.exp(-5 * dt);
      this.a += ((tx - x) / far - this.a) * k;
      this.b += ((tz - z) / far - this.b) * k;
      const l = Math.hypot(this.a, this.b);
      if (l < 0.1) {
        this.a = 1;
        this.b = 0;
      } else {
        this.a /= l;
        this.b /= l;
      }
    }
    const { a, b } = this;
    stage.p(x - a * 5.2 - b * 0.9, z - b * 5.2 + a * 0.9, 2.7, at);
    stage.p(x + a * 9, z + b * 9, 0.9, look);
    if (live) {
      // A high ball stays in the picture, and so does the ground.
      const up = (shown.position.y - at.y) * (14 / Math.max(14, far + 5));
      look.y = clamp(at.y + up, look.y, at.y + 5.5);
    }
    if (cuts) stage.cutTo(at, look);
    stage.film(dt, at, look, 52, 8, 8);
  }

  film(dt: number) {
    const { stage, play, ground, shown } = this.g;
    const own = this.g.followed;
    if (own) return this.goesWith(dt, own);
    const leaves = this.with !== undefined;
    this.with = undefined;
    this.view(at, look);
    if (leaves) stage.cutTo(at, look);
    let fov =
        this.g.phase === 'menu'
          ? 40
          : this.g.intro
            ? 44
            : this.g.tv
              ? TV.fov
              : this.g.batting
                ? 45
                : 28,
      gaze = 3;
    if (this.g.intro) return stage.film(dt, at, look, fov, 5, 5);
    if (this.g.taking !== this.took) {
      this.took = this.g.taking;
      stage.cutTo(at, look);
    }
    if (this.g.taking) return stage.film(dt, at, look, 46, 4, 4);
    const s = play.stroke;
    const moment = this.g.moments.now;
    if (moment !== 'catch') this.aside = undefined;
    if (moment !== 'runout' && this.atLine) {
      this.atLine = false;
      this.cutIn = 0.001;
    }
    const after =
      (this.g.phase === 'play' ||
        this.g.phase === 'result' ||
        this.g.phase === 'appeal' ||
        this.g.phase === 'end' ||
        this.g.phase === 'break') &&
      play.phase !== 'flight' &&
      s &&
      s.grade !== 'miss' &&
      s.shot !== 'block';
    if (this.g.tv && this.g.phase !== 'replay') {
      if (after) {
        // It turns with the ball and brings it nearer.
        look.copy(shown.position);
        look.y = Math.max(look.y, stage.court.y + 0.4);
        const far = at.distanceTo(look);
        fov = clamp((2 * Math.atan(TV.frame / far)) / DEG, 17, 46);
        gaze = 5;
      }
    } else if (this.g.phase === 'runup' && !this.g.batting) {
      // Along with the bowler, a little.
      const run = runLeft(RUNUP) - runLeft(Math.max(0, -this.g.clock));
      stage.p(-ground.half - 6.4 + run * 0.2, -1.5, 3.7, at);
    } else if (this.g.phase === 'play' && !this.g.batting && !after) {
      stage.p(-ground.half - 4.2, -1.5, 3.7, at);
    } else if (this.g.phase === 'replay') {
      const what = play.done?.out ?? this.g.last?.word;
      const here = what === 'runout' || what === 'RUN OUT!';
      const caught =
        (what === 'caught' || what === 'CAUGHT!') &&
        !(play.done?.by ?? this.g.last?.by);
      if (caught) {
        // The ball comes down into the picture; he never leaves it.
        ball.copy(shown.position).sub(look).clampLength(0, 1.5);
        look.addScaledVector(ball, 0.6);
        gaze = 9;
      } else if (play.phase !== 'flight' && !here) {
        look.copy(shown.position);
        gaze = 7;
      }
      fov = here ? 34 : caught ? 42 : 38;
    } else if (moment === 'runout') {
      this.g.scene.x =
        (play.flying || Math.sign(this.g.scene.x)) * ground.crease;
      this.byTheLine(at, look);
      if (!this.atLine) stage.cutTo(at, look);
      this.atLine = true;
      fov = 34;
      gaze = 9;
    } else if (moment === 'six') {
      // The whole swing first, a little nearer; then the ball.
      fov = 40;
      this.cutIn = play.t;
    } else if (after && this.g.phase !== 'end' && this.atRope(s)) {
      fov = 48;
      gaze = 9;
    } else if (after) {
      // From the other side of the bat, so the ball runs away into the picture.
      const back = s.angle + Math.PI;
      const room = Math.min(7.5, reachOf(ground, back) - 1.2);
      if (
        Math.abs(s.angle) > 75 * DEG &&
        play.t < this.cutIn &&
        this.cutIn < 99
      )
        this.view(at, look);
      else {
        // The trees behind the wicket hang low: from there no higher than the
        // place you bat from.
        const under = Math.cos(s.angle) > 0;
        const d = clamp(room, 2.6, under ? 4 : 7.5);
        stage.p(
          ground.crease - Math.cos(back) * d,
          -Math.sin(back) * d,
          under ? UNDER : 3.5,
          at,
        );
        look.copy(shown.position);
        look.y = Math.max(look.y, stage.court.y + 0.4);
        const far = Math.hypot(look.x - at.x, look.z - at.z);
        const high = s.up > 0.3;
        fov = clamp(54 - far * 0.65, high ? 38 : 26, 50);
        // A high ball stays in the upper half: the ground is never lost, not
        // even behind the strip with the score.
        look.y = Math.min(
          look.y,
          at.y + far * Math.tan(((fov / 2 - 9) * Math.PI) / 180),
        );
        gaze = 6;
        if (moment === 'catch') {
          // Quickly nearer, without a cut: him, the ball and the ground under it.
          fov = clamp((2 * Math.atan(2.4 / far)) / DEG, 9, 30);
          gaze = 12;
          this.aside ??= this.freeSight(at, look, under ? UNDER : OVER);
          at.y = stage.court.y + (under ? UNDER : OVER);
          at.x += ((look.z - at.z) / far) * this.aside;
          at.z -= ((look.x - at.x) / far) * this.aside;
        }
        if (this.cutIn < 99 && this.cutIn > 0) {
          this.cutIn = -1;
          stage.cutTo(at, look);
        }
      }
    } else if (this.g.phase === 'result' && play.done?.out === 'bowled') {
      stage.p(ground.half + 0.4, 0, 0.45, look);
      fov = 30;
    }
    // The last look belongs to the one who did it: the face, not the back.
    const star =
      this.g.phase === 'result' &&
      this.g.wait < (this.g.bodies.hero ? 2.3 : 1.9)
        ? (this.g.bodies.hero ??
          (play.done?.boundary ? this.g.bodies.pair[0] : undefined))
        : undefined;
    if (star) {
      const a = stage.a(star.at.x, star.at.z),
        b = stage.b(star.at.x, star.at.z);
      // From the middle of the ground, where nothing stands in the way.
      const side = a > -8 ? -1 : 1;
      const d = this.g.bodies.hero ? 5.2 : 3.6;
      stage.p(a + side * d, b - 1.2 * Math.sign(b || 1), 1.75, at);
      stage.p(a, b, 1.3, look);
      if (this.starred !== star) stage.cutTo(at, look);
      fov = 40;
      gaze = 6;
    }
    this.starred = star;
    fov = this.shaken(dt, fov);
    stage.film(dt, at, look, fov, 3, gaze);
  }
}
