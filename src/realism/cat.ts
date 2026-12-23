import * as THREE from 'three';
import data from '../../data/details/cat.json';
import { npcFeet } from '../state/npc-store';
import { gameClock } from '../state/clock-store';
import { usePlayerStore } from '../state/player-store';
import { isWet } from '../state/weather-store';
import { CatGround, CatMind, STROLL } from './cat-mind';
import type { Moment } from './cat-mind';
import type { Manifest } from './manifest';
import { patch, time } from './materials';

/**
 * The campus cat of the Love Garden (model: art/cat.py, behaviour: cat-mind.ts).
 * Every movement is worked out here from the bones' resting places: paws are put
 * down on a spot of the ground and stay there until the next step, so they never
 * slide, and sitting and lying are the same legs reaching for other spots.
 */

/** Beyond this it is not worked out or drawn; beyond the second it throws no shadow (m). */
const SEEN = 120,
  SHADOW = 45;

const Z = new THREE.Vector3(0, 0, 1),
  Y = new THREE.Vector3(0, 1, 0);
const TAIL = 7;
/** Body from back to front, with the angle (nose up, rad) of each part and of the neck and head. */
const SPINE = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'head'] as const;
const NECK = 4;
/** How far each part of the back swings from side to side with every stride. */
const SWING = [0.055, 0.02, -0.02, -0.05] as const;
interface Pose {
  /** Height of the hips above the ground and how far they shift forward (m). */
  y: number;
  x: number;
  spine: readonly number[];
  /** Down from level, and round to the right, per tail bone. */
  tail: readonly number[];
  curl: readonly number[];
}
const STAND: Pose = {
  y: 0.197,
  x: 0,
  spine: [0.02, 0, 0, 0, -0.3, -0.06],
  tail: [0.5, 0.8, 0.72, 0.42, 0.08, -0.22, -0.4],
  curl: [0, 0, 0, 0, 0, 0, 0],
};
const SIT: Pose = {
  y: 0.066,
  x: 0.04,
  spine: [1.02, 0.84, 0.56, 0.38, 0.5, -0.02],
  tail: [0.4, 0.3, 0, 0, 0, 0, 0],
  curl: [0.35, 0.95, 1.55, 2.1, 2.5, 2.8, 3],
};
const LIE: Pose = {
  y: 0.064,
  x: 0,
  spine: [0.08, 0.1, 0.1, 0.06, 0.3, -0.02],
  tail: [0.65, 0.6, 0.35, 0, 0, 0, 0],
  curl: [0.3, 0.8, 1.35, 1.9, 2.4, 2.75, 3],
};
/** Share of a walking step, and of a trot, that each paw is late: left back, left front, right back, right front. */
const LEGS = [
  { back: true, side: 'L', walk: 0, trot: 0 },
  { back: false, side: 'L', walk: 0.25, trot: 0.5 },
  { back: true, side: 'R', walk: 0.5, trot: 0.5 },
  { back: false, side: 'R', walk: 0.75, trot: 1 },
] as const;

interface Leg {
  back: boolean;
  late: (trot: number) => number;
  /** Bones from the body down. */
  top: number;
  upper: number;
  lower: number;
  foot: number;
  toe: number;
  /** Where the paw stands under a standing cat, x and z. */
  home: THREE.Vector3;
  /** From the ground under the paw up to the wrist or heel. */
  heel: THREE.Vector3;
  /** Spots while sitting and lying. */
  sit: THREE.Vector3;
  lie: THREE.Vector3;
  /** On the ground, in the world; and where the running step began. */
  at: THREE.Vector3;
  from: THREE.Vector3;
  stepping: boolean;
  /** 0..1 through the step or the time on the ground. */
  part: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const share = (a: number, b: number, v: number) =>
  ease(Math.min(1, Math.max(0, (v - a) / (b - a))));

export class CatBody {
  readonly group = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  private readonly shade: THREE.Mesh;
  private readonly index = new Map<string, number>();
  private readonly bones: THREE.Bone[] = [];
  private readonly parent: number[] = [];
  /** Resting places of the bones, their turned places and turns, all in the cat's own axes. */
  private readonly rest: THREE.Vector3[] = [];
  private readonly at: THREE.Vector3[] = [];
  private readonly turned: THREE.Quaternion[] = [];
  private readonly legs: Leg[];
  private readonly spine: number[];
  private readonly ears: number[];
  private readonly tail: number[];
  private phase = 0;
  private bend = 0;
  private placed = false;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Quaternion();

  constructor(source: THREE.SkinnedMesh) {
    // Bones without a turn of their own keep the sums below simple.
    source.updateWorldMatrix(true, true);
    source.skeleton.bones.forEach((bone, i) => {
      this.index.set(bone.name, i);
      this.rest.push(bone.getWorldPosition(new THREE.Vector3()));
      this.at.push(new THREE.Vector3());
      this.turned.push(new THREE.Quaternion());
    });
    source.skeleton.bones.forEach((bone, i) => {
      const parent = this.index.get(bone.parent?.name ?? '') ?? -1,
        own = new THREE.Bone();
      own.name = bone.name;
      own.position.copy(this.rest[i]!);
      if (parent >= 0) own.position.sub(this.rest[parent]!);
      this.bones.push(own);
      this.parent.push(parent);
    });
    this.bones.forEach((bone, i) =>
      (this.parent[i]! < 0 ? this.group : this.bones[this.parent[i]!]!).add(
        bone,
      ),
    );
    this.group.updateMatrixWorld(true);
    const { map } = source.material as THREE.MeshStandardMaterial;
    this.mesh = new THREE.SkinnedMesh(source.geometry, furMaterial(map));
    this.mesh.name = 'cat';
    const skeleton = new THREE.Skeleton(this.bones);
    this.mesh.bind(skeleton, new THREE.Matrix4());
    this.mesh.geometry.addEventListener('dispose', () => skeleton.dispose());
    this.mesh.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(0, 0.2, 0),
      0.6,
    );
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.shade = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      shadeMaterial(),
    );
    this.shade.name = 'cat-shade';
    this.group.add(this.mesh, this.shade);
    this.group.name = 'cat';

    const n = (name: string) => {
      const i = this.index.get(name);
      if (i === undefined) throw new Error(`cat.glb has no bone "${name}"`);
      return i;
    };
    this.spine = SPINE.map(n);
    this.ears = ['earL', 'earR'].map(n);
    this.tail = Array.from({ length: TAIL }, (_, i) => n(`tail${i + 1}`));
    this.legs = LEGS.map(({ back, side, walk, trot }): Leg => {
      const foot = n(`${back ? 'foot' : 'paw'}${side}`),
        toe = back ? n(`toe${side}`) : foot,
        heel = this.rest[foot]!,
        k = Math.sign(heel.z),
        home = back
          ? this.rest[toe]!.clone().setY(0)
          : new THREE.Vector3(heel.x + 0.015, 0, heel.z);
      return {
        back,
        late: (t) => mix(walk, trot, t),
        top: n(`${back ? 'hips' : `scap${side}`}`),
        upper: n(`${back ? 'thigh' : 'arm'}${side}`),
        lower: n(`${back ? 'shin' : 'fore'}${side}`),
        foot,
        toe,
        home,
        heel: heel.clone().sub(home),
        sit: back
          ? new THREE.Vector3(-0.018, 0, k * 0.056)
          : new THREE.Vector3(0.092, 0, k * 0.027),
        lie: back
          ? new THREE.Vector3(-0.08, 0, k * 0.06)
          : new THREE.Vector3(0.198, 0.015, k * 0.034),
        at: new THREE.Vector3(),
        from: new THREE.Vector3(),
        stepping: false,
        part: 0,
      };
    });
  }

  /** Points in the cat's axes to the world and back; heights are above the ground at its middle. */
  private toWorld(v: THREE.Vector3, turn = 0): THREE.Vector3 {
    return v
      .applyAxisAngle(Y, this.group.rotation.y + turn)
      .add(this.group.position);
  }
  private toOwn(v: THREE.Vector3): THREE.Vector3 {
    return v.sub(this.group.position).applyAxisAngle(Y, -this.group.rotation.y);
  }

  /** Turns a bone (in the cat's axes, not its parent's) and puts it where its parent ends. */
  private set(i: number, turn: THREE.Quaternion): void {
    const up = this.parent[i]!,
      bone = this.bones[i]!;
    this.turned[i]!.copy(turn);
    if (up < 0) {
      this.at[i]!.copy(bone.position);
      bone.quaternion.copy(turn);
      return;
    }
    this.at[i]!.copy(this.rest[i]!)
      .sub(this.rest[up]!)
      .applyQuaternion(this.turned[up]!)
      .add(this.at[up]!);
    bone.quaternion.copy(this.turned[up]!).invert().multiply(turn);
  }

  /** Turns a bone sideways and up. */
  private aim(i: number, yaw: number, pitch: number): void {
    this.q.setFromAxisAngle(Y, yaw).multiply(this.p.setFromAxisAngle(Z, pitch));
    this.set(i, this.q);
  }

  /** Knee or elbow: bends two bones so that the second ends at `goal`. */
  private reach(
    upper: number,
    lower: number,
    end: number,
    goal: THREE.Vector3,
    forward: number,
  ): void {
    const first = this.a.copy(this.rest[lower]!).sub(this.rest[upper]!),
      l1 = first.length(),
      l2 = this.b.copy(this.rest[end]!).sub(this.rest[lower]!).length();
    // The upper bone starts where its parent ends.
    this.set(upper, this.q.identity());
    const from = this.at[upper]!,
      way = this.c.copy(goal).sub(from),
      far = Math.min(
        l1 + l2 - 0.0005,
        Math.max(Math.abs(l1 - l2) + 0.002, way.length()),
      );
    way.normalize();
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far),
      out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const side = this.d.crossVectors(Z, way).normalize();
    const joint = this.b
      .copy(way)
      .multiplyScalar(along)
      .addScaledVector(side, out * forward);
    this.q.setFromUnitVectors(first.normalize(), joint.normalize());
    this.set(upper, this.q);
    const second = this.a
      .copy(this.rest[end]!)
      .sub(this.rest[lower]!)
      .normalize();
    const knee = this.b
      .copy(this.rest[lower]!)
      .sub(this.rest[upper]!)
      .applyQuaternion(this.turned[upper]!)
      .add(from);
    const rest = way.multiplyScalar(far).add(from).sub(knee).normalize();
    this.q.setFromUnitVectors(second, rest);
    this.set(lower, this.q);
  }

  /** Puts all four paws under the body at once. */
  private stand(ground: CatGround): void {
    for (const leg of this.legs) {
      this.toWorld(leg.at.copy(leg.home));
      leg.at.y = ground.height(leg.at.x, leg.at.z);
      leg.stepping = false;
    }
    this.placed = true;
  }

  /** Lets go of the ground: the next frame stands wherever the cat is then. */
  forget(): void {
    this.placed = false;
  }

  pose(mind: CatMind, dt: number, seconds: number): void {
    const { ground } = mind,
      { group } = this,
      cos = Math.cos(mind.heading),
      sin = Math.sin(mind.heading);
    // Front and back stand on their own bit of ground.
    const front = ground.height(mind.x + cos * 0.12, mind.z - sin * 0.12),
      rear = ground.height(mind.x - cos * 0.17, mind.z + sin * 0.17),
      slope = Math.atan2(front - rear, 0.29);
    group.position.set(mind.x, (front + rear) / 2, mind.z);
    group.rotation.y = mind.heading;
    if (
      !this.placed ||
      Math.hypot(this.legs[0]!.at.x - mind.x, this.legs[0]!.at.z - mind.z) > 0.6
    )
      this.stand(ground);
    const sit = ease(mind.sit),
      lie = ease(mind.lie),
      up = Math.max(0, 1 - sit - lie),
      trot = share(0.9, 1.3, mind.speed);
    this.step(mind, ground, dt, up, trot);

    const at = (key: 'x' | 'y') =>
      STAND[key] * up + SIT[key] * sit + LIE[key] * lie;
    const of = (list: 'spine' | 'tail' | 'curl', i: number) =>
      STAND[list][i]! * up + SIT[list][i]! * sit + LIE[list][i]! * lie;
    const breath = Math.sin(seconds * 2.3) * 0.012 * (1 - up * 0.5),
      gait = this.phase * Math.PI * 2,
      going = Math.min(1, mind.speed / STROLL) * up;
    // The back bends into a turn.
    const curve = Math.max(
      -0.5,
      Math.min(0.5, (mind.turn * 0.2) / Math.max(0.6, mind.speed)),
    );
    this.bend += (curve - this.bend) * (1 - Math.exp(-dt * 7));
    const [first = 0] = this.spine;
    this.bones[first]!.position.set(
      this.rest[first]!.x + at('x'),
      at('y') -
        0.145 * Math.sin(slope) * up +
        Math.sin(gait * 2 + 0.6) * mix(0.0025, 0.007, trot) * going,
      0,
    );
    for (let i = 0; i < this.spine.length; i++) {
      let pitch = of('spine', i) + slope * (i < NECK ? 1 : 0.4),
        yaw = this.bend * ((i - 1.5) / 3);
      if (i < NECK) yaw += Math.sin(gait + 0.9) * SWING[i]! * going;
      if (i === NECK - 1 || i === NECK - 2) pitch += breath;
      if (i === NECK) {
        yaw += mind.lookYaw * 0.45;
        pitch +=
          mind.lookPitch * 0.3 +
          trot * 0.12 +
          Math.sin(gait * 2 + 1.6) * 0.02 * going;
      } else if (i > NECK) {
        yaw += mind.lookYaw;
        pitch += mind.lookPitch;
      }
      this.aim(this.spine[i]!, yaw, pitch);
    }
    for (let i = 0; i < 2; i++) {
      // An ear flicks now and then.
      const k = i ? -1 : 1,
        flick = Math.max(0, Math.sin(seconds * 0.71 + k * 2) - 0.985) * 60,
        yaw = k * (0.1 + flick * 0.35 * Math.sin(seconds * 34));
      this.q
        .copy(this.turned[this.spine[NECK + 1]!]!)
        .multiply(this.p.setFromAxisAngle(Y, yaw));
      this.set(this.ears[i]!, this.q);
    }
    // Tail: hangs and sways behind a walking cat, lies round a resting one.
    const lively = share(
      0.2,
      0.9,
      Math.sin(seconds * 0.37) * Math.sin(seconds * 0.113 + 1),
    );
    for (let i = 0; i < TAIL; i++) {
      const t = i / (TAIL - 1),
        yaw =
          of('curl', i) +
          up *
            (Math.sin(gait - t * 2.2) * 0.07 * going +
              Math.sin(seconds * 1.3 - t * 1.8) * 0.16 * t) -
          this.bend * 0.6 +
          (1 - up) * t * t * lively * 0.5 * Math.sin(seconds * 2.6 - t * 2),
        pitch = of('tail', i) - trot * up * 0.45 - 0.176;
      this.aim(this.tail[i]!, yaw, pitch);
    }
    for (const leg of this.legs) this.leg(leg, sit, lie, up, slope);

    const wide = 1 + lie * 0.35;
    this.shade.scale.set(0.5 - sit * 0.14, 1, 0.21 * wide);
    this.shade.position.set(sit * 0.02 - 0.01, 0.006, 0);
    this.shade.rotation.set(0, 0, slope);
    (this.shade.material as THREE.MeshBasicMaterial).opacity = mix(
      0.62,
      0.85,
      1 - up,
    );
  }

  /** Moves the paws on: each stays on its spot, then swings to where the body will need it. */
  private step(
    mind: CatMind,
    ground: CatGround,
    dt: number,
    up: number,
    trot: number,
  ): void {
    const { speed, turn } = mind;
    if (up < 0.35) {
      // Resting: the next walk starts from under the body.
      this.stand(ground);
      return;
    }
    let away = 0,
      stepping = false;
    for (const leg of this.legs) {
      this.toWorld(this.a.copy(leg.home));
      away = Math.max(
        away,
        Math.hypot(this.a.x - leg.at.x, this.a.z - leg.at.z),
      );
      stepping ||= leg.stepping;
    }
    const busy = speed > 0.03 || away > 0.022 || stepping;
    if (!busy) return;
    const often = Math.max(
        speed / (0.24 + 0.22 * speed),
        Math.abs(turn) * 0.55,
        1.25,
      ),
      down = mix(0.64, 0.5, trot);
    this.phase += dt * often;
    for (const leg of this.legs) {
      const f = (this.phase + 1 - leg.late(trot) + 1) % 1;
      if (f < down) {
        if (leg.stepping) {
          leg.stepping = false;
          leg.at.y = ground.height(leg.at.x, leg.at.z);
        }
        leg.part = f / down;
        continue;
      }
      if (!leg.stepping) {
        leg.stepping = true;
        leg.from.copy(leg.at);
      }
      const s = (f - down) / (1 - down),
        left = ((1 - s) * (1 - down)) / often,
        ahead = left + (down / often) * 0.5;
      leg.part = s;
      const to = this.toWorld(this.a.copy(leg.home), turn * ahead);
      to.x += Math.cos(mind.heading + turn * left * 0.5) * speed * ahead;
      to.z -= Math.sin(mind.heading + turn * left * 0.5) * speed * ahead;
      const e = ease(s);
      leg.at.lerpVectors(leg.from, to, e);
      leg.at.y =
        mix(leg.from.y, ground.height(to.x, to.z), e) +
        Math.sin(Math.PI * Math.pow(s, 0.8)) *
          mix(0.026, 0.05, trot) *
          Math.min(1, 0.4 + speed);
    }
  }

  private leg(
    leg: Leg,
    sit: number,
    lie: number,
    up: number,
    slope: number,
  ): void {
    // Where the paw is, in the cat's axes.
    const paw = this.toOwn(new_.copy(leg.at));
    paw
      .multiplyScalar(up)
      .addScaledVector(leg.sit, sit)
      .addScaledVector(leg.lie, lie);
    // How the wrist or heel stands over it: rolls over the toes, folds up in the air.
    let roll: number, toes: number;
    if (leg.stepping) {
      const s = leg.part,
        fold = Math.sin(Math.PI * Math.pow(s, 0.75));
      roll = leg.back
        ? mix(-0.55, 0.12, ease(s)) + fold * 0.75
        : mix(-0.45, 0.05, ease(s)) + fold * 1.25;
      toes = mix(-0.5, 0.15, ease(s)) - fold * 0.55;
    } else {
      const late = share(0.55, 1, leg.part);
      roll = leg.back ? mix(0.12, -0.55, late) : mix(0.05, -0.45, late);
      toes = 0;
    }
    if (up < 1) {
      roll =
        roll * up + (leg.back ? 1.17 : 0) * sit + (leg.back ? 1.17 : 1.2) * lie;
      toes *= up;
    }
    const heel = heel_.copy(leg.heel).applyAxisAngle(Z, roll).add(paw);
    if (!leg.back) {
      // The shoulder blade slides along with the paw.
      const { x } = this.at[this.parent[leg.top]!]!;
      const slide =
        Math.max(-0.3, Math.min(0.3, (paw.x - x - 0.066) * 1.7)) * up;
      this.q.setFromAxisAngle(Z, slide + slope * up - sit * 0.35 - lie * 0.05);
      this.set(leg.top, this.q);
    } else heel.y = Math.max(heel.y, mix(0.02, 0.013, up));
    this.reach(leg.upper, leg.lower, leg.foot, heel, leg.back ? 1 : -1);
    this.q.setFromAxisAngle(Z, leg.back ? roll : roll * (1 - 0.25 * lie));
    this.set(leg.foot, this.q);
    if (leg.back) {
      this.q.setFromAxisAngle(Z, toes + slope * up);
      this.set(leg.toe, this.q);
    }
  }
}
const new_ = new THREE.Vector3(),
  heel_ = new THREE.Vector3();

/** Short fur: hairs from the picture stand out a little, edges glow softly, eyes shine. */
function furMaterial(map: THREE.Texture | null): THREE.MeshStandardMaterial {
  if (map) map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({
    name: 'cat',
    // White fur in the sun is still darker than paint.
    color: 0xddd6cb,
    map,
    bumpMap: map,
    bumpScale: 1.1,
    roughness: 0.92,
    metalness: 0,
    // The sun's shadow map is made for houses: with the lit side in it, a body this low still throws a shadow.
    shadowSide: THREE.FrontSide,
  });
  patch(m, 'cat', (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // The strip with the eyes lies along one edge of the picture.
        bool eye = vMapUv.y < 0.065 && vMapUv.x < 0.15;
        if (eye) roughnessFactor = 0.07;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (eye) normal = nonPerturbedNormal;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        if (!eye) {
          float edge = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
          outgoingLight += (reflectedLight.indirectDiffuse * 0.55 + reflectedLight.directDiffuse * 0.3) * edge * edge;
        }
        #include <opaque_fragment>`,
      );
  });
  return m;
}

/** Soft dark patch under the body, where the sun's shadow map is too coarse. */
function shadeMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    name: 'cat-shade',
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <map_fragment>',
        'float r = length(vUv * 2.0 - 1.0);\ndiffuseColor.a *= pow(saturate(1.0 - r), 1.3);',
      )
      .replace(
        '#include <fog_fragment>',
        'gl_FragColor.a *= smoothstep(60.0, 25.0, 1.0 / gl_FragCoord.w);',
      );
  };
  m.customProgramCacheKey = () => 'cat-shade';
  return m;
}

export interface Cat {
  group: THREE.Group;
  /** Resolves when the model is in the scene. */
  ready: Promise<void>;
  update: (camera: THREE.Camera) => void;
}

/** One cat, two draw calls. `load` fetches world/cat.glb. */
export function makeCat(
  manifests: readonly Manifest[],
  load: () => Promise<THREE.Object3D>,
): Cat {
  const group = new THREE.Group();
  group.name = 'cat-place';
  const mind = new CatMind(data, new CatGround(data, manifests));
  let body: CatBody | undefined,
    before = time.value;
  const now: Moment = { minutes: 0, minuteSeconds: 1, wet: false };
  const near: [number, number][] = [[1e9, 1e9]];
  const ready = load().then((scene) => {
    let source: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) source = o;
    });
    if (!source) throw new Error('cat.glb has no skinned mesh');
    body = new CatBody(source);
    group.add(body.group);
  });
  const update = (camera: THREE.Camera) => {
    const dt = time.value - before;
    before = time.value;
    if (!body) return;
    now.minutes = gameClock.minutes;
    now.minuteSeconds = gameClock.minuteSeconds;
    now.wet = isWet();
    const { x, z } = camera.position,
      far = Math.hypot(x - mind.x, z - mind.z);
    if (far > SEEN) {
      // Out of sight it only keeps its place in the plan, once in a while.
      if (group.visible) body.forget();
      group.visible = false;
      if (Math.floor(time.value) !== Math.floor(time.value - dt))
        mind.place(now);
      return;
    }
    if (!group.visible) {
      mind.place(now);
      body.forget();
      group.visible = true;
    }
    const { position } = usePlayerStore.getState();
    // Somebody on an upper floor is not close.
    near[0]![0] = Math.abs(position[1]) < 1.2 ? position[0] : 1e9;
    near[0]![1] = position[2];
    let n = 1;
    for (const [px, py, pz] of npcFeet) {
      if (Math.abs(px - mind.x) > 2 || Math.abs(pz - mind.z) > 2 || py > 1)
        continue;
      const spot = (near[n++] ??= [0, 0]);
      spot[0] = px;
      spot[1] = pz;
    }
    near.length = n;
    if (!gameClock.paused) mind.update(dt, now, near);
    body.mesh.castShadow = far < SHADOW;
    body.pose(mind, dt, time.value);
  };
  return { group, ready, update };
}
