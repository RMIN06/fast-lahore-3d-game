import {
  CanvasTexture,
  CircleGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { rng } from '../../systems/npc';
import type { Stage } from '../sports/stage';
import type { Ground } from './play';

// The strip between the wickets as a match leaves it: rolled clay with cracks,
// dust where the bowlers land, chalk that has been trodden on, and a mark for
// every ball that has pitched. It lies over the slab of the campus only while a
// game runs. Painted once on a canvas; one draw call, and one for the marks.

/** Metres that the picture covers across and behind each wicket. */
const WIDE = 3.7,
  BEHIND = 2.6;
/** Pixels across and along. */
const W = 1024,
  L = 2048;
/** Chalk lines are 5 cm wide; the return creases stand so far from the middle (m). */
const LINE = 0.05,
  RETURN = 1.32,
  POPPING = 1.83;
/** So many marks of balls are kept, the oldest goes first. */
const MARKS = 48;
/** Just over the slab (m). */
const OVER = 0.008;

function paint(ground: Ground, random: () => number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = L;
  const g = c.getContext('2d')!;
  const long = 2 * (ground.half + BEHIND);
  // Along the pitch is down the canvas; metres to pixels.
  const X = (z: number) => (z / WIDE + 0.5) * W,
    Y = (x: number) => (x / long + 0.5) * L,
    sx = W / WIDE,
    sy = L / long;
  const between = (a: number, b: number) => a + (b - a) * random();
  const blot = (x: number, z: number, rx: number, rz: number, ink: string) => {
    g.save();
    g.translate(X(z), Y(x));
    g.scale(rz * sx, rx * sy);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    f.addColorStop(0, `rgba(${ink})`);
    f.addColorStop(1, `rgba(${ink.replace(/[\d.]+$/, '0')})`);
    g.fillStyle = f;
    g.beginPath();
    g.arc(0, 0, 1, 0, 7);
    g.fill();
    g.restore();
  };
  g.fillStyle = '#a58f6b';
  g.fillRect(0, 0, W, L);
  // Clouds of drier and damper clay.
  for (let i = 0; i < 90; i += 1)
    blot(
      between(-long / 2, long / 2),
      between(-WIDE / 2, WIDE / 2),
      between(0.5, 2.2),
      between(0.25, 0.9),
      random() < 0.5 ? '196,176,136,0.2' : '112,90,60,0.17',
    );
  // The roller went up and down.
  for (let z = -WIDE / 2; z < WIDE / 2; z += 0.55) {
    g.fillStyle = `rgba(255,240,205,${between(0.02, 0.08)})`;
    g.fillRect(X(z), 0, 0.5 * sx, L);
  }
  // Grain: small stones, dry grass and scratches along the way.
  for (let i = 0; i < 15000; i += 1) {
    const dark = random() < 0.55;
    g.fillStyle = dark
      ? `rgba(70,54,34,${between(0.08, 0.32)})`
      : `rgba(226,210,172,${between(0.08, 0.34)})`;
    g.fillRect(
      random() * W,
      random() * L,
      between(1, 3.2),
      between(1, random() < 0.12 ? 16 : 3),
    );
  }
  // Cracks in the dry middle.
  g.lineCap = 'round';
  for (let i = 0; i < 46; i += 1) {
    let x = between(-ground.half + 1.4, ground.half - 1.4),
      z = between(-1.25, 1.25),
      way = random() * 7;
    g.strokeStyle = `rgba(58,43,26,${between(0.25, 0.6)})`;
    g.lineWidth = between(0.8, 2.4);
    g.beginPath();
    g.moveTo(X(z), Y(x));
    for (let n = 0; n < 7; n += 1) {
      way += between(-0.9, 0.9);
      x += Math.cos(way) * 0.11;
      z += Math.sin(way) * 0.09;
      g.lineTo(X(z), Y(x));
    }
    g.stroke();
  }
  // Where good balls land it is rough, and most of all where the feet come down.
  for (const end of [-1, 1]) {
    for (let i = 0; i < 10; i += 1)
      blot(
        end * (ground.half - between(3, 6.5)),
        between(-0.5, 0.5),
        between(0.1, 0.35),
        between(0.08, 0.2),
        '92,70,44,0.3',
      );
    for (const side of [-1, 1])
      for (let i = 0; i < 9; i += 1)
        blot(
          end * (ground.crease - between(-0.35, 1.25)),
          side * between(0.4, 0.95),
          between(0.14, 0.42),
          between(0.08, 0.22),
          i % 3 ? '84,62,38,0.42' : '206,188,150,0.4',
        );
    // The batter's guard: he scrapes it with bat and boots.
    for (let i = 0; i < 8; i += 1)
      blot(
        end * (ground.crease + between(-0.15, 0.4)),
        between(-0.45, 0.35),
        between(0.08, 0.3),
        between(0.06, 0.18),
        '78,58,36,0.45',
      );
  }
  // ---- chalk
  const chalk = document.createElement('canvas');
  chalk.width = W;
  chalk.height = L;
  const k = chalk.getContext('2d')!;
  k.fillStyle = '#f2efe6';
  const line = (x0: number, z0: number, x1: number, z1: number) =>
    k.fillRect(
      Math.min(X(z0), X(z1)) - (x0 === x1 ? 0 : (LINE / 2) * sx),
      Math.min(Y(x0), Y(x1)) - (x0 === x1 ? (LINE / 2) * sy : 0),
      x0 === x1 ? Math.abs(X(z1) - X(z0)) : LINE * sx,
      x0 === x1 ? LINE * sy : Math.abs(Y(x1) - Y(x0)),
    );
  for (const end of [-1, 1]) {
    const { half, crease } = ground;
    line(end * crease, -POPPING, end * crease, POPPING);
    line(end * half, -RETURN, end * half, RETURN);
    for (const side of [-1, 1])
      line(
        end * crease,
        side * RETURN,
        end * (half + BEHIND - 0.5),
        side * RETURN,
      );
    // Trodden on: most in the middle, where everybody runs.
    k.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i += 1) {
      const x = end * (crease + between(-0.1, 1.4));
      const z = between(-1, 1) * (random() < 0.7 ? 0.75 : POPPING);
      k.fillStyle = `rgba(0,0,0,${between(0.15, 0.75)})`;
      k.fillRect(X(z), Y(x), between(1, 9), between(1, 4));
    }
    k.globalCompositeOperation = 'source-over';
  }
  g.globalAlpha = 0.94;
  g.drawImage(chalk, 0, 0);
  g.globalAlpha = 1;
  // ---- the edge frays out into the grass
  g.globalCompositeOperation = 'destination-out';
  const fades = (from: number, to: number, down: boolean) => {
    const f = down
      ? g.createLinearGradient(0, from, 0, to)
      : g.createLinearGradient(from, 0, to, 0);
    f.addColorStop(0, '#000');
    f.addColorStop(1, '#0000');
    g.fillStyle = f;
    g.fillRect(0, 0, W, L);
  };
  fades(0, 0.3 * sx, false);
  fades(W, W - 0.3 * sx, false);
  fades(0, 0.8 * sy, true);
  fades(L, L - 0.8 * sy, true);
  for (let i = 0; i < 700; i += 1) {
    const side = random() < 0.5 ? -1 : 1;
    const x = between(-long / 2, long / 2);
    // The chalk goes on to the very edge.
    if (Math.abs(Math.abs(x) - ground.crease) < 0.3) continue;
    blot(
      x,
      (side * WIDE) / 2 - side * random() ** 2 * 0.5,
      between(0.05, 0.3),
      between(0.03, 0.14),
      '0,0,0,0.5',
    );
  }
  return c;
}

export class Pitch {
  private readonly strip: Mesh<PlaneGeometry, MeshStandardMaterial> | undefined;
  private readonly marks:
    InstancedMesh<CircleGeometry, MeshBasicMaterial> | undefined;
  private next = 0;
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly turn = new Quaternion();
  private readonly way: Quaternion;
  private readonly place = new Matrix4();

  constructor(
    private readonly stage: Stage,
    ground: Ground,
  ) {
    const { court } = stage;
    const yaw = Math.atan2(-court.u[1], court.u[0]);
    this.way = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    // In unit tests there is no page to paint on.
    if (typeof document === 'undefined') return;
    const map = new CanvasTexture(paint(ground, rng(20)));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const long = 2 * (ground.half + BEHIND);
    // Lying down, with its long side along the pitch.
    const strip = new Mesh(
      new PlaneGeometry(WIDE, long).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2),
      new MeshStandardMaterial({
        map,
        roughness: 0.97,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    strip.name = 'cricket-pitch';
    strip.receiveShadow = true;
    stage.p(0, 0, OVER, strip.position);
    strip.quaternion.copy(this.way);
    stage.root.add((this.strip = strip));
    const marks = new InstancedMesh(
      new CircleGeometry(1, 12).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x3d2a18,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      MARKS,
    );
    marks.instanceMatrix.setUsage(DynamicDrawUsage);
    marks.count = 0;
    marks.frustumCulled = false;
    marks.name = 'cricket-marks';
    stage.root.add((this.marks = marks));
  }

  /** A ball has pitched here: it leaves a mark, long for a quick one. */
  mark(x: number, z: number, speed: number) {
    const { marks } = this;
    if (!marks) return;
    this.stage.p(x, z, OVER + 0.002, this.at);
    this.size.set(0.035 + speed * 0.0028, 1, 0.028);
    this.place.compose(this.at, this.turn.copy(this.way), this.size);
    marks.setMatrixAt(this.next, this.place);
    marks.instanceMatrix.needsUpdate = true;
    this.next = (this.next + 1) % MARKS;
    marks.count = Math.max(marks.count, this.next || MARKS);
  }

  dispose() {
    this.strip?.geometry.dispose();
    this.strip?.material.map?.dispose();
    this.strip?.material.dispose();
    this.marks?.geometry.dispose();
    this.marks?.material.dispose();
    this.marks?.dispose();
  }
}
