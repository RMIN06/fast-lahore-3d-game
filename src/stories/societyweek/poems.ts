import {
  AdditiveBlending,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { shake } from '../../fx/screen';
import { fxPlay, fxWant } from '../../fx/sound';
import { Pointing } from '../../minigames/free/pointing';
import type { Athlete, Stance } from '../../minigames/sports/athlete';
import type { WorldHud } from '../../minigames/types';
import type { ActName } from '../../realism/acts';
import { playSound } from '../../systems/audio-events';
import { parseTime } from '../../systems/time';
import type { Actor } from '../kit/cast';
import { fixturesAt } from '../kit/places';
import { Props, SIGN, TEXT } from '../kit/props';
import { Bodies, Forge, own, visit } from '../kit/scene';
import type { Script, Stage, Step } from '../kit/stage';
import { Acting, aside, Frame, missionDone, Words } from './club';
import type { Club } from './club';
import type { SocietyData } from './data';
import { BEATS, Line, meets, Mood, NEAR, wordsOf } from './verse';
import type { Answer, Ball, Word } from './verse';

// Open mic in the auditorium: four short poems on a plain duff. A ball hops
// over the words above the rows; the big words are said with Space. The hall
// answers "Wah wah!", or with paper.

/** How far one can step to the side (m). */
const SIDE = 1.45;
const STEP = 3.3;
/** Paper needs this long from the hand to the stage (s). */
const FLIGHT = 1.15;
const MOST = 28;
/** The board with the words: width, height, middle above the floor, distance. */
const BOARD = { w: 6.2, h: 1.2, y: 2.5, z: -3.7 };
const PX = 1400;
const CROWD: readonly (readonly [string, 'male' | 'female'])[] = [
  ['Hamza', 'male'],
  ['Laiba', 'female'],
  ['Usman', 'male'],
  ['Zoya', 'female'],
  ['Bilal', 'male'],
  ['Maham', 'female'],
  ['Fahad', 'male'],
  ['Rida', 'female'],
  ['Arslan', 'male'],
  ['Komal', 'female'],
  ['Shayan', 'male'],
  ['Anum', 'female'],
  ['Waleed', 'male'],
  ['Hina', 'female'],
  ['Kashif', 'male'],
  ['Saba', 'female'],
  ['Omer', 'male'],
  ['Eman', 'female'],
  ['Rehan', 'male'],
  ['Tooba', 'female'],
];

/** Where the duff is played, and where it is held before the body. */
const PARTNER = { x: -2.25, z: -0.55, yaw: -1.7 };
const SKIN = { x: -0.06, y: 1.22, z: -0.37, r: 0.19 };
const striking = (): Stance & { tracks: { handR: number[][] } } => ({
  width: 0.16,
  stagger: 0.1,
  hold: false,
  splay: 0.2,
  tracks: {
    handL: [[0, SKIN.x - 0.03, SKIN.y - SKIN.r, SKIN.z]],
    handR: [[0, SKIN.x, SKIN.y, SKIN.z]],
    elbowL: [[0, -0.8, -0.6, 0.1]],
    elbowR: [[0, 0.8, -0.35, 0.3]],
    curl: [[0, 0.6, 0.1]],
    reach: [[0, 1, 1]], // without it both arms only hang
  },
});
/** How far the hand is from the skin when it is struck at 0, 1, 2 … `last` beats. */
const away = (beats: number, last: number) =>
  Math.sin(
    Math.PI *
      Math.min(
        0.5,
        Math.abs(beats - Math.max(0, Math.min(last, Math.round(beats)))),
      ),
  );

const speaking = (): Stance & {
  tracks: { hip: number[][]; handR: number[][]; spine: number[][] };
} => ({
  width: 0.15,
  stagger: 0.08,
  hold: false,
  splay: 0.2,
  tracks: {
    hip: [[0, 0, 0, 0]],
    spine: [[0, 0.04, 0, 0]],
    // The paper with the poem in the left hand.
    handL: [[0, -0.12, 1.12, -0.3]],
    handR: [[0, 0.3, 1.0, -0.2]],
    elbowL: [[0, -0.8, -0.6, 0.2]],
    elbowR: [[0, 0.8, -0.6, 0.2]],
    curl: [[0, 0.5, 0.15]],
    reach: [[0, 1, 1]],
  },
});

export interface Flying extends Ball {
  slot: number;
  from: Vector3;
  t: number;
  spin: number;
  hit: boolean;
}

/** Where one speaks, facing the rows, and which seats are the best. */
export function stageOf(data: SocietyData) {
  const { place } = data.poems;
  const seats = fixturesAt({ ...place, kind: 'seat' });
  if (!seats.length) throw new Error(`No seats at "${place.label}"`);
  // The rows look at the stage.
  const { yaw } = seats[0]!;
  const ax = -Math.sin(yaw),
    az = -Math.cos(yaw);
  const ahead = (p: readonly number[]) => p[0]! * ax + p[2]! * az,
    across = (p: readonly number[]) => p[0]! * -az + p[2]! * ax;
  const front = Math.max(...seats.map((f) => ahead(f.position)));
  const sides = seats.map((f) => across(f.position));
  const middle = (Math.min(...sides) + Math.max(...sides)) / 2;
  const at = (a: number, c: number): [number, number, number] => [
    ax * a - az * c,
    seats[0]!.position[1],
    az * a + ax * c,
  ];
  const rows = seats
    .map((f) => ({
      f,
      back: front - ahead(f.position),
      side: across(f.position) - middle,
    }))
    .sort(
      (a, b) =>
        a.back * 1.6 + Math.abs(a.side) - (b.back * 1.6 + Math.abs(b.side)),
    );
  return {
    frame: new Frame(at(front + 1.05, middle), yaw + Math.PI),
    seats: rows.map((q) => q.f),
  };
}

export class Poems implements Club {
  help = 'Space says the big word; A D step aside, S ducks';
  readonly mood = new Mood();
  private readonly root = new Group();
  readonly frame: Frame;
  private readonly words: Words;
  private readonly acting: Acting;
  private readonly you: Athlete;
  private readonly pose = speaking();
  /** Holds the duff on the left of the stage. */
  private readonly partner: Athlete;
  private readonly beating = striking();
  /** 0 the hand lies on the skin … 1 far from it. */
  private swing = 1;
  private readonly nimra: Actor;
  private readonly crowd: Actor[] = [];
  private readonly throwers: Actor[] = [];
  readonly mouse: Pointing;
  private view: 'card' | 'stage' | 'end' = 'card';
  private dt = 0;
  private endFor = 0;
  x = 0;
  private vx = 0;
  duck = 0;
  /** What is on the board. */
  private text: { words: Word[]; next: string; title: string } = {
    words: [],
    next: '',
    title: 'Open mic',
  };
  line: Line | undefined;
  /** Seconds since the first beat of the line. */
  t = -9;
  beat = 0.6;
  private poem = 0;
  private lines = 0;
  private gesture = 0;
  readonly balls: Flying[] = [];
  private slot = 0;
  private presses = 0;
  private art: ReturnType<Poems['draw']> | undefined;
  private readonly eye = new Vector3();
  private readonly look = new Vector3();

  constructor(
    private readonly s: Stage,
    private readonly data: SocietyData,
  ) {
    fxWant('societyweek', 'radio');
    const { poems: d } = data;
    const { frame, seats } = stageOf(data);
    this.frame = frame;
    this.words = new Words(s);
    this.acting = new Acting(s);
    s.at(d.day, parseTime(d.time));
    s.cast.names = false;
    s.cast.meets = 0;
    this.root.position.set(...frame.at);
    this.root.rotation.y = frame.yaw;
    s.add(this.root);
    visit(s, frame.at, 26);
    s.shuffle(CROWD)
      .slice(0, d.crowd)
      .forEach(([name, body], i) => {
        const seat = seats[i];
        if (!seat) return;
        const a = s.cast.add({ id: `c${i}`, name, body });
        a.nameless = true;
        a.put([...seat.position], seat.yaw, true);
        this.crowd.push(a);
        const [x, , z] = frame.at;
        // From the first row it would only be handed over.
        if (Math.hypot(seat.position[0] - x, seat.position[2] - z) > 2.2)
          this.throwers.push(a);
      });
    this.nimra = s.cast.add(data.helper);
    this.nimra.put(frame.free(2.15, -0.45, 0.8), frame.yaw);
    this.nimra.face = frame.world(0, 0, -0.6);
    const bodies = new Bodies(s, this.root);
    this.you = bodies.you(this.pose);
    this.you.place(0, 0, 0, 0);
    const { partner: d1 } = d;
    this.partner = bodies.add(d1.id, d1.body, d1.shirt, this.beating);
    this.partner.place(PARTNER.x, 0, PARTNER.z, PARTNER.yaw);
    if (s.drawn) this.art = this.draw();
    this.mouse = new Pointing(s.ctx, {
      press: () => this.speak(),
      key: (code, again) => {
        if (code === 'Space' && !again) this.speak();
        return /^(Space|Key[ASD]|Arrow\w+)$/.test(code);
      },
    });
    s.each((dt) => this.tick(dt));
    s.camera = () => this.film();
    s.onEnd(() => this.mouse.dispose());
  }

  /** Says the next big word: now. */
  speak(): void {
    this.presses += 1;
  }
  hold() {
    this.presses = 0;
  }
  /** What was pressed in the menu is no word of the poem. */
  go() {
    this.presses = 0;
  }

  // ------------------------------------------------------------------ things

  private draw() {
    const { s, root } = this;
    const f = new Forge();
    // Microphone on its stand, low enough to look over.
    f.add(
      'metal',
      new CylinderGeometry(0.13, 0.15, 0.025, 24),
      '#23252c',
      [0.02, 0.0125, -0.5],
    );
    f.add(
      'metal',
      new CylinderGeometry(0.011, 0.011, 1.2, 10),
      '#3a3d46',
      [0.02, 0.61, -0.5],
    );
    f.add(
      'metal',
      new CapsuleGeometry(0.028, 0.09, 6, 16),
      '#1d1f26',
      [0.02, 1.26, -0.45],
      [0.75, 0, 0],
    );
    f.add(
      'metal',
      new SphereGeometry(0.036, 16, 12),
      '#b9bec9',
      [0.02, 1.3, -0.4],
    );
    // Two loudspeakers.
    for (const x of [-2.9, 2.9]) {
      f.add('satin', new BoxGeometry(0.36, 0.95, 0.34), '#22242b', [
        x,
        0.475,
        -0.35,
      ]);
      f.add(
        'satin',
        new CylinderGeometry(0.13, 0.13, 0.02, 24),
        '#3b3e49',
        [x, 0.36, -0.525],
        [Math.PI / 2, 0, 0],
      );
      f.add(
        'satin',
        new CylinderGeometry(0.07, 0.07, 0.02, 24),
        '#3b3e49',
        [x, 0.72, -0.525],
        [Math.PI / 2, 0, 0],
      );
    }
    f.into(s, root);

    // Light on the speaker.
    const glow = (shape: CircleGeometry | ConeGeometry, opacity: number) => {
      const m = own(
        s,
        new Mesh(
          shape,
          new MeshBasicMaterial({
            color: '#ffdca0',
            transparent: true,
            opacity,
            blending: AdditiveBlending,
            depthWrite: false,
            side: DoubleSide,
          }),
        ),
      );
      root.add(m);
      return m;
    };
    const pool = glow(new CircleGeometry(0.95, 40), 0.2);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.012;

    const props = new Props(s);
    root.add(props.group);
    const board = props.picture(
      BOARD.w,
      BOARD.h,
      PX,
      (g, w, h) => this.paint(g, w, h),
      { lit: true },
    );
    // Read from the stage: it looks at the speaker.
    board.mesh.position.set(0, BOARD.y, BOARD.z);
    const frame = props.box(
      [BOARD.w + 0.12, BOARD.h + 0.12, 0.04],
      [0, BOARD.y, BOARD.z - 0.03],
      '#7a3b69',
    );
    frame.castShadow = false;
    const ball = own(
      s,
      new Mesh(
        new SphereGeometry(0.075, 20, 14),
        new MeshBasicMaterial({ color: '#ff7a2e', toneMapped: false }),
      ),
    );
    // Always in front of the board.
    ball.material.depthTest = false;
    ball.material.transparent = true;
    ball.renderOrder = 9;
    root.add(ball);
    // The duff: a wooden ring with a pale skin, seen from its right side.
    const duff = new Group();
    const ring = new Forge();
    ring.add(
      'satin',
      new CylinderGeometry(SKIN.r, SKIN.r, 0.055, 40, 1, true),
      '#8a4b24',
      [0, 0, 0],
      [0, 0, Math.PI / 2],
    );
    ring.add(
      'satin',
      new CylinderGeometry(SKIN.r * 0.975, SKIN.r * 0.975, 0.02, 40),
      '#efdfbd',
      [0.016, 0, 0],
      [0, 0, Math.PI / 2],
    );
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      ring.add('metal', new SphereGeometry(0.008, 8, 6), '#c9a24a', [
        0,
        Math.sin(a) * SKIN.r,
        Math.cos(a) * SKIN.r,
      ]);
    }
    ring.into(s, duff);
    duff.rotation.y = PARTNER.yaw + 0.2;
    root.add(duff);
    // The poem in the hand.
    const page = props.picture(0.15, 0.21, 96, (g, w, h) => {
      g.fillStyle = '#fbf8ef';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#5a6076';
      for (let i = 0; i < 9; i += 1)
        g.fillRect(12, 14 + i * 13, w - 24 - (i % 3) * 13, 3);
    });
    (page.mesh.material as MeshStandardMaterial).side = DoubleSide;

    const paper = own(
      s,
      new InstancedMesh(
        crumple(),
        new MeshStandardMaterial({
          color: '#f6f2e6',
          roughness: 0.95,
          flatShading: true,
        }),
        MOST,
      ),
    );
    const shade = own(
      s,
      new InstancedMesh(
        new CircleGeometry(0.34, 24).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: '#c0392b',
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
        MOST,
      ),
    );
    const none = new Matrix4().makeScale(0, 0, 0);
    for (const m of [paper, shade]) {
      m.frustumCulled = false;
      for (let i = 0; i < MOST; i += 1) m.setMatrixAt(i, none);
      root.add(m);
    }
    const shoe = new Forge();
    shoe.add(
      'satin',
      new CapsuleGeometry(0.045, 0.16, 6, 14),
      '#6b4128',
      [0, 0.05, 0],
      [Math.PI / 2, 0, 0],
      [1, 1, 0.9],
    );
    shoe.add(
      'matte',
      new BoxGeometry(0.095, 0.02, 0.27),
      '#2b211b',
      [0, 0.01, 0],
    );
    const [one] = shoe.into(s, root);
    one!.visible = false;
    return {
      board,
      frame,
      ball,
      duff,
      page: page.mesh,
      paper,
      shade,
      shoe: one!,
    };
  }

  /** The board: the line in big letters, the next one small. */
  private paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const { text, line } = this;
    g.fillStyle = '#1b1430';
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    this.ends.length = 0;
    if (!text.words.length) {
      g.textAlign = 'center';
      g.fillStyle = '#ffd37a';
      g.font = `700 92px ${SIGN}`;
      g.fillText(text.title, w / 2, h * 0.42, w * 0.92);
      g.fillStyle = '#b9aed1';
      g.font = `400 40px ${TEXT}`;
      g.fillText(text.next, w / 2, h * 0.78, w * 0.92);
      return;
    }
    let size = 86;
    const all = text.words.map((q) => q.text).join(' ');
    g.font = `700 ${size}px ${SIGN}`;
    const long = g.measureText(all).width;
    if (long > w * 0.93) size *= (w * 0.93) / long;
    g.font = `700 ${size}px ${SIGN}`;
    g.textAlign = 'left';
    let x = (w - g.measureText(all).width) / 2;
    const y = h * 0.52;
    const gap = g.measureText(' ').width;
    for (const q of text.words) {
      const said = q.big && line ? line.said[Math.round(q.at)] : undefined;
      const parts: [string, boolean][] = q.big
        ? [
            [q.text.slice(0, q.big[0]), false],
            [q.text.slice(...q.big), true],
            [q.text.slice(q.big[1]), false],
          ]
        : [[q.text, false]];
      const begin = x;
      let middle = x + g.measureText(q.text).width / 2;
      for (const [part, big] of parts) {
        if (!part) continue;
        const long_ = g.measureText(part).width;
        g.fillStyle = !big
          ? '#d8d0ea'
          : said === 'on'
            ? '#5fe08a'
            : said === 'near'
              ? '#c8e87a'
              : said === 'missed'
                ? '#e2604a'
                : '#ffb35c';
        g.fillText(part, x, y);
        if (big) {
          middle = x + long_ / 2;
          g.fillRect(x, y + size * 0.5, long_, 7);
        }
        x += long_;
      }
      x = begin + g.measureText(q.text).width + gap;
      this.ends.push(middle / w - 0.5);
    }
    g.textAlign = 'center';
    g.fillStyle = '#9d92b8';
    g.font = `400 36px ${TEXT}`;
    g.fillText(text.next, w / 2, h * 0.88, w * 0.92);
  }
  /** Middle of every word across the board (−.5….5). */
  private readonly ends: number[] = [];

  private write(line: string, next: string) {
    this.text = {
      words: wordsOf(line),
      next: next.replaceAll('*', ''),
      title: '',
    };
    this.art?.board.redraw();
  }
  private title(title: string, next: string) {
    this.text = { words: [], next, title };
    this.art?.board.redraw();
  }

  // ------------------------------------------------------------------ paper

  private throw_(low = false, x = this.x) {
    const from = this.s.pick(this.throwers);
    const [px, , pz] = from.position;
    const { at, yaw } = this.frame;
    const c = Math.cos(yaw),
      n = Math.sin(yaw);
    const dx = px - at[0],
      dz = pz - at[2];
    this.acting.play(from, 'study.raise', 0.9);
    this.balls.push({
      slot: this.slot,
      from: new Vector3(c * dx - n * dz, 1.35, n * dx + c * dz),
      x: Math.max(-SIDE, Math.min(SIDE, x + (this.s.random() - 0.5) * 0.2)),
      low,
      t: 0,
      spin: this.s.random() * 9,
      hit: false,
    });
    this.slot = (this.slot + 1) % MOST;
    fxPlay('fx-societyweek-ball', { at: from.position, rate: low ? 0.7 : 1 });
  }

  private readonly m4 = new Matrix4();
  private readonly at = new Vector3();
  private readonly q = new Quaternion();
  private readonly size = new Vector3();
  private readonly axis = new Vector3(0.6, 0.7, 0.3).normalize();

  private fly(dt: number) {
    const { art, balls, landed, at, size } = this;
    for (let i = balls.length - 1; i >= 0; i -= 1) {
      const b = balls[i]!;
      b.t += dt;
      const k = Math.min(1, b.t / FLIGHT);
      // To the speaker in an arc.
      at.lerpVectors(b.from, size.set(b.x, b.low ? 0.75 : 1.5, 0), k);
      at.y += Math.sin(k * Math.PI) * 0.75;
      this.show(b, at, k);
      if (k < 1) continue;
      b.hit = meets(b, this.x, this.duck);
      if (b.hit) {
        this.mood.hit();
        fxPlay('fx-societyweek-bonk');
        shake(0.14, 0.25);
        this.words.say('Right on the head', 'bad', 1.1);
      } else {
        this.missed += 1;
        this.words.say(this.duck > 0.5 ? 'Over you!' : 'Missed!', 'good', 0.9);
      }
      fxPlay(b.low ? 'fx-societyweek-shoe' : 'fx-societyweek-land', {
        delay: b.low ? 0.38 : 0.55,
        gain: 0.8,
      });
      b.t = 0;
      balls.splice(i, 1);
      landed.push(b);
    }
    // Down to the floor: behind the speaker, or back from the head.
    for (let i = landed.length - 1; i >= 0; i -= 1) {
      const b = landed[i]!;
      b.t += dt;
      const u = Math.min(1, b.t);
      at.set(
        b.x + ((b.spin % 1) - 0.5) * 0.7 * u,
        Math.max(b.low ? 0.03 : 0.07, (b.low ? 0.75 : 1.5) - 4.6 * u * u),
        (b.hit ? -0.55 : 0.8) * u,
      );
      this.show(b, at, 1);
      if (u >= 1) landed.splice(i, 1);
    }
    if (art)
      art.paper.instanceMatrix.needsUpdate =
        art.shade.instanceMatrix.needsUpdate = true;
  }
  private readonly landed: Flying[] = [];
  private missed = 0;

  private show(b: Flying, at: Vector3, k: number) {
    const { art, m4, q, size } = this;
    if (!art) return;
    q.setFromAxisAngle(
      this.axis,
      b.spin + (k < 1 ? k * FLIGHT : FLIGHT + b.t) * 8,
    );
    if (b.low) {
      art.shoe.visible = true;
      art.shoe.position.copy(at);
      art.shoe.quaternion.copy(q);
    } else art.paper.setMatrixAt(b.slot, m4.compose(at, q, size.setScalar(1)));
    // The mark on the floor grows until it is there.
    q.identity();
    size.setScalar(k < 1 ? 0.25 + 0.75 * k : 0);
    art.shade.setMatrixAt(b.slot, m4.compose(at.set(b.x, 0.02, 0), q, size));
  }

  // ------------------------------------------------------------------- frame

  private tick(dt: number) {
    this.dt = dt;
    const { you, art, pose } = this;
    this.gesture = Math.max(0, this.gesture - dt * 2.6);
    const hip = pose.tracks.hip[0]!,
      hand = pose.tracks.handR[0]!,
      spine = pose.tracks.spine[0]!;
    hip[2] = -0.36 * this.duck;
    hip[3] = 0.1 * this.duck;
    spine[1] = 0.04 + 0.62 * this.duck;
    const g = this.gesture * (2 - this.gesture);
    hand[1] = 0.3 + 0.16 * g;
    hand[2] = 1.0 + 0.5 * g - 0.25 * this.duck;
    hand[3] = -0.22 - 0.16 * g;
    you.look.set(this.x * 0.5, 1.5, -5);
    if (art) {
      you.at.x = this.x;
      you.vx = this.vx;
      you.update(dt);
      you.palm(0, this.at);
      art.page.position.copy(this.at).add(this.size.set(0.03, 0.07, 0.0));
      art.page.rotation.set(-0.5, 0.15, 0);
      this.hop(art.ball);
      // Read only from the stage; from the rows its back would hide everything.
      if (this.view === 'end')
        art.board.mesh.visible = art.frame.visible = art.ball.visible = false;
      this.play(dt, art.duff);
    }
  }

  /** The hand of the partner comes down exactly on the beat. */
  private play(dt: number, duff: Group) {
    const hand = this.beating.tracks.handR[0]!;
    const out = 0.03 + 0.2 * this.swing;
    hand[1] = SKIN.x + 0.93 * out;
    hand[2] = SKIN.y + 0.12 * out;
    hand[3] = SKIN.z - 0.2 * out;
    const { partner } = this;
    partner.look.set(this.x, 1.5, 0.2);
    partner.update(dt);
    partner.palm(0, this.at);
    duff.position.copy(this.at);
    duff.position.y += SKIN.r;
    // The skin gives a little.
    duff.scale.setScalar(1 + 0.05 * Math.max(0, 1 - this.swing * 4));
  }

  /** The ball hops from word to word and lands exactly when it is said. */
  private hop(ball: Mesh) {
    const { words } = this.text;
    ball.visible = words.length > 0;
    if (!words.length || this.ends.length < words.length) return;
    const now = this.t / this.beat;
    let i = -1;
    while (i + 1 < words.length && words[i + 1]!.at <= now) i += 1;
    const a = words[Math.max(0, i)]!,
      b = words[Math.min(words.length - 1, i + 1)]!;
    const from = i < 0 ? a.at - 1 : a.at;
    const to = i < 0 ? a.at : b.at;
    const k =
      to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : 1;
    const x0 = i < 0 ? this.ends[0]! - 0.06 : this.ends[i]!,
      x1 = this.ends[Math.min(words.length - 1, i + 1)]!;
    const high = 0.06 + 0.2 * Math.min(1, to - from);
    ball.position.set(
      (x0 + (x1 - x0) * k) * BOARD.w,
      BOARD.y + 0.3 + 4 * k * (1 - k) * high,
      BOARD.z + 0.12,
    );
    const flat = k < 0.12 || k > 0.92 ? 0.8 : 1;
    ball.scale.set(2 - flat, flat, 1);
  }

  private film() {
    const { eye, look, view } = this;
    let fov = 60,
      rate = 4;
    if (view === 'card') {
      const t = Math.sin(this.s.clock * 0.2);
      eye.set(1.9 + t * 0.4, 1.75, -3.3);
      look.set(-0.5, 1.2, 0.2);
      fov = 58;
      aside(eye, look, -0.5);
    } else if (view === 'stage') {
      eye.set(this.x * 0.55, 2.02, 2.2);
      look.set(this.x * 0.35, 1.72, -4);
      fov = 62;
      rate = 6;
    } else {
      this.endFor += this.dt;
      const k = Math.min(1, this.endFor / 6);
      eye.set(-1.9 + k * 1.2, 1.95 + k * 0.15, -4.4 + k * 0.5);
      look.set(0.1, 1.15, 0);
      fov = 58;
      rate = 2.4;
    }
    eye.set(...this.frame.world(eye.x, eye.y, eye.z));
    look.set(...this.frame.world(look.x, look.y, look.z));
    this.mouse.film(
      this.dt,
      { at: eye, look, fov },
      rate,
      view === 'stage' ? 1.02 : 0,
    );
  }

  // ------------------------------------------------------------------ people

  private many(acts: readonly ActName[], share: number, seconds = 2) {
    for (const a of this.crowd)
      if (this.s.random() < share && !this.acting.busy(a))
        this.acting.play(a, this.s.pick(acts), seconds, this.s.random() * 0.25);
  }
  private somebody(list: readonly string[], seconds = 2.2) {
    const near = this.crowd.slice(0, 8);
    this.s.pick(near).remark(this.s.pick(list), seconds);
  }

  private answer(a: Answer) {
    const { mood, data, s } = this;
    const at = this.frame.world(0, 1.2, -3);
    if (a === 'wah') {
      fxPlay('fx-societyweek-wah', {
        at,
        gain: 0.9 + 0.12 * Math.min(4, mood.row),
      });
      this.words.say(
        mood.row > 2 ? `Wah wah! ${mood.row} in a row` : 'Wah wah!',
        'good',
        1.5,
      );
      this.many(['crowd.sitCheer', 'crowd.sitApplaud'], 0.45 + 0.13 * mood.row);
      if (mood.row > 1)
        fxPlay('fx-radio-applause', { at, gain: 0.4, delay: 0.3 });
      if (s.random() < 0.6) this.somebody(data.poems.good);
    } else {
      fxPlay('fx-societyweek-mutter', { at });
      this.words.say(
        a === 'hm' ? 'Hmm…' : 'Paper!',
        a === 'hm' ? 'plain' : 'bad',
        1.2,
      );
      this.many(['crowd.sitOhNo', 'social.sitLaugh'], a === 'hm' ? 0.25 : 0.6);
      this.somebody(data.poems.bad);
    }
  }

  // ------------------------------------------------------------------ script

  /** Steps, ducking and flying paper; runs in every step of the game. */
  private move(dt: number) {
    const { held } = this.mouse;
    const side =
      (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) -
      (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
    const down = held.has('KeyS') || held.has('ArrowDown');
    this.duck += ((down ? 1 : 0) - this.duck) * Math.min(1, dt * 13);
    this.vx +=
      (side * STEP * (1 - 0.5 * this.duck) - this.vx) * Math.min(1, dt * 14);
    const x = Math.max(-SIDE, Math.min(SIDE, this.x + this.vx * dt));
    if (x !== this.x + this.vx * dt) this.vx = 0;
    this.x = x;
    this.fly(dt);
  }

  /** The duff: open on one and three of the poem, at the rim while the hall answers. */
  private duff(i: number) {
    const at = this.frame.world(PARTNER.x, 1.2, PARTNER.z);
    fxPlay(
      i < BEATS && i % 2 === 0 ? 'fx-societyweek-dum' : 'fx-societyweek-tak',
      {
        at,
        gain: i < BEATS ? 1 : 0.6,
      },
    );
    if (!this.acting.busy(this.nimra))
      this.acting.play(this.nimra, 'social.clap', 1.2);
  }

  private *say_(text: string, next: string, first: boolean): Step {
    const { s, beat, mood } = this;
    this.write(text, next);
    const line = (this.line = new Line(beat));
    this.t = -beat * 1.5;
    this.presses = 0;
    let struck = -1,
      answered = false,
      end = beat * (BEATS * 2 - 1.5);
    while (this.t < end || this.balls.length) {
      const dt = yield;
      this.t += dt;
      const { t } = this;
      this.swing = away(t / beat, BEATS * 2 - 2);
      while (struck < BEATS * 2 - 2 && t >= (struck + 1) * beat) {
        struck += 1;
        this.duff(struck);
      }
      while (this.presses > 0) {
        this.presses -= 1;
        if (answered) continue;
        const said = line.press(t);
        this.gesture = 1;
        if (said === 'extra') fxPlay('fx-societyweek-sheet', { rate: 0.8 });
        else {
          fxPlay('fx-societyweek-word', {
            gain: said === 'on' ? 1.1 : 0.8,
            rate: said === 'on' ? 1 : 0.92,
          });
          this.art?.board.redraw();
        }
      }
      if (line.late(t)) {
        this.art?.board.redraw();
        if (s.random() < 0.3) playSound('cough-low', { strength: 0.5 });
      }
      if (!answered && t > (BEATS - 1) * beat + NEAR) {
        answered = true;
        const a = mood.hear(line.worth);
        this.lines += 1;
        this.answer(a);
        if (a === 'paper') {
          const n = mood.now < 0.3 ? 3 : 2;
          for (let i = 0; i < n; i += 1) this.later.push(0.25 + i * 0.75);
          end += n * 0.55 + 0.5;
        }
        // One of them throws whatever he hears.
        else if (this.lines === 2 || (this.poem > 1 && this.lines % 3 === 0)) {
          this.later.push(0.2);
          end += 0.4;
        }
      }
      for (let i = this.later.length - 1; i >= 0; i -= 1) {
        const left = this.later[i]! - dt;
        if (left > 0) this.later[i] = left;
        else {
          this.later.splice(i, 1);
          this.throw_();
        }
      }
      s.goal = this.balls.length
        ? 'Paper! Step aside with A D, or duck with S'
        : answered
          ? 'Breathe. The next line comes'
          : first
            ? 'Press Space when the ball lands on an orange word'
            : 'Space on the orange words';
      this.move(dt);
    }
    this.line = undefined;
  }
  private readonly later: number[] = [];

  *play_(): Script {
    const { s, data, mood, frame } = this;
    s.goal = 'They are waiting for you';
    this.title('Open mic', 'Four poems. One duff. No mercy.');
    yield; // the card
    this.view = 'stage';
    const { poems } = data.poems;
    this.nimra.remark('Our next poet! Be kind. Or be quick.', 3.2);
    fxPlay('fx-radio-applause', { gain: 0.5 });
    this.many(['crowd.sitApplaud'], 0.7, 2.4);
    for (this.poem = 0; this.poem < poems.length; this.poem += 1) {
      const poem = poems[this.poem]!;
      this.beat = 60 / poem.beat;
      this.title(
        poem.title,
        this.poem
          ? this.poem === poems.length - 1
            ? 'The last one. Faster.'
            : 'A little faster'
          : 'Say the orange words on the beat',
      );
      s.goal = this.poem
        ? 'The next poem'
        : 'Listen to the duff: that is your time';
      for (let t = 0; t < 1.5;) {
        const dt = yield;
        t += dt;
        this.move(dt);
      }
      // Four beats to count in.
      this.presses = 0;
      for (let i = 0; i < BEATS; i += 1) {
        this.duff(i % 2 ? BEATS : 0);
        for (let t = 0; t < this.beat;) {
          const dt = yield;
          t += dt;
          this.move(dt);
        }
      }
      for (let i = 0; i < poem.lines.length; i += 1)
        yield* this.say_(
          poem.lines[i]!,
          poem.lines[i + 1] ?? '',
          this.poem === 0 && i < 2,
        );
      if (this.poem < poems.length - 1) {
        this.many(['crowd.sitApplaud'], mood.now, 1.8);
        fxPlay('fx-radio-applause', { gain: 0.25 + mood.now * 0.5 });
      }
    }
    // What the hall thinks of it.
    const { stars } = mood;
    this.title(
      stars === 3
        ? 'WAH WAH!'
        : stars === 2
          ? 'Not bad at all'
          : 'Thank you. Please stop.',
      '',
    );
    if (stars === 1) {
      s.goal = 'Something bigger is coming: step aside!';
      this.words.say('A shoe!', 'bad', 1.4);
      this.throw_(true);
      while (this.balls.length) this.move(yield);
      for (let t = 0; t < 1.2;) {
        const dt = yield;
        t += dt;
        this.move(dt);
      }
    }
    this.view = 'end';
    s.goal = stars === 3 ? 'They want more' : 'That was your evening';
    const at = frame.world(0, 1.2, -3);
    fxPlay('fx-radio-applause', { at, gain: stars === 1 ? 0.3 : 1 });
    if (stars === 3) {
      fxPlay('fx-societyweek-wah', { at, gain: 1.2 });
      fxPlay('fx-societyweek-wah', { at, gain: 1.1, delay: 1.7 });
    }
    this.gesture = 1;
    for (const a of this.crowd)
      this.acting.play(
        a,
        stars === 1
          ? 'social.sitLaugh'
          : s.pick(['crowd.sitCheer', 'crowd.sitApplaud']),
        5,
        s.random() * 0.4,
      );
    this.acting.play(this.nimra, 'crowd.applaud', 5);
    this.nimra.remark(
      stars === 3
        ? 'Who wrote this? YOU?'
        : stars === 2
          ? 'I liked the pauses.'
          : 'The shoe is a left one. Keep it.',
      5,
    );
    for (let t = 0; t < 5;) {
      const dt = yield;
      t += dt;
      this.move(dt);
      if (stars > 1)
        this.gesture = Math.max(this.gesture, 0.7 + 0.3 * Math.sin(t * 6));
    }
    missionDone();
    return {
      summary:
        stars === 3
          ? 'The whole hall says wah wah. The fan of room five is famous now.'
          : stars === 2
            ? 'They clapped, and most of them meant it.'
            : 'You own one shoe and a lot of paper.',
      score: {
        wahs: mood.wahs,
        row: mood.best,
        stars,
      },
      details: [
        `Lines they liked: ${mood.wahs} of ${this.lines}`,
        `Best row: ${mood.best}`,
        `Paper on your head: ${mood.hits}, missed you: ${this.missed}`,
      ],
    };
  }

  // --------------------------------------------------------------------- hud

  score() {
    return `${this.mood.wahs} wah wah`;
  }
  status() {
    const { poems } = this.data.poems;
    return this.view === 'card'
      ? 'The hall is full'
      : `Poem ${Math.min(this.poem + 1, poems.length)} of ${poems.length}`;
  }
  keys(): ReturnType<Club['keys']> {
    if (this.view !== 'stage') return [];
    // Paper is in the air, or an arm is already up.
    if (this.balls.length || this.later.length)
      return [
        ['A D', 'step aside'],
        // A shoe comes low.
        ...(this.balls.some((b) => b.low) ? [] : ([['S', 'duck']] as const)),
      ];
    return [['Space', 'say the orange word']];
  }
  world(): WorldHud {
    const { mood, line } = this;
    return {
      meters: [
        {
          label: 'The hall',
          value: mood.now,
          tone: mood.now > 0.7 ? 'good' : mood.now > 0.35 ? 'plain' : 'bad',
          note:
            mood.now > 0.7
              ? 'loves you'
              : mood.now > 0.35
                ? 'listens'
                : 'holds paper',
        },
      ],
      ...(this.words.now ? { flash: this.words.now } : {}),
      low: true,
      state: [
        this.view,
        this.poem,
        this.lines,
        line ? this.t.toFixed(3) : '-',
        this.beat.toFixed(3),
        this.balls.length,
        this.x.toFixed(2),
        mood.hits,
      ].join(' '),
    };
  }
}

/** A sheet that was angry. */
function crumple() {
  const g = new IcosahedronGeometry(0.075, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const a = Math.sin(p.getX(i) * 311 + p.getY(i) * 173 + p.getZ(i) * 97);
    const k = 0.86 + 0.2 * a;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}
