import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Ray } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { WorldHud } from '../../minigames/types';
import { Pointing } from '../../minigames/free/pointing';
import type { Athlete, Stance } from '../../minigames/sports/athlete';
import type { ActName } from '../../realism/acts';
import { parseTime } from '../../systems/time';
import { FAIR } from '../../systems/weather';
import { npcLook } from '../../world/npc-meshes';
import type { Actor } from '../kit/cast';
import { groundAt, isClear, isPrayerPlace } from '../kit/ground';
import { spotOf } from '../kit/places';
import { Props, SIGN } from '../kit/props';
import { Bodies, Forge, own, visit } from '../kit/scene';
import type { Script, Stage, Step } from '../kit/stage';
import { Acting, Frame, missionDone, Words } from './club';
import type { Club } from './club';
import type { SocietyData } from './data';
import {
  craftOf,
  creaseOf,
  DART,
  find,
  fold,
  LONG,
  REACH,
  SHARP,
  sheet,
} from './fold';
import type { Craft, Crease, P2, Piece } from './fold';
import { distance, glide, launch, power } from './glide';
import type { Air, Plane, Warm } from './glide';
import { bend, dart, quiz, Sheet } from './sheet';

// Paper planes on the cricket ground: fold an old quiz with the mouse, throw it
// and fly along behind it. Three throws each, against two others.

const THROWS = 3;
/** The table one folds on: where its top is (scene frame, metres). */
const TABLE = new Vector3(-2.7, 0.762, 0.35);
/** Warm air: the samosa pan, and the tea stall behind it. */
const WARM: readonly Warm[] = [
  { x: -4.6, z: -17, r: 3, up: 2.5 },
  { x: 4.4, z: -31, r: 3.2, up: 2.7 },
];
const UMPIRE = { x: 0.9, z: -25 };
const GOOD = 0.7,
  TOO_MUCH = 0.88;
/** Shorter than this the button was only clicked (s). */
const TAP = 0.2;
const COLOURS = { you: '#f4f0e2', saad: '#d9594c', iqra: '#f0b93a' } as const;
type Who = keyof typeof COLOURS;
/** Saad wears the colour of his plane: in blue he looked like the player's twin. */
const inRed = (who: { name: string; body: 'male' | 'female' }) => {
  const { body, look, key } = npcLook({
    id: `story:${who.name}`,
    archetype: 'student',
    body: who.body,
    spawn: [0, 0, 0],
    spawnAt: 0,
    activities: [],
  });
  const outfitColor = '#a8473c';
  return { body, look: { ...look, outfitColor }, key: `${key}|${outfitColor}` };
};
/** Sideways further than this, and the wind brings it back (m). */
const WIDE_LANE = 13;

/** Standing at the line; the throwing hand is moved by the power. */
const throwing = (): Stance & { tracks: { handR: number[][] } } => ({
  width: 0.14,
  stagger: 0.34,
  hold: false,
  splay: 0.2,
  tracks: {
    spine: [[0, 0.03, 0.12, 0]],
    turn: [[0, 0, -0.25, 0]],
    handL: [[0, -0.3, 1.2, -0.32]],
    handR: [[0, 0.26, 1.5, -0.2]],
    elbowL: [[0, -0.7, -0.6, 0.3]],
    elbowR: [[0, 0.8, -0.4, 0.5]],
    curl: [[0, 0.25, 0.6]],
    reach: [[0, 1, 1]], // without it both arms only hang
  },
});

/** The longest open strip of an area, and which way one throws along it. */
export function laneOf(data: SocietyData): Frame & { long: number } {
  const from = spotOf(data.planes.place).position;
  const run = (yaw: number) => {
    const f = new Frame(from, yaw);
    let long = 0;
    for (; long < 60; long += 1)
      for (const side of [-3, 0, 3]) {
        const [x, , z] = f.world(side, 0, -long);
        const y = groundAt(x, z, from[1]);
        if (
          Math.abs(y - from[1]) > 0.2 ||
          !isClear([x, y, z], 0.4) ||
          isPrayerPlace(x, z, 10)
        )
          return long;
      }
    return long;
  };
  let best = 0,
    most = 0,
    back = 0;
  for (let i = 0; i < 24; i += 1) {
    const yaw = (i / 24) * Math.PI * 2;
    const behind = Math.max(0, run(yaw + Math.PI) - 5);
    const long = run(yaw) + behind;
    if (long > most) [best, most, back] = [yaw, long, behind];
  }
  const start = new Frame(from, best).world(0, 0, back);
  return Object.assign(new Frame(start, best), { long: most });
}

export class Planes implements Club {
  help = 'Mouse folds, aims and throws; A D W S steer in the air';
  readonly mouse: Pointing;
  private readonly root = new Group();
  readonly frame: ReturnType<typeof laneOf>;
  private readonly words: Words;
  private readonly acting: Acting;
  private readonly bodies: Bodies;
  private readonly you: Athlete;
  private readonly pose = throwing();
  private readonly nimra: Actor;
  private readonly rivals: Actor[] = [];
  private readonly crowd: Actor[] = [];
  private readonly umpire: Actor;
  private readonly cook: Actor;
  // Folding.
  pieces: Piece[] = sheet();
  step = 0;
  readonly errors: number[] = [];
  private grip: { from: P2; dx: number; dy: number } | undefined;
  private crease: Crease | undefined;
  private preview: Piece[] | undefined;
  private readonly tip = { x: 0, y: 0 };
  private slips = 0;
  // Flying.
  craft: Craft = { clean: 0.6, pull: 0 };
  readonly plane = {} as Plane;
  private air: Air = { side: 0, tail: 0, warm: WARM };
  private held = -1;
  private let_ = false;
  private strength = 0;
  readonly best: Record<Who, number> = { you: 0, saad: 0, iqra: 0 };
  private round = 0;
  phase:
    'card' | 'fold' | 'made' | 'aim' | 'fly' | 'measure' | 'rival' | 'end' =
    'card';
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private fov = 50;
  private rate = 4;
  private dt = 0;
  private readonly aim = { yaw: 0, up: 0.12 };
  private readonly wind = fxLoop('fx-societyweek-wind', { gain: 0 });
  private readonly fry = fxLoop('fx-societyweek-fry', { gain: 0 });
  private art: ReturnType<Planes['draw']> | undefined;

  constructor(
    private readonly s: Stage,
    private readonly data: SocietyData,
  ) {
    fxWant('societyweek', 'radio');
    const { planes: d } = data;
    this.frame = laneOf(data);
    this.words = new Words(s);
    this.acting = new Acting(s);
    s.at(d.day, parseTime(d.time), FAIR);
    s.cast.names = false;
    s.cast.meets = 0;
    this.root.position.set(...this.frame.at);
    this.root.rotation.y = this.frame.yaw;
    s.add(this.root);
    visit(s, this.frame.at, 60);

    const put = (
      info: Parameters<typeof s.cast.add>[0],
      x: number,
      z: number,
      wears?: Parameters<typeof s.cast.add>[1],
    ) => {
      const a = s.cast.add(info, wears);
      a.put(this.frame.free(x, z), this.frame.yaw);
      a.face = this.frame.world(0, 0, -6);
      return a;
    };
    this.nimra = put(data.helper, -2.7, -0.75);
    this.nimra.face = this.frame.world(-2.7, 0, 1);
    d.rivals.forEach((r, i) =>
      this.rivals.push(
        put(r, 1.9 + i * 0.9, 0.5 + i * 0.5, i ? undefined : inRed(r)),
      ),
    );
    const places = [
      [-3.9, -2.6],
      [-4.8, -3.3],
      [3.6, -2.4],
      [4.5, -2.9],
      [-4.3, -4.6],
      [4.1, -4.4],
    ] as const;
    d.crowd.forEach((p, i) => {
      const at = places[i % places.length]!;
      const a = put(p, at[0], at[1]);
      a.nameless = true;
      this.crowd.push(a);
    });
    this.umpire = put(d.umpire, UMPIRE.x, UMPIRE.z);
    this.umpire.face = this.frame.at;
    this.cook = put(d.cook, WARM[0]!.x - 0.95, WARM[0]!.z - 0.2);
    this.cook.face = this.frame.world(WARM[0]!.x, 0, WARM[0]!.z);

    this.bodies = new Bodies(s, this.root);
    this.you = this.bodies.you(this.pose);
    this.you.place(0, 0, 0.35, 0);
    if (s.drawn) this.art = this.draw();

    this.mouse = new Pointing(s.ctx, {
      press: (ray) => this.press(ray),
      move: (ray) => this.drag(ray),
      release: () => this.release(),
      key: (code) => /^(Key[WASD]|Arrow\w+)$/.test(code),
    });
    s.each((dt) => this.tick(dt));
    s.camera = () => this.film();
    s.onEnd(() => {
      this.wind.stop();
      this.fry.stop();
      this.mouse.dispose();
    });
    // Behind the card somebody else's plane is in the air.
    this.craft = { clean: 0.8, pull: 0 };
    this.toss();
  }

  hold() {
    this.wind.set({ gain: 0 });
    this.held = -1;
  }

  // ------------------------------------------------------------------ things

  private draw() {
    const { s, root, frame } = this;
    const f = new Forge();
    const box = (
      size: [number, number, number],
      color: string,
      at: [number, number, number],
      turn?: [number, number, number],
    ) => f.add('matte', new BoxGeometry(...size), color, at, turn);
    // The folding table.
    const { x, y, z } = TABLE;
    box([1.5, 0.04, 0.85], '#a9763f', [x, y - 0.022, z]);
    for (const [a, b] of [
      [-0.68, -0.36],
      [0.68, -0.36],
      [-0.68, 0.36],
      [0.68, 0.36],
    ] as const)
      box([0.05, y - 0.04, 0.05], '#5b4632', [x + a, (y - 0.04) / 2, z + b]);
    // On it: a pile of old quizzes, a ruler, a glass of tea.
    for (let i = 0; i < 7; i += 1)
      box(
        [0.21, 0.004, 0.297],
        i % 2 ? '#f4efe1' : '#e7e0cd',
        [x + 0.5, y + 0.002 + i * 0.004, z - 0.08],
        [0, i * 0.09 - 0.2, 0],
      );
    box(
      [0.31, 0.003, 0.03],
      '#e8c34a',
      [x - 0.42, y + 0.002, z - 0.1],
      [0, 1.2, 0],
    );
    f.add('satin', new CylinderGeometry(0.036, 0.029, 0.08, 18), '#b5652c', [
      x - 0.5,
      y + 0.04,
      z + 0.2,
    ]);
    // The throwing line, and one across every ten metres.
    box([4, 0.012, 0.07], '#f7f5ec', [0, 0.012, 0]);
    for (let m = 10; m <= 60; m += 10)
      if (m < frame.long - 2)
        for (const side of [-1, 1])
          box([3.2, 0.012, 0.07], '#f7f5ec', [side * 4.4, 0.012, -m]);
    // Samosa pan on its burner.
    const pan = WARM[0]!,
      tea = WARM[1]!;
    f.add('metal', new CylinderGeometry(0.24, 0.3, 0.62, 20), '#7c7f84', [
      pan.x,
      0.31,
      pan.z,
    ]);
    f.add('metal', new CylinderGeometry(0.42, 0.2, 0.17, 28), '#3a3b3e', [
      pan.x,
      0.7,
      pan.z,
    ]);
    f.add(
      'satin',
      new CircleGeometry(0.385, 28),
      '#c98a2b',
      [pan.x, 0.775, pan.z],
      [-Math.PI / 2, 0, 0],
    );
    for (let i = 0; i < 7; i += 1)
      f.add(
        'satin',
        new ConeGeometry(0.058, 0.075, 3),
        '#d99a3d',
        [
          pan.x + Math.cos(i * 2.4) * 0.09 * Math.sqrt(i),
          0.79,
          pan.z + Math.sin(i * 2.4) * 0.09 * Math.sqrt(i),
        ],
        [0, i, 0],
      );
    box([0.9, 0.04, 0.6], '#8a5b34', [pan.x + 1, 0.74, pan.z - 0.2]);
    for (const a of [-0.4, 0.4])
      box([0.05, 0.72, 0.5], '#6b4a2f', [pan.x + 1 + a, 0.36, pan.z - 0.2]);
    f.add('satin', new CylinderGeometry(0.24, 0.2, 0.03, 24), '#d7d9dc', [
      pan.x + 1,
      0.775,
      pan.z - 0.2,
    ]);
    for (let i = 0; i < 9; i += 1)
      f.add(
        'satin',
        new ConeGeometry(0.055, 0.07, 3),
        i % 3 ? '#c98431' : '#dba04a',
        [
          pan.x + 1 + Math.cos(i * 2.4) * 0.065 * Math.sqrt(i),
          0.82 + (i < 4 ? 0.045 : 0),
          pan.z - 0.2 + Math.sin(i * 2.4) * 0.065 * Math.sqrt(i),
        ],
        [0, i * 1.7, 0],
      );
    // Tea stall: a table, a big kettle, glasses, an umbrella.
    box([1.5, 0.05, 0.75], '#2f7d6b', [tea.x, 0.78, tea.z]);
    for (const a of [-0.68, 0.68])
      box([0.06, 0.76, 0.68], '#245f52', [tea.x + a, 0.38, tea.z]);
    f.add(
      'metal',
      new SphereGeometry(0.19, 22, 14),
      '#c9ccd2',
      [tea.x - 0.3, 0.98, tea.z],
      [0, 0, 0],
      [1, 0.9, 1],
    );
    f.add(
      'metal',
      new CylinderGeometry(0.02, 0.035, 0.26, 10),
      '#c9ccd2',
      [tea.x - 0.06, 1.02, tea.z],
      [0, 0, -0.9],
    );
    f.add('satin', new SphereGeometry(0.03, 10, 8), '#2b2b2b', [
      tea.x - 0.3,
      1.17,
      tea.z,
    ]);
    for (let i = 0; i < 6; i += 1)
      f.add('satin', new CylinderGeometry(0.036, 0.029, 0.09, 14), '#b5652c', [
        tea.x + 0.2 + (i % 3) * 0.13,
        0.85,
        tea.z - 0.1 + Math.floor(i / 3) * 0.16,
      ]);
    f.add('metal', new CylinderGeometry(0.022, 0.022, 2.4, 8), '#d8d8d2', [
      tea.x + 0.95,
      1.2,
      tea.z,
    ]);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      f.add(
        'matte',
        new ConeGeometry(1.25, 0.42, 1, 1, true, a, Math.PI / 4),
        i % 2 ? '#f3efe4' : '#c8432f',
        [tea.x + 0.95, 2.38, tea.z],
      );
    }
    f.into(s, root);

    // Numbers at the lines.
    const props = new Props(s);
    root.add(props.group);
    for (let m = 10; m <= 50; m += 10) {
      if (m > frame.long - 4) break;
      const p = props.picture(0.62, 0.4, 192, (g, w, h) => {
        g.fillStyle = '#22314f';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffd37a';
        g.font = `700 ${h * 0.74}px ${SIGN}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(m), w / 2, h * 0.54);
      });
      p.mesh.position.set(6.4, 0.42, -m);
      p.mesh.rotation.y = -0.25;
      props.box([0.05, 0.3, 0.04], [6.4, 0.12, -m - 0.02], '#6b4a2f');
    }

    const map = quiz(s);
    const paper = new Group();
    paper.position.copy(TABLE);
    root.add(paper);
    const page = new Sheet(s, paper, map);
    page.show(this.pieces);
    // Where to take hold, where to bring it, and the way between.
    const mark = (shape: BufferGeometry, color: string) => {
      const m = own(
        s,
        new Mesh(
          shape,
          new MeshBasicMaterial({
            color,
            toneMapped: false,
            transparent: true,
            depthTest: false,
          }),
        ),
      );
      m.renderOrder = 5;
      paper.add(m);
      return m;
    };
    const ring = mark(
        new RingGeometry(0.0095, 0.0125, 32).rotateX(-Math.PI / 2),
        '#ff7a2e',
      ),
      cross = mark(
        new RingGeometry(0.001, 0.012, 4, 1).rotateX(-Math.PI / 2),
        '#1f9e6a',
      );
    const dots = new InstancedMesh(
      new CircleGeometry(0.0016, 10).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: '#1f9e6a',
        toneMapped: false,
        depthTest: false,
        transparent: true,
      }),
      9,
    );
    dots.renderOrder = 5;
    dots.frustumCulled = false;
    paper.add(own(s, dots));

    const dive = dart(s, root, { map }, this.craft),
      saad = dart(s, root, { color: COLOURS.saad }, { clean: 0, pull: 1 }),
      iqra = dart(s, root, { color: COLOURS.iqra }, { clean: 0.9, pull: 0 });
    for (const p of [dive, saad, iqra]) p.scale.setScalar(1.3);

    const guide = own(
      s,
      new InstancedMesh(
        new SphereGeometry(0.022, 10, 8),
        new MeshBasicMaterial({ color: '#ffd37a', toneMapped: false }),
        18,
      ),
    );
    guide.frustumCulled = false;
    guide.visible = false;
    root.add(guide);

    // The flag that shows the wind.
    const cloth = own(
      s,
      new Mesh(
        new ConeGeometry(0.11, 0.8, 12, 1, true)
          .rotateZ(-Math.PI / 2)
          .translate(0.4, 0, 0),
        new MeshBasicMaterial({ color: '#ff7a2e' }),
      ),
    );
    cloth.position.set(2.3, 2.35, -3.4);
    const pole = new Forge();
    pole.add(
      'metal',
      new CylinderGeometry(0.02, 0.025, 2.4, 8),
      '#d8d8d2',
      [2.3, 1.2, -3.4],
    );
    pole.into(s, root);
    root.add(cloth);

    // Flags in the grass, one for every throw.
    const flags: Mesh[] = [];
    for (const who of ['you', 'saad', 'iqra'] as const)
      for (let i = 0; i < THROWS; i += 1) {
        const g = new Forge();
        g.add(
          'matte',
          new CylinderGeometry(0.008, 0.008, 0.62, 6),
          '#e9e4d6',
          [0, 0.31, 0],
        );
        g.add(
          'matte',
          new BoxGeometry(0.26, 0.16, 0.006),
          who === 'you' ? '#2f6fd6' : COLOURS[who],
          [0.135, 0.54, 0],
        );
        const [m] = g.into(s, root);
        m!.visible = false;
        flags.push(m!);
      }
    const tape = own(
      s,
      new Mesh(
        new BoxGeometry(0.05, 0.006, 1).translate(0, 0, -0.5),
        new MeshBasicMaterial({ color: '#ffd21f' }),
      ),
    );
    tape.visible = false;
    root.add(tape);

    return {
      paper,
      page,
      ring,
      cross,
      dots,
      planes: { you: dive, saad, iqra },
      guide,
      cloth,
      flags,
      tape,
      steam: this.steam(),
    };
  }

  private steam() {
    const { s, root } = this;
    const n = 90;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d');
    if (g) {
      const c = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      c.addColorStop(0, 'rgba(255,255,255,.8)');
      c.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = c;
      g.fillRect(0, 0, 64, 64);
    }
    const map = new CanvasTexture(canvas);
    const shape = new BufferGeometry();
    const at = new BufferAttribute(new Float32Array(n * 3), 3);
    shape.setAttribute('position', at);
    const look = new PointsMaterial({
      map,
      size: 0.85,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      color: '#fff4df',
    });
    const cloud = new Points(shape, look);
    cloud.frustumCulled = false;
    root.add(cloud);
    s.onEnd(() => {
      map.dispose();
      shape.dispose();
      look.dispose();
    });
    return (t: number) => {
      for (let i = 0; i < n; i += 1) {
        const w = WARM[i % 2]!;
        const k = (t * 0.17 + i * 0.618) % 1;
        const a = i * 2.4 + k * 2.6;
        const r = 0.12 + k * 1.15;
        at.setXYZ(
          i,
          w.x +
            (i % 2 ? -0.3 : 0) +
            Math.cos(a) * r +
            k * k * this.air.side * 0.5,
          0.95 + k * 5.2,
          w.z + Math.sin(a) * r,
        );
      }
      at.needsUpdate = true;
    };
  }

  // ----------------------------------------------------------------- folding

  /** Where a ray meets the table (cm on the sheet). */
  private onTable(ray: Ray): P2 {
    const { at, yaw } = this.frame;
    const h = at[1] + TABLE.y;
    const t = (h - ray.origin.y) / (ray.direction.y || -1e-6);
    const wx = ray.origin.x + ray.direction.x * t - at[0],
      wz = ray.origin.z + ray.direction.z * t - at[2];
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return [
      (c * wx - s * wz - TABLE.x) * 100,
      -(s * wx + c * wz - TABLE.z) * 100,
    ];
  }

  press(ray: Ray): void {
    if (this.phase === 'aim') {
      this.held = 0;
      return;
    }
    const step = DART[this.step];
    if (this.phase !== 'fold' || !step || this.grip) return;
    const at = this.onTable(ray);
    const from = find(this.pieces, step.grab);
    if (Math.hypot(at[0] - from[0], at[1] - from[1]) > 3.4) {
      this.words.say('Take the corner with the orange ring');
      return;
    }
    this.grip = { from, dx: from[0] - at[0], dy: from[1] - at[1] };
    this.tip.x = from[0];
    this.tip.y = from[1];
    fxPlay('fx-societyweek-sheet');
  }

  drag(ray: Ray): void {
    const { grip } = this;
    if (this.phase === 'fold' && !grip) {
      const step = DART[this.step];
      if (!step) return;
      const at = this.onTable(ray),
        from = find(this.pieces, step.grab);
      const near = Math.hypot(at[0] - from[0], at[1] - from[1]) < 3.4;
      this.mouse.cursor(near ? 'grab' : '');
      return;
    }
    if (!grip) return;
    this.mouse.cursor('grabbing');
    const at = this.onTable(ray);
    this.tip.x = Math.max(-26, Math.min(26, at[0] + grip.dx));
    this.tip.y = Math.max(-30, Math.min(30, at[1] + grip.dy));
    this.crease = creaseOf(grip.from, [this.tip.x, this.tip.y]);
    this.preview = this.crease ? fold(this.pieces, this.crease) : undefined;
  }

  release(): void {
    if (this.phase === 'aim' && this.held >= 0) {
      // A short click is no throw: nobody loses one by it.
      if (this.held < TAP) {
        this.held = -1;
        this.words.say('Hold the button, then let go');
      } else this.let_ = true;
      return;
    }
    const { grip } = this;
    const step = DART[this.step];
    if (!grip || !step) return;
    this.grip = undefined;
    this.mouse.cursor('');
    const off = Math.hypot(this.tip.x - step.to[0], this.tip.y - step.to[1]);
    if (off > REACH) {
      this.crease = this.preview = undefined;
      fxPlay('fx-societyweek-sheet', { rate: 1.2 });
      this.slips += 1;
      this.words.say(
        this.slips > 2 ? 'Bring it right onto the green mark' : 'Not there yet',
      );
      return;
    }
    const end: P2 = off < SHARP ? step.to : [this.tip.x, this.tip.y];
    this.crease = creaseOf(grip.from, end);
    if (!this.crease) return;
    this.preview = fold(this.pieces, this.crease);
    this.errors.push(off < SHARP ? 0 : off);
    this.closing = 0.16;
  }
  /** Seconds until the crease lies flat. */
  private closing = 0;

  private *folding(): Step {
    const { s, data, art } = this;
    this.phase = 'fold';
    this.nimra.remark(s.pick(data.planes.says.fold), 4);
    while (this.step < DART.length) {
      const step = DART[this.step]!;
      s.goal = `${step.says} (${this.step + 1} of ${DART.length})`;
      const dt = yield;
      if (this.closing > 0) {
        this.closing -= dt;
        if (this.closing <= 0) this.creased();
      }
      if (art) this.guides(step);
    }
    this.craft = craftOf(this.errors);
    // It opens its wings and turns in the light.
    this.phase = 'made';
    const { clean, pull } = this.craft;
    s.goal = 'Look at that';
    this.words.say(
      clean > 0.85
        ? 'A perfect plane!'
        : Math.abs(pull) > 0.3
          ? `It will pull to the ${pull < 0 ? 'left' : 'right'}`
          : clean > 0.5
            ? 'A good plane'
            : 'A plane. More or less',
      clean > 0.5 ? 'good' : 'plain',
      2.4,
    );
    fxPlay('fx-societyweek-throw', { rate: 0.8 });
    if (art) {
      bend(art.planes.you, this.craft);
      art.ring.visible = art.cross.visible = art.dots.visible = false;
    }
    for (let t = 0; t < 2.6; t += yield) {
      if (!art) continue;
      const k = Math.min(1, t / 0.7);
      const e = k * k * (3 - 2 * k);
      const m = art.planes.you;
      m.visible = true;
      art.page.mesh.visible = k < 0.25;
      m.position.set(TABLE.x, TABLE.y + 0.04 + e * 0.26, TABLE.z);
      m.rotation.set(0.15 * e, t * 2.1, 0.25 * Math.sin(t * 2), 'YXZ');
      m.scale.setScalar(0.8 + 0.2 * e);
    }
    art?.planes.you.scale.setScalar(1.3);
  }

  private creased() {
    const error = this.errors.at(-1)!;
    fxPlay('fx-societyweek-crease');
    if (this.preview) this.pieces = this.preview;
    this.preview = this.crease = undefined;
    this.step += 1;
    this.slips = 0;
    const { sharp } = this.data.planes.says;
    this.words.say(
      error === 0
        ? this.s.pick(sharp)
        : error < 1
          ? 'Good crease'
          : 'A bit crooked',
      error < 1 ? 'good' : 'plain',
    );
  }

  private readonly m4 = new Matrix4();
  private guides(step: (typeof DART)[number]) {
    const { art, s } = this;
    if (!art) return;
    const { preview, crease, closing } = this;
    if (preview && crease)
      art.page.show(preview, crease, this.grip ? 0.86 : 1 - closing * 0.8);
    else art.page.show(this.pieces);
    const from = find(this.pieces, step.grab);
    const beat = 1 + 0.14 * Math.sin(s.clock * 5);
    art.ring.visible = !this.grip && !preview;
    art.ring.position.set(from[0] / 100, 0.012, -from[1] / 100);
    art.ring.scale.setScalar(beat);
    art.cross.position.set(step.to[0] / 100, 0.012, -step.to[1] / 100);
    art.cross.scale.setScalar(this.grip ? beat : 1);
    for (let i = 0; i < 9; i += 1) {
      const k = (i + ((s.clock * 1.4) % 1)) / 9;
      this.m4.makeTranslation(
        (from[0] + (step.to[0] - from[0]) * k) / 100,
        0.012,
        -(from[1] + (step.to[1] - from[1]) * k) / 100,
      );
      art.dots.setMatrixAt(i, this.m4);
    }
    art.dots.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ flying

  /** Another plane behind the card. */
  private toss() {
    launch(
      0.76,
      (this.s.random() - 0.5) * 0.2,
      0.16,
      [0.3, 1.8, 0],
      this.plane,
    );
  }

  private newWind() {
    const { s } = this;
    this.air = {
      side: (s.random() - 0.5) * 2,
      tail: (s.random() - 0.6) * 1.2,
      warm: WARM,
    };
  }

  private place(m: Mesh, p: Plane, flutter = 0) {
    m.position.set(p.x, p.y + 0.02, p.z);
    m.rotation.set(p.climb * 0.8, p.yaw, -p.lean + flutter, 'YXZ');
  }

  private *aiming(): Step {
    const { s, art, pose, you } = this;
    this.phase = 'aim';
    this.held = -1;
    this.let_ = false;
    this.newWind();
    you.root.visible = true;
    you.place(0, 0, 0.35, 0);
    if (art) {
      art.planes.you.visible = true;
      art.guide.visible = true;
    }
    this.nimra.put(this.frame.free(-1.5, -0.2), this.frame.yaw);
    this.nimra.face = this.frame.world(0, 0, -20);
    const row = pose.tracks.handR[0]!;
    const try_ = {} as Plane;
    const palm = new Vector3();
    while (!this.let_) {
      const dt = yield;
      const { x, y } = this.mouse.pointer;
      const px = Math.abs(x) > 1 ? 0 : x,
        py = Math.abs(y) > 1 ? 0 : y;
      const k = Math.min(1, dt * 9);
      this.aim.yaw += (-px * 0.42 - this.aim.yaw) * k;
      this.aim.up += (0.12 + py * 0.36 - this.aim.up) * k;
      if (this.held >= 0) this.held += dt;
      const force = this.held >= 0 ? power(this.held) : 0;
      this.strength = force;
      s.goal =
        this.held >= 0
          ? 'Let go in the green part'
          : 'Aim with the mouse, then hold the button';
      row[1] = 0.27;
      row[2] = 1.5 + 0.06 * force;
      row[3] = -0.24 + 0.36 * force;
      you.yaw = this.aim.yaw;
      if (!art) continue;
      you.palm(1, palm);
      const m = art.planes.you;
      m.position.copy(palm);
      m.position.y += 0.05;
      m.position.z -= 0.05;
      m.rotation.set(this.aim.up, this.aim.yaw, 0, 'YXZ');
      // The first metres, as they would be without a gust.
      launch(
        Math.max(0.35, force),
        this.aim.yaw,
        this.aim.up,
        [0.3, 1.75, -0.1],
        try_,
      );
      for (let i = 0; i < 18; i += 1) {
        for (let n = 0; n < 4; n += 1)
          glide(try_, this.craft, this.air, 0, 0, 0, 1 / 50);
        this.m4.makeTranslation(try_.x, try_.y, try_.z);
        art.guide.setMatrixAt(i, this.m4);
      }
      art.guide.instanceMatrix.needsUpdate = true;
    }
    if (art) art.guide.visible = false;
    // The arm goes first, then the paper leaves the hand.
    fxPlay('fx-societyweek-throw', { rate: 0.85 + this.strength * 0.3 });
    const back = row[3]!;
    for (let t = 0; t < 0.13; t += yield) {
      const k = Math.min(1, t / 0.12);
      row[2] = 1.56 + 0.08 * Math.sin(k * 3);
      row[3] = back + (-0.6 - back) * k;
      if (art) {
        you.palm(1, palm);
        art.planes.you.position.copy(palm);
      }
    }
    row[2] = 1.25;
    row[3] = -0.5;
    launch(
      this.strength,
      this.aim.yaw,
      this.aim.up,
      [0.24, 1.74, -0.35],
      this.plane,
    );
    this.held = -1;
    if (this.strength > TOO_MUCH)
      this.words.say('Too strong! It shakes', 'bad');
    else if (this.strength > GOOD) this.words.say('What a throw!', 'good');
  }

  private gust(t: number) {
    return Math.sin(t * 1.7 + this.round * 2) * 0.6 + Math.sin(t * 4.3) * 0.4;
  }

  /** Flies until the paper lies still; `steer` is the player. */
  private *flying(who: Who, craft: Craft, steer: boolean): Step<string> {
    const { s, plane: p, art, air, data } = this;
    const { says } = data.planes;
    const down = (...codes: string[]) =>
      codes.some((c) => this.mouse.held.has(c)) ? 1 : 0;
    let warm = false,
      far = 0,
      ended = '';
    while (!p.down || p.slide > 0) {
      const dt = Math.min(0.05, yield);
      let turn = 0,
        nose = 0;
      if (steer) {
        turn = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
        nose = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
        s.goal =
          p.lift > 0.1
            ? 'Warm air! Stay in it'
            : p.time < 1.4
              ? 'A D turn it, S nose up, W nose down'
              : 'Fly through the steam: it lifts you';
      }
      // Too far to the side the wind brings it back; at the end there is a wall of it.
      const out = Math.abs(p.x) - WIDE_LANE;
      if (out > 0) turn = -Math.sign(p.x) * Math.min(1, out / 2);
      if (-p.z > this.frame.long - 3) nose = -1;
      const gust = p.down ? 0 : this.gust(p.time);
      const was = p.down;
      for (let n = 0; n < 2; n += 1)
        glide(p, craft, air, turn, nose, gust, dt / 2);
      if (art)
        this.place(
          art.planes[who],
          p,
          p.down ? 0 : 0.05 * Math.sin(p.time * 21) * (1.2 - craft.clean),
        );
      this.wind.set({
        gain: p.down ? 0 : Math.min(1.5, p.speed / 7),
        rate: 0.7 + p.speed * 0.05,
      });
      if (p.lift > 0.15 && !warm && steer) {
        warm = true;
        this.words.say(s.pick(says.warm), 'good');
        this.cook.remark('Oye! That is not a samosa!', 3);
      }
      // The body of the player stays near what one looks at.
      if (-p.z > far + 14) {
        far = -p.z;
        s.ctx.player.teleport(this.frame.world(p.x, 0, p.z + 4));
      }
      if (!p.down && !ended) ended = this.meets(p);
      if (p.down && !was) {
        fxPlay('fx-societyweek-land', { at: this.frame.world(p.x, 0, p.z) });
        ended ||= this.tea(p) ? 'tea' : '';
        if (ended === 'tea') {
          p.slide = 0;
          p.y = 0.84;
        }
      }
      if (p.time > 45) p.down = true;
    }
    this.wind.set({ gain: 0 });
    if (art) this.place(art.planes[who], p);
    return ended;
  }

  /** Somebody or something was in the way; gives who. */
  private meets(p: Plane): string {
    const hit = (x: number, z: number, r: number, low: number, high: number) =>
      p.y > low && p.y < high && Math.hypot(p.x - x, p.z - z) < r;
    const drop = () => {
      p.speed = 0.4;
      p.climb = -1.2;
      fxPlay('fx-societyweek-bonk', { at: this.frame.world(p.x, p.y, p.z) });
    };
    if (hit(UMPIRE.x, UMPIRE.z, 0.42, 0.7, 1.95)) {
      drop();
      this.acting.play(this.umpire, 'photo.ears', 2.4);
      this.umpire.remark(this.s.pick(this.data.planes.says.umpire), 4);
      return 'umpire';
    }
    const [x, y, z] = this.frame.world(p.x, p.y, p.z);
    if (p.z < -4 && !isClear([x, y - 0.4, z], 0.06)) {
      drop();
      return 'wall';
    }
    return '';
  }
  private tea(p: Plane) {
    const tea = WARM[1]!;
    return Math.abs(p.x - tea.x) < 0.95 && Math.abs(p.z - tea.z) < 0.6;
  }

  private react(act: readonly ActName[], share: number) {
    for (const a of this.crowd)
      if (this.s.random() < share)
        this.acting.play(a, this.s.pick(act), 2.4, this.s.random() * 0.5);
  }

  private *measuring(who: Who, ended: string, quick: boolean): Step {
    const { s, art, plane: p, data } = this;
    const { says } = data.planes;
    this.phase = quick ? 'rival' : 'measure';
    const far = distance(p);
    const flag = ['you', 'saad', 'iqra'].indexOf(who) * THROWS + this.round;
    const at = this.frame.world(p.x, 0, p.z);
    s.goal = quick
      ? `How far did ${who === 'saad' ? 'Saad' : 'Iqra'} get?`
      : 'Nimra measures it';
    if (!quick) {
      s.ctx.player.teleport(this.frame.world(p.x, 0, p.z + 3));
      this.nimra.put(this.frame.free(p.x + 1.6, p.z + 1.3), this.frame.yaw);
      this.nimra.walk(this.frame.free(p.x + 0.6, p.z + 0.25, 0.8));
      this.nimra.face = at;
      if (ended === 'tea') {
        fxPlay('fx-societyweek-plop', { at });
        this.words.say(s.pick(says.tea), 'good', 2.4);
        yield* s.wait(1.2);
      }
    }
    fxPlay('fx-societyweek-tape', { rate: quick ? 1.5 : 1 });
    const roll = quick ? 0.6 : 1.15;
    const record =
      far > Math.max(this.best.you, this.best.saad, this.best.iqra);
    for (let t = 0; t < roll; t += yield) {
      const k = Math.min(1, t / roll);
      if (art) {
        art.tape.visible = true;
        art.tape.position.set(0, 0.03, 0);
        art.tape.rotation.y = Math.atan2(-p.x, -p.z);
        art.tape.scale.z = Math.max(0.01, far * k);
      }
      this.reading = far * k;
    }
    this.reading = undefined;
    this.best[who] = Math.max(this.best[who], far);
    if (art) {
      const m = art.flags[flag]!;
      m.visible = true;
      m.position.set(p.x, 0, p.z);
    }
    fxPlay('fx-societyweek-land', { at, rate: 0.7 });
    this.words.say(
      `${far.toFixed(1)} m${record ? ': the longest so far!' : ''}`,
      record && who === 'you' ? 'good' : 'plain',
      2.2,
    );
    if (who === 'you') {
      const good = far > 27;
      this.nimra.remark(
        s.pick(
          ended === 'umpire' ? says.umpire : good ? says.good : says.short,
        ),
        3,
      );
      this.acting.play(this.nimra, good ? 'crowd.cheer' : 'social.nod', 2, 0.8);
      fxPlay(good ? 'fx-radio-applause' : 'fx-radio-giggle', { gain: 0.7 });
      yield* s.wait(2.6);
    } else yield* s.wait(1.5);
    if (art) art.tape.visible = false;
  }
  private reading: number | undefined;

  private *rival(i: number): Step {
    const { s, data, art, frame } = this;
    const info = data.planes.rivals[i]!,
      who = info.id as Who,
      a = this.rivals[i]!;
    this.phase = 'rival';
    this.shot = { who: i, t: 0 };
    s.ctx.player.teleport(frame.at);
    this.you.root.visible = false;
    if (art) art.planes.you.visible = this.round >= 0;
    const home = [...a.position] as typeof a.position;
    a.put(frame.world(0, 0, 0.35), frame.yaw);
    a.face = frame.world(0, 0, -20);
    s.goal = `${info.name} throws`;
    a.remark(this.round ? s.pick(info.after) : info.before, 2.6);
    this.acting.play(a, 'photo.armRUp', 2.2, 0.3);
    const m = art?.planes[who];
    if (m) {
      m.visible = true;
      m.position.set(0.3, 1.85, 0.1);
      m.rotation.set(0.15, 0, 0, 'YXZ');
    }
    yield* s.wait(this.round ? 1.3 : 2.2);
    fxPlay('fx-societyweek-throw', { at: frame.world(0, 1.6, 0) });
    this.newWind();
    const strength = info.power + (s.random() - 0.5) * 0.12;
    launch(
      strength,
      (s.random() - 0.5) * 0.12,
      info.up,
      [0.3, 1.8, -0.2],
      this.plane,
    );
    this.shot = undefined;
    const ended = yield* this.flying(
      who,
      { clean: info.clean, pull: info.pull },
      false,
    );
    yield* this.measuring(who, ended, true);
    a.put(home, frame.yaw);
  }
  private shot: { who: number; t: number } | undefined;

  // ------------------------------------------------------------------- frame

  private tick(dt: number) {
    const { s, art, plane: p, you } = this;
    this.dt = dt;
    if (this.phase === 'card') {
      if (p.down && p.slide <= 0) this.toss();
      glide(
        p,
        this.craft,
        this.air,
        0,
        0,
        this.gust(p.time),
        Math.min(dt, 0.05),
      );
      if (art) this.place(art.planes.iqra, p);
    }
    this.fry.set({
      gain: 0.9,
      at: this.frame.world(WARM[0]!.x, 0.8, WARM[0]!.z),
    });
    if (!this.acting.busy(this.cook))
      this.acting.play(this.cook, 'cafe.fry', 6, 0.5);
    if (!art) return;
    art.steam(s.clock);
    // The sock hangs, or stands in the wind.
    const { side, tail } = this.air;
    const v = Math.min(1, Math.hypot(side, tail) / 1.3);
    art.cloth.rotation.set(
      0,
      Math.atan2(tail, side) + 0.12 * Math.sin(s.clock * 5),
      -1.35 * (1 - v) + 0.08 * Math.sin(s.clock * 7),
      'YXZ',
    );
    you.look.set(0, 2.2, -14);
    if (you.root.visible) you.update(dt);
  }

  private film() {
    const { eye, look, plane: p, phase, s } = this;
    let rate = 5,
      fov = 50;
    if (phase === 'card') {
      const t = s.clock * 0.12;
      eye.set(5.2 + Math.sin(t) * 1.2, 1.9, 4.4);
      look.set(-0.8, 1.35, -7);
      fov = 55;
    } else if (phase === 'fold') {
      const px = Math.abs(this.mouse.pointer.x) > 1 ? 0 : this.mouse.pointer.x;
      eye.set(TABLE.x + px * 0.012, TABLE.y + 0.51, TABLE.z + 0.17);
      look.set(TABLE.x, TABLE.y, TABLE.z - 0.005);
      fov = 42;
    } else if (phase === 'made') {
      eye.set(TABLE.x + 0.15, TABLE.y + 0.52, TABLE.z + 0.95);
      look.set(TABLE.x, TABLE.y + 0.26, TABLE.z);
      fov = 46;
      rate = 3.5;
    } else if (phase === 'aim') {
      const { yaw, up } = this.aim;
      eye.set(
        0.62 + Math.sin(yaw) * 1.5,
        1.92 - up * 0.4,
        0.35 + Math.cos(yaw) * 1.75,
      );
      look.set(-Math.sin(yaw) * 9 + 0.2, 1.65 + up * 5, -Math.cos(yaw) * 9);
      fov = 58;
    } else if (this.shot) {
      eye.set(-1.7, 1.55, -2.6);
      look.set(0.2, 1.5, 0.3);
      fov = 46;
      rate = 9;
    } else if (phase === 'fly' || (phase === 'rival' && !p.down)) {
      // Near and from above, so that its wings are seen and not their edge.
      const near = phase === 'fly';
      const back = near ? 0.74 : 1.5;
      const c = Math.cos(p.climb * 0.5);
      eye.set(
        p.x + Math.sin(p.yaw) * back * c + (near ? 0 : 0.8),
        Math.max(0.34, p.y + (near ? 0.36 : 0.45) - Math.sin(p.climb) * 0.4),
        p.z + Math.cos(p.yaw) * back * c,
      );
      look.set(
        p.x - Math.sin(p.yaw) * 3,
        Math.max(-0.5, p.y - 0.75 + p.climb * 1.6),
        p.z - Math.cos(p.yaw) * 3,
      );
      fov = 56 + Math.min(12, p.speed * 1.1);
      rate = 7;
    } else if (phase === 'measure' || phase === 'rival') {
      // Low in the grass: the plane, the tape, and far away the line.
      const y = Math.max(0, p.y - 0.04);
      eye.set(p.x - 1.15, y + 0.62, p.z - 1.75);
      look.set(p.x + 0.35, y + 0.42, p.z + 1.2);
      fov = 52;
      rate = 3.4;
    } else {
      const t = Math.min(1, this.endFor / 6);
      this.endFor += this.dt;
      eye.set(-1.2 + t * 0.9, 1.6, -4.1 - t * 0.6); // past the wind sock
      look.set(-0.1, 1.25, 0.2);
      fov = 48;
      rate = 2.6;
    }
    eye.set(...this.frame.world(eye.x, eye.y, eye.z));
    look.set(...this.frame.world(look.x, look.y, look.z));
    this.fov = fov;
    this.rate = rate;
    this.mouse.film(this.dt, { at: eye, look, fov: this.fov }, this.rate);
  }
  private endFor = 0;

  // --------------------------------------------------------------------- hud

  /** Where the corner and its mark are in the picture (−1…1), for tests. */
  private onScreen(): string[] {
    const step = DART[this.step];
    if (this.phase !== 'fold' || !step) return [];
    const out: string[] = [];
    for (const [x, y] of [find(this.pieces, step.grab), step.to]) {
      const at = this.frame.world(
        TABLE.x + x / 100,
        TABLE.y,
        TABLE.z - y / 100,
      );
      const p = new Vector3(...at).project(this.mouse.camera);
      out.push(p.x.toFixed(4), p.y.toFixed(4));
    }
    return out;
  }

  score() {
    return this.best.you
      ? `Best ${this.best.you.toFixed(1)} m`
      : 'No throw yet';
  }
  status() {
    if (this.phase === 'fold' || this.phase === 'card')
      return 'Fold your plane';
    const { saad, iqra } = this.best;
    return `${Math.min(this.round + 1, THROWS)} of ${THROWS} · Iqra ${iqra ? iqra.toFixed(1) : '–'} · Saad ${saad ? saad.toFixed(1) : '–'}`;
  }
  keys(): ReturnType<Club['keys']> {
    const { phase } = this;
    if (phase === 'fold')
      return this.grip
        ? [['Let go', 'on the green mark']]
        : [['Drag', 'orange ring to green']];
    if (phase === 'aim')
      return [
        ['Mouse', 'aim'],
        ['Hold click', 'more power'],
        ['Let go', 'in the green'],
      ];
    if (phase === 'fly' && !this.plane.down)
      return [
        ['A D', 'turn'],
        ['S', 'nose up'],
        ['W', 'nose down'],
      ];
    return [];
  }
  world(): WorldHud {
    const { phase, plane: p, strength } = this;
    const { side, tail } = this.air;
    const flying = phase === 'fly' && !p.down;
    return {
      ...(phase === 'fold'
        ? {
            marks: DART.map((_, i) => ({
              label: String(i + 1),
              state:
                i < this.step
                  ? ('on' as const)
                  : i === this.step
                    ? ('now' as const)
                    : ('off' as const),
            })),
          }
        : {}),
      ...(phase === 'aim'
        ? {
            meters: [
              {
                label: 'Power',
                value: strength,
                tone:
                  strength > TOO_MUCH
                    ? ('bad' as const)
                    : strength > GOOD
                      ? ('good' as const)
                      : ('plain' as const),
                note: strength > TOO_MUCH ? 'too much' : 'green is best',
              },
            ],
            arrow: {
              angle: Math.atan2(side, tail) + this.aim.yaw,
              text: `Wind ${(Math.hypot(side, tail) * 3.6).toFixed(0)} km/h`,
            },
          }
        : {}),
      ...(flying
        ? {
            meters: [
              {
                label: 'Height',
                value: p.y / 6,
                tone: p.lift > 0.1 ? ('good' as const) : ('plain' as const),
                note: `${distance(p).toFixed(0)} m`,
              },
            ],
          }
        : {}),
      ...(this.reading !== undefined
        ? {
            flash: {
              text: `${this.reading.toFixed(1)} m`,
              tone: 'plain',
              key: -1,
            },
          }
        : this.words.now
          ? { flash: this.words.now }
          : {}),
      low: phase !== 'fold',
      state: [
        phase,
        this.step,
        this.round,
        this.craft.clean.toFixed(2),
        p.x?.toFixed(1),
        p.y?.toFixed(1),
        p.z?.toFixed(1),
        ...this.onScreen(),
      ].join(' '),
    };
  }

  // ------------------------------------------------------------------ script

  *play_(): Script {
    const { s, data, art } = this;
    s.goal = 'Get your paper ready';
    yield; // the card
    this.you.root.visible = false;
    if (art) {
      art.planes.iqra.visible = art.planes.saad.visible = false;
      art.planes.you.visible = false;
    }
    this.plane.down = true;
    this.plane.slide = 0;
    yield* this.folding();
    const { says } = data.planes;
    for (this.round = 0; this.round < THROWS; this.round += 1) {
      s.ctx.player.teleport(this.frame.at);
      yield* this.aiming();
      this.phase = 'fly';
      const ended = yield* this.flying('you', this.craft, true);
      this.react(
        distance(this.plane) > 27
          ? ['crowd.cheer', 'crowd.applaud']
          : ['social.laughHand', 'crowd.ohNo'],
        0.8,
      );
      yield* this.measuring('you', ended, false);
      yield* this.rival(0);
      yield* this.rival(1);
      // Every landing leaves its mark on the nose.
      this.craft = { ...this.craft, clean: this.craft.clean * 0.97 };
    }
    this.round = THROWS - 1;
    // Who has the last flag?
    const { you, saad, iqra } = this.best;
    const place = [saad, iqra].filter((x) => x > you).length;
    const stars = place === 0 ? 3 : you > 25 ? 2 : 1;
    s.goal =
      place === 0 ? 'You won the Great Throw' : 'What a day for old paper';
    s.ctx.player.teleport(this.frame.at);
    this.you.root.visible = true;
    this.you.place(-0.55, 0, 0.3, 0); // they look at the crowd and into the picture
    this.pose.tracks.handR[0] =
      place === 0 ? [0, 0.3, 1.95, -0.1] : [0, 0.25, 1.05, -0.25];
    const [saadA, iqraA] = this.rivals;
    iqraA!.put(this.frame.world(0.35, 0, 0.45), this.frame.yaw);
    saadA!.put(this.frame.world(1.15, 0, 0.55), this.frame.yaw);
    this.nimra.put(this.frame.world(-1.4, 0, 0.5), this.frame.yaw);
    for (const a of [saadA!, iqraA!, this.nimra]) a.face = undefined;
    this.nimra.remark(s.pick(place === 0 ? says.win : says.lose), 5);
    this.acting.play(this.nimra, 'crowd.applaud', 5);
    this.acting.play(saadA!, 'photo.laugh', 4, 0.4);
    this.acting.play(
      iqraA!,
      place === 0 ? 'crowd.applaud' : 'photo.victory',
      5,
    );
    this.react(['crowd.cheer', 'crowd.applaud'], 1);
    this.phase = 'end';
    fxPlay('fx-radio-applause');
    if (place === 0) fxPlay('fx-societyweek-wah', { gain: 0.8, delay: 0.4 });
    yield* s.wait(5);
    missionDone();
    return {
      summary:
        place === 0
          ? `Champion of the quiz papers: ${you.toFixed(1)} m. The teacher wants the quiz back.`
          : `${you.toFixed(1)} m · place ${place + 1} of 3. Two out of ten was not the plane's fault.`,
      score: {
        metres: Math.round(you * 10) / 10,
        fold: Math.round(this.craft.clean * 100),
        stars,
      },
      details: [
        `Iqra: ${iqra.toFixed(1)} m`,
        `Saad: ${saad.toFixed(1)} m`,
        `Folding: ${Math.round(this.craft.clean * 100)} of 100`,
      ],
    };
  }
}
export { LONG };
