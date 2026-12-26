import * as THREE from 'three';
import { buildBook, buildChair, jitter } from './props';
import type { Cover } from './schema';

/**
 * What lies over a piece of the photo, and how two hands move it aside. The
 * middle is the piece; +x is the right of the person who searches, +z is
 * towards that person. `move` is told how far the search is (0..1), which only
 * grows while E is held; what was pushed goes on by itself.
 */
export const STROKES = 4;
/** Seconds of holding E for a whole search. */
export const SEARCH_S = 3.2;

export type HandSide = 0 | 1; // 0 left, 1 right
/** Where a hand is: place, how much it is closed, and which way the palm looks. */
export interface HandGoal {
  at: THREE.Vector3;
  curl: number;
  /** Palm turned down from facing in (rad). */
  twist: number;
  wrist: number;
}
export type HandSound = 'leaves' | 'wipe' | 'lift' | 'book' | 'drag';

export interface CoverThing {
  group: THREE.Group;
  /** Puts what is moved, and both hands. `sound` is called at the moment itself. */
  move: (
    p: number,
    dt: number,
    hands: [HandGoal, HandGoal],
    sound: (s: HandSound) => void,
  ) => void;
  /** Where the eye is best, from the middle: right, up, back. */
  readonly eye: THREE.Vector3;
  /** The eye moves so far to the right during the search (m). */
  readonly along: number;
  /** How far to the side the elbows point, where it is not the usual way. */
  readonly elbow?: number;
  dispose: () => void;
}

/** Which stroke, how far in it, and with which hand: the right one begins. */
export const strokeAt = (
  p: number,
): { n: number; f: number; side: HandSide } => {
  const n = Math.min(STROKES - 1, Math.floor(p * STROKES));
  return { n, f: Math.min(1, p * STROKES - n), side: n % 2 ? 0 : 1 };
};
const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The sweeping hand: over the heap, out to the side, back through the air. */
function sweepHands(
  p: number,
  high: number,
  hands: [HandGoal, HandGoal],
): number {
  const { n, f, side } = strokeAt(p),
    out = side ? 1 : -1;
  const push = smooth(f / 0.66),
    back = smooth((f - 0.66) / 0.34);
  const deep = n < 2 ? -0.08 : 0.07;
  const x = lerp(lerp(-0.07, 0.36, push), 0.02, back);
  const hand = hands[side],
    rest = hands[side ? 0 : 1];
  hand.at.set(
    out * x,
    high + 0.035 + Math.sin(Math.PI * back) * 0.12,
    deep + 0.05 * Math.sin(Math.PI * push) + 0.06 * back,
  );
  hand.curl = 0.16 + 0.12 * Math.sin(Math.PI * push);
  hand.twist = 1.25;
  hand.wrist = -0.35;
  // The other one is planted on the ground beside the knee.
  rest.at.set(-out * 0.27, high * 0.4 + 0.04, 0.17);
  rest.curl = 0.12;
  rest.twist = 1.35;
  rest.wrist = -0.5;
  return f <= 0.66 ? x * out : NaN;
}

/** Small light parts that fly aside when the hand comes past. */
class Litter {
  readonly mesh: THREE.InstancedMesh;
  private readonly from: THREE.Vector3[] = [];
  private readonly turn: THREE.Euler[] = [];
  /** Seconds since it was pushed, or −1. */
  private readonly since: Float32Array;
  private readonly at = new THREE.Object3D();

  constructor(
    private readonly count: number,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    inks: readonly string[],
    private readonly wide: number,
    high: number,
    private readonly floor: number,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.since = new Float32Array(count).fill(-1);
    const colour = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const a = jitter(i, 1) * Math.PI * 2,
        r = Math.sqrt(jitter(i, 2)) * wide;
      this.from.push(
        new THREE.Vector3(
          Math.cos(a) * r,
          floor +
            0.008 +
            high * (1 - (r / wide) ** 1.6) * (0.25 + 0.75 * jitter(i, 3)),
          Math.sin(a) * r * 0.85,
        ),
      );
      this.turn.push(
        new THREE.Euler(
          (jitter(i, 4) - 0.5) * 1.1,
          jitter(i, 5) * 6.3,
          (jitter(i, 6) - 0.5) * 1.1,
          'YXZ',
        ),
      );
      this.mesh.setColorAt(
        i,
        colour
          .set(inks[i % inks.length]!)
          .multiplyScalar(0.8 + 0.4 * jitter(i, 7)),
      );
    }
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.update(0);
  }

  /** The hand is at `x` in stroke `n`, going out to its side. */
  touch(n: number, x: number) {
    const out = n % 2 ? -1 : 1,
      last = n >= STROKES - 2;
    for (let i = 0; i < this.count; i += 1) {
      if (this.since[i]! >= 0) continue;
      const p = this.from[i]!;
      if (p.x * out < -0.03 || p.x * out > x * out + 0.07) continue;
      // The first strokes take the far half, the last ones everything.
      if (!last && p.z > 0.06) continue;
      this.since[i] = 0;
    }
  }

  update(dt: number) {
    const { at, mesh } = this;
    for (let i = 0; i < this.count; i += 1) {
      const p = this.from[i]!,
        r = this.turn[i]!;
      let t = this.since[i]!;
      if (t >= 0) t = this.since[i] = t + dt;
      const long = 0.42 + 0.3 * jitter(i, 8),
        k = t < 0 ? 0 : Math.min(1, t / long),
        go = 1 - (1 - k) ** 2;
      const out = p.x < 0 ? -1 : 1;
      at.position.set(
        p.x + out * go * (0.26 + this.wide * 0.35 + 0.3 * jitter(i, 9)),
        lerp(p.y, this.floor + 0.008 + 0.012 * jitter(i, 10), go) +
          Math.sin(Math.PI * k) * (0.05 + 0.13 * jitter(i, 11)),
        p.z + go * (jitter(i, 12) - 0.42) * 0.3,
      );
      at.rotation.set(
        r.x * (1 - go * 0.7) +
          Math.sin(Math.PI * k) * 5 * (jitter(i, 13) - 0.5),
        r.y + go * 3 * (jitter(i, 14) - 0.5),
        r.z * (1 - go * 0.7) +
          Math.sin(Math.PI * k) * 4 * (jitter(i, 15) - 0.5),
        'YXZ',
      );
      at.scale.setScalar(0.75 + 0.5 * jitter(i, 16));
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A dry leaf: pointed, folded along its middle. */
function leafShape(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.052, 0.088, 2, 5);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i += 1) {
    const y = p.getY(i) / 0.044,
      side = p.getX(i);
    const wide = Math.sqrt(Math.max(0, 1 - y * y)) * (1 - 0.25 * y);
    p.setX(i, side * wide);
    p.setZ(i, Math.abs(side) * 0.42 + y * y * 0.012);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

const LEAF_INKS = [
  '#a9702c',
  '#8a5a25',
  '#c79236',
  '#6f4a22',
  '#b5532a',
  '#7e7a34',
];

function leavesCover(high: number, wide: number): CoverThing {
  const group = new THREE.Group();
  const shape = leafShape(),
    material = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 0.85,
    });
  const litter = new Litter(
    high > 0.12 ? 190 : 120,
    shape,
    material,
    LEAF_INKS,
    wide,
    high,
    0,
  );
  group.add(litter.mesh);
  let told = -1;
  return {
    group,
    eye: new THREE.Vector3(0, 0.62, 0.4),
    along: 0,
    move(p, dt, hands, sound) {
      const x = sweepHands(p, high * 0.45, hands),
        { n, f } = strokeAt(p);
      if (p > 0 && f > 0.04 && told < n) {
        told = n;
        sound('leaves');
      }
      if (p > 0 && !Number.isNaN(x)) litter.touch(n, x);
      litter.update(dt);
    },
    dispose() {
      group.removeFromParent();
      litter.mesh.dispose();
      shape.dispose();
      material.dispose();
    },
  };
}

const DUST_PX = 256;
/** Grey dust with crumbs on it; the flat hand leaves clean stripes. */
function dustCover(top: number, wide: number, deep: number): CoverThing {
  const group = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DUST_PX;
  const ink = canvas.getContext('2d')!;
  const soft = ink.createRadialGradient(128, 128, 60, 128, 128, 126);
  soft.addColorStop(0, 'rgba(176,166,148,.97)');
  soft.addColorStop(0.75, 'rgba(170,160,142,.9)');
  soft.addColorStop(1, 'rgba(165,155,138,0)');
  ink.fillStyle = soft;
  ink.fillRect(0, 0, DUST_PX, DUST_PX);
  for (let i = 0; i < 900; i += 1) {
    ink.fillStyle = i % 3 ? 'rgba(120,110,95,.16)' : 'rgba(225,218,205,.2)';
    const a = jitter(i, 1) * 6.3,
      r = Math.sqrt(jitter(i, 2)) * 112;
    ink.fillRect(
      128 + Math.cos(a) * r,
      128 + Math.sin(a) * r,
      1 + jitter(i, 3) * 3,
      1 + jitter(i, 4) * 3,
    );
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const film = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const plane = new THREE.PlaneGeometry(wide * 2, deep * 2).rotateX(
    -Math.PI / 2,
  );
  const sheet = new THREE.Mesh(plane, film);
  // Over the piece that lies under it.
  sheet.position.y = top + 0.022;
  sheet.renderOrder = 1;
  group.add(sheet);
  const crumb = new THREE.BoxGeometry(0.012, 0.007, 0.01),
    grit = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 0.95,
    });
  const litter = new Litter(
    56,
    crumb,
    grit,
    ['#8f8674', '#6e6657', '#b5aa94', '#a0522d'],
    wide * 0.75,
    0.012,
    top + 0.02,
  );
  group.add(litter.mesh);
  // Clouds of dust.
  const cloud = document.createElement('canvas');
  cloud.width = cloud.height = 64;
  const c = cloud.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(205,196,178,.55)');
  g.addColorStop(1, 'rgba(205,196,178,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const puffMap = new THREE.CanvasTexture(cloud);
  puffMap.colorSpace = THREE.SRGBColorSpace;
  const puffs = Array.from({ length: 8 }, () => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffMap,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    s.visible = false;
    group.add(s);
    return { s, t: 9, out: 1 };
  });
  let told = -1,
    nextPuff = 0,
    puffAt = 0,
    lastX = NaN;
  return {
    group,
    eye: new THREE.Vector3(0, 0.62, 0.4),
    along: 0,
    move(p, dt, hands, sound) {
      const x = sweepHands(p, top, hands),
        { n, f, side } = strokeAt(p);
      if (p > 0 && f > 0.04 && told < n) {
        told = n;
        lastX = NaN;
        sound('wipe');
      }
      if (p > 0 && !Number.isNaN(x)) {
        litter.touch(n, x);
        const px = (v: number) => ((v / wide + 1) / 2) * DUST_PX,
          pz = ((hands[side].at.z / deep + 1) / 2) * DUST_PX;
        ink.globalCompositeOperation = 'destination-out';
        ink.strokeStyle = 'rgba(0,0,0,.55)';
        ink.lineCap = 'round';
        // Four fingers: a wide stripe with streaks at its edges.
        for (const [off, thick] of [
          [0, 84],
          [-36, 22],
          [37, 26],
        ] as const) {
          ink.lineWidth = thick;
          ink.beginPath();
          ink.moveTo(px(Number.isNaN(lastX) ? x : lastX), pz + off);
          ink.lineTo(px(x) + 0.1, pz + off);
          ink.stroke();
        }
        ink.globalCompositeOperation = 'source-over';
        lastX = x;
        map.needsUpdate = true;
        puffAt -= dt;
        if (puffAt <= 0) {
          puffAt = 0.09;
          const puff = puffs[nextPuff++ % puffs.length]!;
          puff.t = 0;
          puff.out = side ? 1 : -1;
          puff.s.position.set(x, top + 0.04, hands[side].at.z);
        }
      }
      litter.update(dt);
      for (const puff of puffs) {
        puff.t += dt;
        const k = puff.t / 1.1;
        puff.s.visible = k < 1;
        if (k >= 1) continue;
        puff.s.position.x += puff.out * dt * 0.28 * (1 - k);
        puff.s.position.y += dt * 0.13;
        puff.s.scale.setScalar(0.1 + 0.34 * k);
        puff.s.material.opacity = 0.55 * (1 - k) * Math.min(1, k * 8);
      }
    },
    dispose() {
      group.removeFromParent();
      litter.mesh.dispose();
      for (const x of [crumb, grit, plane, film, map, puffMap]) x.dispose();
      puffs.forEach(({ s }) => s.material.dispose());
    },
  };
}

/** Four books on a pile; each goes to the pile at its side. */
function booksCover(): CoverThing {
  const group = new THREE.Group();
  const books = Array.from({ length: STROKES }, (_, i) => buildBook(i));
  // The first in the hand lies on top.
  const from: { y: number; turn: number }[] = [],
    to: { x: number; y: number; z: number; turn: number }[] = [];
  let y = 0.006;
  for (let i = STROKES - 1; i >= 0; i -= 1) {
    from[i] = { y, turn: (jitter(i, 21) - 0.5) * 0.7 };
    y += books[i]!.high;
  }
  const side = [0, 0];
  books.forEach((b, i) => {
    const right = i % 2 === 0;
    to.push({
      x: (right ? 1 : -1) * (0.27 + 0.02 * jitter(i, 22)),
      y: side[Number(right)]!,
      z: -0.05 + 0.04 * jitter(i, 23),
      turn: (right ? -1 : 1) * (0.2 + 0.3 * jitter(i, 24)),
    });
    side[Number(right)]! += b.high;
    group.add(b.group);
  });
  const state = { up: -1, down: -1 };
  return {
    group,
    eye: new THREE.Vector3(0, 0.6, 0.42),
    along: 0,
    move(p, _dt, hands, sound) {
      const { n, f, side: s } = strokeAt(p),
        out = s ? 1 : -1;
      books.forEach((b, i) => {
        const a = from[i]!,
          z = to[i]!;
        const k = i < n ? 1 : i > n ? 0 : smooth((f - 0.24) / 0.5);
        b.group.position.set(
          z.x * k,
          lerp(a.y, z.y, k) + Math.sin(Math.PI * k) * 0.13,
          z.z * k,
        );
        b.group.rotation.set(
          0,
          lerp(a.turn, z.turn, k),
          -out * Math.sin(Math.PI * k) * 0.22,
        );
      });
      if (p > 0 && f > 0.22 && state.up < n) {
        state.up = n;
        sound('lift');
      }
      if (p > 0 && f > 0.72 && state.down < n) {
        state.down = n;
        sound('book');
      }
      const book = books[n]!,
        at = book.group.position;
      const come = smooth(f / 0.22),
        go = smooth((f - 0.76) / 0.24),
        hold = come * (1 - go);
      const hand = hands[s],
        rest = hands[s ? 0 : 1];
      // Thumb on top, fingers under the outer edge.
      hand.at.set(
        lerp(out * 0.2, at.x + out * 0.095, hold),
        lerp(0.2, at.y + book.high * 0.7, hold),
        lerp(0.2, at.z + 0.03, hold),
      );
      hand.curl = 0.2 + 0.42 * hold;
      hand.twist = 0.35 + 0.5 * (1 - hold);
      hand.wrist = 0.1;
      rest.at.set(-out * 0.2, 0.12, 0.2);
      rest.curl = 0.25;
      rest.twist = 0.9;
      rest.wrist = -0.1;
    },
    dispose() {
      group.removeFromParent();
      books.forEach((b) => b.dispose());
    },
  };
}

export const CHAIR_GRIP = {
  at: [0.225, 0.88, 0.24] as [number, number, number],
  curl: 0.45,
  twist: 0.2,
  wrist: -0.3,
  elbow: 0.15,
  eye: new THREE.Vector3(0, 1.26, 0.7),
};
/** Both hands pull the chair away to the left. */
function chairCover(): CoverThing {
  const group = new THREE.Group();
  const chair = buildChair();
  const seat = new THREE.Group();
  seat.add(chair.group);
  // Its back is towards the person.
  chair.group.rotation.y = Math.PI;
  group.add(seat);
  let told = -1;
  const v = new THREE.Vector3();
  return {
    group,
    eye: CHAIR_GRIP.eye,
    along: -0.22,
    get elbow() {
      return CHAIR_GRIP.elbow;
    },
    move(p, _dt, hands, sound) {
      const { n, f } = strokeAt(p);
      // Four pulls, each with its own jerk.
      const pull = (n + smooth(f / 0.75)) / STROKES;
      seat.position.set(-0.62 * pull, 0, -0.06 * pull);
      seat.rotation.y = 0.5 * pull;
      seat.rotation.z = Math.sin(Math.PI * Math.min(1, f / 0.75)) * 0.05;
      if (p > 0 && f > 0.05 && told < n) {
        told = n;
        sound('drag');
      }
      seat.updateMatrix();
      for (const s of [0, 1] as const) {
        const hand = hands[s];
        // Beside the back rest: thumb and fingers hold its edge.
        v.set(...CHAIR_GRIP.at);
        if (!s) v.x = -v.x;
        v.applyMatrix4(seat.matrix);
        hand.at.copy(v);
        hand.curl = CHAIR_GRIP.curl;
        hand.twist = CHAIR_GRIP.twist;
        hand.wrist = CHAIR_GRIP.wrist;
      }
    },
    dispose() {
      group.removeFromParent();
      chair.dispose();
    },
  };
}

/** `box`: the brass box stands under it instead of a piece of paper. */
export function buildCover(cover: Cover, box = false): CoverThing {
  const made =
    cover === 'leaves'
      ? box
        ? leavesCover(0.24, 0.42)
        : leavesCover(0.085, 0.3)
      : cover === 'dust'
        ? box
          ? dustCover(0.2, 0.24, 0.17)
          : dustCover(0, 0.4, 0.34)
        : cover === 'books'
          ? booksCover()
          : chairCover();
  made.group.name = `mystery-cover-${cover}`;
  return made;
}
