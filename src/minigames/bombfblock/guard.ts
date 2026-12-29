import * as THREE from 'three';
import { air } from '../../realism/atmosphere';
import type { MiniGameContext, Vec3 } from '../types';
import { loadPerson } from '../../realism/people';
import { Somebody } from '../world/people';
import { pointAlong, wayLength } from '../world/routes';

// Chacha with the torch: he walks round the block and must not see the bag.

/** How strongly he sees somebody: 0 not at all .. 1 right in his light. */
export function seen(
  guard: Vec3,
  /** Direction of his torch (yaw). */
  yaw: number,
  player: readonly number[],
  far: number,
  /** Half the angle of the torch (degrees). */
  wide: number,
): number {
  const dx = player[0]! - guard[0],
    dz = player[2]! - guard[2],
    d = Math.hypot(dx, dz);
  // Whoever bumps into him is noticed from behind as well.
  if (d < 1.3) return 1;
  if (d > far) return 0;
  const off =
    Math.abs(
      Math.atan2(
        Math.sin(Math.atan2(-dx, -dz) - yaw),
        Math.cos(Math.atan2(-dx, -dz) - yaw),
      ),
    ) *
    (180 / Math.PI);
  if (off > wide) return 0;
  return 1 - 0.65 * (d / far);
}

/** Light on the ground and in the air: what his torch shows. */
function beam(far: number, wide: number): THREE.Mesh {
  const r = Math.tan((wide * Math.PI) / 180) * far;
  const g = new THREE.CylinderGeometry(0.05, r, far, 28, 1, true)
    .translate(0, -far / 2, 0)
    .rotateX(Math.PI / 2)
    .rotateX(0.13);
  // The upper half would shine into the trees.
  g.scale(1, 0.42, 1);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uWarn: { value: 0 } },
      vertexShader: `varying float vFar; varying float vEdge;
void main(){ vFar = -position.z / ${far.toFixed(1)}; vec4 e = modelViewMatrix * vec4(position, 1.0);
vEdge = abs(dot(normalize(normalMatrix * normal), normalize(e.xyz))); gl_Position = projectionMatrix * e; }`,
      fragmentShader: `uniform float uWarn; varying float vFar; varying float vEdge;
void main(){ float a = pow(1.0 - clamp(vFar, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.7, vEdge) * 0.42;
gl_FragColor = vec4(mix(vec3(1.0, 0.93, 0.72), vec3(1.0, 0.3, 0.16), uWarn) * a, a);
#include <colorspace_fragment>
}`,
    }),
  );
}

/** What of his own torch comes back from the ground to him, when one is near. */
const GLOW = { value: 0.2 };

/** The cloth and skin of everybody, but this one is not a black shape beside his own lamp. */
function litByTorch(shared: THREE.MeshStandardMaterial) {
  const m = shared.clone();
  const { onBeforeCompile } = shared,
    key = shared.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r);
    s.uniforms.uGlow = GLOW;
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform float uGlow;\nvoid main() {')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { // From the side one looks from and a little from below; gone at 13 m.
          float near = 1.0 - smoothstep(5.0, 13.0, length(vViewPosition));
          float facing = 0.3 + 0.7 * max(dot(normal, normalize(vec3(0.35, -0.25, 1.0))), 0.0);
          reflectedLight.directDiffuse += (diffuseColor.rgb + 0.01) * vec3(1.0, 0.93, 0.8) * uGlow * near * facing;
        }`,
      );
  };
  m.customProgramCacheKey = () => `${key}|glow`;
  return m;
}

/** Before he looks back he stands and coughs; then his light goes to and fro (s). */
export const COUGH = 0.8,
  LOOK_BACK = 1.6;
/** So far to each side it goes then (degrees). */
const SWING = 30;

export interface GuardPlan {
  pace: number;
  sees: number;
  wide: number;
}

export class Guard {
  readonly body: Somebody;
  private readonly light: THREE.Mesh;
  protected readonly long: number;
  /** Metres for which his light was made. */
  private readonly reach: number;
  protected along: number;
  private wait = 0;
  /** Corners until he looks back; under 0 never. */
  private due = -1;
  /** Seconds left of looking back, the cough included. */
  protected back = 0;
  /** He coughs: the one sign that he will turn round. */
  onCough?: () => void;
  protected swing = 0;
  protected way: 'round' | 'after' = 'round';
  private readonly ray;
  private cloth?: THREE.MeshStandardMaterial | undefined;
  private gone = false;
  /** Yaw of his torch. */
  yaw = 0;
  /** 0..1: how sure he is; at 1 he has seen the player. */
  sure = 0;

  constructor(
    protected readonly ctx: MiniGameContext,
    parent: THREE.Object3D,
    /** His round, closed. */
    protected readonly round: readonly Vec3[],
    protected plan: GuardPlan,
    from = 0,
  ) {
    this.long = wayLength(round);
    this.along = from * this.long;
    const { at, yaw } = pointAlong(round, this.along);
    this.body = new Somebody(parent, 'guard', '#39424c', at, yaw);
    this.yaw = yaw;
    this.reach = plan.sees;
    this.light = beam(plan.sees, plan.wide);
    this.light.renderOrder = 18;
    parent.add(this.light);
    this.ray = new ctx.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    void this.dress();
  }
  private async dress() {
    const { rig } = this.body;
    try {
      const asset = await loadPerson(rig.person);
      // The rig waits for the same file and may be served a little later.
      for (let i = 0; i < 40 && !rig.ready && !this.gone; i += 1)
        await new Promise((r) => setTimeout(r, 50));
      if (this.gone || !rig.ready) return;
      this.cloth = litByTorch(asset.material);
      rig.wear(asset, this.cloth);
    } catch {
      // Without the file nobody is drawn at all; the rig says so itself.
    }
  }
  get at(): Vec3 {
    return this.body.at;
  }
  get looksBack(): boolean {
    return this.back > 0 && this.back <= LOOK_BACK;
  }
  /** Something is wrong here: he looks back once, `corners` corners from now. */
  suspect(corners: number) {
    this.due = corners;
  }
  /** Another pace and another reach of his light. */
  change(plan: GuardPlan) {
    this.plan = plan;
    this.light.scale.setScalar(plan.sees / this.reach);
  }
  /** Anything between his lamp and the player? */
  protected clear(p: readonly number[]): boolean {
    const [x, y, z] = this.body.at,
      { ray } = this;
    ray.origin.x = x;
    ray.origin.y = y + 1.45;
    ray.origin.z = z;
    const dx = p[0]! - x,
      dy = p[1]! + 1.1 - y - 1.45,
      dz = p[2]! - z,
      d = Math.hypot(dx, dy, dz) || 1;
    ray.dir.x = dx / d;
    ray.dir.y = dy / d;
    ray.dir.z = dz / d;
    return !this.ctx.world.castRay(
      ray,
      Math.max(0, d - 0.4),
      true,
      undefined,
      undefined,
      this.ctx.player.collider,
    );
  }

  /** He runs towards the player and shouts. */
  chase() {
    this.way = 'after';
  }
  /** Back to his round, on the far side of the block. */
  again(player: readonly number[]) {
    this.way = 'round';
    this.sure = 0;
    let best = 0,
      far = -1;
    for (let i = 0; i < 12; i += 1) {
      const { at } = pointAlong(this.round, (i / 12) * this.long);
      const d = Math.hypot(at[0] - player[0]!, at[2] - player[2]!);
      if (d > far) {
        far = d;
        best = i / 12;
      }
    }
    this.along = best * this.long;
    this.wait = this.back = 0;
    this.body.put(pointAlong(this.round, this.along).at);
  }

  update(dt: number, player: readonly number[]) {
    this.swing += dt;
    if (this.way === 'after') this.run(dt, player);
    else {
      this.walk(dt);
      this.watch(dt, player);
    }
    this.shine(dt);
  }
  /** A film leads him: his feet by `body`, his light here. */
  act(dt: number, yaw: number, quick = 4) {
    this.yaw +=
      Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) *
      Math.min(1, dt * quick);
    this.shine(dt);
  }
  /** After somebody. */
  protected run(dt: number, player: readonly number[]) {
    const { body } = this;
    const [x, y, z] = body.at,
      d = Math.hypot(player[0]! - x, player[2]! - z);
    this.yaw = Math.atan2(-(player[0]! - x), -(player[2]! - z));
    if (d > 1.7) {
      const s = Math.min(d - 1.6, 5.2 * dt) / d;
      body.goto(
        [
          [x, y, z],
          [x + (player[0]! - x) * s, y, z + (player[2]! - z) * s],
        ],
        5.2,
      );
    } else body.face(player);
  }
  /** On his round. */
  protected walk(dt: number) {
    const { body, plan } = this;
    this.wait -= dt;
    const before = pointAlong(this.round, this.along);
    if (this.wait <= 0) {
      const step = plan.pace * dt;
      this.along = (this.along + step) % this.long;
      const now = pointAlong(this.round, this.along);
      body.goto([body.at, now.at], plan.pace);
      // At every corner he stands and looks around.
      const turn = Math.abs(Math.sin((now.yaw - before.yaw) / 2));
      if (turn > 0.45) {
        this.wait = 2.2;
        if (this.due === 0) {
          this.wait = this.back = COUGH + LOOK_BACK;
          this.onCough?.();
        }
        if (this.due >= 0) this.due -= 1;
      }
    }
    const ahead = pointAlong(this.round, (this.along + 1.5) % this.long).yaw;
    const looks = this.looksBack;
    if (this.back > 0) {
      this.back -= dt;
      // His feet turn as well: one can see it from far away.
      if (looks)
        body.face([
          body.at[0] + Math.sin(ahead),
          0,
          body.at[2] + Math.cos(ahead),
        ]);
    }
    const want = looks
      ? ahead +
        Math.PI +
        (Math.sin((1 - this.back / LOOK_BACK) * Math.PI * 2) *
          (SWING * Math.PI)) /
          180
      : ahead +
        Math.sin(this.swing * (this.wait > 0 ? 1.9 : 0.8)) *
          (this.wait > 0 ? 0.75 : 0.22);
    this.yaw +=
      Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) *
      Math.min(1, dt * (looks ? 8 : 3.2));
  }
  /** Is somebody in his light? `keen`: how much he minds, 0..1. */
  protected watch(dt: number, player: readonly number[], keen = 1) {
    const { body, plan } = this;
    const s = keen && seen(body.at, this.yaw, player, plan.sees, plan.wide);
    this.sure =
      s > 0 && this.clear(player)
        ? Math.min(1, this.sure + dt * s * 2.3 * keen)
        : Math.max(0, this.sure - dt * 0.7);
  }
  /** `lamp`: his torch is the one that lights the campus. */
  protected shine(dt: number, lamp = true) {
    const { body } = this;
    body.update(dt);
    const [x, y, z] = body.at;
    const hx = x + Math.cos(this.yaw) * 0.24 - Math.sin(this.yaw) * 0.3,
      hz = z - Math.sin(this.yaw) * 0.24 - Math.cos(this.yaw) * 0.3;
    this.light.position.set(hx, y + 1.12, hz);
    this.light.rotation.y = this.yaw;
    (this.light.material as THREE.ShaderMaterial).uniforms.uWarn!.value =
      this.sure;
    if (!lamp) return;
    // The one torch that lights the campus is his.
    air.uTorch.value.set(hx, y + 1.12, hz, 6);
    air.uTorchDir.value.set(
      -Math.sin(this.yaw) * 0.985,
      -0.17,
      -Math.cos(this.yaw) * 0.985,
      0.9,
    );
  }
  dispose() {
    air.uTorch.value.set(0, -1000, 0, 0);
    this.gone = true;
    this.body.dispose();
    this.cloth?.dispose();
    this.light.removeFromParent();
    this.light.geometry.dispose();
    (this.light.material as THREE.Material).dispose();
  }
}
