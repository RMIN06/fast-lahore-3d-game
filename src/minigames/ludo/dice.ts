import * as THREE from 'three';
import type { Rapier } from '../../systems/physics';
import type { TableLight } from '../board/light';
import {
  fragment,
  matMaterial,
  frameMaterial,
  ROUGH,
  vertex,
} from '../board/materials';
import { Mesh } from '../board/mesh';
import { MAT } from '../board/table';

// The die and its tray. The number is drawn first, by the seeded random numbers
// of the game, so every face has exactly the same chance. Then the throw is
// worked out with real physics in a small world of its own, and the die is
// turned in the hand beforehand so that this throw ends with that number on top.

export const DIE = 0.016;
/** Middle of the tray in the table's frame, half its inner width, and its rim. */
export const TRAY = {
  x: 0.24,
  z: 0.03,
  half: 0.096,
  wide: 0.0115,
  high: 0.014,
};
const FLOOR = MAT.thick + 0.0006;

/** Outward direction of every number on the die; opposite faces add up to seven. */
const FACE: readonly THREE.Vector3[] = [
  new THREE.Vector3(),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0),
];

/** The number on top of a die turned like this. */
export function topFace(q: THREE.Quaternion): number {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
  let best = 1;
  for (let n = 2; n <= 6; n += 1)
    if (FACE[n]!.dot(up) > FACE[best]!.dot(up)) best = n;
  return best;
}

export interface Throw {
  /** One entry per step of `STEP` seconds. */
  path: { at: THREE.Vector3; q: THREE.Quaternion }[];
  /** Impacts for the sound: time (s) and strength (0..1). */
  hits: { t: number; strength: number }[];
  /** Number that ends on top. */
  number: number;
}
export const STEP = 1 / 120;

/** Which hand throws: the seat's direction from the board, 0 near the player, clockwise. */
const FROM: readonly (readonly [number, number])[] = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
];

/**
 * Throws the die so that `number` ends on top. Works in its own physics world,
 * which is gone again when this returns.
 */
export function throwDie(
  R: Rapier,
  number: number,
  seat: number,
  random: () => number,
): Throw {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = STEP;
    try {
      const fixed = (
        hx: number,
        hy: number,
        hz: number,
        x: number,
        y: number,
        z: number,
        bounce: number,
        grip: number,
      ) =>
        world.createCollider(
          R.ColliderDesc.cuboid(hx, hy, hz)
            .setTranslation(x, y, z)
            .setRestitution(bounce)
            .setFriction(grip),
        );
      const { half, wide } = TRAY;
      fixed(0.2, 0.05, 0.2, 0, -0.05, 0, 0.34, 0.75);
      // The rim, with an invisible wall above it: a die never leaves the tray.
      for (const [x, z] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const)
        fixed(
          x ? wide : half + wide * 2,
          0.3,
          z ? wide : half + wide * 2,
          x * (half + wide),
          0.3,
          z * (half + wide),
          0.45,
          0.4,
        );
      const h = DIE / 2,
        round = 0.0018;
      const [fx, fz] = FROM[seat]!;
      const start = {
        x: fx * half * 0.6 + (random() - 0.5) * 0.03,
        y: 0.075,
        z: fz * half * 0.6 + (random() - 0.5) * 0.03,
      };
      const q0 = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(random() * 6.28, random() * 6.28, random() * 6.28),
      );
      const push = 0.42 + random() * 0.3,
        aside = (random() - 0.5) * 0.35;
      const spin = () => (random() - 0.5) * 60;
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y, start.z)
          .setRotation(q0)
          .setLinvel(-fx * push + fz * aside, -0.35, -fz * push + fx * aside)
          .setAngvel({ x: spin(), y: spin(), z: spin() })
          .setAngularDamping(0.6)
          .setCcdEnabled(true),
      );
      world.createCollider(
        R.ColliderDesc.roundCuboid(h - round, h - round, h - round, round)
          .setRestitution(0.36)
          .setFriction(0.62)
          .setDensity(1200),
        body,
      );
      const path: Throw['path'] = [],
        hits: Throw['hits'] = [];
      let before = body.linvel(),
        quiet = 0;
      for (let i = 0; i < 420 && quiet < 14; i += 1) {
        world.step();
        const p = body.translation(),
          q = body.rotation(),
          v = body.linvel(),
          w = body.angvel();
        path.push({
          at: new THREE.Vector3(p.x, p.y, p.z),
          q: new THREE.Quaternion(q.x, q.y, q.z, q.w),
        });
        const knock = Math.hypot(
          v.x - before.x,
          v.y - before.y + 9.81 * STEP,
          v.z - before.z,
        );
        if (knock > 0.16 && (!hits.length || i * STEP - hits.at(-1)!.t > 0.035))
          hits.push({ t: i * STEP, strength: Math.min(1, knock / 1.6) });
        before = v;
        quiet =
          Math.hypot(v.x, v.y, v.z) < 0.006 && Math.hypot(w.x, w.y, w.z) < 0.25
            ? quiet + 1
            : 0;
      }
      const last = path.at(-1)!;
      const landed = topFace(last.q);
      // Standing on an edge or leaning on the rim: throw again.
      const flat = FACE[landed]!.clone().applyQuaternion(last.q).y;
      if (flat < 0.995 || quiet < 14) continue;
      const turn = turnFace(number, landed, random);
      for (const p of path) p.q.multiply(turn);
      return { path, hits, number };
    } finally {
      world.free();
    }
  }
  return still(number, random);
}

/** A turn of the die in the hand that brings face `a` to where face `b` was. */
function turnFace(
  a: number,
  b: number,
  random: () => number,
): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromUnitVectors(FACE[a]!, FACE[b]!);
  // Any of the four quarter turns about that face will do.
  return new THREE.Quaternion()
    .setFromAxisAngle(FACE[b]!, (Math.floor(random() * 4) * Math.PI) / 2)
    .multiply(q);
}

/** Just lies there: no physics (unit tests), or a throw that would not settle. */
export function still(number: number, random: () => number): Throw {
  const q = turnFace(number, 1, () => 0).premultiply(
    new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      random() * 6.28,
    ),
  );
  return {
    path: [
      {
        at: new THREE.Vector3(
          (random() - 0.5) * 0.08,
          DIE / 2,
          (random() - 0.5) * 0.08,
        ),
        q,
      },
    ],
    hits: [],
    number,
  };
}

// ------------------------------------------------------------------ looks

function dieGeometry(): THREE.BufferGeometry {
  // A cube cut out of a ball: flat faces, softly rounded edges and corners.
  const n = 10;
  const g = new THREE.BoxGeometry(DIE, DIE, DIE, n, n, n);
  const p = g.getAttribute('position'),
    normal = g.getAttribute('normal');
  const inner = DIE / 2 - 0.0021,
    v = new THREE.Vector3(),
    core = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    // More rows near the edges, where it is round.
    v.set(
      ...(v.toArray().map((c) => (Math.sin((c / DIE) * Math.PI) * DIE) / 2) as [
        number,
        number,
        number,
      ]),
    );
    core.copy(v).clampScalar(-inner, inner);
    v.sub(core);
    const l = v.length() || 1;
    v.divideScalar(l);
    normal.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(Math.min(l, 0.0021)).add(core);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function dieMaterial(light: TableLight) {
  const m = new THREE.MeshPhysicalMaterial({
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.7,
  });
  return light.apply(m, 'die', false, (s) => {
    vertex(s, 'varying vec3 vPos;', 'vPos = position;');
    fragment(
      s,
      `varying vec3 vPos; float tRough = 0.35; vec3 tDent = vec3(0.0);
      // Distance to the nearest dot of the face, in millimetres, and the way to it.
      vec3 dPip(vec2 p, float n) {
        vec3 best = vec3(99.0, 0.0, 0.0); float s = 3.9;
        for (int i = 0; i < 7; i++) {
          vec2 q = i == 0 ? vec2(0.0) : i == 1 ? vec2(-s, s) : i == 2 ? vec2(s, -s) : i == 3 ? vec2(s, s) : i == 4 ? vec2(-s, -s) : i == 5 ? vec2(-s, 0.0) : vec2(s, 0.0);
          bool on = i == 0 ? mod(n, 2.0) > 0.5 : i < 3 ? n > 1.5 : i < 5 ? n > 3.5 : n > 5.5;
          if (!on) continue;
          float d = length(p - q);
          if (d < best.x) best = vec3(d, (p - q) / max(d, 0.001));
        }
        return best;
      }`,
      `{
        vec3 a = abs(vPos), mm = vPos * 1000.0; vec2 f; float n; vec3 ux, uy;
        if (a.y > a.x && a.y > a.z) { f = mm.xz; n = vPos.y > 0.0 ? 1.0 : 6.0; ux = vec3(1,0,0); uy = vec3(0,0,1); }
        else if (a.z > a.x) { f = mm.xy; n = vPos.z > 0.0 ? 2.0 : 5.0; ux = vec3(1,0,0); uy = vec3(0,1,0); }
        else { f = mm.zy; n = vPos.x > 0.0 ? 3.0 : 4.0; ux = vec3(0,0,1); uy = vec3(0,1,0); }
        vec3 pip = dPip(f, n);
        float r = n < 1.5 ? 2.1 : 1.5, px = max(fwidth(pip.x), 0.02);
        float ink = smoothstep(r + px, r - px, pip.x);
        vec3 ivory = vec3(0.86, 0.83, 0.75), dot_ = n < 1.5 ? vec3(0.55, 0.012, 0.016) : vec3(0.012, 0.012, 0.016);
        diffuseColor.rgb = mix(ivory, dot_, ink);
        // The dots are drilled: their edge leans inwards.
        tDent = (ux * pip.y + uy * pip.z) * -0.75 * ink * smoothstep(0.35 * r, r, pip.x);
        tShade = 1.0 - 0.35 * ink;
      }`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal + tView * tDent);',
      )
      .replace(
        '#include <common>',
        '#include <common>\nuniform mat3 normalMatrix;\n#define tView normalMatrix',
      );
  });
}

function trayGeometry(): THREE.BufferGeometry {
  const m = new Mesh();
  const a = TRAY.half * 1000,
    b = a + TRAY.wide * 1000,
    h = TRAY.high * 1000,
    e = 1.4;
  const at = (r: number, y: number) =>
    [
      [-r, y, r],
      [r, y, r],
      [r, y, -r],
      [-r, y, -r],
    ] as [number, number, number][];
  // Profile from the outer foot over the top to the inner foot.
  const profile: [r: number, y: number, shade: number][] = [
    [b, 0, 0.5],
    [b, h - e, 1],
    [b - e, h, 1],
    [a + e, h, 1],
    [a, h - e, 0.95],
    [a, 0, 0.4],
  ];
  for (let k = 0; k < profile.length - 1; k += 1) {
    const [r0, y0, s0] = profile[k]!,
      [r1, y1, s1] = profile[k + 1]!;
    const p = at(r0, y0),
      q = at(r1, y1);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      m.face([p[i]!, p[j]!, q[j]!, q[i]!], [s0, s0, s1, s1]);
    }
  }
  return m.build();
}

export class DiceTray {
  readonly group = new THREE.Group();
  readonly die: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly rim: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshPhysicalMaterial
  >;
  private readonly felt: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private run?: {
    roll: Throw;
    t: number;
    shake: number;
    from: THREE.Vector3;
    turned: THREE.Quaternion;
    done: () => void;
    heard: number;
  };

  constructor(
    light: TableLight,
    private readonly hear: (kind: 'shake' | 'roll', at: THREE.Vector3) => void,
  ) {
    this.group.position.set(TRAY.x, 0, TRAY.z);
    this.rim = new THREE.Mesh(trayGeometry(), frameMaterial(light));
    this.rim.position.y = MAT.thick;
    const felt = new THREE.PlaneGeometry(TRAY.half * 2, TRAY.half * 2).rotateX(
      -Math.PI / 2,
    );
    this.felt = new THREE.Mesh(
      felt,
      matMaterial(light, 0.5, [0.115, 0.016, 0.022]),
    );
    this.felt.position.y = FLOOR;
    this.die = new THREE.Mesh(dieGeometry(), dieMaterial(light));
    this.group.add(this.rim, this.felt, this.die);
    this.group.name = 'dice-tray';
    this.lay(still(6, () => 0.4));
  }

  get casters(): THREE.Mesh[] {
    return [this.rim, this.die];
  }
  get rolling() {
    return Boolean(this.run);
  }

  private lay(t: Throw) {
    const p = t.path.at(-1)!;
    this.place(p.at, p.q);
  }
  private place(at: THREE.Vector3, q: THREE.Quaternion) {
    this.die.position.set(at.x, at.y + FLOOR, at.z);
    this.die.quaternion.copy(q);
  }

  /** Pick the die up, shake it (`shake` seconds) and throw. */
  roll(t: Throw, shake: number, done: () => void) {
    const from = this.die.position.clone();
    from.y -= FLOOR;
    this.run = {
      roll: t,
      t: -shake,
      shake,
      from,
      turned: this.die.quaternion.clone(),
      done,
      heard: 0,
    };
    if (shake > 0.2) this.hear('shake', this.die.position);
  }

  /** True while the die moves. */
  update(dt: number): boolean {
    const { run } = this;
    if (!run) return false;
    const before = run.t;
    run.t += dt;
    const first = run.roll.path[0]!;
    if (run.t < 0) {
      // In the hand: up to where the throw starts, rattling.
      const k = 1 + run.t / run.shake,
        rise = Math.min(1, k * 1.8);
      const e = rise * rise * (3 - 2 * rise);
      const at = run.from.clone().lerp(first.at, e);
      const w = Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.007;
      at.x += Math.sin(run.t * 61) * w;
      at.z += Math.cos(run.t * 47) * w;
      const q = run.turned.clone().slerp(first.q, e);
      q.multiply(
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            Math.sin(run.t * 39) * w * 90,
            0,
            Math.cos(run.t * 53) * w * 90,
          ),
        ),
      );
      this.place(at, q);
      return true;
    }
    if (before < 0 || (before === 0 && !run.heard)) {
      run.heard = 1;
      this.hear('roll', this.die.position);
    }
    const i = Math.min(run.roll.path.length - 1, run.t / STEP);
    const a = run.roll.path[Math.floor(i)]!,
      b = run.roll.path[Math.ceil(i)]!;
    this.place(a.at.clone().lerp(b.at, i % 1), a.q.clone().slerp(b.q, i % 1));
    if (i >= run.roll.path.length - 1) {
      this.run = undefined;
      run.done();
    }
    return true;
  }

  dispose() {
    this.run = undefined;
    this.group.removeFromParent();
    for (const m of [this.rim, this.felt, this.die]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
