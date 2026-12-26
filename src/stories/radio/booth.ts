import {
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Ray,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Vec3 } from '../../minigames/types';
import { paragraph, Props, SIGN, TEXT } from '../kit/props';
import { Forge, own } from '../kit/scene';
import type { Stage } from '../kit/stage';
import { CUES } from './calls';
import type { Cue } from './calls';
import { drawFace, drawIdle, HIGH, WIDE } from './faces';

// The pop-up studio of the campus radio: a wooden cabin on a low deck that
// stands on the lawn for one afternoon (invented, not a building of the
// campus). Its own frame: the speaker's chair is at the origin, x to the right,
// -z through the window. Everything is made here from simple shapes.

/** The deck is this high over the grass (m). */
export const DECK = 0.32;
/** Where the wall with the window stands. */
export const WALL = -1.62;
const GLASS = { from: 0.8, to: 2.02 };
const VIEW = { from: -2.02, to: 0.08, low: 0.82, high: 2.12 };

export const BUTTONS: Record<
  Cue,
  { word: string; key: string; code: string; color: string }
> = {
  buzzer: { word: 'WRONG!', key: 'Z', code: 'KeyZ', color: '#e4572e' },
  crowd: { word: 'HA HA HA', key: 'X', code: 'KeyX', color: '#f2b134' },
  donkey: { word: 'HEE HAW', key: 'C', code: 'KeyC', color: '#9c7a5b' },
  horn: { word: 'POM POM', key: 'V', code: 'KeyV', color: '#3fa34d' },
  thunder: { word: 'BOOM', key: 'B', code: 'KeyB', color: '#5b6ee1' },
  applause: { word: 'CLAP', key: 'N', code: 'KeyN', color: '#d65db1' },
  cricket: { word: 'CRI CRI', key: 'M', code: 'KeyM', color: '#2aa9a0' },
};
export type Target = Cue | 'forbidden' | 'phone1' | 'phone2' | 'phone3';

const STEP = 0.142,
  SIZE = 0.124;
const RED_X = STEP * 3 + 0.21;
const PANEL: Vec3 = [-0.07, 0.8, -0.6],
  TILT = 0.36;

/** The meter hangs under the monitor: words on the screen never cover it. */
const METER: Vec3 = [0.44, 0.985, WALL + 0.12];

export class Booth {
  readonly root = new Group();
  private readonly panel = new Group();
  private readonly props: Props;
  private readonly caps = new Map<
    Cue,
    { mesh: Mesh<RoundedBoxGeometry, MeshStandardMaterial>; down: number }
  >();
  private readonly red = new Group();
  private readonly cover = new Group();
  private readonly needle = new Group();
  private readonly phone: Mesh<SphereGeometry, MeshBasicMaterial>[] = [];
  private readonly tape: Mesh[] = [];
  private screen?: ReturnType<Props['picture']>;
  private lamp?: ReturnType<Props['picture']>;
  private light?: ReturnType<Props['picture']>;
  private count?: ReturnType<Props['picture']>;
  private readonly inverse = new Matrix4();
  private readonly sight = new Ray();
  private readonly hit = new Vector3();
  private redDown = 0;
  private open = 0;
  private shown = 0;
  private drawnAt = -1;

  /** What the monitor shows. */
  face: { id: string; name: string; mouth: number } | undefined;
  rows: { who: string; tag: string; ringing: boolean }[] = [];
  title = 'Campus radio';
  onAir = false;
  /** The cover of the red button. */
  uncovered = false;
  taped = false;
  meter = 0.3;
  /** The button that is wanted now. */
  cue: Cue | undefined;
  /** Beginners see the button itself shine. */
  help = false;
  private listeners = -1;

  constructor(
    private readonly s: Stage,
    readonly at: Vec3,
    readonly yaw: number,
  ) {
    this.props = new Props(s);
    this.root.name = 'radio-cabin';
    this.root.position.set(at[0], at[1] + DECK, at[2]);
    this.root.rotation.y = yaw;
    this.props.group.add(this.root);
    this.root.add(this.panel);
    if (s.drawn) {
      this.walls();
      this.desk();
      this.console();
      this.booth();
      this.outside();
    }
    this.root.updateMatrixWorld(true);
  }

  /** A point of the cabin's frame in the world. */
  world(x: number, y: number, z: number): Vec3 {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return [
      this.at[0] + c * x + s * z,
      this.at[1] + DECK + y,
      this.at[2] - s * x + c * z,
    ];
  }

  /** A point of the world in the cabin's frame. */
  local(at: Vec3, out: Vector3): Vector3 {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const x = at[0] - this.at[0],
      z = at[2] - this.at[2];
    return out.set(c * x - s * z, at[1] - this.at[1] - DECK, s * x + c * z);
  }

  // ---------------------------------------------------------------- the house

  private walls() {
    const { s, root } = this;
    const f = new Forge();
    const wood = '#8d5a3a',
      dark = '#4a2f22',
      inside = '#3f3a52';
    const slab = (
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      color: string,
    ) =>
      f.add('matte', new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color, [
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        (z0 + z1) / 2,
      ]);
    slab(-2.35, 2.35, -DECK, 0, -3.75, 1.75, dark);
    for (let i = 0; i < 18; i += 1)
      slab(
        -2.3 + i * 0.256,
        -2.3 + i * 0.256 + 0.24,
        0,
        0.012,
        -3.7,
        1.7,
        i % 3 ? '#9a6b48' : '#8a5d3d',
      );
    // The front: a wide window to the lawn, a pillar, the glass to the co-host.
    const z0 = WALL - 0.05,
      z1 = WALL + 0.05;
    slab(-2.12, VIEW.to, 0, VIEW.low, z0, z1, inside);
    slab(VIEW.to, GLASS.from, 0, 2.55, z0, z1, inside);
    slab(GLASS.from, 2.12, 0, 0.8, z0, z1, inside);
    slab(-2.12, 2.12, VIEW.high, 2.55, z0, z1, inside);
    slab(-2.12, VIEW.from, 0, 2.55, z0, z1, inside);
    slab(GLASS.to, 2.12, 0, 2.55, z0, z1, inside);
    // Sill and frame.
    slab(
      -2.12,
      VIEW.to + 0.03,
      VIEW.low - 0.03,
      VIEW.low + 0.02,
      z0 - 0.08,
      z1 + 0.1,
      '#c98b52',
    );
    slab(GLASS.from - 0.03, 2.12, 0.77, 0.82, z0 - 0.04, z1 + 0.06, '#c98b52');
    slab(
      -1.02,
      -0.97,
      VIEW.low,
      VIEW.high,
      WALL - 0.025,
      WALL + 0.025,
      '#c98b52',
    );
    // Side walls and back wall, planks outside.
    slab(-2.2, -2.1, 0, 2.55, WALL - 0.05, 1.65, inside);
    slab(2.1, 2.2, 0, 2.55, -3.65, 1.65, inside);
    slab(-2.2, 2.2, 0, 2.55, 1.6, 1.7, inside);
    slab(0.3, 0.38, 0, 2.55, -3.65, WALL - 0.05, inside);
    slab(0.3, 2.2, 0, 2.55, -3.7, -3.6, '#6d3f54');
    for (let y = 0; y < 2.5; y += 0.17) {
      const c = (y * 100) % 2 < 1 ? wood : '#7e5034';
      slab(-2.25, -2.2, y, y + 0.16, WALL - 0.07, 1.72, c);
      slab(2.2, 2.25, y, y + 0.16, -3.72, 1.72, c);
      slab(-2.2, 2.2, y, y + 0.16, 1.7, 1.75, c);
      slab(0.25, 0.3, y, y + 0.16, -3.72, WALL - 0.07, c);
      slab(0.25, 2.25, y, y + 0.16, -3.76, -3.71, c);
      if (y < VIEW.low - 0.1)
        slab(-2.25, 0.25, y, y + 0.16, WALL - 0.12, WALL - 0.05, c);
    }
    slab(-2.25, 0.25, VIEW.high, 2.55, WALL - 0.12, WALL - 0.05, wood);
    // The roof, with a rim that shades the window.
    slab(-2.5, 2.5, 2.55, 2.66, -4, 1.95, '#c0503a');
    slab(-2.5, 0.2, 2.5, 2.56, -2.45, -1.6, '#e0dccf');
    // Foam on the walls that one sees from the chair.
    for (let i = 0; i < 6; i += 1)
      for (let k = 0; k < 4; k += 1) {
        const c = (i + k) % 2 ? '#57506f' : '#48425e';
        f.add(
          'matte',
          new ConeGeometry(0.2, 0.09, 4),
          c,
          [-2.07, 0.95 + k * 0.33, -1.35 + i * 0.33],
          [0, 0, -Math.PI / 2],
        );
        f.add(
          'matte',
          new ConeGeometry(0.2, 0.09, 4),
          c,
          [2.07, 0.95 + k * 0.33, -1.35 + i * 0.33],
          [0, 0, Math.PI / 2],
        );
      }
    f.into(s, root);

    // Glass: hardly there, with a slanted shine.
    const glass = () =>
      new MeshPhysicalMaterial({
        color: '#dff1ff',
        transparent: true,
        opacity: 0.07,
        roughness: 0.05,
        depthWrite: false,
      });
    const pane = own(
      s,
      new Mesh(new PlaneGeometry(GLASS.to - GLASS.from, 1.32), glass()),
    );
    pane.position.set((GLASS.from + GLASS.to) / 2, 1.46, WALL);
    root.add(pane);
    const shine = this.props.picture(
      1.18,
      1.28,
      128,
      (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.16)';
        for (const [x, b] of [
          [0.18, 0.14],
          [0.4, 0.05],
        ] as const) {
          g.beginPath();
          g.moveTo(w * (x + 0.3), 0);
          g.lineTo(w * (x + 0.3 + b), 0);
          g.lineTo(w * (x + b), h);
          g.lineTo(w * x, h);
          g.fill();
        }
      },
      { lit: true, parent: root },
    );
    shine.mesh.position.set(pane.position.x, 1.46, WALL + 0.012);
    const m = shine.mesh.material as MeshBasicMaterial;
    m.transparent = true;
    m.depthWrite = false;
    m.opacity = 0.5;
  }

  // ----------------------------------------------------------------- the desk

  private desk() {
    const { s, root, props } = this;
    const f = new Forge();
    f.add(
      'satin',
      new RoundedBoxGeometry(2.7, 0.05, 0.86, 2, 0.02),
      '#a86f45',
      [0, 0.735, -0.75],
    );
    for (const x of [-1.25, 1.25])
      f.add('matte', new BoxGeometry(0.07, 0.72, 0.7), '#5b3a29', [
        x,
        0.36,
        -0.75,
      ]);
    // The microphone on its arm, from the left.
    const arm = (a: Vec3, b: Vec3, r: number, color: string) => {
      const p = new Vector3(...a),
        q = new Vector3(...b);
      const long = p.distanceTo(q);
      const g = new CylinderGeometry(r, r, long, 8).translate(0, long / 2, 0);
      g.rotateX(Math.PI / 2).lookAt(q.clone().sub(p));
      f.add('metal', g, color, a);
    };
    arm([-1.05, 0.76, -0.95], [-1.0, 1.32, -0.86], 0.012, '#2b2e38');
    arm([-1.0, 1.32, -0.86], [-0.46, 1.09, -0.5], 0.012, '#2b2e38');
    f.add(
      'metal',
      new CylinderGeometry(0.045, 0.05, 0.03, 16),
      '#2b2e38',
      [-1.05, 0.77, -0.95],
    );
    f.add(
      'metal',
      new SphereGeometry(0.024, 12, 8),
      '#e4572e',
      [-1.0, 1.32, -0.86],
    );
    f.add(
      'metal',
      new CapsuleGeometry(0.036, 0.075, 6, 16),
      '#c7ccd8',
      [-0.42, 1.06, -0.46],
      [0.5, -0.5, 0.4],
    );
    f.add(
      'metal',
      new TorusGeometry(0.062, 0.006, 8, 24),
      '#e4572e',
      [-0.42, 1.06, -0.46],
      [0, -0.6, 0],
    );
    // Headphones that somebody left there, a cup of chai, a plate, pencils.
    f.add(
      'satin',
      new TorusGeometry(0.085, 0.011, 8, 24, Math.PI * 1.2),
      '#20232d',
      [0.98, 0.775, -0.62],
      [-Math.PI / 2, 0, 0.5],
    );
    f.add(
      'satin',
      new CylinderGeometry(0.038, 0.042, 0.03, 16),
      '#20232d',
      [0.91, 0.775, -0.67],
    );
    f.add(
      'satin',
      new CylinderGeometry(0.038, 0.042, 0.03, 16),
      '#20232d',
      [1.06, 0.775, -0.6],
    );
    f.add(
      'satin',
      new CylinderGeometry(0.038, 0.028, 0.075, 20, 1),
      '#f3efe4',
      [0.8, 0.8, -0.92],
    );
    f.add(
      'satin',
      new CircleGeometry(0.033, 20),
      '#b97a45',
      [0.8, 0.8385, -0.92],
      [-Math.PI / 2, 0, 0],
    );
    f.add(
      'satin',
      new CylinderGeometry(0.06, 0.045, 0.012, 24),
      '#f3efe4',
      [0.8, 0.766, -0.92],
    );
    // The telephone with three lines.
    f.add(
      'satin',
      new RoundedBoxGeometry(0.24, 0.06, 0.2, 2, 0.015),
      '#d9d2bf',
      [-0.86, 0.79, -0.58],
      [0.16, 0.35, 0],
    );
    f.add(
      'satin',
      new CapsuleGeometry(0.02, 0.15, 6, 12),
      '#c94a3b',
      [-0.93, 0.85, -0.55],
      [Math.PI / 2 - 0.1, 0.35, 0],
    );
    // The frame of the monitor on the pillar, the box of the meter.
    f.add(
      'satin',
      new RoundedBoxGeometry(0.68, 0.49, 0.07, 3, 0.03),
      '#e9dcc3',
      [0.44, 1.36, WALL + 0.1],
    );
    f.add(
      'metal',
      new CylinderGeometry(0.014, 0.014, 0.03, 12),
      '#8d5a3a',
      [0.72, 1.145, WALL + 0.14],
      [Math.PI / 2, 0, 0],
    );
    f.add(
      'satin',
      new RoundedBoxGeometry(0.36, 0.25, 0.13, 3, 0.02),
      '#2f7f86',
      METER,
      [-0.06, 0, 0],
    );
    // Lights along the top of the window.
    f.add(
      'glow',
      new BoxGeometry(2.6, 0.03, 0.05),
      '#ffd9a0',
      [-0.2, 2.5, -0.9],
    );
    f.into(s, root);

    for (let i = 0; i < 3; i += 1) {
      const lamp = own(
        s,
        new Mesh(
          new SphereGeometry(0.013, 10, 8),
          new MeshBasicMaterial({ color: '#203a2c', toneMapped: false }),
        ),
      );
      lamp.position.set(-0.83 + i * 0.045, 0.835, -0.535 - i * 0.016);
      root.add(lamp);
      this.phone.push(lamp);
    }

    this.screen = props.picture(
      0.61,
      0.61 * (HIGH / WIDE),
      448,
      () => undefined,
      { lit: true, parent: root },
    );
    this.screen.mesh.position.set(0.44, 1.365, WALL + 0.138);

    this.lamp = props.picture(
      0.52,
      0.15,
      320,
      (g, w, h) => {
        g.fillStyle = this.onAir ? '#ff3b2b' : '#3a1f22';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = this.onAir ? '#ffd1c4' : '#6b4346';
        g.lineWidth = 6;
        g.strokeRect(6, 6, w - 12, h - 12);
        g.fillStyle = this.onAir ? '#fff6e6' : '#8f6c6a';
        g.font = `700 ${h * 0.6}px ${SIGN}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('ON AIR', w / 2, h * 0.55);
      },
      { lit: true, parent: root },
    );
    this.lamp.mesh.position.set(0.44, 1.7, WALL + 0.09);

    // The meter with its needle, and the number of listeners below.
    const box = new Group();
    box.position.set(...METER);
    box.rotation.set(-0.06, 0, 0);
    root.add(box);
    this.count = props.picture(
      0.32,
      0.21,
      320,
      (g, w, h) => {
        g.fillStyle = '#fff3d6';
        g.fillRect(0, 0, w, h);
        const cx = w / 2,
          cy = h * 0.74,
          r = h * 0.56;
        for (const [a, b, c] of [
          [0, 0.35, '#e4572e'],
          [0.35, 0.7, '#f2b134'],
          [0.7, 1, '#3fa34d'],
        ] as const) {
          g.beginPath();
          g.arc(
            cx,
            cy,
            r,
            Math.PI * (1.12 + a * 0.76),
            Math.PI * (1.12 + b * 0.76),
          );
          g.lineWidth = 17;
          g.strokeStyle = c;
          g.stroke();
        }
        g.fillStyle = '#2c2a33';
        g.textAlign = 'center';
        g.font = `700 24px ${SIGN}`;
        g.fillText(
          `${Math.max(0, this.listeners)} listening`,
          cx,
          h * 0.93,
          w - 20,
        );
      },
      { lit: true, parent: box },
    );
    this.count.mesh.position.z = 0.067;
    this.needle.position.set(0, -0.05, 0.075);
    const hand = own(
      s,
      new Mesh(
        new BoxGeometry(0.005, 0.112, 0.003).translate(0, 0.056, 0),
        new MeshBasicMaterial({ color: '#22202a' }),
      ),
    );
    this.needle.add(hand);
    box.add(this.needle);

    // Notes for the speaker.
    const note = (
      w: number,
      h: number,
      at: Vec3,
      turn: number,
      color: string,
      text: string,
      size = 30,
    ) => {
      const p = props.picture(
        w,
        h,
        220,
        (g, pw, ph) => {
          g.fillStyle = color;
          g.fillRect(0, 0, pw, ph);
          g.fillStyle = '#2a2433';
          g.font = `600 ${size}px ${TEXT}`;
          paragraph(g, text, 14, size + 12, pw - 24, size * 1.18);
        },
        { parent: root },
      );
      p.mesh.position.set(...at);
      p.mesh.rotation.z = turn;
      return p;
    };
    note(
      0.15,
      0.15,
      [0.035, 1.27, WALL + 0.056],
      0.06,
      '#ffe66d',
      'Smile. They can hear it.',
    );
  }

  // --------------------------------------------------------------- the buttons

  private console() {
    const { s, panel, props } = this;
    panel.position.set(...PANEL);
    panel.rotation.x = TILT;
    const f = new Forge();
    f.add(
      'satin',
      new RoundedBoxGeometry(STEP * 7 + 0.1 + 0.3, 0.05, 0.24, 3, 0.018),
      '#2b2f3c',
      [0.14, -0.005, 0],
    );
    f.add(
      'metal',
      new BoxGeometry(STEP * 7 + 0.05, 0.004, 0.19),
      '#6a7186',
      [0, 0.021, 0],
    );
    f.add('satin', new BoxGeometry(0.21, 0.006, 0.2), '#f3c623', [
      RED_X,
      0.022,
      0,
    ]);
    f.into(s, panel);

    const cap = new RoundedBoxGeometry(SIZE, 0.034, SIZE, 3, 0.012);
    s.onEnd(() => cap.dispose());
    CUES.forEach((cue, i) => {
      const b = BUTTONS[cue];
      const mesh = new Mesh(
        cap,
        new MeshStandardMaterial({
          color: b.color,
          roughness: 0.35,
          emissive: b.color,
          emissiveIntensity: 0.35,
        }),
      );
      s.onEnd(() => mesh.material.dispose());
      mesh.position.set((i - 3) * STEP, 0.036, 0);
      panel.add(mesh);
      this.caps.set(cue, { mesh, down: 0 });
      const label = props.picture(
        SIZE * 0.9,
        SIZE * 0.9,
        160,
        (g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.fillStyle = '#fffaf0';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          const words = b.word.split(' ');
          const rows =
            words.length === 3
              ? ['HA HA', 'HA!']
              : words.length === 2
                ? words
                : [b.word];
          const size = rows.length > 1 ? 46 : b.word.length > 5 ? 36 : 48;
          g.font = `700 ${size}px ${SIGN}`;
          rows.forEach((r, k) =>
            g.fillText(
              r,
              w / 2,
              h * (rows.length > 1 ? 0.27 + k * 0.29 : 0.4),
              w - 8,
            ),
          );
          g.fillStyle = 'rgba(20,20,35,.7)';
          g.beginPath();
          g.roundRect(w / 2 - 22, h - 42, 44, 40, 9);
          g.fill();
          g.fillStyle = '#fffaf0';
          g.font = `700 30px ${SIGN}`;
          g.fillText(b.key, w / 2, h - 20);
        },
        { lit: true, parent: mesh },
      );
      label.mesh.rotation.x = -Math.PI / 2;
      label.mesh.position.y = 0.0178;
      (label.mesh.material as MeshBasicMaterial).transparent = true;
    });

    // The one that nobody may press.
    const plate = props.picture(
      0.2,
      0.19,
      200,
      (g, w, h) => {
        g.fillStyle = '#f3c623';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#1d1b22';
        for (let x = -h; x < w; x += 44) {
          g.beginPath();
          g.moveTo(x, h);
          g.lineTo(x + 22, h);
          g.lineTo(x + 22 + h, 0);
          g.lineTo(x + h, 0);
          g.fill();
        }
        g.fillStyle = '#f3c623';
        g.fillRect(14, 14, w - 28, h - 28);
        g.fillStyle = '#1d1b22';
        g.font = `700 25px ${SIGN}`;
        g.textAlign = 'center';
        g.fillText('DO NOT', w / 2, 40);
        g.fillText('PRESS', w / 2, h - 20);
      },
      { parent: panel },
    );
    plate.mesh.rotation.x = -Math.PI / 2;
    plate.mesh.position.set(RED_X, 0.0262, 0);
    const g = new Forge();
    g.add(
      'metal',
      new CylinderGeometry(0.047, 0.05, 0.016, 28),
      '#3a3d48',
      [0, 0.008, 0],
    );
    g.into(s, this.red);
    const knob = own(
      s,
      new Mesh(
        new CylinderGeometry(0.036, 0.038, 0.03, 28),
        new MeshStandardMaterial({
          color: '#e01c1c',
          emissive: '#c00808',
          emissiveIntensity: 0.6,
          roughness: 0.25,
        }),
      ),
    );
    knob.position.y = 0.026;
    knob.name = 'knob';
    this.red.add(knob);
    this.red.position.set(RED_X, 0.026, 0);
    panel.add(this.red);
    // The cover turns on its back edge.
    this.cover.position.set(RED_X, 0.027, -0.062);
    const lid = own(
      s,
      new Mesh(
        new RoundedBoxGeometry(0.115, 0.066, 0.12, 2, 0.01).translate(
          0,
          0.033,
          0.062,
        ),
        new MeshPhysicalMaterial({
          color: '#ffb8a8',
          transparent: true,
          opacity: 0.38,
          roughness: 0.12,
          depthWrite: false,
        }),
      ),
    );
    this.cover.add(lid);
    panel.add(this.cover);
    for (const turn of [0.7, -0.7]) {
      const strip = own(
        s,
        new Mesh(
          new PlaneGeometry(0.2, 0.03),
          new MeshStandardMaterial({ color: '#d9d4c6', roughness: 0.8 }),
        ),
      );
      strip.rotation.set(-Math.PI / 2, 0, turn);
      strip.position.set(RED_X, 0.096, 0);
      strip.visible = false;
      panel.add(strip);
      this.tape.push(strip);
    }
  }

  // --------------------------------------------------------------- behind glass

  private booth() {
    const { s, root, props } = this;
    const f = new Forge();
    f.add(
      'satin',
      new RoundedBoxGeometry(1.5, 0.04, 0.5, 2, 0.015),
      '#d8b48a',
      [1.3, 0.74, -2.02],
    );
    f.add(
      'matte',
      new BoxGeometry(0.06, 0.72, 0.4),
      '#5b3a29',
      [0.62, 0.36, -2.02],
    );
    f.add(
      'matte',
      new BoxGeometry(0.06, 0.72, 0.4),
      '#5b3a29',
      [1.98, 0.36, -2.02],
    );
    // Chair, laptop, sliders, a cup, a plant.
    f.add(
      'satin',
      new RoundedBoxGeometry(0.46, 0.05, 0.44, 2, 0.02),
      '#d65db1',
      [1.74, 0.44, -2.62],
    );
    f.add(
      'satin',
      new RoundedBoxGeometry(0.44, 0.5, 0.05, 2, 0.02),
      '#d65db1',
      [1.74, 0.78, -2.86],
    );
    f.add(
      'metal',
      new CylinderGeometry(0.03, 0.03, 0.4, 12),
      '#444a58',
      [1.74, 0.22, -2.62],
    );
    f.add(
      'metal',
      new BoxGeometry(0.3, 0.012, 0.2),
      '#aab0be',
      [1.86, 0.767, -2.05],
      [0, 0.4, 0],
    );
    f.add(
      'metal',
      new BoxGeometry(0.3, 0.19, 0.01),
      '#aab0be',
      [1.8, 0.86, -1.95],
      [0.2, 0.4, 0],
    );
    f.add(
      'satin',
      new BoxGeometry(0.4, 0.04, 0.2),
      '#2b2f3c',
      [1.05, 0.775, -2.0],
    );
    for (let i = 0; i < 7; i += 1)
      f.add(
        'satin',
        new BoxGeometry(0.018, 0.02, 0.03),
        ['#f2b134', '#58e0b5', '#e4572e'][i % 3]!,
        [0.9 + i * 0.05, 0.803, -2.04 + ((i * 5) % 4) * 0.027],
      );
    f.add(
      'satin',
      new CylinderGeometry(0.06, 0.045, 0.1, 16),
      '#c0503a',
      [0.6, 0.81, -2.05],
    );
    for (let i = 0; i < 9; i += 1)
      f.add(
        'matte',
        new SphereGeometry(0.045, 8, 6),
        i % 2 ? '#3f8f4f' : '#5fae5f',
        [
          0.6 + Math.sin(i * 2.4) * 0.06,
          0.9 + (i % 3) * 0.05,
          -2.05 + Math.cos(i * 2.4) * 0.06,
        ],
        [0, i, 0.4],
        [1, 0.5, 1],
      );
    f.add(
      'glow',
      new BoxGeometry(1.4, 0.03, 0.05),
      '#ffd0e8',
      [1.3, 2.5, -2.4],
    );
    // Bulbs on a wire along the back wall.
    const bulbs = ['#ffd166', '#ff7b7b', '#7be0ff', '#a6ff9e', '#ff9bf0'];
    for (let i = 0; i < 11; i += 1)
      f.add('glow', new SphereGeometry(0.022, 8, 6), bulbs[i % 5]!, [
        0.5 + i * 0.155,
        2.02 - 0.16 * Math.sin((i / 10) * Math.PI) - 0.05,
        -3.56,
      ]);
    f.into(s, root);

    const poster = props.picture(
      1.1,
      0.72,
      440,
      (g, w, h) => {
        g.fillStyle = '#ffcf56';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#e4572e';
        for (let i = 0; i < 12; i += 1) {
          g.beginPath();
          g.moveTo(w / 2, h * 1.05);
          g.arc(
            w / 2,
            h * 1.05,
            w,
            Math.PI + (i * Math.PI) / 12,
            Math.PI + ((i + 0.5) * Math.PI) / 12,
          );
          g.fill();
        }
        g.fillStyle = '#2b1b3d';
        g.textAlign = 'center';
        g.font = `700 74px ${SIGN}`;
        g.fillText('CAMPUS RADIO', w / 2, 112, w - 30);
        g.font = `600 38px ${SIGN}`;
        g.fillText('Hello? Who is this?', w / 2, 174, w - 40);
        g.font = `600 28px ${SIGN}`;
        g.fillText('Prank calls, every afternoon', w / 2, 244, w - 40);
      },
      { parent: root },
    );
    poster.mesh.position.set(1.32, 1.42, -3.59);

    this.light = props.picture(
      0.62,
      0.2,
      372,
      (g, w, h) => {
        const b = this.cue && BUTTONS[this.cue];
        g.fillStyle = b ? b.color : '#1c2233';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = b ? '#fff8e6' : '#3d4763';
        g.lineWidth = 8;
        g.strokeRect(5, 5, w - 10, h - 10);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = b ? '#fff' : '#66728f';
        g.font = `700 ${b ? 58 : 32}px ${SIGN}`;
        g.fillText(
          b ? `${b.key}  ${b.word}` : 'wait for it…',
          w / 2,
          h * 0.54,
          w - 36,
        );
      },
      { lit: true, parent: root },
    );
    this.light.mesh.position.set(1.41, 1.86, WALL + 0.075);
    const b = new Forge();
    b.add(
      'satin',
      new RoundedBoxGeometry(0.67, 0.25, 0.05, 2, 0.02),
      '#e9dcc3',
      [1.41, 1.86, WALL + 0.045],
    );
    b.add(
      'satin',
      new RoundedBoxGeometry(0.57, 0.2, 0.05, 2, 0.02),
      '#e9dcc3',
      [0.44, 1.7, WALL + 0.06],
    );
    b.into(s, root);
  }

  // ------------------------------------------------------------------- outside

  private outside() {
    const { s, root, props } = this;
    const f = new Forge();
    // Two loudspeakers on a mast, steps, a bench of crates.
    f.add(
      'metal',
      new CylinderGeometry(0.03, 0.035, 1.5, 10),
      '#5a6072',
      [-0.6, 3.35, -1.1],
    );
    for (const [yaw, y] of [
      [0.65, 3.95],
      [-0.5, 3.7],
    ] as const) {
      const cone = new CylinderGeometry(0.29, 0.05, 0.42, 24, 1, true).rotateX(
        -Math.PI / 2,
      );
      f.add(
        'satin',
        cone,
        '#dfe3ea',
        [-0.6 - Math.sin(yaw) * 0.3, y, -1.1 - Math.cos(yaw) * 0.3],
        [0, yaw, 0],
      );
      const inner = new CylinderGeometry(0.27, 0.04, 0.4, 24, 1, true)
        .rotateX(-Math.PI / 2)
        .scale(-1, 1, 1);
      f.add(
        'matte',
        inner,
        '#7a8090',
        [-0.6 - Math.sin(yaw) * 0.31, y, -1.1 - Math.cos(yaw) * 0.31],
        [0, yaw, 0],
      );
      f.add('satin', new SphereGeometry(0.07, 12, 8), '#c0503a', [
        -0.6 - Math.sin(yaw) * 0.08,
        y,
        -1.1 - Math.cos(yaw) * 0.08,
      ]);
    }
    const bulbs = ['#ffd166', '#ff7b7b', '#7be0ff', '#a6ff9e', '#ff9bf0'];
    for (let i = 0; i < 19; i += 1)
      f.add('glow', new SphereGeometry(0.035, 8, 6), bulbs[i % 5]!, [
        -2.45 + i * 0.147,
        2.47 - 0.07 * Math.abs(Math.sin((i / 18) * Math.PI * 3)),
        -2.44,
      ]);
    for (let i = 0; i < 13; i += 1)
      f.add('glow', new SphereGeometry(0.035, 8, 6), bulbs[(i + 2) % 5]!, [
        0.3 + i * 0.163,
        2.47 - 0.07 * Math.abs(Math.sin((i / 12) * Math.PI * 2)),
        -3.99,
      ]);
    f.into(s, root);
    const sign = props.picture(
      1.8,
      1.5,
      600,
      (g, w, h) => {
        g.fillStyle = '#1f5f6b';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#ffcf56';
        g.lineWidth = 14;
        g.strokeRect(16, 16, w - 32, h - 32);
        g.fillStyle = '#ffcf56';
        g.textAlign = 'center';
        g.font = `700 128px ${SIGN}`;
        g.fillText('CAMPUS', w / 2, 158, w - 70);
        g.fillStyle = '#fff6e4';
        g.font = `700 160px ${SIGN}`;
        g.fillText('RADIO', w / 2, 300, w - 70);
        g.fillStyle = '#ff8c69';
        g.font = `600 44px ${SIGN}`;
        g.fillText('Your call. Our problem.', w / 2, 384, w - 80);
        // Waves.
        g.lineWidth = 9;
        for (let i = 0; i < 4; i += 1) {
          g.strokeStyle = `rgba(255,207,86,${0.9 - i * 0.2})`;
          g.beginPath();
          g.arc(w / 2, 486, 18 + i * 24, Math.PI * 1.2, Math.PI * 1.8);
          g.stroke();
        }
      },
      { parent: root },
    );
    sign.mesh.position.set(1.25, 1.3, -3.77);
    sign.mesh.rotation.y = Math.PI;
    // The back of the lamp: the lawn sees it as well.
    const lamp = this.lamp!.mesh.clone();
    lamp.position.set(-1.0, 2.32, WALL - 0.13);
    lamp.rotation.y = Math.PI;
    lamp.scale.setScalar(1.35);
    root.add(lamp);
  }

  // ------------------------------------------------------------------ handling

  /** What lies under this line of sight; `rows`: the monitor's lines too. */
  under(ray: Ray): Target | undefined {
    this.root.updateWorldMatrix(true, true);
    const p = this.on(ray, this.panel, 0.05);
    if (p) {
      const i = Math.round(p.x / STEP) + 3;
      if (
        i >= 0 &&
        i < 7 &&
        Math.abs(p.z) < SIZE / 2 + 0.01 &&
        Math.abs(p.x - (i - 3) * STEP) < STEP / 2
      )
        return CUES[i];
      if (Math.abs(p.x - RED_X) < 0.095 && Math.abs(p.z) < 0.1)
        return 'forbidden';
    }
    if (!this.rows.length || !this.screen) return undefined;
    this.inverse.copy(this.screen.mesh.matrixWorld).invert();
    this.sight.copy(ray).applyMatrix4(this.inverse);
    const k = -this.sight.origin.z / this.sight.direction.z;
    if (!(k > 0)) return undefined;
    this.sight.at(k, this.hit);
    const h = 0.61 * (HIGH / WIDE);
    const v = 0.5 - this.hit.y / h;
    if (Math.abs(this.hit.x) > 0.3 || v < 0.18 || v > 0.98) return undefined;
    return (['phone1', 'phone2', 'phone3'] as const)[
      Math.min(2, Math.floor((v * HIGH - 58) / 80))
    ];
  }
  /** Where a line of sight meets the plane at height `y` of something. */
  private on(ray: Ray, of: Object3D, y: number): Vector3 | undefined {
    this.inverse.copy(of.matrixWorld).invert();
    this.sight.copy(ray).applyMatrix4(this.inverse);
    const k = (y - this.sight.origin.y) / this.sight.direction.y;
    return k > 0 ? this.sight.at(k, this.hit) : undefined;
  }

  /** Where the finger goes, in the cabin's frame. */
  finger(target: Cue | 'forbidden', out: Vector3): Vector3 {
    const x =
      target === 'forbidden' ? RED_X : (CUES.indexOf(target) - 3) * STEP;
    return out
      .set(x, 0.055, 0)
      .applyAxisAngle(X, TILT)
      .add(this.hit.set(...PANEL));
  }

  press(target: Cue | 'forbidden'): void {
    if (target === 'forbidden') this.redDown = 1;
    else {
      const cap = this.caps.get(target);
      if (cap) cap.down = 1;
    }
  }

  setListeners(n: number): void {
    if (n === this.listeners) return;
    this.listeners = n;
    this.count?.redraw();
  }
  private wasOn = false;
  private wasCue: Cue | undefined;

  update(dt: number): void {
    const { s } = this;
    if (!s.drawn) return;
    const t = s.clock;
    if (this.wasOn !== this.onAir) {
      this.wasOn = this.onAir;
      this.lamp!.redraw();
    }
    if (this.wasCue !== this.cue) {
      this.wasCue = this.cue;
      this.light!.redraw();
    }
    this.light!.mesh.scale.setScalar(
      this.cue ? 1 + 0.05 * Math.sin(t * 12) : 1,
    );
    this.caps.forEach((c, cue) => {
      c.down = Math.max(0, c.down - dt * 5);
      c.mesh.position.y = 0.036 - 0.018 * Math.min(1, c.down * 2);
      const shine =
        this.help && this.cue === cue ? 0.9 + 0.7 * Math.sin(t * 10) : 0.32;
      c.mesh.material.emissiveIntensity = shine + c.down * 0.9;
    });
    this.redDown = Math.max(0, this.redDown - dt * 2.5);
    this.red.children.at(-1)!.position.y =
      0.026 - 0.014 * Math.min(1, this.redDown * 2);
    this.open +=
      ((this.uncovered && !this.taped ? 1 : 0) - this.open) *
      Math.min(1, dt * 9);
    this.cover.rotation.x = -1.9 * this.open;
    for (const strip of this.tape) strip.visible = this.taped;
    this.shown += (this.meter - this.shown) * Math.min(1, dt * 4);
    const nervous = this.onAir
      ? 0.025 * Math.sin(t * 23) * (0.3 + (this.face?.mouth ?? 0))
      : 0;
    this.needle.rotation.z =
      (0.5 - Math.min(1, this.shown + nervous)) * 0.76 * Math.PI;
    for (let i = 0; i < 3; i += 1) {
      const row = this.rows[i];
      const on = row
        ? (t + i * 0.3) % 0.9 < 0.5
        : this.onAir && this.face && i === 1;
      this.phone[i]!.material.color.set(on ? '#5dffa0' : '#203a2c');
    }
    // A cartoon needs no more than fifteen pictures a second.
    if (t - this.drawnAt < 1 / 15) return;
    this.drawnAt = t;
    const g = this.screen!.canvas.getContext('2d');
    if (!g) return;
    if (this.face)
      drawFace(g, this.face.id, this.face.name, t, this.face.mouth);
    else drawIdle(g, t, this.title, this.rows);
    const map = (this.screen!.mesh.material as MeshBasicMaterial).map;
    if (map) map.needsUpdate = true;
  }
}
const X = new Vector3(1, 0, 0);
