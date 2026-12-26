import {
  AdditiveBlending,
  CanvasTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { paintLine } from './code-view';
import type { Paint } from './code-view';
import type { Seat } from './room';
import type { ClassStage } from './stage';

// The screens of a CS lab while a game runs there: the player's own editor,
// large and sharp, and what the others work on.

/** Middle and size of the picture, seen from the chair (m); art/furniture.py, `monitor`. */
export const SCREENS = {
  bench: { x: -0.04, y: 1.063, z: -0.7035, w: 0.515, h: 0.295 },
  desk: { x: -0.02, y: 1.063, z: -0.6938, w: 0.4738, h: 0.2714 },
} as const;

const MONO = "Consolas, 'Cascadia Mono', 'DejaVu Sans Mono', monospace";
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
const INK: Record<Paint, string> = {
  word: '#d7dcec',
  key: '#c792ea',
  number: '#f7a86c',
  string: '#b9e08c',
  note: '#7f8bb0',
  sign: '#89ddff',
};

const W = 1040,
  H = 596;
/** First line of the program, and from one to the next (px). */
const TOP = 142,
  LEAD = 41,
  SIZE = 32;
/** Left edge of the code. */
const CODE = 140;
/** The panel under the program. */
const PANEL = 418;
const RUN = { x: 872, y: 6, w: 158, h: 40 } as const;
/** Where the three repairs stand in the panel. */
const OFFER = { y: PANEL + 40, lead: 36 } as const;

/** What the mouse is over. */
export type Under =
  { on: 'line'; n: number } | { on: 'offer'; n: number } | { on: 'run' };

/** Everything that stands on the player's screen. */
export interface EditorView {
  file: string;
  task: string;
  code: readonly string[];
  /** The line that is being mended, from 1. */
  open?: number | undefined;
  /** So many letters of that line have been typed. */
  typed?: number | undefined;
  fine: ReadonlySet<number>;
  /** The three repairs. */
  offers?: readonly string[] | undefined;
  picked?: number | undefined;
  canRun: boolean;
  /** The terminal: what came out and what was wanted. */
  got: readonly string[];
  error?: string | undefined;
  want: readonly string[];
  /** Colour of the bar at the bottom. */
  mood: 'plain' | 'good' | 'bad';
  status: string;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { alpha: false })!;
}

/** The player's editor: file, program, repairs or terminal, status bar. */
export class Editor {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private readonly glow: MeshBasicMaterial | undefined;
  private readonly bar: Mesh | undefined;
  private readonly arrow: Mesh | undefined;
  private readonly size: { w: number; h: number };
  private code: readonly string[] = [];
  private offering = false;

  constructor(stage: ClassStage, seat: Seat) {
    const s = (this.size = SCREENS[stage.room.pc ?? 'bench']);
    if (typeof document === 'undefined') return;
    this.g = canvas(W, H);
    this.texture = stage.own(new CanvasTexture(this.g.canvas));
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    const m = new Mesh(
      stage.own(new PlaneGeometry(s.w, s.h)),
      stage.own(
        new MeshBasicMaterial({ map: this.texture, toneMapped: false }),
      ),
    );
    m.name = 'own-screen';
    m.position.set(seat.x + s.x, s.y, seat.z + s.z);
    stage.frame.add(m);
    // The light of the screen on the desk.
    const soft = canvas(64, 64);
    // Half an oval that has faded out before the edges of the plane.
    soft.setTransform(1, 0, 0, 2, 32, 0);
    const fade = soft.createRadialGradient(0, 0, 1, 0, 0, 31);
    fade.addColorStop(0, '#8a8a8a');
    fade.addColorStop(0.5, '#2c2c2c');
    fade.addColorStop(1, '#000000');
    soft.fillStyle = fade;
    soft.fillRect(-32, 0, 64, 32);
    this.glow = stage.own(
      new MeshBasicMaterial({
        map: stage.own(new CanvasTexture(soft.canvas)),
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.2,
      }),
    );
    const light = new Mesh(stage.own(new PlaneGeometry(0.62, 0.34)), this.glow);
    light.rotation.x = -Math.PI / 2;
    light.position.set(seat.x + s.x, 0.7622, seat.z + s.z + 0.17);
    stage.frame.add(light);
    // What the mouse is over, and the arrow: meshes of their own, so that the
    // picture is not drawn again for every step of the mouse.
    this.bar = new Mesh(
      stage.own(new PlaneGeometry(1, 1)),
      stage.own(
        new MeshBasicMaterial({
          color: '#8fb0ff',
          transparent: true,
          opacity: 0.2,
          toneMapped: false,
          depthWrite: false,
        }),
      ),
    );
    this.arrow = new Mesh(
      stage.own(
        new PlaneGeometry(0.017, 0.0255).translate(0.0085, -0.01275, 0),
      ),
      stage.own(
        new MeshBasicMaterial({
          map: stage.own(pointer()),
          transparent: true,
          toneMapped: false,
          depthWrite: false,
        }),
      ),
    );
    this.bar.position.z = 0.0012;
    this.arrow.position.z = 0.0022;
    this.arrow.renderOrder = 2;
    this.bar.visible = false;
    m.add(this.bar, this.arrow);
  }

  // --------------------------------------------------------------- the mouse

  /** `x`, `y`: shares of the screen, y down. */
  under(x: number, y: number): Under | undefined {
    const px = x * W,
      py = y * H;
    if (
      px > RUN.x - 12 &&
      px < RUN.x + RUN.w + 12 &&
      py > RUN.y - 8 &&
      py < RUN.y + RUN.h + 12
    )
      return { on: 'run' };
    const n = Math.floor((py - TOP + LEAD / 2) / LEAD);
    if (n >= 0 && n < this.code.length && px > 56 && py < PANEL)
      return { on: 'line', n: n + 1 };
    const o = Math.floor((py - OFFER.y) / OFFER.lead);
    if (this.offering && o >= 0 && o < 3 && px > 56)
      return { on: 'offer', n: o };
    return undefined;
  }
  /** The middle of a thing, for whoever plays with the keys. */
  placeOf(u: Under): { x: number; y: number } {
    if (u.on === 'run')
      return { x: (RUN.x + RUN.w / 2) / W, y: (RUN.y + RUN.h * 0.6) / H };
    if (u.on === 'line')
      return { x: 0.62, y: (TOP + (u.n - 1) * LEAD + 6) / H };
    return { x: 0.62, y: (OFFER.y + (u.n + 0.6) * OFFER.lead) / H };
  }
  /** Arrow and light bar. */
  point(x: number, y: number, over: Under | undefined, on: boolean) {
    const { bar, arrow, size } = this;
    if (!bar || !arrow) return;
    arrow.visible = on;
    arrow.position.x = (x - 0.5) * size.w;
    arrow.position.y = (0.5 - y) * size.h;
    bar.visible = on && over !== undefined;
    if (!over || !on) return;
    const box =
      over.on === 'run'
        ? RUN
        : over.on === 'line'
          ? { x: 56, y: TOP + (over.n - 1.5) * LEAD, w: W - 56, h: LEAD }
          : {
              x: 56,
              y: OFFER.y + over.n * OFFER.lead,
              w: W - 56,
              h: OFFER.lead,
            };
    bar.scale.set((box.w / W) * size.w, (box.h / H) * size.h, 1);
    bar.position.x = ((box.x + box.w / 2) / W - 0.5) * size.w;
    bar.position.y = (0.5 - (box.y + box.h / 2) / H) * size.h;
  }

  // ------------------------------------------------------------- the picture

  show(v: EditorView) {
    const { g } = this;
    this.code = v.code;
    this.offering = Boolean(v.offers);
    if (!g) return;
    const state = { plain: '#2b4fb8', good: '#1f9d63', bad: '#c8402f' }[v.mood];
    this.glow!.color.set(v.mood === 'plain' ? '#9db4ff' : state);
    this.glow!.opacity = 0.2;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#171b2e';
    g.fillRect(0, 0, W, H);
    // ---- file and Run
    g.fillStyle = '#10131f';
    g.fillRect(0, 0, W, 52);
    g.fillRect(0, 0, 56, H);
    g.fillStyle = '#171b2e';
    g.fillRect(56, 0, 226, 52);
    g.fillStyle = '#7ea0ff';
    g.fillRect(56, 0, 226, 4);
    g.font = `26px ${MONO}`;
    g.fillStyle = '#e8ecfa';
    g.fillText(v.file, 78, 29);
    for (let i = 0; i < 4; i += 1) {
      g.fillStyle = i ? '#4b557c' : '#cfd8ff';
      for (let k = 0; k < 3; k += 1)
        g.fillRect(17, 76 + i * 56 + k * 8, k === 2 && i % 2 ? 14 : 22, 3);
    }
    g.fillStyle = v.canRun ? '#1f9d63' : '#2a3050';
    g.beginPath();
    g.roundRect(RUN.x, RUN.y, RUN.w, RUN.h, 6);
    g.fill();
    g.fillStyle = v.canRun ? '#ffffff' : '#6b769f';
    g.beginPath();
    g.moveTo(RUN.x + 20, RUN.y + 10);
    g.lineTo(RUN.x + 40, RUN.y + 20);
    g.lineTo(RUN.x + 20, RUN.y + 30);
    g.fill();
    g.font = `600 25px ${SIGN}`;
    g.fillText('Run', RUN.x + 54, RUN.y + 22);
    g.globalAlpha = 0.7;
    g.fillText('R', RUN.x + 124, RUN.y + 22);
    g.globalAlpha = 1;
    // ---- what the program should do
    g.fillStyle = '#ffd479';
    g.font = `600 33px ${SIGN}`;
    g.fillText(v.task, 78, 88);
    // ---- the program
    g.font = `${SIZE}px ${MONO}`;
    const wide = g.measureText('m').width;
    v.code.forEach((full, i) => {
      const n = i + 1,
        y = TOP + i * LEAD,
        mine = n === v.open;
      const line =
        mine && v.typed !== undefined ? full.slice(0, v.typed) : full;
      if (mine) {
        g.fillStyle = '#3a2f1c';
        g.fillRect(56, y - LEAD / 2, W - 56, LEAD);
        g.fillStyle = '#ffd479';
        g.fillRect(56, y - LEAD / 2, 5, LEAD);
      }
      const fine = v.fine.has(n);
      g.fillStyle = fine ? '#5fe0a0' : mine ? '#ffd479' : '#7480ad';
      g.textAlign = 'right';
      g.fillText(String(n), 112, y);
      g.textAlign = 'left';
      let x = CODE;
      for (const p of paintLine(line)) {
        g.fillStyle = INK[p.paint];
        g.fillText(p.text, x, y);
        x += p.text.length * wide;
      }
      if (mine && v.typed !== undefined) {
        g.fillStyle = '#ffd479';
        g.fillRect(x + 2, y - SIZE * 0.5, 4, SIZE);
      }
      if (fine) {
        g.fillStyle = '#5fe0a0';
        g.font = `600 24px ${SIGN}`;
        g.fillText('fine', W - 84, y);
        g.font = `${SIZE}px ${MONO}`;
      }
    });
    // ---- repairs or terminal
    g.fillStyle = '#0c0f19';
    g.fillRect(56, PANEL, W - 56, H - PANEL);
    g.fillStyle = '#2a3154';
    g.fillRect(56, PANEL, W - 56, 2);
    if (v.offers) this.repairs(g, v, v.offers);
    else this.terminal(g, v);
    g.fillStyle = state;
    g.fillRect(0, H - 28, W, 28);
    g.fillStyle = '#ffffff';
    g.font = `21px ${SIGN}`;
    g.fillText(v.status, 20, H - 13);
    g.textBaseline = 'alphabetic';
    this.texture!.needsUpdate = true;
  }

  private repairs(
    g: CanvasRenderingContext2D,
    v: EditorView,
    offers: readonly string[],
  ) {
    g.font = `600 24px ${SIGN}`;
    g.fillStyle = '#ffd479';
    g.fillText(`Write line ${v.open} new:`, 78, PANEL + 22);
    offers.forEach((o, i) => {
      const y = OFFER.y + i * OFFER.lead;
      const mine = v.picked === i;
      if (mine) {
        g.fillStyle = '#2b4fb8';
        g.fillRect(56, y, W - 56, OFFER.lead);
      }
      g.fillStyle = mine ? '#ffffff' : '#8f9ac4';
      g.font = `600 26px ${SIGN}`;
      g.fillText(String(i + 1), 78, y + OFFER.lead / 2 + 1);
      g.font = `28px ${MONO}`;
      let x = 122;
      const wide = g.measureText('m').width;
      for (const p of paintLine(o.trimStart())) {
        g.fillStyle = mine ? '#ffffff' : INK[p.paint];
        g.fillText(p.text, x, y + OFFER.lead / 2 + 1);
        x += p.text.length * wide;
      }
    });
  }

  private terminal(g: CanvasRenderingContext2D, v: EditorView) {
    const { got, want, error } = v;
    const split = 760;
    g.fillStyle = '#2a3154';
    g.fillRect(split - 22, PANEL + 12, 2, H - PANEL - 52);
    g.font = `600 22px ${SIGN}`;
    g.fillStyle = '#8f9ac4';
    g.fillText('It printed', 78, PANEL + 22);
    g.fillText('It should print', split, PANEL + 22);
    const row = (
      text: string,
      x: number,
      n: number,
      color: string,
      room: number,
    ) => {
      let s = 24;
      do g.font = `${s}px ${MONO}`;
      while (g.measureText(text).width > room && (s -= 1) > 15);
      g.fillStyle = color;
      g.fillText(text, x, PANEL + 50 + n * 23);
    };
    want
      .slice(0, 5)
      .forEach((l, i) => row(l, split, i, '#a9ebc9', W - split - 10));
    const lines = got.slice(0, error ? 3 : 5);
    const ink =
      v.mood === 'good' ? '#a9ebc9' : v.mood === 'bad' ? '#ffc2b8' : '#e8ecfa';
    lines.forEach((l, i) => row(l, 78, i, ink, split - 120));
    if (error) row(error, 78, lines.length, '#ff8270', split - 120);
    else if (!got.length && v.mood === 'plain')
      row('(nothing)', 78, 0, '#7f8bb0', split - 120);
  }

  /** The picture tears: slices that slide, wrong colours. `k` 0..1. */
  tear(k: number, random: () => number) {
    const { g } = this;
    if (!g) return;
    for (let i = 0; i < 3 + k * 9; i += 1) {
      const y = Math.floor(random() * H),
        h = 6 + Math.floor(random() * 46),
        by = (random() - 0.5) * 260 * k;
      g.drawImage(g.canvas, 0, y, W, h, by, y, W, h);
      if (random() < k * 0.6) {
        g.fillStyle = ['#ff2a5e66', '#28f0c055', '#ffffff44'][
          Math.floor(random() * 3)
        ]!;
        g.fillRect(random() * W, y, 60 + random() * 420, h * 0.6);
      }
    }
    this.glow!.opacity = 0.12 + random() * 0.3;
    this.texture!.needsUpdate = true;
  }

  /** The computer has given up; the right line stands there to learn from. */
  stopped(line: string, why: string, share: number) {
    const { g } = this;
    if (!g) return;
    g.fillStyle = '#23389c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff';
    g.textBaseline = 'alphabetic';
    g.font = `600 58px ${SIGN}`;
    g.fillText('This computer has had enough.', 64, 128);
    g.font = `30px ${SIGN}`;
    g.fillStyle = '#c9d3ff';
    g.fillText('The line should have been', 64, 204);
    g.fillStyle = '#ffffff';
    let s = 42;
    do g.font = `${s}px ${MONO}`;
    while (g.measureText(line.trim()).width > W - 150 && (s -= 2) > 20);
    g.fillStyle = '#16245f';
    g.fillRect(64, 226, W - 128, 74);
    g.fillStyle = '#ffd479';
    g.fillText(line.trim(), 84, 263 + s * 0.33);
    g.fillStyle = '#ffffff';
    g.font = `32px ${SIGN}`;
    g.fillText(`${why.charAt(0).toUpperCase()}${why.slice(1)}.`, 64, 356);
    g.fillStyle = '#c9d3ff';
    g.font = `27px ${SIGN}`;
    g.fillText(`Blowing out the smoke: ${Math.round(share * 100)} %`, 64, 486);
    g.fillStyle = '#16245f';
    g.fillRect(64, 506, W - 128, 16);
    g.fillStyle = '#ffffff';
    g.fillRect(64, 506, (W - 128) * share, 16);
    this.glow!.color.set('#5a78ff');
    this.glow!.opacity = 0.24;
    this.texture!.needsUpdate = true;
  }

  /** Black, or black with a few words of the start. */
  boot(lines: readonly string[]) {
    const { g } = this;
    if (!g) return;
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#c4cad8';
    g.font = `28px ${MONO}`;
    lines.forEach((l, i) => g.fillText(l, 48, 74 + i * 44));
    this.glow!.color.set('#c4cad8');
    this.glow!.opacity = lines.length ? 0.06 : 0;
    this.texture!.needsUpdate = true;
  }
}

/** An arrow with a dark edge. */
function pointer() {
  const g = document.createElement('canvas').getContext('2d')!;
  g.canvas.width = 64;
  g.canvas.height = 96;
  g.beginPath();
  g.moveTo(4, 4);
  for (const [x, y] of [
    [4, 74],
    [21, 58],
    [33, 88],
    [45, 83],
    [33, 54],
    [56, 54],
  ] as const)
    g.lineTo(x, y);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.strokeStyle = '#10131f';
  g.stroke();
  const t = new CanvasTexture(g.canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const w = 320,
  h = 183;
type Draw = (g: CanvasRenderingContext2D, step: number) => void;

/** Pretend code: bars like words, one more with every step. */
const code =
  (paper: string, inks: readonly string[], seed: number): Draw =>
  (g, step) => {
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#00000050';
    g.fillRect(0, 0, w, 15);
    g.fillRect(0, 0, 17, h);
    const lines = 12;
    const total = 5 + (step % (lines * 5 - 6));
    for (let n = 0; n < total; n += 1) {
      const row = Math.floor(n / 5),
        k = (n * 37 + row * 53 + seed) % 29;
      if ((row * 7 + seed) % 5 === 0 && n % 5 > 1) continue;
      g.fillStyle = inks[(n + seed + row) % inks.length]!;
      const indent = 26 + ((row * 3 + seed) % 3) * 13;
      g.fillRect(indent + (n % 5) * 42, 24 + row * 13, 14 + k, 5);
    }
  };
const DRAWINGS: readonly { draw: Draw; every: number }[] = [
  {
    draw: code('#1a1e31', ['#c792ea', '#89ddff', '#d7dcec', '#b9e08c'], 3),
    every: 0.31,
  },
  {
    draw: code('#fbfbf7', ['#2b4fb8', '#a3456d', '#3c4257', '#2f8a57'], 11),
    every: 0.47,
  },
  {
    // A terminal that runs along.
    every: 0.8,
    draw: (g, step) => {
      g.fillStyle = '#0b0d12';
      g.fillRect(0, 0, w, h);
      g.font = `11px ${MONO}`;
      for (let i = 0; i < 12; i += 1) {
        const n = step + i;
        g.fillStyle = n % 7 === 0 ? '#ff8270' : n % 3 ? '#8fe3b0' : '#cfd6ee';
        g.fillText(
          n % 7 === 0
            ? `test ${n % 40} … failed`
            : n % 3
              ? `test ${n % 40} … ok`
              : `$ run part${n % 9}`,
          10,
          16 + i * 14,
        );
      }
    },
  },
  {
    // Somebody reads the lecture slides again.
    every: Infinity,
    draw: (g) => {
      g.fillStyle = '#dfe3ea';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.fillRect(62, 14, 244, 158);
      g.fillStyle = '#1d3f94';
      g.fillRect(62, 14, 244, 26);
      g.fillStyle = '#ffffff';
      g.font = '600 14px Bahnschrift, Arial, sans-serif';
      g.fillText('Loops and arrays', 74, 32);
      for (let i = 0; i < 5; i += 1) {
        g.fillStyle = '#e2a52b';
        g.fillRect(76, 56 + i * 21, 6, 6);
        g.fillStyle = '#596080';
        g.fillRect(90, 56 + i * 21, 110 + ((i * 47) % 90), 6);
      }
      g.fillStyle = '#b6bfd2';
      for (let i = 0; i < 5; i += 1) g.fillRect(8, 14 + i * 32, 46, 26);
    },
  },
  {
    // Nobody sits here.
    every: Infinity,
    draw: (g) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#16305f');
      sky.addColorStop(1, '#2f6a86');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.font = '600 34px Bahnschrift, Arial, sans-serif';
      g.fillText('CS LAB', w / 2, 88);
      g.font = '13px Bahnschrift, Arial, sans-serif';
      g.fillText('Press Ctrl + Alt + Del to log on', w / 2, 116);
      g.textAlign = 'left';
    },
  },
];

/** All other screens of the room: five pictures, one mesh for each. */
export class LabScreens {
  private readonly live: {
    g: CanvasRenderingContext2D;
    texture: CanvasTexture;
    draw: Draw;
    every: number;
    wait: number;
    step: number;
  }[] = [];

  constructor(stage: ClassStage, own: Seat, taken: readonly Seat[]) {
    const { room } = stage;
    if (typeof document === 'undefined' || !room.pc) return;
    const s = SCREENS[room.pc];
    const at = new Matrix4();
    const busy = DRAWINGS.length - 1;
    const kinds: Seat[][] = DRAWINGS.map(() => []);
    for (const seat of room.seats)
      if (seat !== own)
        kinds[
          taken.includes(seat) ? (seat.col * 3 + seat.row) % busy : busy
        ]!.push(seat);
    const shape = stage.own(new PlaneGeometry(s.w, s.h));
    kinds.forEach((seats, i) => {
      if (!seats.length) return;
      const { draw, every } = DRAWINGS[i]!;
      const g = canvas(w, h);
      draw(g, i * 9);
      const texture = stage.own(new CanvasTexture(g.canvas));
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      const mesh = stage.own(
        new InstancedMesh(
          shape,
          stage.own(new MeshBasicMaterial({ map: texture, color: 0xf0f0f0 })),
          seats.length,
        ),
      );
      seats.forEach((seat, k) =>
        mesh.setMatrixAt(
          k,
          at.makeTranslation(seat.x + s.x, s.y, seat.z + s.z),
        ),
      );
      mesh.name = 'lab-screens';
      stage.frame.add(mesh);
      if (every < Infinity)
        this.live.push({
          g,
          texture,
          draw,
          every,
          wait: i * 0.13,
          step: i * 9,
        });
    });
  }

  update(dt: number) {
    for (let i = 0; i < this.live.length; i += 1) {
      const l = this.live[i]!;
      l.wait -= dt;
      if (l.wait > 0) continue;
      l.wait = l.every;
      l.step += 1;
      l.draw(l.g, l.step);
      l.texture.needsUpdate = true;
    }
  }
}
