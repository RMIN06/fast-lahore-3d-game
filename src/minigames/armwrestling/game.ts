import * as THREE from 'three';
import { useAppStore } from '../../state/app-store';
import { npcCurtain } from '../../state/npc-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { DEFAULT_AVATAR } from '../../systems/save';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { hideBody, Tag } from '../free/tag';
import { places } from '../sports/stands';
import { Watchers } from '../sports/watchers';
import { Players, playersHere } from '../sports/players';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { OPPONENTS, Round, ROUNDS_TO_WIN } from './rules';
import type { Hit, OpponentId } from './rules';
import { aside, Glasses, lively } from './around';
import { Banner } from '../board/ending';
import type { Words } from '../board/ending';
import { drawSign, keyOf, read, SIGN, WIDE_AT_720 } from './sign';
import { after, bounce, END, falling, glances, pace } from './strain';
import type { Situation } from './strain';
import { handsAt, turnOf, Wrestler } from './wrestlers';
import './armwrestling.css';

// Arm wrestling at the table beside the gym. The rules are in rules.ts, the
// two bodies in wrestlers.ts and strain.ts, the sign over the hands in sign.ts;
// here are the rings, the camera and the words.
// Men wrestle with men and women with women. Nothing is ever at stake.

const ORDER: readonly OpponentId[] = ['easy', 'medium', 'strong'];
/** Invented students. */
const NAMES = {
  male: { easy: 'Zain', medium: 'Danish', strong: 'Usman' },
  female: { easy: 'Hira', medium: 'Noor', strong: 'Areeba' },
} as const;
const SHIRTS = { easy: '#4d7fa8', medium: '#7a5b3a', strong: '#3c4a3f' };

export interface View {
  look: THREE.Vector3;
  from: THREE.Vector3;
  far: number;
  near: number;
  fov: number;
}
/** From the right: your face from the side, the other one's from the front. */
const VIEW: View = {
  look: new THREE.Vector3(-0.02, 1.17, -0.02),
  from: new THREE.Vector3(0.62, 0.34, 0.8).normalize(),
  far: 1.72,
  near: 1.36,
  fov: 52,
};
/** The most the picture leans to the losing side (rad). */
const TILT = 0.07;
/** Where the sign hangs: over the hands, between the two heads. */
const SIGN_AT = new THREE.Vector3(-0.17, 1.455, 0);
/** The ring round the hands, and how much wider the closing one sets out. */
const RING = 0.15,
  WIDE = 0.24;
const WORDS: Record<Hit, string> = {
  perfect: 'Exactly right!',
  good: 'Good push.',
  early: 'Too early.',
  late: 'Too late.',
};
/** Under the big word on the sign. */
const HOW = { PUSH: 'left click · Space', HOLD: 'right button · F' } as const;
/** Colours on the dark sign: yours, and theirs. */
const MINE = '#ffb224',
  THEIRS = { easy: '#8cc4ee', medium: '#d9ae7c', strong: '#a9c4ae' };
const WHITE = new THREE.Color('#fff7ea'),
  GREEN = new THREE.Color('#8cf066'),
  AMBER = new THREE.Color('#ffb224'),
  RED = new THREE.Color('#ff5d7a');

/** Two keys for the whole match: which one is wanted stands over the hands. */
export const KEYS = [
  ['Left click / Space', 'push on green'],
  ['Hold right mouse / F', 'block the push'],
] as const;

/** Longest wait for a body that is still being downloaded (s). */
const PATIENCE = 20;
const HANDS = 'Hands together';
/** The sign says who won for so long (s). */
const SAID = 1.15;
/** Fingers begin to close (s). */
const CLOSE = 0.45;

const quiet = (): Situation => ({
  act: 'rest',
  lean: 0,
  push: 0,
  guard: 0,
  tired: 0,
  close: false,
});

type Phase = 'ready' | 'play' | 'down' | 'ask' | 'done';

export class ArmSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'ready';
  round!: Round;
  opponent: OpponentId;
  /** Rounds won: the player, the other one. */
  wins: [number, number] = [0, 0];
  /** Matches won and played against each opponent. */
  readonly record = { won: 0, played: 0 };
  private best = -1;
  /** Seconds the question at the end has been open. */
  private asked = 0;
  /** Protected parts are for friends who play together. */
  protected readonly root = new THREE.Group();
  private readonly marks = new THREE.Group();
  protected readonly players = new Players();
  protected you: Wrestler;
  protected other: Wrestler;
  private readonly body: 'male' | 'female';
  private readonly pointing: Pointing;
  private readonly undoBody: () => void;
  private readonly undoCrowd: () => void;
  protected readonly crowd: Watchers;
  /** The big words at the end of a match. */
  readonly banner = new Banner();
  private readonly ringShape = new THREE.RingGeometry(0.93, 1, 72);
  private readonly target: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly ring: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly sign = new Tag(SIGN.w, SIGN.h, 0.7, 32);
  private readonly glasses: Glasses;
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: VIEW.fov,
  };
  private readonly hands = new THREE.Vector3();
  private readonly seen = new THREE.Vector3();
  /** Where each of the two looks. */
  private readonly looks = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly mine: Situation = quiet();
  private readonly theirs: Situation = quiet();
  private readonly back = new THREE.Quaternion();
  private readonly held = { mouse: false, key: false };
  protected lean = 0;
  protected t = 0;
  private time = 0;
  private stamp = 0;
  private flash = 0;
  /** A push of yours that goes on, and one of theirs after a miss: 1 … 0. */
  protected shove = 0;
  protected answer = 0;
  /** Turn of the hands when the round ended (rad). */
  protected ended = 0;
  private slammed = false;
  /** Shake of the picture (m), and how close the lens is, 0..1. */
  private kick = 0;
  private close = 0;
  protected message = '';
  private wasAttacked = false;
  private beat: unknown;

  constructor(
    private readonly ctx: MiniGameContext,
    mode: OpponentId,
  ) {
    const { venue } = ctx;
    const at = ctx.spot?.position ?? [
      venue.center[0],
      venue.y,
      venue.center[1],
    ];
    this.root.name = 'arm-wrestling';
    this.root.position.set(at[0], at[1], at[2]);
    // The player sits on the side of the Highway and looks along the place.
    this.root.rotation.y = Math.atan2(-venue.u[0], -venue.u[1]);
    this.root.updateMatrixWorld(true);
    this.back.setFromRotationMatrix(this.root.matrixWorld).invert();
    ctx.scene.add(this.root);
    this.undoBody = hideBody(ctx.scene);
    this.undoCrowd = this.curtain(at[0], at[2]);

    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.body = avatar.body;
    this.crowd = new Watchers(
      ctx.scene,
      aside(
        places('armwrestling', {
          ...venue,
          center: [at[0], at[2]],
          y: at[1],
          edge: [],
        }),
        this.root,
      ),
      'arm-table',
      { shadows: 6, close: true, body: avatar.body },
    );
    this.you = new Wrestler(
      this.players,
      { id: 'you', body: avatar.body, shirt: '#8c2f2f', avatar },
      1,
      this.root,
    );
    this.opponent = mode;
    this.other = this.invite();

    const mesh = (order: number) => {
      const m = new THREE.Mesh(
        this.ringShape,
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
      );
      m.renderOrder = order;
      this.marks.add(m);
      return m;
    };
    this.target = mesh(30);
    this.ring = mesh(31);
    this.root.add(this.marks, this.sign.sprite);
    this.sign.sprite.position.copy(SIGN_AT);
    this.glasses = new Glasses(this.root);

    this.pointing = new Pointing(ctx, {
      press: () => this.push(),
      key: (code, again) => this.keyDown(code, again),
    });
    if (typeof window !== 'undefined') {
      ctx.listen(window, 'contextmenu', (e) => e.preventDefault());
      ctx.listen(window, 'mousedown', (e) => {
        if (e.button === 2) this.held.mouse = true;
      });
      ctx.listen(window, 'mouseup', (e) => {
        if (e.button === 2) this.held.mouse = false;
      });
      ctx.listen(window, 'blur', () => (this.held.mouse = false));
    }
    this.next();
    this.update(0);
  }

  /** Nobody walks through the table meanwhile. */
  private curtain(x: number, z: number) {
    if (npcCurtain.current) return () => {};
    const mine = (p: readonly [number, number, number]) =>
      Math.hypot(p[0] - x, p[2] - z) < 2;
    npcCurtain.current = mine;
    return () => {
      if (npcCurtain.current === mine) npcCurtain.current = undefined;
    };
  }

  protected get name(): string {
    return NAMES[this.body][this.opponent];
  }
  /** Friends: the names on the sign, near side first. */
  protected get sides(): readonly [string, string] | undefined {
    return undefined;
  }
  protected get view(): View {
    return VIEW;
  }
  protected get toWin(): number {
    return ROUNDS_TO_WIN;
  }
  /** How hard anybody pushes now, 0..1: the arms tremble. */
  protected get force(): number {
    return this.shove;
  }
  /** Friends: what the two really do, instead of what the rules guess. */
  protected feel?(mine: Situation, theirs: Situation): void;
  private invite() {
    return new Wrestler(
      this.players,
      {
        id: `arm:${this.name}`,
        body: this.body,
        shirt: SHIRTS[this.opponent],
      },
      -1,
      this.root,
    );
  }

  // ----------------------------------------------------------------- playing

  /** Hands together for the next round. */
  protected next() {
    this.round = new Round(OPPONENTS[this.opponent], this.ctx.random);
    this.phase = 'ready';
    this.t = 0;
    this.lean = this.shove = this.answer = 0;
    this.slammed = false;
    this.message = HANDS;
  }
  /** Another match, perhaps against somebody else. */
  private challenge(id: OpponentId) {
    if (id !== this.opponent) {
      this.root.remove(this.other.root);
      this.opponent = id;
      this.other = this.invite();
    }
    this.wins = [0, 0];
    this.next();
  }

  push() {
    if (this.phase !== 'play') return;
    const since = Math.min(
      0.05,
      Math.max(0, (performance.now() - this.stamp) / 1000),
    );
    const hit = this.round.push(since);
    if (!hit) return;
    this.tell(hit);
  }
  protected tell(hit: Hit) {
    this.round.last = undefined;
    this.message = WORDS[hit];
    this.flash = 1;
    const well = hit === 'perfect' || hit === 'good';
    if (well) this.shove = 1;
    else this.answer = 1;
    if (hit === 'perfect') this.kick = 0.008;
    this.sound(well ? 'ball-catch' : 'ui-error', hit === 'perfect' ? 0.9 : 0.5);
  }
  private keyDown(code: string, again: boolean) {
    // After a match: the same one again, once its end has been seen.
    if (code === 'Enter' && this.phase === 'ask') {
      if (!again && this.banner.title && this.asked > 1.2) this.choose(1);
      return true;
    }
    if (code === 'Space' || code === 'Enter') {
      if (!again) this.push();
      return true;
    }
    return code === 'KeyF' || code.startsWith('Shift');
  }
  protected get holding(): boolean {
    const { held } = this.pointing;
    return (
      this.held.mouse ||
      held.has('KeyF') ||
      held.has('ShiftLeft') ||
      held.has('ShiftRight')
    );
  }

  protected sound(id: SoundId, strength: number) {
    const { x, y, z } = this.root.position;
    playSound(id, { at: [x, y + 1, z], strength });
  }

  update(dt: number) {
    const { input } = this.ctx;
    this.stamp = performance.now();
    this.time += dt;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.shove = Math.max(0, this.shove - dt * 1.9);
    this.answer = Math.max(0, this.answer - dt * 2.5);
    const chosen = ([1, 2, 3] as const).find((n) =>
      input.consume(`choice${n}`),
    );
    // On a slow line the other one still has to arrive: no push before that.
    const alone = this.phase === 'ready' && this.t < PATIENCE && !playersHere();
    if (alone) this.message = `${this.name} is coming…`;
    else if (this.message.endsWith('is coming…')) {
      this.message = HANDS;
      this.t = 0;
    }
    if (this.phase === 'ready' && !alone && this.t > 1.6) {
      this.phase = 'play';
      this.message = 'Go!';
      this.sound('go-start', 0.7);
    } else if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'down' && this.t > END.next) this.after();
    else if (this.phase === 'ask' && chosen) this.choose(chosen);
    if (this.phase !== 'ask') {
      this.asked = 0;
      if (this.banner.title) this.banner.hide();
    } else {
      if (!this.asked) this.banner.show(this.ending());
      this.asked += dt;
    }
    this.draw(dt);
    this.film(dt);
  }

  /** The round is over and has been seen. */
  protected after() {
    if (Math.max(...this.wins) >= this.toWin) this.phase = 'ask';
    else this.next();
  }

  /** The words over the table when the match is decided. */
  protected ending(): Words {
    const [a, b] = this.wins;
    return {
      mood: a > b ? 'win' : 'lose',
      title: a > b ? 'You won' : `${this.name} won`,
      line: `${a} : ${b} in rounds`,
      keys: [
        ['Enter', 'once more'],
        ['2', 'the next one'],
        ['3', 'enough'],
      ],
    };
  }

  protected play(dt: number) {
    const { round } = this;
    round.update(dt, this.holding);
    if (round.last) this.tell(round.last);
    this.cues();
    if (!round.winner) return;
    const won = round.winner > 0;
    this.wins[won ? 0 : 1] += 1;
    this.ended = this.tilt;
    this.phase = 'down';
    this.t = 0;
    this.message = won ? 'Down! Your round.' : `Down. ${this.name}’s round.`;
    if (Math.max(...this.wins) < this.toWin) return;
    this.record.played += 1;
    if (won) {
      this.record.won += 1;
      this.best = Math.max(this.best, ORDER.indexOf(this.opponent));
    }
  }
  /** Words and noises when the next thing of a round begins. */
  protected cues() {
    const { round } = this;
    if (round.beat !== this.beat) {
      this.beat = round.beat;
      if (round.beat.kind === 'hold') {
        this.message = `${this.name} is about to push: hold!`;
        this.sound('go-tick', 0.6);
      } else if (round.beat.kind === 'push' || this.message.endsWith('hold!'))
        this.message = '';
    }
    if (round.attacked && !this.wasAttacked) this.sound('swing', 0.5);
    this.wasAttacked = round.attacked;
  }
  /** The hand is on the table. */
  private slam() {
    const won = this.round.lean > 0;
    this.slammed = true;
    this.kick = 0.022;
    this.sound('desk-slap', 0.9);
    this.sound('cup', 0.8);
    this.crowd.react(won ? 0 : 1, true);
    if (Math.max(...this.wins) >= this.toWin)
      playSound(won ? 'well-done' : 'too-bad', { strength: 0.6 });
  }
  /** How far the hands are over to the left now (rad), without the trembling. */
  protected get tilt() {
    return turnOf(Math.min(0.999, Math.max(-0.999, this.lean)));
  }

  private get others(): OpponentId {
    const i = ORDER.indexOf(this.opponent);
    return ORDER[i === ORDER.length - 1 ? 0 : i + 1]!;
  }
  private choose(n: 1 | 2 | 3) {
    if (n === 3) this.phase = 'done';
    else this.challenge(n === 1 ? this.opponent : this.others);
  }

  // ------------------------------------------------------------- every frame

  private draw(real: number) {
    const { round, phase, hands, mine, theirs, looks } = this;
    const over = phase === 'down' || phase === 'ask' || phase === 'done';
    if (phase === 'down' && !this.slammed && this.t >= END.slam) this.slam();
    // Only the picture runs slowly, and only when the round is decided.
    const dt =
      phase === 'down' && !this.pointing.still ? real * pace(this.t) : real;
    if (!over) this.lean += (round.lean - this.lean) * (1 - Math.exp(-dt * 9));
    const won = round.lean > 0,
      last = Math.max(...this.wins) >= this.toWin;
    const busy =
      phase !== 'play' ? 0 : round.attacked ? 1 : 0.35 + 0.65 * this.force;
    const shake =
      busy * 0.01 * (Math.sin(this.time * 41) + 0.6 * Math.sin(this.time * 67));
    const turn = over
      ? this.ended + (turnOf(won ? 1 : -1) - this.ended) * falling(this.t)
      : this.tilt + shake;
    handsAt(turn, hands);

    const waits = this.message.endsWith('is coming…');
    const act = waits ? 'rest' : 'grip';
    mine.act = over ? after(this.t, won, last) : act;
    theirs.act = over ? after(this.t, !won, last) : act;
    mine.close = theirs.close = phase !== 'ready' || this.t > CLOSE;
    mine.lean = over ? (won ? 1 : -1) : this.lean;
    theirs.lean = -mine.lean;
    const falls = phase === 'down' && this.t < END.slam;
    mine.push = falls && won ? 1 : this.shove;
    theirs.push =
      falls && !won ? 1 : round.attacked && !over ? 1 : 0.7 * this.answer;
    mine.guard =
      falls && !won ? 1 : phase === 'play' && this.holding ? 1 : 0.3 * busy;
    theirs.guard = falls && won ? 1 : Math.max(this.shove, 0.3 * busy);
    mine.tired = 1 - round.strength;
    // The rules know no strength of the other one: only that rounds make tired.
    theirs.tired = Math.min(0.6, round.time / 50);

    if (phase === 'play') this.feel?.(mine, theirs);

    // Eyes: on the hands, and into the other one's eyes just before a push.
    const meet =
      mine.act === 'shake' ||
      phase === 'ready' ||
      (phase === 'play' && glances(round.beat.kind, round.beat.t));
    for (const [look, who, other] of [
      [looks[0], mine, this.other],
      [looks[1], theirs, this.you],
    ] as const) {
      if (meet) other.eyes(look);
      else if (who.act === 'cheer') look.set(0.4, 1.75, who === mine ? -2 : 2);
      else if (who.act === 'rub') look.set(0, 0.85, who === mine ? 0.2 : -0.2);
      else if (who.act === 'rest') other.eyes(look);
      else {
        // On the hands, with the chin up: the face can be seen.
        look.copy(hands);
        look.y = Math.max(1.04, look.y) + 0.12;
      }
    }
    this.you.update(dt, turn, mine, looks[0]);
    this.other.update(dt, turn, theirs, looks[1]);
    this.glasses.hop(phase === 'down' ? bounce(this.t) : 0);

    this.crowd.update(
      dt,
      this.seen.copy(hands).applyMatrix4(this.root.matrixWorld),
    );
    const near = over
      ? this.t < END.free
        ? 1
        : 0
      : Math.max(0, Math.abs(this.lean) * 1.3 - 0.3);
    this.close += (near - this.close) * (1 - Math.exp(-real * 4));
    lively(this.crowd, this.close, this.time);
    this.rings();
    this.write();
  }

  /** The sign over the hands. */
  private write() {
    const { sign, phase, round } = this;
    const { sprite } = sign;
    // It makes room for the arms of the winner.
    sprite.visible =
      phase === 'ready' ||
      phase === 'play' ||
      (phase === 'down' && this.t < SAID);
    if (!sprite.visible) return;
    const now = read(round, phase === 'play', this.holding);
    const line =
      now.word && !now.hit
        ? HOW[now.word]
        : now.hit
          ? WORDS[now.hit]
          : this.message;
    const { name, sides } = this;
    sign.draw(keyOf(now, line, sides?.join() ?? name), (c) =>
      drawSign(c, now, line, name, [MINE, THEIRS[this.opponent]], sides),
    );
  }

  private rings() {
    const { round, target, ring, marks, phase } = this;
    const { beat, opponent: o } = round;
    const on = phase === 'play' && beat.kind !== 'rest';
    marks.visible = on;
    marks.position.copy(this.hands);
    // Rings look at the camera.
    marks.quaternion.copy(this.back).multiply(this.pointing.camera.quaternion);
    if (!on) return;
    target.scale.setScalar(RING * (1 + 0.18 * this.flash));
    if (beat.kind === 'push') {
      const off = Math.abs(beat.t - beat.at);
      const lit = !beat.hit && off <= o.good;
      const colour =
        beat.hit === 'perfect' || beat.hit === 'good'
          ? GREEN
          : beat.hit
            ? RED
            : lit
              ? GREEN
              : WHITE;
      target.material.color.copy(colour);
      ring.material.color.copy(colour);
      ring.visible = !beat.hit;
      ring.scale.setScalar(
        Math.max(0.05, RING + WIDE * (1 - beat.t / beat.at)),
      );
      // It comes out of nothing, so that no face stands behind a hard circle.
      ring.material.opacity = 0.2 + 0.8 * Math.min(1, beat.t / beat.at);
      return;
    }
    // The opponent pushes: a full ring that gets smaller while it lasts.
    const now = round.attacked;
    const left = now ? 1 - (beat.t - beat.at) / o.seconds : 1;
    target.material.color.copy(now ? RED : AMBER);
    ring.material.color.copy(this.holding ? GREEN : now ? RED : AMBER);
    ring.material.opacity = 1;
    ring.visible = true;
    ring.scale.setScalar(
      RING * (1.15 + 0.6 * left) + (now ? 0 : 0.015 * Math.sin(this.time * 18)),
    );
  }

  private film(dt: number) {
    const { shot, pointing, sign } = this;
    const { camera, still } = pointing;
    const { look, from, far, near, fov } = this.view;
    const away = far + (near - far) * this.close;
    shot.fov = fov;
    shot.look.copy(look);
    shot.at.copy(look).addScaledVector(from, away);
    shot.look.applyMatrix4(this.root.matrixWorld);
    shot.at.applyMatrix4(this.root.matrixWorld);
    pointing.film(dt, shot, 5, 0.72);
    this.kick *= Math.exp(-7 * dt);
    if (!still) {
      camera.rotateZ(-TILT * Math.max(-1, Math.min(1, this.lean)));
      camera.position.x += this.kick * Math.sin(this.time * 71);
      camera.position.y += this.kick * Math.sin(this.time * 83 + 1);
    }
    camera.updateMatrixWorld();
    // The sign has the same size on the screen from every distance.
    this.seen.copy(SIGN_AT).applyMatrix4(this.root.matrixWorld);
    const deep = -this.seen.applyMatrix4(camera.matrixWorldInverse).z;
    sign.size(
      (WIDE_AT_720 / 720) * 2 * deep * Math.tan((camera.fov * Math.PI) / 360),
    );
  }

  // ----------------------------------------------------------------- reading

  hud(): MiniGameHud {
    const [a, b] = this.wins;
    const won = a > b,
      next = NAMES[this.body][this.others];
    return {
      score: `You ${a} : ${b} ${this.name}`,
      status: this.message || 'Click when the ring meets the hands.',
      help: 'Left click (Space) pushes when the ring closes round the hands. Right button (F) holds while the other one pushes; let go in between, holding makes tired. Esc leaves.',
      // The question at the end has numbers of its own.
      keys: this.phase === 'ask' || this.phase === 'done' ? [] : KEYS,
      ...(this.phase === 'ask'
        ? {
            question: {
              text: won
                ? `You won against ${this.name}. A friendly shake of the hand.`
                : `${this.name} was stronger today. Good fight.`,
              options: [
                `${this.name} again`,
                `Now against ${next}`,
                'Enough for today',
              ],
            },
          }
        : {}),
      board: this.panel(),
    };
  }
  private panel(): BoardHud {
    const { round } = this;
    return {
      // Names and strength stand on the sign over the hands.
      players: [],
      actions: [],
      say: this.message,
      state: [
        this.phase,
        this.opponent,
        this.wins.join('-'),
        round.beat.kind,
        (round.beat.at - round.beat.t).toFixed(3),
        round.lean.toFixed(2),
      ].join('|'),
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const { won, played } = this.record;
    return {
      summary: `Arm wrestling: ${won} of ${played} ${played === 1 ? 'match' : 'matches'} won`,
      score: { won, played, best: this.best + 1 },
    };
  }

  dispose() {
    this.banner.hide();
    this.pointing.dispose();
    this.crowd.dispose();
    this.undoCrowd();
    this.undoBody();
    this.players.dispose();
    this.sign.dispose();
    this.glasses.dispose();
    this.ringShape.dispose();
    this.target.material.dispose();
    this.ring.material.dispose();
    this.root.removeFromParent();
  }
}

export const armwrestling: MiniGameDef = {
  id: 'armwrestling',
  title: 'Arm wrestling',
  modes: ORDER.map((id) => ({ id, label: id })),
  start: (ctx, mode) =>
    new ArmSession(ctx, mode in OPPONENTS ? (mode as OpponentId) : 'easy'),
};
