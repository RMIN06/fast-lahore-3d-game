import * as THREE from 'three';
import { useAppStore } from '../../state/app-store';
import { npcCurtain } from '../../state/npc-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { DEFAULT_AVATAR } from '../../systems/save';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { drawKey, hideBody, Tag } from '../free/tag';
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
import { handsAt, turnOf, Wrestler } from './wrestlers';

// Arm wrestling at the table beside the gym. The rules are in rules.ts, the
// two bodies in wrestlers.ts; here are the rings, the camera and the words.
// Men wrestle with men and women with women. Nothing is ever at stake.

const ORDER: readonly OpponentId[] = ['easy', 'medium', 'strong'];
/** Invented students. */
const NAMES = {
  male: { easy: 'Zain', medium: 'Danish', strong: 'Usman' },
  female: { easy: 'Hira', medium: 'Noor', strong: 'Areeba' },
} as const;
const SHIRTS = { easy: '#4d7fa8', medium: '#7a5b3a', strong: '#3c4a3f' };

const VIEW = {
  // Over the right shoulder: the heads are to the left of the line to the hands.
  at: new THREE.Vector3(0.5, 1.7, 1.12),
  look: new THREE.Vector3(0, 1.1, -0.14),
  fov: 52,
};
const RING = 0.17,
  WIDE = 0.42;
const WORDS: Record<Hit, string> = {
  perfect: 'Exactly right!',
  good: 'Good push.',
  early: 'Too early.',
  late: 'Too late.',
};
const WHITE = new THREE.Color('#ffffff'),
  GREEN = new THREE.Color('#7dff9b'),
  AMBER = new THREE.Color('#ffb347'),
  RED = new THREE.Color('#ff5a4a');

/** Two keys for the whole match: which one is wanted stands over the hands. */
const KEYS = [
  ['Left click / Space', 'push on green'],
  ['Hold right mouse / F', 'block the push'],
] as const;

/** Longest wait for a body that is still being downloaded (s). */
const PATIENCE = 20;
const HANDS = 'Hands together. Elbows stay on the pads.';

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
  private readonly root = new THREE.Group();
  private readonly marks = new THREE.Group();
  private readonly players = new Players();
  private readonly you: Wrestler;
  private other: Wrestler;
  private readonly body: 'male' | 'female';
  private readonly pointing: Pointing;
  private readonly undoBody: () => void;
  private readonly undoCrowd: () => void;
  private readonly crowd: Watchers;
  private readonly ringShape = new THREE.RingGeometry(0.93, 1, 72);
  private readonly target: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly ring: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly key = new Tag(300, 64, 0.42, 32);
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: VIEW.fov,
  };
  private readonly hands = new THREE.Vector3();
  private readonly seen = new THREE.Vector3();
  private readonly eyes = new THREE.Vector3();
  private readonly back = new THREE.Quaternion();
  private readonly held = { mouse: false, key: false };
  private lean = 0;
  private t = 0;
  private time = 0;
  private stamp = 0;
  private flash = 0;
  private message = '';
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
      places('armwrestling', {
        ...venue,
        center: [at[0], at[2]],
        y: at[1],
        edge: [],
      }),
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
    this.root.add(this.marks, this.key.sprite);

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

  private get name() {
    return NAMES[this.body][this.opponent];
  }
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
  private next() {
    this.round = new Round(OPPONENTS[this.opponent], this.ctx.random);
    this.phase = 'ready';
    this.t = 0;
    this.message = HANDS;
  }
  /** Another match, perhaps against somebody else. */
  private challenge(id: OpponentId) {
    if (id !== this.opponent) {
      this.root.remove(this.other.athlete.root);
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
  private tell(hit: Hit) {
    this.round.last = undefined;
    this.message = WORDS[hit];
    this.flash = 1;
    const well = hit === 'perfect' || hit === 'good';
    this.sound(well ? 'ball-catch' : 'ui-error', hit === 'perfect' ? 0.9 : 0.5);
  }
  private keyDown(code: string, again: boolean) {
    if (code === 'Space' || code === 'Enter') {
      if (!again) this.push();
      return true;
    }
    return code === 'KeyF' || code.startsWith('Shift');
  }
  private get holding() {
    const { held } = this.pointing;
    return (
      this.held.mouse ||
      held.has('KeyF') ||
      held.has('ShiftLeft') ||
      held.has('ShiftRight')
    );
  }

  private sound(id: SoundId, strength: number) {
    const { x, y, z } = this.root.position;
    playSound(id, { at: [x, y + 1, z], strength });
  }

  update(dt: number) {
    const { input } = this.ctx;
    this.stamp = performance.now();
    this.time += dt;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt * 2.5);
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
    else if (this.phase === 'down' && this.t > 2) {
      if (Math.max(...this.wins) >= ROUNDS_TO_WIN) this.phase = 'ask';
      else this.next();
    } else if (this.phase === 'ask' && chosen) this.choose(chosen);
    this.draw(dt);
    this.film(dt);
  }

  private play(dt: number) {
    const { round } = this;
    round.update(dt, this.holding);
    if (round.last) this.tell(round.last);
    if (round.beat !== this.beat) {
      this.beat = round.beat;
      if (round.beat.kind === 'hold') {
        this.message = `${this.name} is about to push: hold!`;
        this.sound('go-tick', 0.6);
      } else if (round.beat.kind === 'push') this.message = '';
    }
    if (round.attacked && !this.wasAttacked) this.sound('swing', 0.5);
    this.wasAttacked = round.attacked;
    if (!round.winner) return;
    const won = round.winner > 0;
    this.wins[won ? 0 : 1] += 1;
    this.crowd.react(won ? 0 : 1, true);
    this.phase = 'down';
    this.t = 0;
    this.message = won ? 'Down! Your round.' : `Down. ${this.name}’s round.`;
    this.sound('desk-slap', 0.8);
    if (Math.max(...this.wins) < ROUNDS_TO_WIN) return;
    this.record.played += 1;
    if (won) {
      this.record.won += 1;
      this.best = Math.max(this.best, ORDER.indexOf(this.opponent));
    }
    playSound(won ? 'well-done' : 'too-bad', { strength: 0.6 });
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

  private draw(dt: number) {
    const { round, phase, hands } = this;
    const want = phase === 'ask' ? 0 : round.lean;
    const k = dt ? 1 - Math.exp(-dt * (phase === 'down' ? 16 : 9)) : 1;
    this.lean += (want - this.lean) * k;
    const busy = phase === 'play' ? (round.attacked ? 1 : 0.45) : 0;
    const shake =
      busy *
      0.012 *
      (Math.sin(this.time * 41) + 0.6 * Math.sin(this.time * 67));
    const turn =
      (phase === 'down'
        ? turnOf(Math.sign(round.lean)) * Math.abs(this.lean)
        : turnOf(Math.min(0.999, Math.max(-0.999, this.lean)))) + shake;
    handsAt(turn, hands);
    this.eyes.set(0.17, 1.27, -0.55);
    this.you.update(dt, turn, this.holding ? 1 : busy, hands);
    this.eyes.set(-0.17, 1.3, 0.6);
    this.other.update(
      dt,
      turn,
      busy,
      round.attacked || phase === 'ask' ? this.eyes : hands,
    );
    this.crowd.update(
      dt,
      this.seen.copy(hands).applyMatrix4(this.root.matrixWorld),
    );
    this.rings();
  }

  private rings() {
    const { round, target, ring, marks, key, phase } = this;
    const { beat, opponent: o } = round;
    const on = phase === 'play' && beat.kind !== 'rest';
    marks.visible = on;
    key.sprite.visible = on;
    marks.position.copy(this.hands);
    // Rings look at the camera.
    marks.quaternion.copy(this.back).multiply(this.pointing.camera.quaternion);
    key.sprite.position.copy(this.hands);
    key.sprite.position.y += 0.33;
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
      key.draw('push', (c) => drawKey(c, 300, 64, 'Left click', 'push', false));
      return;
    }
    // The opponent pushes: a full ring that gets smaller while it lasts.
    const now = round.attacked;
    const left = now ? 1 - (beat.t - beat.at) / o.seconds : 1;
    target.material.color.copy(now ? RED : AMBER);
    ring.material.color.copy(this.holding ? GREEN : now ? RED : AMBER);
    ring.visible = true;
    ring.scale.setScalar(
      RING * (1.15 + 0.6 * left) + (now ? 0 : 0.015 * Math.sin(this.time * 18)),
    );
    const lit = this.holding;
    key.draw(lit ? 'holds' : 'hold', (c) =>
      drawKey(c, 300, 64, 'Right button', 'hold', lit),
    );
  }

  private film(dt: number) {
    this.shot.at.copy(VIEW.at).applyMatrix4(this.root.matrixWorld);
    this.shot.look.copy(VIEW.look).applyMatrix4(this.root.matrixWorld);
    this.pointing.film(dt, this.shot, 4, 0.55);
  }

  // ----------------------------------------------------------------- reading

  hud(): MiniGameHud {
    const [a, b] = this.wins;
    const won = a > b,
      next = NAMES[this.body][this.others];
    return {
      score: `You ${a} – ${b} ${this.name}`,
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
    const percent = Math.round(round.strength * 100);
    return {
      players: [
        {
          name: 'You',
          note: `strength ${percent} %`,
          color: '#8c2f2f',
          active: round.beat.kind === 'push',
        },
        {
          name: this.name,
          note: { easy: 'easy', medium: 'medium', strong: 'strong' }[
            this.opponent
          ],
          color: SHIRTS[this.opponent],
          active: round.beat.kind === 'hold',
        },
      ],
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
    this.pointing.dispose();
    this.crowd.dispose();
    this.undoCrowd();
    this.undoBody();
    this.players.dispose();
    this.key.dispose();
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
