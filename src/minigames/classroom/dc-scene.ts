import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { BufferGeometry, PerspectiveCamera } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heartbeat, lookTo, shake } from '../../fx/screen';
import type { Athlete, Motion, Stance } from '../sports/athlete';
import type { Fright } from './fright';
import { over, wait } from './script';
import type { Scene } from './script';
import { ease } from './stage';
import type { ClassStage } from './stage';

// The way to the DC office, told like the scenes of scare.ts: a corridor whose
// lamps go out behind you, a door that opens by itself, a desk, a stamp. The
// corridor, the room and the clerk are invented; nothing here is a real office
// of the campus (docs/OPEN_QUESTIONS.md). Any game can call it: it needs the
// tools of `Fright` and one `Office`.

/** So long the whole scene takes, and its bright version (s). */
export const OFFICE_SECONDS = 14,
  PLAIN_SECONDS = 4;

/** Far below the classroom, where nothing else is (m). */
const DEEP = -40;
/** Half width and height of the corridor; it ends at z = 0 with the door. */
const HALF = 1.1,
  HIGH = 2.75,
  LONG = 12.4;
/** Lamps of the corridor, from behind to the door. */
const LAMPS = [10.6, 7.8, 5, 2.2] as const;
/** Half width and depth of the office behind the door. */
const WIDE = 2.1,
  BACK = -5;
const DESK = { z: -3.2, y: 0.76 } as const;
/** The clerk's chair, and where the stamp comes down. */
const CHAIR = -4,
  STAMP = { x: -0.07, z: -3.47 } as const;
/** Head of the desk lamp. */
const BULB = { x: 0.36, y: 1.2, z: -3.3 } as const;

const SIT: Stance = {
  width: 0.13,
  stagger: 0,
  hold: true,
  tracks: {
    hip: [[0, 0, -0.385, 0.06]],
    turn: [[0, -0.06, 0, 0]],
    spine: [[0, 0.24, 0, 0]],
    head: [[0, 0.1, 0, 0]],
    footL: [[0, -0.13, 0, -0.3]],
    footR: [[0, 0.13, 0, -0.3]],
    step: [[0, 1, 1]],
    toe: [[0, 0, 0]],
    handL: [[0, -0.2, 0.82, -0.42]],
    handR: [[0, 0.24, 0.87, -0.42]],
    elbowL: [[0, -0.8, -0.4, 0.3]],
    elbowR: [[0, 0.8, -0.4, 0.3]],
    dir: [[0, 0, -1, 0]],
    face: [[0, 0, 0, -1]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.7]],
  },
};
/** The stamp goes up, waits, and comes down. */
const STAMPS: Motion = {
  seconds: 2.7,
  contact: 1.5,
  fade: [0.2, 0.4],
  tracks: {
    handR: [
      [0, 0.24, 0.87, -0.42],
      [0.75, 0.13, 1.24, -0.4],
      [1.38, 0.1, 1.3, -0.4],
      [1.5, 0.07, 0.855, -0.53],
      [2, 0.07, 0.855, -0.53],
      [2.7, 0.26, 0.9, -0.42],
    ],
    spine: [
      [0, 0.24, 0, 0],
      [1.38, 0.12, 0, 0],
      [1.5, 0.36, 0, 0],
      [2.7, 0.24, 0, 0],
    ],
    dir: [[0, 0, -1, 0]],
    face: [[0, 0, 0, -1]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.75]],
  },
};

const paint = (g: BufferGeometry, color: string, light = 1) => {
  const c = new Color(color).multiplyScalar(light);
  const n = g.getAttribute('position').count;
  const all = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) c.toArray(all, i * 3);
  g.setAttribute('color', new Float32BufferAttribute(all, 3));
  return g;
};
/** Always the same heap of paper. */
const jitter = (n: number) => {
  const s = Math.sin(n * 91.7 + 4.1) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/** Walls, floor, doors, desk and files as one shape. */
function build(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    light = 1,
    turn = 0,
  ) => {
    const g = new BoxGeometry(w, h, d);
    if (turn) g.rotateY(turn);
    parts.push(paint(g.translate(x, y, z), color, light));
  };
  const WALL = '#a7ab9f',
    LOW = '#4d5d58',
    DARK = '#2f2621';
  // ---- the corridor
  const TILE = 0.55;
  for (let i = 0; i < 4; i += 1)
    for (let k = 0; k * TILE < LONG; k += 1)
      box(
        TILE - 0.012,
        0.04,
        TILE - 0.012,
        (i - 1.5) * TILE,
        -0.02,
        (k + 0.5) * TILE,
        '#8d8878',
        0.82 + 0.3 * jitter(i * 31 + k),
      );
  box(2 * HALF, 0.02, LONG + 1, 0, -0.05, LONG / 2, '#1d1c1a');
  box(2 * HALF, 0.1, LONG + 1, 0, HIGH + 0.05, LONG / 2, '#8f918a');
  box(2 * HALF, HIGH, 0.1, 0, HIGH / 2, LONG + 0.3, WALL, 0.7);
  for (const s of [-1, 1]) {
    box(0.1, HIGH, LONG + 1, s * (HALF + 0.05), HIGH / 2, LONG / 2, WALL);
    box(0.02, 1.15, LONG, s * (HALF - 0.01), 0.575, LONG / 2, LOW);
    box(0.035, 0.05, LONG, s * (HALF - 0.015), 1.17, LONG / 2, '#2b3634');
    for (const z of [3.4, 6.6, 9.8]) {
      const at = z + (s < 0 ? 0 : 1.1);
      box(0.05, 2.14, 1.06, s * (HALF - 0.02), 1.07, at, '#6b5a49');
      box(0.05, 2.04, 0.92, s * (HALF - 0.035), 1.02, at, DARK, 1.2);
      box(0.06, 0.03, 0.12, s * (HALF - 0.06), 1.02, at - 0.36, '#9a9a94');
      // Notices nobody has taken down.
      for (let i = 0; i < 3; i += 1)
        box(
          0.012,
          0.29,
          0.21,
          s * (HALF - 0.006),
          1.6 + 0.12 * jitter(z + i),
          at + 0.85 + i * 0.27,
          '#d8d3c2',
          0.85 + 0.3 * jitter(i + z * 3),
        );
    }
  }
  for (const z of LAMPS) box(0.16, 0.06, 1.25, 0, HIGH - 0.03, z, '#6d6f6b');
  // The wall with the last door.
  for (const s of [-1, 1])
    box(HALF - 0.5, HIGH, 0.16, (s * (HALF + 0.5)) / 2, HIGH / 2, -0.08, WALL);
  box(1, HIGH - 2.1, 0.16, 0, 2.1 + (HIGH - 2.1) / 2, -0.08, WALL);
  for (const s of [-1, 1])
    box(0.07, 2.17, 0.22, s * 0.53, 1.085, -0.07, '#5a4534');
  box(1.13, 0.07, 0.22, 0, 2.135, -0.07, '#5a4534');
  // ---- the office
  const mid = BACK / 2 - 0.1,
    deep = -BACK;
  box(2 * WIDE, 0.04, deep, 0, -0.02, mid, '#4a463f');
  box(2 * WIDE, 0.1, deep, 0, HIGH + 0.05, mid, '#6a6c66');
  box(2 * WIDE, HIGH, 0.1, 0, HIGH / 2, BACK - 0.12, '#7d8678');
  for (const s of [-1, 1])
    box(0.1, HIGH, deep, s * (WIDE + 0.05), HIGH / 2, mid, '#7d8678');
  // Shelves with binders, up to the ceiling.
  const BINDERS = ['#5d6b7c', '#7a4a3c', '#6a6a52', '#3f5a52', '#8a7a58'];
  for (const s of [-1, 1])
    for (let row = 0; row < 5; row += 1) {
      const y = 0.25 + row * 0.47;
      box(1.05, 0.03, 0.34, s * 1.45, y, BACK + 0.15, '#3b2f26');
      for (let i = 0; i < 11; i += 1) {
        const n = i + row * 13 + s * 50;
        if (jitter(n) > 0.4) continue;
        box(
          0.075,
          0.33 + 0.05 * jitter(n + 7),
          0.27,
          s * 1.45 - 0.45 + i * 0.09,
          y + 0.19,
          BACK + 0.16,
          BINDERS[Math.abs(n * 7) % BINDERS.length]!,
          0.9 + 0.4 * jitter(n + 3),
        );
      }
    }
  // The desk.
  box(1.7, 0.04, 0.78, 0, DESK.y - 0.02, DESK.z, '#6a3f26');
  box(1.6, 0.6, 0.03, 0, 0.43, DESK.z + 0.33, '#4f2f1d');
  for (const s of [-1, 1])
    box(0.05, 0.72, 0.7, s * 0.8, 0.36, DESK.z, '#4f2f1d');
  // Files: on it and beside it.
  const PAPER = ['#b59a68', '#c9bfa4', '#8ea0ab', '#b07a62', '#d5cfbf'];
  const pile = (x: number, y: number, z: number, count: number) => {
    let top = y;
    for (let i = 0; i < count; i += 1) {
      const n = i + x * 17 + z * 5;
      const h = 0.022 + 0.02 * Math.abs(jitter(n));
      box(
        0.23,
        h - 0.003,
        0.32,
        x + 0.025 * jitter(n + 1),
        top + h / 2,
        z + 0.03 * jitter(n + 2),
        PAPER[Math.floor((jitter(n + 5) + 0.5) * PAPER.length)]!,
        0.95,
        0.3 * jitter(n + 4),
      );
      top += h;
    }
  };
  pile(-0.62, DESK.y, -3.22, 13);
  pile(0.68, DESK.y, -3.12, 6);
  pile(-1.25, 0, -3, 24);
  pile(-1.55, 0, -3.35, 34);
  pile(1.3, 0, -3.2, 29);
  // Ink pad.
  box(0.13, 0.02, 0.09, -0.32, DESK.y + 0.01, -3.45, '#22232b');
  // The lamp: foot, two arms, a hood that is open at the bottom.
  const metal = '#39423f';
  const rod = (r: number, h: number, top = r) =>
    new CylinderGeometry(top, r, h, 14);
  parts.push(
    paint(rod(0.085, 0.025).translate(0.56, DESK.y + 0.012, -3.4), metal),
    paint(
      rod(0.009, 0.5)
        .rotateZ(-0.12)
        .translate(0.59, DESK.y + 0.26, -3.4),
      metal,
    ),
    paint(rod(0.009, 0.3).rotateZ(1.25).translate(0.48, 1.24, -3.35), metal),
    paint(
      new CylinderGeometry(0.035, 0.1, 0.12, 18, 1)
        .rotateZ(-0.35)
        .translate(BULB.x, BULB.y + 0.05, BULB.z),
      metal,
    ),
  );
  const all = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  for (const p of parts) p.dispose();
  return all;
}

type Ctx = CanvasRenderingContext2D;

/** Everything of the scene; built and warmed behind the start card. */
export class Office {
  readonly group = new Group();
  readonly clerk: Athlete;
  /** Turns about its hinge; 0 shut (rad). */
  private readonly door = new Group();
  private readonly tubes: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private gap: Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;
  private halo: Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;
  private mark: Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;
  private readonly sheet = new Group();
  private far = 0;

  constructor(private readonly stage: ClassStage) {
    const { group, door, sheet } = this;
    const { room } = stage;
    group.name = 'dc-office';
    group.visible = false;
    group.position.set(...stage.world(0, DEEP, 0));
    group.rotation.y = room.yaw;
    stage.ctx.scene.add(group);
    stage.onEnd(() => {
      this.show(false);
      group.removeFromParent();
      group.clear();
    });
    this.clerk = stage.athlete('dc-clerk', 'male', '#3b3f47', SIT, {
      person: 'teacher',
    });
    group.add(this.clerk.root);
    this.clerk.place(0, 0, CHAIR, Math.PI);
    this.clerk.root.visible = false;
    if (typeof document === 'undefined') return;

    const solid = stage.own(
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    );
    const add = (g: BufferGeometry, to: Group) => {
      const m = new Mesh(stage.own(g), solid);
      to.add(m);
      return m;
    };
    add(build(), group).name = 'dc-rooms';

    // ---- the door
    const leaf = mergeGeometries([
      paint(new BoxGeometry(1, 2.1, 0.05).translate(0.5, 1.05, 0), '#4a3022'),
      ...[0.55, 1.55].map((y) =>
        paint(
          new BoxGeometry(0.7, 0.72, 0.02).translate(0.5, y, 0.03),
          '#5b3c2a',
        ),
      ),
      paint(
        new BoxGeometry(0.13, 0.03, 0.05).translate(0.88, 1.03, 0.06),
        '#b9b4a4',
      ),
    ]);
    add(leaf, door).name = 'dc-door';
    door.position.set(-0.5, 0, 0);
    group.add(door);
    const flat = (w: number, h: number, to: Group, draw: (g: Ctx) => void) => {
      const m = new Mesh(
        stage.own(new PlaneGeometry(w, h)),
        stage.own(
          new MeshStandardMaterial({
            map: picture(stage, w, h, draw),
            roughness: 0.8,
          }),
        ),
      );
      to.add(m);
      return m;
    };
    flat(0.5, 0.17, door, (g) => {
      g.fillStyle = '#e4dfd0';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#1f2430';
      g.textAlign = 'center';
      g.font = '700 200px sans-serif';
      g.fillText('DC OFFICE', 256, 230, 460);
      g.font = '600 110px sans-serif';
      g.fillText('Knock, and wait', 256, 420, 400);
    }).position.set(0.5, 1.56, 0.05);

    // ---- light that is drawn, not worked out
    const glow = (w: number, h: number, draw: (g: Ctx) => void) => {
      const m = new Mesh(
        stage.own(new PlaneGeometry(w, h)),
        stage.own(
          new MeshBasicMaterial({
            map: picture(stage, w, h, draw),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
          }),
        ),
      );
      group.add(m);
      return m;
    };
    for (const z of LAMPS) {
      const m = glow(0.12, 1.2, (g) => {
        g.fillStyle = '#ffedc4';
        g.fillRect(0, 0, 512, 512);
      });
      m.rotation.x = Math.PI / 2;
      m.position.set(0, HIGH - 0.065, z);
      this.tubes.push(m);
    }
    this.gap = glow(1, 2.1, (g) => {
      const r = g.createLinearGradient(0, 0, 0, 512);
      r.addColorStop(0, '#5f4a2c');
      r.addColorStop(0.6, '#d9a757');
      r.addColorStop(1, '#8a6430');
      g.fillStyle = r;
      g.fillRect(0, 0, 512, 512);
    });
    this.gap.position.set(0, 1.05, -0.34);
    this.halo = glow(0.42, 0.3, (g) => {
      const r = g.createRadialGradient(256, 256, 10, 256, 256, 250);
      r.addColorStop(0, 'rgba(255,244,214,1)');
      r.addColorStop(0.2, 'rgba(255,226,168,.55)');
      r.addColorStop(1, 'rgba(255,205,130,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 512, 512);
    });
    this.halo.position.set(BULB.x, BULB.y - 0.015, BULB.z + 0.03);

    // ---- clock, letter, stamp
    const clock = flat(0.34, 0.34, group, (g) => {
      g.fillStyle = '#5b5f58';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#dcd8ca';
      g.beginPath();
      g.arc(256, 256, 236, 0, 7);
      g.fill();
      g.strokeStyle = g.fillStyle = '#20242c';
      g.lineCap = 'round';
      for (let i = 0; i < 12; i += 1) {
        g.lineWidth = i % 3 ? 8 : 18;
        g.save();
        g.translate(256, 256);
        g.rotate((i * Math.PI) / 6);
        g.beginPath();
        g.moveTo(0, -210);
        g.lineTo(0, -180);
        g.stroke();
        g.restore();
      }
      g.lineWidth = 20;
      g.beginPath();
      g.moveTo(330, 300);
      g.lineTo(256, 256);
      g.lineTo(256, 90);
      g.stroke();
    });
    clock.position.set(0, 2.2, BACK - 0.06);
    const letter = flat(0.21, 0.29, sheet, (g) => {
      g.fillStyle = '#efe9da';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#23283a';
      g.textAlign = 'center';
      g.font = '700 44px serif';
      g.fillText('Disciplinary Committee', 256, 62, 420);
      g.fillRect(40, 84, 432, 4);
      g.font = '700 58px serif';
      g.fillText('DC notice', 256, 158, 400);
      g.font = 'italic 40px serif';
      g.fillText('Phone. In class. Twice.', 256, 226, 420);
      g.fillStyle = '#8b8a86';
      for (let i = 0; i < 4; i += 1)
        g.fillRect(48, 262 + i * 24, i === 3 ? 220 : 416, 6);
    });
    letter.rotation.x = -Math.PI / 2;
    this.mark = glow(0.115, 0.05, (g) => {
      g.strokeStyle = g.fillStyle = '#a3171b';
      g.lineWidth = 26;
      g.strokeRect(20, 30, 472, 452);
      g.textAlign = 'center';
      g.font = '800 250px sans-serif';
      g.fillText('NOTICE', 256, 345, 420);
    });
    this.mark.rotation.set(-Math.PI / 2, 0, 0.14);
    this.mark.position.set(0.01, 0.002, 0.075);
    sheet.add(this.mark);
    group.add(sheet);

    const wood = new Group();
    const grip = mergeGeometries([
      paint(
        new CylinderGeometry(0.014, 0.019, 0.075, 14).translate(0, -0.005, 0),
        '#7a4425',
      ),
      paint(
        new BoxGeometry(0.11, 0.028, 0.05).translate(0, 0.045, 0),
        '#2a1a12',
      ),
      paint(
        new BoxGeometry(0.112, 0.01, 0.052).translate(0, 0.064, 0),
        '#7c1d1d',
      ),
    ]);
    add(grip, wood);
    this.clerk.holdThing(wood);
    this.reset();
  }

  /** As before the first picture: door shut, lamps on, a clean letter. */
  reset() {
    this.open(0);
    for (let i = 0; i < LAMPS.length; i += 1) this.tube(i, 1);
    this.sheet.position.set(STAMP.x, DESK.y + 0.003, STAMP.z);
    this.sheet.rotation.y = 0.05;
    this.stamped(false);
    this.lamp(false);
  }
  /** The class is not drawn meanwhile, and nothing of the campus either. */
  show(on: boolean) {
    const { stage, group, clerk } = this;
    if (group.visible === on) return;
    group.visible = clerk.root.visible = on;
    stage.frame.visible = !on;
    const lens = stage.ctx.camera as PerspectiveCamera;
    if (on) {
      this.far = lens.far;
      lens.far = 30;
    } else lens.far = this.far;
    lens.updateProjectionMatrix();
  }
  /** Shaders and shapes are ready before the scene; for the start card. */
  warm(work: () => void) {
    const { group } = this;
    const all: { frustumCulled: boolean }[] = [];
    group.traverse((o) => {
      if (o.frustumCulled) all.push(o);
      o.frustumCulled = false;
    });
    group.visible = true;
    group.updateMatrixWorld();
    work();
    group.visible = false;
    for (const o of all) o.frustumCulled = true;
  }

  /** Ceiling lamp `i`, 0 dead … 1. */
  tube(i: number, k: number) {
    const m = this.tubes[i];
    if (m) m.material.opacity = k;
  }
  open(k: number) {
    this.door.rotation.y = k;
    if (!this.gap) return;
    this.gap.visible = k > 0.001;
    this.gap.material.opacity = Math.min(1, k * 5);
  }
  lamp(on: boolean) {
    if (this.halo) this.halo.material.opacity = on ? 0.9 : 0;
  }
  stamped(on: boolean) {
    if (this.mark) this.mark.material.opacity = on ? 0.85 : 0;
  }
  /** The letter slides over the desk: 0 at the clerk … 1 in front of you. */
  push(k: number) {
    const { sheet } = this;
    sheet.position.x = STAMP.x + 0.09 * k;
    sheet.position.z = STAMP.z + 0.5 * k;
    sheet.rotation.y = 0.05 - 0.16 * k;
  }
}
function picture(
  stage: ClassStage,
  w: number,
  h: number,
  draw: (g: Ctx) => void,
) {
  const c = document.createElement('canvas');
  const k = 512 / Math.max(w, h);
  c.width = Math.max(16, Math.round(w * k));
  c.height = Math.max(16, Math.round(h * k));
  const g = c.getContext('2d')!;
  // Every drawing thinks its sheet is 512 × 512.
  g.scale(c.width / 512, c.height / 512);
  draw(g);
  const t = stage.own(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const sayClerk = (f: Fright, text: string, seconds: number) =>
  f.stage.talk.say('Clerk', text, 'top', 'say', seconds);
/** A sound of the scene, at its place down there. */
const heard = (
  f: Fright,
  name: string,
  x: number,
  y: number,
  z: number,
  gain = 1,
  rate = 1,
) => f.play(name, { gain, rate, vital: true }, x, y + DEEP, z);

/** The view from the chair of whoever has to come here. */
function sitDown(f: Fright) {
  const { shot } = f;
  f.take({
    x: 0.06,
    y: DEEP + 1.36,
    z: -1.95,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 44,
  });
  const to = f.toward(0, DEEP + 0.98, -3.6);
  shot.yaw = to.yaw;
  shot.pitch = to.pitch;
}

/** Fourteen seconds. The notice itself is given by whoever plays the scene. */
export function* office(f: Fright, set: Office): Scene {
  const { gloom, shot } = f;
  const { clerk } = set;
  set.reset();
  set.show(true);
  f.ticking = false;
  f.air(0, 1);
  heartbeat(62, 0.8);
  gloom.to(0, 0, 0);
  gloom.lamp.power = 0;
  gloom.shine(0, 0, 0, 0, 0, 1, 0);
  const lamp = (i: number, k: number) => {
    set.tube(i, k);
    const l = gloom.lamps[i]!;
    l.x = 0;
    l.y = DEEP + HIGH - 0.2;
    l.z = LAMPS[i]!;
    l.power = 0.34 * k;
  };
  for (let i = 0; i < LAMPS.length; i += 1) lamp(i, 1);

  // ---- 0 to 4 s: the corridor, your steps, and a second pair behind them
  f.take({
    x: 0,
    y: DEEP + 1.55,
    z: 9.6,
    yaw: 0,
    pitch: -0.05,
    roll: 0,
    fov: 58,
  });
  lookTo({ black: 0, edges: 0.55 }, 0.35);
  const DIES = [0.7, 1.95, 3.15] as const;
  let foot = 0,
    behind = 0;
  yield* clocked(4, (t, dt) => {
    const slow = t > 3.3 ? 1 - (t - 3.3) : 1;
    shot.z -= 1.75 * slow * dt;
    shot.y = DEEP + 1.55 + 0.018 * Math.cos(t * 11.4);
    shot.x = 0.02 * Math.sin(t * 5.7);
    // Once over the shoulder: there is only the dark, and it comes nearer.
    const back = bump(t, 1.35, 1.95, 2.45, 3);
    shot.yaw = 2.75 * back;
    shot.roll = 0.05 * Math.sin(back * Math.PI);
    if (t > 0.25 + foot * 0.55 && t < 3.8) {
      foot += 1;
      heard(f, 'step', 0, 0, shot.z, 0.6);
    }
    if (t > 0.98 + behind * 0.58) {
      behind += 1;
      heard(
        f,
        'step',
        0.3,
        0,
        shot.z + 3 - behind * 0.22,
        0.75 + behind * 0.08,
        0.92,
      );
    }
    for (let i = 0; i < DIES.length; i += 1) {
      const d = t - DIES[i]!;
      // It blinks once, then it is dead.
      lamp(i, d < 0 ? 1 : d < 0.1 ? 0.2 : d < 0.24 ? 0.8 : 0);
      if (d >= 0 && d - dt < 0) heard(f, 'flicker', 0, 2.6, LAMPS[i]!, 1.3);
      if (d >= 0.24 && d - dt < 0.24)
        heard(f, 'die', 0, 2.6, LAMPS[i]!, 0.5, 1 + 0.12 * i);
    }
  });

  // ---- 4 to 7 s: the last door
  heartbeat(84, 0.9);
  let creaks = false;
  yield* clocked(2.7, (t, dt) => {
    shot.yaw *= 1 - ease(6, dt);
    shot.roll = 0;
    shot.z += (2 - shot.z) * ease(1.1, dt);
    shot.fov = 58 - 4.5 * t;
    shot.pitch += (-0.1 - shot.pitch) * ease(2, dt);
    lamp(3, 0.8 + 0.2 * Math.sin(t * 31) * Math.sin(t * 7));
    if (t > 0.9 && !creaks) {
      creaks = true;
      heard(f, 'creak', 0, 1.1, 0, 1.4);
    }
    set.open(0.24 * smooth((t - 0.95) / 1.3));
  });
  lookTo({ black: 1 }, 0.16);
  heard(f, 'die', 0, 2.6, LAMPS[3], 0.6);
  yield* wait(0.3);

  // ---- 7 to 12 s: the desk
  for (let i = 0; i < LAMPS.length; i += 1) gloom.lamps[i]!.power = 0;
  set.open(0);
  sitDown(f);
  set.lamp(true);
  // One light on the desk; the clerk's face stays above it, in the shade.
  gloom.shine(
    BULB.x,
    DEEP + BULB.y,
    BULB.z,
    -0.02,
    DEEP + DESK.y,
    -3.32,
    1.5,
    0.5,
  );
  gloom.cut(0, DEEP + 1.13, CHAIR, 0.55, 0.83, 0);
  const dim = gloom.lamps[1]!;
  dim.x = 0.2;
  dim.y = DEEP + 2.3;
  dim.z = -4.7;
  dim.power = 0.05;
  clerk.place(0, 0, CHAIR, Math.PI);
  clerk.stand(SIT);
  lookTo({ black: 0, edges: 0.6 }, 0.5);
  heartbeat(70, 0.8);
  let said = 0,
    tick = 0,
    bang = false;
  yield* clocked(5, (t) => {
    if (t >= tick) {
      tick += 1;
      heard(f, 'tick', 0, 2.2, BACK, 2.6, tick % 2 ? 1 : 0.9);
    }
    const up = smooth((t - 1.6) / 0.6) - smooth((t - 2.9) / 0.4);
    clerk.look.set(0.05 * up, 0.8 + 0.5 * up, -3.3 + 1.2 * up);
    shot.fov = 44 - 1.1 * t;
    if (t > 0.6 && said === 0) {
      said = 1;
      sayClerk(f, 'Name.', 1);
    }
    if (t > 2 && said === 1) {
      said = 2;
      sayClerk(f, 'Phone. In class. Twice.', 2.2);
    }
    if (t > 2.8 && said === 2) {
      said = 3;
      clerk.play(STAMPS);
      heartbeat(118, 1);
    }
    if (t > 4.3 && !bang) {
      bang = true;
      stampDown(f);
    }
    if (t > 4.62) set.stamped(true);
  });

  // ---- 12 to 14 s: the letter comes over the desk
  f.play('fx-ui-letter', { vital: true });
  heartbeat(80, 0.7);
  yield* over(1, (k, dt) => {
    set.push(k);
    shot.pitch += (-0.62 - shot.pitch) * ease(2.6, dt);
    clerk.look.set(0, 1.25, -2.2);
  });
  yield* wait(0.45);
  lookTo({ black: 1 }, 0.3);
  yield* wait(0.55);
  heartbeat(0);
}

function stampDown(f: Fright) {
  f.play('fx-ui-stamp', { vital: true, gain: 1.2 });
  shake(0.05, 0.55);
}

/** The same in the light: the desk, the stamp, four seconds. */
export function* plainOffice(f: Fright, set: Office): Scene {
  const { gloom } = f;
  const { clerk } = set;
  set.reset();
  set.show(true);
  f.ticking = false;
  gloom.lamp.power = 0;
  gloom.to(1, 1, 0);
  sitDown(f);
  clerk.place(0, 0, CHAIR, Math.PI);
  clerk.stand(SIT);
  clerk.look.set(0, 1.25, -2.2);
  sayClerk(f, 'Phone. In class. Twice.', 2);
  clerk.play(STAMPS, 0.2);
  let bang = false;
  yield* clocked(2.6, (t) => {
    if (t > 1.3 && !bang) {
      bang = true;
      f.play('fx-ui-stamp', { vital: true });
    }
    if (t > 1.65) set.stamped(true);
  });
  f.play('fx-ui-letter', { vital: true });
  yield* over(0.8, (k) => {
    set.push(k);
    f.shot.pitch -= 0.004 * k;
  });
  yield* wait(PLAIN_SECONDS - 3.4);
}

const smooth = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
/** Up between a and b, down again between c and d. */
const bump = (t: number, a: number, b: number, c: number, d: number) =>
  smooth((t - a) / (b - a)) - smooth((t - c) / (d - c));
/** Calls `each` with the seconds since it began, for so long. */
function* clocked(
  seconds: number,
  each: (t: number, dt: number) => void,
): Scene {
  let t = 0;
  while (t < seconds) {
    const dt = yield;
    t += dt;
    each(t, dt);
  }
}
