import { Vector3 } from 'three';
import { air } from '../../../realism/atmosphere';
import { playSound } from '../../../systems/audio-events';
import { WEATHERS } from '../../../systems/weather';
import { walkMap } from '../../../state/npc-store';
import { pretend, showPower } from '../../../state/pretend';
import { loadedCampus } from '../../../world/campus';
import { yawTo } from '../../kit';
import type { MiniGameContext, Vec3, WorldHud } from '../../types';
import { bestOf, clockText, noteBest, stars } from '../best';
import { placeAt, worldGames } from '../data';
import { WorldGame } from '../flow';
import { Beacon } from '../marks';
import { Somebody } from '../people';
import { ground, walk, wayLength } from '../routes';
import { BreakerBox } from './box';
import { newPuzzle, PUZZLES, starsOf } from './puzzles';
import type { Answer, Puzzle } from './puzzles';

export const start = (ctx: MiniGameContext) => new AfterDark(ctx);

const KEY = 'afterdark';
/** Twenty to ten in the evening. */
const LATE = 21 * 60 + 40;
const REACH = 2;
const GUARD = 'Chacha Rafiq';
const CHOICES = [
  'choice1',
  'choice2',
  'choice3',
  'choice4',
  'choice5',
] as const;
/** Brightness of the phone's torch. */
const TORCH = 5.5;
const HUSH = 14;

/** What one hears on the way to a breaker, and what it was. */
const NOISES = [
  undefined,
  {
    share: 0.45,
    sound: 'bin' as const,
    then: 'meow' as const,
    first: 'What was that?!',
    truth: 'Only the campus cat and a bin.',
  },
  {
    share: 0.5,
    sound: 'rattle' as const,
    then: 'rattle' as const,
    first: 'Something rattles over there …',
    truth: 'A loose shutter in the wind.',
  },
  {
    share: 0.4,
    sound: 'owl' as const,
    then: 'owl' as const,
    first: 'Who is calling?',
    truth: 'An owl. It asks the same.',
  },
] as const;

class AfterDark extends WorldGame {
  private readonly boxes: BreakerBox[];
  private readonly beacon: Beacon;
  private readonly from: Vec3;
  private readonly aim = new Vector3(0, 0, -1);
  private readonly look = new Vector3();
  private done = 0;
  private dark = false;
  private torch = true;
  private puzzle: Puzzle | undefined;
  private open = false;
  private mistakes = 0;
  /** Way to the next box when it became the next one (m). */
  private legLength = 1;
  private heard = 0;
  private truthAt = Infinity;
  /** Lights that come back flicker for a moment. */
  private rising: { zone: number; t: number } | undefined;
  private lines: { key: number; who?: string; text: string; until: number }[] =
    [];
  private key = 0;
  // Somebody walks behind the player and stops when the player stops.
  private behind = 0;
  private last: Vec3;
  private stopped = 0;
  private asked = false;
  private guard: Somebody | undefined;
  private goodbye = 0;

  constructor(ctx: MiniGameContext) {
    const best = bestOf(KEY);
    super(ctx, {
      goal: 'The power is gone. Bring the light back to the campus: four breakers.',
      steps: [
        'Your phone is your torch. Follow the arrow from box to box, 1 to 4.',
        'At a box press E and solve a small puzzle with the number keys.',
        'Each breaker brings back the lights of one part of the campus.',
        'You will hear things. Everything has an explanation. Everything.',
      ],
      keys: [
        ['E', 'open a box'],
        ['1 – 5', 'choose'],
        ['Right click', 'torch on or off'],
      ],
      best: `Not a horror game. ${best ? `Your best: ${clockText(best, false)}` : 'Real switches are for electricians only.'}`,
    });
    const { campus } = loadedCampus;
    const query = walkMap.query!;
    this.from = ground(query, placeAt(campus, worldGames.night.start))!;
    this.last = this.from;
    const spots = worldGames.night.breakers.map((b) => ({
      at: ground(query, placeAt(campus, b.at), 5)!,
      toward: placeAt(campus, b.faces),
    }));
    this.pretend({
      minutes: LATE,
      weather: { ...WEATHERS.fair, cloud: 0.2 },
      hold: true,
      empty: true,
      power: spots.map(({ at }) => ({ x: at[0], z: at[2], on: 1 })),
    });
    this.undo.push(() => air.uTorch.value.set(0, -1000, 0, 0));
    this.boxes = spots.map(
      ({ at, toward }, i) =>
        new BreakerBox(ctx, this.root, i + 1, at, yawTo(at, toward)),
    );
    this.undo.push(() => this.boxes.forEach((b) => b.dispose()));
    this.boxes.forEach((b) => b.light(true));
    this.beacon = new Beacon(this.root, 0xffc978, 1.1, 5);
    this.beacon.group.visible = false;
    this.undo.push(() => this.guard?.dispose());
    this.place(this.from, spots[0]!.at);
  }

  protected override begin() {
    this.message(
      'A quiet evening. The last class ended long ago …',
      undefined,
      3,
    );
  }
  private message(text: string, who?: string, seconds = 5.5) {
    this.key += 1;
    this.lines = [
      ...this.lines,
      { key: this.key, text, until: this.t + seconds, ...(who ? { who } : {}) },
    ].slice(-2);
  }

  private blackout() {
    this.dark = true;
    for (const z of pretend.power) z.on = 0;
    showPower();
    this.boxes.forEach((b) => b.light(false));
    playSound('power-down');
    this.say('Light chali gayi!', 'bad', 2.4);
    playSound('phone-message', { delay: 1.9 });
    this.message(
      'Beta, four breakers tripped. Start with box 1, please. I am coming!',
      GUARD,
      8,
    );
    this.nextBox();
  }
  private nextBox() {
    const box = this.boxes[this.done];
    if (!box) return;
    this.beacon.move(box.at);
    this.beacon.group.visible = true;
    const way = walk(walkMap.query!, this.ctx.player.feet(), box.at);
    this.legLength = way ? wayLength(way) : this.away(box.at);
    this.heard = 0;
    this.truthAt = Infinity;
    this.puzzle = undefined;
  }

  protected play(dt: number) {
    this.lines = this.lines.filter((l) => l.until > this.t);
    this.shine(dt);
    this.beacon.update(dt);
    if (!this.dark) {
      if (this.t > 2.6) this.blackout();
      return;
    }
    this.rise(dt);
    if (this.goodbye > 0) return this.farewell(dt);
    this.steps(dt);
    const box = this.boxes[this.done];
    if (box) {
      this.noise(box);
      this.work(box, dt);
    }
  }

  /** The torch follows the eyes, a little late like a hand. */
  private shine(dt: number) {
    if (this.ctx.input.consume('secondary')) {
      this.torch = !this.torch;
      playSound('ui-toggle');
    }
    const { camera, player } = this.ctx;
    camera.getWorldDirection(this.look);
    const f = player.feet(),
      yaw = player.yaw();
    // Somebody comes: the light goes to his chest, not into his eyes.
    if (this.guard) {
      const [x, y, z] = this.guard.at;
      this.look.set(x - f[0], y - f[1] - 0.3, z - f[2]).normalize();
    }
    this.aim
      .lerp(this.look, 1 - Math.exp(-dt * (this.guard ? 4 : 11)))
      .normalize();
    air.uTorch.value.set(
      f[0] + Math.cos(yaw) * 0.22,
      f[1] + 1.38,
      f[2] - Math.sin(yaw) * 0.22,
      this.torch && this.dark ? (this.guard ? TORCH * 0.4 : TORCH) : 0,
    );
    air.uTorchDir.value.set(this.aim.x, this.aim.y, this.aim.z, 0.86);
  }

  private work(box: BreakerBox, dt: number) {
    const { input } = this.ctx;
    const near = this.away(box.at) < REACH;
    if (this.open && !near) {
      this.open = false;
      playSound('ui-back');
    }
    if (near && !this.open) {
      if (input.consume('interact')) {
        this.open = true;
        // A number pressed on the way here is no answer.
        CHOICES.forEach((c) => input.consume(c));
        this.puzzle ??= newPuzzle(
          PUZZLES[this.done]!,
          this.ctx.luck?.(`box ${this.done}`) ?? this.ctx.random,
        );
        playSound('breaker', { strength: 0.5 });
      }
      return;
    }
    if (!this.open || !this.puzzle) return;
    let answer: Answer;
    const { puzzle } = this;
    const go = (seconds: number) => {
      if (puzzle.update(seconds) === 'blink')
        playSound('go-tick', { strength: 0.5 });
    };
    // The needle is judged where it was at the moment of the key.
    const press = input.take('interact');
    const before = press ? Math.max(0, dt - press.ago) : 0;
    if (press) {
      go(before);
      answer = puzzle.press();
    }
    go(dt - before);
    CHOICES.forEach((c, i) => {
      if (input.consume(c)) answer = this.puzzle!.choose(i) ?? answer;
    });
    if (!answer) return;
    if (answer === 'bad') {
      this.mistakes += 1;
      playSound('sparks');
      this.say('Bzzt! Try again', 'bad', 1.2);
    } else if (answer === 'good') playSound('breaker', { strength: 0.7 });
    else this.restore();
  }

  private restore() {
    this.open = false;
    this.puzzle = undefined;
    this.boxes[this.done]!.light(true);
    playSound('breaker', { strength: 1 });
    playSound('power-up', { delay: 0.15 });
    this.rising = { zone: this.done, t: 0 };
    this.done += 1;
    if (this.done === this.boxes.length) {
      this.beacon.group.visible = false;
      this.say('All the lights are back!', 'good', 3);
      this.goodbye = 0.01;
      return;
    }
    this.say(`Breaker ${this.done} is on`, 'good', 2);
    this.nextBox();
    if (this.done === 1)
      this.message('Do you hear steps? I am quite alone here …', undefined, 5);
  }
  /** Tubes flicker before they burn. */
  private rise(dt: number) {
    const r = this.rising;
    if (!r) return;
    r.t += dt;
    const zone = pretend.power[r.zone]!;
    zone.on =
      r.t > 1
        ? 1
        : r.t < 0.18
          ? 0.7
          : r.t < 0.36
            ? 0
            : r.t < 0.5
              ? 0.85
              : r.t < 0.68
                ? 0.1
                : 0.9;
    showPower();
    if (r.t > 1) this.rising = undefined;
  }

  private noise(box: BreakerBox) {
    const noise = NOISES[this.done];
    if (!noise) return;
    const left = this.away(box.at);
    if (this.heard === 0 && left < this.legLength * (1 - noise.share)) {
      this.heard = 1;
      // Beside the way, some metres off, where nothing can be seen.
      const yaw = this.ctx.player.yaw() - 1.1,
        f = this.ctx.player.feet();
      const at: Vec3 = [
        f[0] - Math.sin(yaw) * 13,
        0.4,
        f[2] - Math.cos(yaw) * 13,
      ];
      playSound(noise.sound, { at, strength: 0.9 });
      playSound(noise.then, { at, strength: 0.8, delay: 2.4 });
      this.message(noise.first, undefined, 3);
      this.truthAt = this.t + 3.4;
    }
    if (this.t > this.truthAt) {
      this.truthAt = Infinity;
      this.message(noise.truth, undefined, 3.5);
    }
  }

  /** Steps behind, from the second box on: they stop a moment after the player does. */
  private steps(dt: number) {
    const f = this.ctx.player.feet();
    const moved = Math.min(
      2,
      Math.hypot(f[0] - this.last[0], f[2] - this.last[2]),
    );
    const moving = moved / Math.max(dt, 1e-3) > 0.6;
    this.last = f;
    if (this.done < 1) return;
    this.stopped = moving ? 0 : this.stopped + dt;
    if (this.stopped > 0.75) {
      if (!this.asked && this.behind > HUSH * 1.5) {
        this.asked = true;
        this.message('… and now it stopped too.', undefined, 3);
      }
      return;
    }
    this.behind += moving ? moved : dt * 1.4;
    if (this.behind % 1.5 < (moving ? moved : dt * 1.4)) {
      const yaw = this.ctx.player.yaw();
      const at: Vec3 = [
        f[0] + Math.sin(yaw) * 7,
        f[1],
        f[2] + Math.cos(yaw) * 7,
      ];
      playSound('follow-step', { at, strength: 0.55 });
      if (this.ctx.random() < 0.3) playSound('keyring', { at, strength: 0.35 });
    }
  }

  /** The steps come nearer, and it was the guard all the time. */
  private farewell(dt: number) {
    const before = this.goodbye;
    this.goodbye += dt;
    const at = (s: number) => before < s && this.goodbye >= s;
    if (at(1.6)) {
      const f = this.ctx.player.feet(),
        yaw = this.ctx.player.yaw();
      const { stand, way } = comesTo(f, yaw);
      this.guard = new Somebody(
        this.root,
        'guard',
        '#27324a',
        way[0] ?? stand,
        yawTo(stand, f),
      );
      this.guard.goto(way, Math.max(1.5, wayLength(way) / 4.6));
      this.message('Steps again. And they come closer …', undefined, 3);
    }
    if (this.guard) {
      this.guard.update(dt);
      const g = this.guard.at;
      if (
        this.guard.walking &&
        Math.floor(before * 2) !== Math.floor(this.goodbye * 2)
      ) {
        playSound('follow-step', { at: g, strength: 0.6 });
        playSound('keyring', { at: g, strength: 0.5 });
      }
      if (!this.guard.walking) this.guard.face(this.ctx.player.feet());
    }
    if (at(6.8))
      this.message(
        'Beta! You dropped your student card at the gate. I ran after you the whole night!',
        GUARD,
        6,
      );
    if (at(12))
      this.message(
        'And four breakers alone? Shabash! Come, the chai is hot.',
        GUARD,
        5,
      );
    if (at(16.5)) this.end();
  }

  private end() {
    // Without the talk at the end.
    const time = this.t - this.goodbye - 2.6;
    const n = starsOf(time, this.mistakes);
    const best = noteBest(KEY, time, true);
    playSound('well-done');
    this.finish({
      summary: `${stars(n)} The campus shines again`,
      score: { time, mistakes: this.mistakes, stars: n },
      details: [
        `${clockText(time, false)} with ${this.mistakes} ${this.mistakes === 1 ? 'spark' : 'sparks'}${best ? ' · your best so far' : ''}`,
        `The steps behind you were ${GUARD}, with your student card.`,
      ],
    });
  }

  protected score() {
    return `${this.done} of ${this.boxes.length} breakers`;
  }
  protected status() {
    if (!this.dark) return 'All is well';
    const box = this.boxes[this.done];
    if (!box) return 'The lights are back';
    return this.away(box.at) < REACH
      ? 'E: open the box'
      : `Go to box ${this.done + 1}`;
  }
  protected help() {
    return this.open
      ? 'Walk away to close the box · Esc: leave the game'
      : 'E: open a box · Right click: torch · Shift: run · Esc: leave';
  }
  protected extra(): Omit<WorldHud, 'brief' | 'flash'> {
    const box = this.boxes[this.done];
    return {
      captions: this.lines.map(({ key, who, text }) => ({
        key,
        text,
        ...(who ? { who } : {}),
      })),
      marks: this.boxes.map((_, i) => ({
        label: `Box ${i + 1}`,
        state:
          i < this.done ? 'on' : i === this.done && this.dark ? 'now' : 'next',
      })),
      ...(this.open && this.puzzle ? { panel: this.puzzle.view() } : {}),
      ...(this.dark && box
        ? {
            arrow: {
              angle: this.toward(box.at),
              text: `Box ${this.done + 1} · ${Math.round(this.away(box.at))} m`,
            },
          }
        : {}),
      state: `${this.phase} done ${this.done} dark ${this.dark} box ${box ? box.at.map((v) => v.toFixed(2)).join(',') : '-'} keys ${this.open && this.puzzle ? this.puzzle.solution().join('') || '-' : 'shut'} power ${pretend.power.map((p) => p.on).join(',')}`,
    };
  }
}

/**
 * Where somebody comes to stand in the player's view, and their way there from
 * some metres off: the box is usually in front of a wall, so sides are tried.
 */
function comesTo(f: Vec3, yaw: number): { stand: Vec3; way: Vec3[] } {
  const query = walkMap.query!;
  const beside = (from: Vec3, angle: number, d: number, within: number) =>
    ground(
      query,
      [from[0] - Math.sin(angle) * d, from[1], from[2] - Math.cos(angle) * d],
      within,
    );
  let found: { stand: Vec3; way: Vec3[] } | undefined;
  for (const side of [0.5, -0.5, 0.75, -0.75, 1, -1]) {
    const stand = beside(f, yaw + side, 2.6, 0.35);
    if (!stand || !walk(query, f, stand)) continue;
    // The longest straight way in counts: one sees more of the walk.
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
      const from = beside(stand, yaw + side + turn, 9, 1.5);
      const way = from && walk(query, from, stand);
      if (way && wayLength(way) < 13) return { stand, way };
    }
    found ??= { stand, way: [stand] };
  }
  return found ?? { stand: beside(f, yaw, 2, 5) ?? f, way: [f] };
}
