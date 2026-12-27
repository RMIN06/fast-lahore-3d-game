import { Vector3 } from 'three';
import type { Ray } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import { lookTo, shake } from '../../fx/screen';
import { Pointing } from '../../minigames/free/pointing';
import type { Stance } from '../../minigames/sports/athlete';
import type { Athlete } from '../../minigames/sports/athlete';
import type { AirHud, MiniGameContext, Vec3 } from '../../minigames/types';
import type { ActName } from '../../realism/acts';
import { dcNotice, reward } from '../../state/conduct-store';
import { parseTime } from '../../systems/time';
import { FAIR } from '../../systems/weather';
import type { StoryStart } from '../defs';
import type { Actor } from '../kit/cast';
import { clearNear, isClear, isPrayerPlace, openPlace } from '../kit/ground';
import { spotOf } from '../kit/places';
import { beside } from '../kit/props';
import { Bodies, headless, SceneSession, visit } from '../kit/scene';
import type { Script, Stage, Step } from '../kit/stage';
import { Air, LATE } from './air';
import { Booth, BUTTONS, WALL } from './booth';
import type { Target } from './booth';
import { callData, CUES, waiting } from './calls';
import type { Call, Cue, LineId } from './calls';
import { radioData } from './data';
import type { RadioData } from './data';
import { radio } from './player';
import { Caller } from './voice';

// "On air": four prank calls from a cabin on the lawn. The player sits at the
// microphone, answers while the callers talk, and presses the sound buttons in
// their pauses. Behind the glass sits the co-host; in front of the window more
// and more of the campus stops to listen.

const CALLS = 4;
/** Eyes of the speaker, and where they look (cabin frame). */
const EYE = new Vector3(0, 1.29, 0.1),
  LOOK = new Vector3(0.24, 0.98, -1.62);
/** Places on the grass: right, ahead (m, cabin frame). */
const PLACES: readonly (readonly [number, number])[] = [
  [-1.5, 3.7],
  [-0.35, 3.9],
  [-2.7, 4.1],
  [-0.95, 4.7],
  [-2.1, 5.0],
  [-3.6, 4.9],
  [-0.2, 5.2],
  [-3.0, 5.8],
  [-1.5, 5.9],
  [-4.3, 5.9],
];
const LAUGHS: readonly ActName[] = [
  'social.belly',
  'social.laughHand',
  'social.giggle',
  'photo.laugh',
  'photo.laughBack',
];
/** Heard before, in this visit to the campus. */
const heard = new Set<string>();

/** Sitting at the desk; the right hand is moved by the buttons. */
const seat = (): Stance & {
  tracks: { handR: number[][]; handL: number[][] };
} => ({
  width: 0.13,
  stagger: 0,
  hold: false,
  tracks: {
    hip: [[0, 0, -0.385, 0.06]],
    turn: [[0, -0.06, 0, 0]],
    spine: [[0, 0.2, 0, 0]],
    footL: [[0, -0.13, 0, -0.36]],
    footR: [[0, 0.13, 0, -0.36]],
    step: [[0, 1, 1]],
    toe: [[0, 0, 0]],
    reach: [[0, 1, 1]],
    handL: [[0, -0.3, 0.8, -0.42]],
    handR: [[0, 0.24, 0.82, -0.42]],
    elbowL: [[0, -0.8, -0.5, 0.4]],
    elbowR: [[0, 0.8, -0.5, 0.4]],
    twist: [[0, 1.2, 1.2]],
    curl: [[0, 0.3, 0.25]],
  },
});

interface Pending {
  who: Actor;
  act: ActName | undefined;
  wait: number;
  left: number;
}

class Show {
  readonly air = new Air();
  private readonly booth: Booth;
  private readonly you: Athlete;
  private readonly pose = seat();
  private readonly zara: Actor;
  private readonly lawn: Actor[] = [];
  private readonly acts: Pending[] = [];
  private readonly mouse: Pointing;
  private caller: Caller | undefined;
  private call: Call | undefined;
  private view: 'card' | 'seat' | 'end' = 'card';
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly spot = new Vector3();
  private line: AirHud['line'];
  private lineId = 0;
  private answers: AirHud['answers'];
  private calls: AirHud['calls'];
  private flash: AirHud['flash'];
  private flashFor = 0;
  /** Seconds since the hand began to press; where it presses. */
  private pressing = 9;
  private readonly finger = new Vector3();
  private readonly hand = new Vector3();
  private lidFor = 0;
  private red = 0;
  private notice = false;
  private tested = 0;
  private nextGuest = 1;
  private quiet = 0;
  private zaraFor = 0;
  private asked = -1;
  private picked = -1;
  private readonly hum = fxLoop('fx-radio-line', { gain: 0 });

  constructor(
    private readonly s: Stage,
    private readonly data: RadioData,
  ) {
    radio.stop();
    fxWant('radio');
    const { at, yaw } = placeOf(data);
    this.booth = new Booth(s, at, yaw);
    visit(s, beside(at, yaw, 0, -4), 15);
    s.at(data.scene.day, parseTime(data.scene.time), FAIR);
    s.cast.names = false;
    s.cast.meets = 0;
    const bodies = new Bodies(s, this.booth.root);
    this.you = bodies.you(this.pose);
    this.you.place(0, 0, 0.1, 0);

    this.zara = s.cast.add(data.people.producer);
    this.zara.behind = true;
    this.zara.put(this.booth.world(1.74, 0, -2.6), yaw + Math.PI, true);
    for (let i = 0; i < this.air.crowd; i += 1) this.guest(false);

    this.mouse = new Pointing(s.ctx, {
      move: (ray) => {
        const on = this.view === 'seat' && this.booth.under(ray);
        this.mouse.cursor(on ? 'pointer' : '');
      },
      press: (ray) => this.click(ray),
      key: (code, again) => {
        const cue = CUES.find((c) => BUTTONS[c].code === code);
        if (!cue) return false;
        if (!again) this.push(cue);
        return true;
      },
    });
    s.each((dt) => this.frame(dt));
    s.camera = () => this.film();
    s.onEnd(() => {
      this.caller?.end();
      this.hum.stop();
      this.mouse.dispose();
    });
    this.filmDt = 0;
  }

  private held = false;
  hold() {
    this.held = true;
    this.caller?.hold();
  }
  go() {
    this.held = false;
  }

  /** From the screen: "cue:horn", "red". */
  act(id: string) {
    const [what, which] = id.split(':');
    if (what === 'red') this.push('forbidden');
    const cue = CUES.find((c) => c === which);
    if (what === 'cue' && cue) this.push(cue);
  }

  // ------------------------------------------------------------------ people

  private play(who: Actor, act: ActName, seconds: number, wait = 0) {
    const old = this.acts.find((p) => p.who === who);
    if (old) Object.assign(old, { act, wait, left: seconds });
    else this.acts.push({ who, act, wait, left: seconds });
  }
  private guest(walks: boolean) {
    const { s, booth, data, lawn } = this;
    const i = lawn.length;
    const info = data.people.listeners[i],
      place = PLACES[i];
    if (!info || !place) return;
    const free = (right: number, ahead: number): Vec3 => {
      const p = beside(booth.at, booth.yaw, right, ahead);
      return clearNear(p, { to: 1.2, open: false }) ?? p;
    };
    const to = free(place[0] + s.random() * 0.3, place[1] + s.random() * 0.3);
    const a = s.cast.add(info);
    a.nameless = true;
    const from = walks ? free(place[0] * 1.6 - 3, 12.5) : to;
    a.put(from, booth.yaw + Math.PI);
    if (walks) a.walk(to);
    a.face = booth.world(-0.8, 0, 0);
    lawn.push(a);
  }

  private say(who: Actor, text: string, seconds = 3.4) {
    who.remark(text, seconds);
  }
  private zaraSays(kind: keyof RadioData['talk'], act?: ActName) {
    this.say(this.zara, this.s.pick(this.data.talk[kind]), 3.2);
    if (act) this.play(this.zara, act, 2.6);
  }
  /**
   * Somebody on the lawn says something. From the chair only those in the middle
   * of the window: their bubbles never lie on the monitor or beyond the frame.
   */
  private lawnSays(list: readonly string[], seconds: number) {
    const { s, booth } = this;
    const seat = this.view === 'seat';
    const near = this.lawn.filter((a) => {
      if (a.says || a.walking) return false;
      if (!seat) return true;
      booth.local(a.position, this.spot);
      const { x, z } = this.spot;
      const k = (WALL - EYE.z) / (z - EYE.z);
      const at = EYE.x + (x - EYE.x) * k;
      return at > -1.6 && at < -0.33;
    });
    if (!near.length) return;
    const a = s.pick(near);
    a.through = true;
    this.say(a, s.pick(list), seconds);
  }
  /** A share of the lawn laughs, one of them says something. */
  private laughter(share: number, talk = true) {
    const { s } = this;
    for (const a of this.lawn) {
      if (a.walking || s.random() > share) continue;
      this.play(a, s.pick(LAUGHS), 2.6, s.random() * 0.5);
    }
    if (talk) this.lawnSays(this.data.lawn.laugh, 2.8);
    if (share > 0.2)
      for (let i = 0; i < 1 + Math.round(share * 2); i += 1) {
        const a = this.lawn[Math.floor(s.random() * this.lawn.length)];
        fxPlay('fx-radio-giggle', {
          gain: 0.8,
          delay: 0.15 + i * 0.3,
          ...(a ? { at: a.position } : {}),
        });
      }
  }

  // ------------------------------------------------------------------ buttons

  private click(ray: Ray) {
    if (this.view !== 'seat' || this.held) return;
    const on = this.booth.under(ray);
    if (!on) return;
    if (on.startsWith('phone')) this.picked = Number(on.at(-1)) - 1;
    else this.push(on as Cue | 'forbidden');
  }

  private push(target: Exclude<Target, `phone${number}`>) {
    if (this.view !== 'seat' || this.held) return;
    const { booth, s } = this;
    booth.finger(target, this.finger);
    this.pressing = 0;
    const at = booth.world(this.finger.x, this.finger.y, this.finger.z);
    if (target === 'forbidden') return this.redButton(at);
    booth.press(target);
    fxPlay('fx-radio-button', { at });
    fxPlay(`fx-radio-${target}`, { gain: 0.95 });
    if (target === 'thunder') shake(0.16, 0.5);
    this.tested += 1;
    const { caller } = this;
    if (!caller || !booth.onAir) {
      if (this.tested < 4) this.laughter(0.25, false);
      return;
    }
    const result = this.air.press(target, caller.t);
    if (result === 'sharp' || result === 'hit') {
      const many = this.air.combo;
      this.word(
        result === 'sharp'
          ? many > 1
            ? `Right on time! ${many} in a row`
            : 'Right on time!'
          : 'Good one!',
        'good',
      );
      this.laughter(result === 'sharp' ? 0.85 : 0.55);
      this.zaraSays(
        result,
        s.random() < 0.6 ? 'social.sitLaugh' : 'crowd.sitCheer',
      );
    } else if (result === 'wrong') {
      this.word('Wrong button', 'bad');
      this.zaraSays('wrong', 'crowd.sitOhNo');
      this.lawnSays(this.data.lawn.odd, 2.6);
    }
  }

  fromFriend(fact: number, name: string) {
    if (!this.booth.onAir) return false;
    const good = this.air.friend(fact);
    this.word(
      good ? `${name}: right on air!` : `${name} missed one`,
      good ? 'good' : 'bad',
    );
    return true;
  }

  private redButton(at: Vec3) {
    const { booth, s, data } = this;
    if (booth.taped) {
      fxPlay('fx-radio-button', { at });
      return;
    }
    if (!booth.uncovered) {
      booth.uncovered = true;
      this.lidFor = 6;
      fxPlay('fx-radio-flip', { at });
      this.zaraSays('red', 'study.raise');
      return;
    }
    booth.press('forbidden');
    fxPlay('fx-radio-button', { at, gain: 1.3 });
    this.lidFor = 2.4;
    if (!booth.onAir) {
      this.zaraSays('off');
      return;
    }
    this.red = 3;
    this.air.forbidden();
    fxPlay('fx-radio-howl');
    shake(0.5, 1.4);
    lookTo({ red: 0.5, edges: 0.6 }, 0.15);
    this.word('THE red button!', 'bad');
    this.say(this.zara, s.pick(data.talk.howl), 3);
    this.play(this.zara, 'crowd.sitOhNo', 3);
    for (const a of this.lawn) this.play(a, 'crowd.ohNo', 3, s.random() * 0.3);
    this.lawnSays(data.lawn.ears, 2.6);
    this.lawnSays(data.lawn.ears, 2.6);
    if (!this.notice) dcNotice('Pressed the forbidden button on air');
    this.notice = true;
  }

  private word(text: string, tone: NonNullable<AirHud['flash']>['tone']) {
    this.flash = { id: ++this.lineId, text, tone };
    this.flashFor = 1.5;
  }

  // -------------------------------------------------------------------- frame

  private filmDt = 0;
  private frame(dt: number) {
    const { s, booth, air, caller, pose } = this;
    this.filmDt = dt;
    if (caller && !this.held) {
      caller.update(dt);
      if (this.line && !this.line.you)
        this.line = { ...this.line, said: caller.said };
    }
    if (booth.face) booth.face.mouth = caller?.mouth ?? 0;
    booth.cue = caller ? air.wanted(caller.t) : undefined;
    booth.meter = air.meter;
    booth.setListeners(booth.onAir ? air.listeners : 0);
    booth.update(dt);
    if (this.flash && (this.flashFor -= dt) <= 0) this.flash = undefined;

    // The cover falls back; after a howl it is taped.
    if (this.lidFor > 0 && (this.lidFor -= dt) <= 0) {
      booth.uncovered = false;
      fxPlay('fx-radio-flip');
      if (this.notice && !booth.taped) {
        booth.taped = true;
        fxPlay('fx-radio-tape', { delay: 0.3 });
        this.zaraSays('tape');
      }
    }
    if (this.red > 0 && (this.red -= dt) <= 0)
      lookTo({ red: 0, edges: 0 }, 0.8);

    // People: what they were asked to do, then back to listening.
    for (let i = this.acts.length - 1; i >= 0; i -= 1) {
      const p = this.acts[i]!;
      if ((p.wait -= dt) > 0) continue;
      p.who.motion.act = p.act;
      if ((p.left -= dt) > 0 && !p.who.walking) continue;
      p.who.motion.act = undefined;
      this.acts.splice(i, 1);
    }
    this.zaraFor -= dt;
    if (this.zaraFor <= 0 && !this.acts.some((p) => p.who === this.zara)) {
      this.zaraFor = 5 + s.random() * 5;
      this.play(
        this.zara,
        s.pick(['study.type', 'study.leanBack', 'study.mouse'] as const),
        3 + s.random() * 3,
      );
    }
    if (booth.onAir) {
      this.nextGuest -= dt;
      if (this.nextGuest <= 0 && this.lawn.length < air.crowd) {
        this.nextGuest = 3.5;
        this.guest(true);
        if (s.random() < 0.6) this.lawnSays(this.data.lawn.come, 3.5);
      }
      this.quiet += dt;
      if (this.quiet > 9) {
        // Now and then somebody nods or talks.
        this.quiet = 3 + s.random() * 4;
        const a = s.pick(this.lawn);
        if (!a.walking && !this.acts.some((p) => p.who === a))
          this.play(a, s.pick(['social.nod', 'social.listen'] as const), 2.5);
      }
    }

    // The own hands: one rests at the buttons, the other near the microphone.
    this.pressing += dt;
    const k = this.you.solver.scale;
    const p = this.pressing;
    const down = p < 0.12 ? p / 0.12 : Math.max(0, 1 - (p - 0.16) / 0.35);
    this.hand.set(0.27, 0.86, -0.38 + 0.012 * Math.sin(s.clock * 1.3));
    if (p < 0.6) {
      const e = down * down * (3 - 2 * down);
      this.spot.copy(this.finger);
      this.spot.y += 0.055 + 0.05 * (1 - e);
      this.spot.z += 0.1;
      this.hand.lerp(this.spot, Math.min(1, e * 1.15));
    }
    const row = pose.tracks.handR[0]!;
    row[1] = this.hand.x / k;
    row[2] = this.hand.y / k;
    row[3] = (this.hand.z - 0.1) / k;
    if (s.drawn) {
      this.you.look.copy(LOOK);
      this.you.update(dt);
      headless(this.you, this.view === 'seat');
    }
  }

  private film() {
    const { s, view, mouse, booth } = this;
    const dt = this.filmDt;
    const t = s.clock;
    let fov = 52;
    if (view === 'seat') {
      const px = Math.abs(mouse.pointer.x) > 1 ? 0 : mouse.pointer.x,
        py = Math.abs(mouse.pointer.y) > 1 ? 0 : mouse.pointer.y;
      this.eye.set(
        EYE.x + px * 0.05,
        EYE.y + 0.004 * Math.sin(t * 1.5),
        EYE.z - 0.02 * Math.max(0, -py),
      );
      this.aim.set(LOOK.x + px * 0.4, LOOK.y + py * 0.2, LOOK.z);
      fov = 64;
    } else if (view === 'card') {
      // Under the branches, between the listeners and the open side.
      const a = Math.sin(t * 0.22);
      this.eye.set(2.5 + a * 0.6, 1.66, -5.1 + a * 0.25);
      this.aim.set(-0.35, 1.36, -1.7);
      fov = 60;
    } else {
      const k = Math.min(1, this.endFor / 5);
      // Out on the planks before the window: all of them, from the front.
      this.eye.set(-0.5 - k * 0.3, 1.72 + k * 0.16, -1.85 - k * 0.2);
      this.aim.set(-0.95, 1.12, -6.5);
      this.endFor += dt;
      fov = 60;
    }
    this.eye.set(...booth.world(this.eye.x, this.eye.y, this.eye.z));
    this.aim.set(...booth.world(this.aim.x, this.aim.y, this.aim.z));
    mouse.film(
      dt,
      { at: this.eye, look: this.aim, fov },
      view === 'seat' ? 6 : 3,
      view === 'seat' ? 0.95 : 0,
    );
  }
  private endFor = 0;

  // --------------------------------------------------------------------- hud

  hud(): AirHud {
    const { air, booth, caller, s } = this;
    const cue = caller && this.asked >= 0 ? booth.cue : undefined;
    const soon =
      caller?.cue !== undefined && air.open
        ? this.call?.lines[this.at].cue
        : undefined;
    return {
      ...(this.line ? { line: this.line } : {}),
      ...(this.answers ? { answers: this.answers } : {}),
      ...(this.calls ? { calls: this.calls } : {}),
      ...(this.flash ? { flash: this.flash } : {}),
      ...(cue
        ? { cue: { key: BUTTONS[cue].key, word: BUTTONS[cue].word, now: true } }
        : {}),
      meter: air.meter,
      listeners: booth.onAir ? air.listeners : 0,
      combo: air.combo,
      state: [
        this.view,
        booth.onAir ? 'air' : 'off',
        this.call?.id ?? '-',
        this.at,
        soon ?? '-',
        cue ?? '-',
        this.lawn.length,
        s.goal ? 1 : 0,
      ].join(' '),
    };
  }
  private at: LineId = '1';

  // -------------------------------------------------------------------- script

  *play_(): Script {
    const { s, booth, air, data } = this;
    s.goal = 'The studio is ready';
    yield; // the card
    this.view = 'seat';
    s.goal = 'Try the sound buttons: Z X C V B N M';
    this.zaraSays('hello', 'study.raise');
    let left = 11;
    while (left > 0) {
      left -= yield;
      if (this.tested && left > 3.4) {
        left = 3.4;
        this.zaraSays('tried', 'social.sitLaugh');
      }
    }
    s.goal = 'Three, two, one…';
    this.zaraSays('go', 'study.raise');
    for (let i = 3; i > 0; i -= 1) {
      booth.title = String(i);
      fxPlay('go-tick', { gain: 0.6 });
      yield* s.wait(0.7);
    }
    booth.title = 'Campus radio';
    booth.onAir = true;
    fxPlay('fx-radio-lamp', { gain: 1.4 });
    fxPlay('fx-radio-applause', { gain: 0.35 });
    yield* s.wait(0.6);

    for (let n = 0; n < CALLS; n += 1) {
      const call = yield* this.choose(n);
      heard.add(call.id);
      yield* this.talk(call, n);
      if (n < CALLS - 1) {
        s.goal = `${n + 1} of ${CALLS} calls done`;
        this.zaraSays('after', 'social.sitLaugh');
        yield* s.wait(2.6);
      }
    }

    s.goal = '';
    this.zaraSays('bye', 'crowd.sitApplaud');
    yield* s.wait(1.6);
    const total = air.listeners;
    booth.onAir = false;
    fxPlay('fx-radio-lamp', { gain: 1.2 });
    yield* s.wait(1);
    // From outside: they do not want to go home.
    this.view = 'end';
    s.goal = 'That was your show';
    fxPlay('fx-radio-applause', { gain: 1 });
    fxPlay('fx-radio-applause', { gain: 0.8, delay: 1.7 });
    this.lawn.forEach((a, i) => {
      a.stop();
      this.play(
        a,
        i % 2 ? 'crowd.applaud' : 'crowd.cheer',
        5.5,
        s.random() * 0.4,
      );
    });
    for (let i = 0; i < 2; i += 1) this.lawnSays(data.lawn.end, 4.5);
    this.play(this.zara, 'crowd.sitCheer', 5);
    yield* s.wait(5.6);
    const e = data.endings.find((x) => air.stars >= x.from)!;
    reward({
      mission: 'radio',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
    return {
      summary: `${e.title}: ${e.summary.replace('{n}', String(total))}`,
      score: {
        listeners: total,
        hits: air.hits,
        row: air.bestCombo,
        stars: air.stars,
      },
      details: [
        `Right buttons: ${air.hits} of ${air.hits + air.misses}`,
        `Best row: ${air.bestCombo}`,
      ],
    };
  }

  /** Three lines blink; the player takes one. */
  private *choose(n: number): Step<Call> {
    const { s, booth } = this;
    const list = waiting(callData(), heard, s.shuffle);
    list.forEach((c) => Caller.ahead(c));
    booth.face = undefined;
    booth.rows = list.map((c) => ({ who: c.who, tag: c.tag, ringing: true }));
    booth.title = 'Who is first?';
    this.calls = list.map(({ who, tag, tongue }) => ({ who, tag, tongue }));
    this.picked = -1;
    s.key(3);
    s.goal = 'Take a call: press 1, 2 or 3';
    this.zaraSays(n === CALLS - 1 ? 'last' : 'pick');
    let ring = 0,
      left = 16;
    while (this.picked < 0) {
      const dt = yield;
      if ((ring -= dt) <= 0) {
        ring = 2.4;
        fxPlay('fx-radio-ring', { at: booth.world(-0.86, 0.8, -0.58) });
      }
      const k = s.key(3);
      if (k >= 0 && list[k]) this.picked = k;
      const was = left;
      left -= dt;
      if (was > 6 && left <= 6) this.zaraSays('dead');
      if (left <= 0) this.picked = 0;
    }
    this.calls = undefined;
    booth.rows = [];
    return list[this.picked]!;
  }

  private *talk(call: Call, n: number): Step {
    const { s, booth, air } = this;
    this.call = call;
    const caller = new Caller(call.voice);
    const phone = booth.world(-0.86, 0.8, -0.58);
    fxPlay('fx-radio-pickup', { at: phone, gain: 1.3 });
    // What this is about; the line crackles meanwhile.
    booth.title = call.out ? 'Calling…' : call.who;
    s.goal = 'Listen, and get your finger ready';
    this.line = {
      id: ++this.lineId,
      who: this.data.people.producer.name,
      text: call.brief,
      said: call.brief.length,
    };
    this.hum.set({ gain: 0.6 });
    if (call.out) {
      fxPlay('fx-radio-hangup', { delay: 0.5, rate: 0.7, gain: 0.5 });
    }
    s.ctx.input.consume('jump');
    let left = 1 + call.brief.length * 0.042;
    while (left > 0) {
      left -= yield;
      if (s.ctx.input.consume('jump')) break;
    }
    booth.face = { id: call.id, name: call.who, mouth: 0 };
    booth.help = n === 0;
    this.caller = caller;

    let at: LineId | undefined = '1';
    while (at) at = yield* this.part(call, caller, at);

    booth.face = undefined;
    booth.title = 'Campus radio';
    booth.help = false;
    this.line = undefined;
    this.answers = undefined;
    this.caller = undefined;
    this.asked = -1;
    this.call = undefined;
    this.hum.set({ gain: 0 });
    air.drop();
    caller.end();
    fxPlay('fx-radio-hangup', { at: phone, gain: 1.1 });
    yield* s.wait(0.8);
  }

  /** One line of the caller and what is said to it; gives the next one. */
  private *part(
    call: Call,
    caller: Caller,
    id: LineId,
  ): Step<LineId | undefined> {
    const { s, air } = this;
    const { cue, answers } = call.lines[id];
    this.at = id;
    caller.begin(call, id);
    this.line = {
      id: ++this.lineId,
      who: call.who,
      text: caller.words,
      said: 0,
    };
    if (cue && caller.cue !== undefined) air.expect(cue, caller.cue);
    this.asked = 0;
    // The answers come while the caller still talks.
    const from = Math.min(2.4, caller.long * 0.32),
      until = caller.long + 1.6;
    let chosen = -1;
    s.key(2);
    s.goal = 'Press the sound that fits, in the pause';
    for (;;) {
      yield;
      const { t } = caller;
      if (answers && t >= from) {
        const k = s.key(2);
        if (k >= 0 && k !== chosen) {
          if (chosen < 0) fxPlay('fx-radio-button', { gain: 0.6 });
          chosen = k;
        }
        this.answers = {
          id: this.line!.id,
          options: answers.map((a) => a[0]),
          left: Math.max(0, 1 - (t - from) / (until - from)),
          chosen,
        };
        if (chosen < 0 && !this.booth.cue) s.goal = 'Pick your answer: 1 or 2';
      }
      if (this.booth.cue)
        s.goal = `Now! ${BUTTONS[this.booth.cue].word}: press ${BUTTONS[this.booth.cue].key}`;
      else if (chosen >= 0 || !answers)
        s.goal = air.open
          ? 'Press the sound that fits, in the pause'
          : 'Listen…';
      if (air.missed(t)) {
        this.word('Missed the pause', 'plain');
        this.zaraSays('missed', 'crowd.sitOhNo');
      }
      const ready = !answers || chosen >= 0 || t >= until;
      const tail = !answers || caller.long - (caller.cue ?? 0) < 0.6;
      if (
        caller.over &&
        ready &&
        (!air.open || !tail || t > (caller.cue ?? 0) + LATE)
      )
        break;
    }
    air.drop();
    this.asked = -1;
    this.answers = undefined;
    if (!answers) {
      yield* s.wait(1.5);
      return undefined;
    }
    air.answered(chosen >= 0);
    if (chosen < 0) this.zaraSays('silent', 'study.raise');
    const [text, next] =
      answers[chosen >= 0 ? chosen : Math.floor(s.random() * 2)]!;
    // The own voice: only words on the screen, and the caller hears them.
    this.line = {
      id: ++this.lineId,
      who: 'You',
      text,
      said: text.length,
      you: true,
    };
    s.goal = 'You are talking to all of them';
    fxPlay('talk-open', { gain: 0.5 });
    yield* s.wait(0.65 + text.length * 0.034);
    return next;
  }
}

/** The cabin's chair and which way its window looks: the most open side. */
export function placeOf(data: RadioData): { at: Vec3; yaw: number } {
  const from = spotOf(data.studio).position;
  const middle = openPlace(from, 5, 26) ?? from;
  let best = 0,
    most = -Infinity;
  for (let i = 0; i < 16; i += 1) {
    const yaw = (i / 16) * Math.PI * 2;
    let free = 0;
    for (let ahead = 3; ahead < 16; ahead += 1.2)
      for (let k = -3; k <= 3; k += 1) {
        const p = beside(middle, yaw, (k / 3) * ahead * 0.6, ahead);
        if (isPrayerPlace(p[0], p[2], 8)) free -= 6;
        else if (isClear(p, 0.5)) free += 1;
      }
    if (free > most) [most, best] = [free, yaw];
  }
  return { at: beside(middle, best, 0.2, -1.1), yaw: best };
}

export class RadioSession extends SceneSession {
  constructor(
    ctx: MiniGameContext,
    private readonly show: { now?: Show } = {},
  ) {
    super(ctx, (s) => (show.now = new Show(s, radioData())).play_(), {
      hold: () => show.now?.hold(),
      go: () => show.now?.go(),
    });
  }
  act(id: string) {
    this.show.now?.act(id);
  }
  forFriends() {
    return this.show.now?.air.facts ?? [];
  }
  fromFriend(fact: number, name: string) {
    return this.show.now?.fromFriend(fact, name) ?? false;
  }
  override hud() {
    const hud = super.hud();
    return this.show.now
      ? { ...hud, story: { ...hud.story!, air: this.show.now.hud() } }
      : hud;
  }
}

export const start: StoryStart = (ctx) => new RadioSession(ctx);
