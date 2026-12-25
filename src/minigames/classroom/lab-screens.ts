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
import type { Question } from '../rounds';
import { codeLines, fileName, paintLine } from './code-view';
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
export interface Verdict {
  right: boolean;
  file: string;
  text: string;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { alpha: false })!;
}

/** The player's editor: file, code with a blinking cursor, terminal, status bar. */
export class Editor {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private readonly glow: MeshBasicMaterial | undefined;
  private key = '';

  constructor(stage: ClassStage, seat: Seat) {
    if (typeof document === 'undefined') return;
    const s = SCREENS[stage.room.pc ?? 'bench'];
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
    const fade = soft.createRadialGradient(32, 0, 2, 32, 0, 60);
    fade.addColorStop(0, '#ffffff');
    fade.addColorStop(1, '#000000');
    soft.fillStyle = fade;
    soft.fillRect(0, 0, 64, 64);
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
  }

  show(q: Question, index: number, time: number, last: Verdict | undefined) {
    const { g } = this;
    if (!g) return;
    const on = Math.floor(time * 1.9) % 2 === 0;
    const key = `${index}|${on}|${last ? last.file + last.right : ''}`;
    if (key === this.key) return;
    this.key = key;
    const state = last ? (last.right ? '#1f9d63' : '#c8402f') : '#2b4fb8';
    this.glow!.color.set(last ? state : '#9db4ff');
    g.fillStyle = '#171b2e';
    g.fillRect(0, 0, W, H);
    // ---- files and folders
    g.fillStyle = '#10131f';
    g.fillRect(0, 0, W, 50);
    g.fillRect(0, 0, 56, H);
    g.textBaseline = 'middle';
    const file = fileName(q.code ?? '', index);
    g.fillStyle = '#171b2e';
    g.fillRect(56, 0, 226, 50);
    g.fillStyle = '#7ea0ff';
    g.fillRect(56, 0, 226, 4);
    g.font = `26px ${MONO}`;
    g.fillStyle = '#e8ecfa';
    g.fillText(file, 78, 28);
    g.fillStyle = '#7f8bb0';
    g.fillText('input.txt', 312, 28);
    for (let i = 0; i < 4; i += 1) {
      g.fillStyle = i ? '#4b557c' : '#cfd8ff';
      g.fillRect(17, 74 + i * 56, 22, 3);
      g.fillRect(17, 82 + i * 56, 22, 3);
      g.fillRect(17, 90 + i * 56, i % 2 ? 14 : 22, 3);
    }
    // ---- the code
    const lines = codeLines(q.code ?? '');
    const longest = lines.reduce((n, l) => Math.max(n, l.length), 1);
    g.font = `100px ${MONO}`;
    const size = Math.min(
      44,
      ((W - 190) / longest / g.measureText('m').width) * 100,
    );
    g.font = `${size}px ${MONO}`;
    const wide = g.measureText('m').width,
      lead = Math.min(62, size * 1.5),
      top = 104;
    lines.forEach((line, i) => {
      const y = top + i * lead;
      if (i === lines.length - 1) {
        g.fillStyle = '#222843';
        g.fillRect(56, y - lead / 2, W - 56, lead);
      }
      g.fillStyle = i === lines.length - 1 ? '#aeb9e6' : '#566089';
      g.textAlign = 'right';
      g.fillText(String(i + 1), 112, y);
      g.textAlign = 'left';
      let x = 140;
      for (const p of paintLine(line)) {
        g.fillStyle = INK[p.paint];
        g.fillText(p.text, x, y);
        x += p.text.length * wide;
      }
      if (on && i === lines.length - 1) {
        g.fillStyle = '#ffd479';
        g.fillRect(x + 3, y - size * 0.55, 4, size * 1.1);
      }
    });
    // ---- the terminal
    const at = 372;
    g.fillStyle = '#0c0f19';
    g.fillRect(56, at, W - 56, H - at);
    g.fillStyle = '#2a3154';
    g.fillRect(56, at, W - 56, 2);
    g.font = `600 22px ${MONO}`;
    g.fillStyle = '#8f9ac4';
    g.fillText('TERMINAL', 78, at + 26);
    g.font = `29px ${MONO}`;
    const row = (n: number, text: string, color: string) => {
      g.fillStyle = color;
      let s = 29;
      do g.font = `${s}px ${MONO}`;
      while (g.measureText(text).width > W - 100 && (s -= 1) > 17);
      g.fillText(text, 78, at + 68 + n * 40);
    };
    if (last) {
      row(0, `$ run ${last.file}`, '#cfd6ee');
      row(
        1,
        last.right ? '✓ build passed   0 errors' : '✗ build failed   1 error',
        last.right ? '#5fe0a0' : '#ff8270',
      );
      row(2, last.text, last.right ? '#a9ebc9' : '#ffc2b8');
    } else {
      row(0, `$ run ${file}`, '#cfd6ee');
      row(1, '✗ 1 test failed: find the bug', '#ffb35c');
      row(2, `$ ${on ? '▌' : ''}`, '#cfd6ee');
    }
    g.fillStyle = state;
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = '#ffffff';
    g.font = `22px ${MONO}`;
    g.fillText(
      last ? (last.right ? 'Build passed' : 'Build failed') : 'Ready',
      20,
      H - 16,
    );
    g.textAlign = 'right';
    g.fillText(`Ln ${lines.length}   UTF-8`, W - 20, H - 16);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    this.texture!.needsUpdate = true;
  }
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
