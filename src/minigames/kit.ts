import type RAPIER from '@dimforge/rapier3d-compat';
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
} from 'three';
import { CharacterRig } from '../world/character-mesh';
import { NpcGeometryCache, npcLook } from '../world/npc-meshes';
import { CharacterAnimator, proportions } from '../systems/character';
import type { Archetype } from '../systems/npc';
import type { MiniGameContext, Vec3 } from './types';

// Shared building blocks for mini-game sessions. Everything created through
// a Kit is removed by kit.dispose(): meshes (with geometry and materials),
// rigid bodies (with their colliders) and characters. This is what keeps the
// leak report at zero.

export interface Ball {
  body: RAPIER.RigidBody;
  mesh: Mesh;
  position(): Vec3;
  velocity(): Vec3;
  place(p: Vec3): void;
  impulse(v: Vec3): void;
  setVelocity(v: Vec3): void;
  sync(): void;
}

export interface Actor {
  rig: CharacterRig;
  animator: CharacterAnimator;
  position: Vec3;
  yaw: number;
  /** Pose for this frame: distance moved and an optional action. */
  animate(dt: number, moved: number, action?: 'kick' | 'swing' | 'sit'): void;
}

export class Kit {
  private readonly cleanup: (() => void)[] = [];
  private looks?: NpcGeometryCache;

  constructor(readonly ctx: MiniGameContext) {}

  /** A mesh in the session's scene (geometry and material owned by the kit). */
  mesh(
    geometry: BufferGeometry,
    color: string | Material,
    at?: Vec3,
    yaw = 0,
  ): Mesh {
    const material =
      typeof color === 'string'
        ? new MeshStandardMaterial({ color, roughness: 0.8 })
        : color;
    const mesh = new Mesh(geometry, material);
    if (at) mesh.position.set(...at);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    this.ctx.scene.add(mesh);
    this.cleanup.push(() => {
      this.ctx.scene.remove(mesh);
      geometry.dispose();
      if (typeof color === 'string') material.dispose();
    });
    return mesh;
  }

  box(size: Vec3, color: string, at: Vec3, yaw = 0) {
    return this.mesh(new BoxGeometry(...size), color, at, yaw);
  }

  cylinder(radius: number, height: number, color: string, at: Vec3) {
    return this.mesh(
      new CylinderGeometry(radius, radius, height, 12),
      color,
      at,
    );
  }

  /** A group of objects removed together. */
  group(): Object3D {
    const g = new Object3D();
    this.ctx.scene.add(g);
    this.cleanup.push(() => this.ctx.scene.remove(g));
    return g;
  }

  /** A static box collider (walls, boards, nets). */
  wall(halfExtents: Vec3, center: Vec3, yaw = 0) {
    const { R, world } = this.ctx;
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(...center),
    );
    body.setRotation(
      { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
      false,
    );
    world.createCollider(
      R.ColliderDesc.cuboid(...halfExtents).setRestitution(0.6),
      body,
    );
    this.cleanup.push(() => world.removeRigidBody(body));
    return body;
  }

  /** A small static sphere (hoop rims). */
  post(radius: number, center: Vec3) {
    const { R, world } = this.ctx;
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(...center),
    );
    world.createCollider(R.ColliderDesc.ball(radius).setRestitution(0.5), body);
    this.cleanup.push(() => world.removeRigidBody(body));
  }

  /** A dynamic physics ball with a mesh that follows it. */
  ball(
    radius: number,
    at: Vec3,
    { color = '#f2f2f2', restitution = 0.6, damping = 0.4, mass = 0.45 } = {},
  ): Ball {
    const { R, world } = this.ctx;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(...at)
        .setLinearDamping(damping)
        .setAngularDamping(0.6)
        .setCcdEnabled(true),
    );
    world.createCollider(
      R.ColliderDesc.ball(radius)
        .setRestitution(restitution)
        .setFriction(0.6)
        .setMass(mass),
      body,
    );
    const mesh = this.mesh(new SphereGeometry(radius, 16, 12), color, at);
    this.cleanup.push(() => world.removeRigidBody(body));
    const v3 = (p: { x: number; y: number; z: number }): Vec3 => [
      p.x,
      p.y,
      p.z,
    ];
    const xyz = (p: Vec3) => ({ x: p[0], y: p[1], z: p[2] });
    return {
      body,
      mesh,
      position: () => v3(body.translation()),
      velocity: () => v3(body.linvel()),
      place: (p) => {
        body.setTranslation(xyz(p), true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        mesh.position.set(...p);
      },
      impulse: (v) => body.applyImpulse(xyz(v), true),
      setVelocity: (v) => body.setLinvel(xyz(v), true),
      sync: () => {
        const t = body.translation(),
          q = body.rotation();
        mesh.position.set(t.x, t.y, t.z);
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
      },
    };
  }

  /** An NPC player (opponent, teammate, bowler) using the M8/M9 characters. */
  actor(
    id: string,
    archetype: Archetype,
    body: 'male' | 'female',
    at: Vec3,
    yaw = 0,
    outfit?: string,
  ): Actor {
    this.looks ??= new NpcGeometryCache();
    const {
      body: b,
      look,
      key,
    } = npcLook({ id, archetype, body, spawn: at, spawnAt: 0, activities: [] });
    const finalLook = outfit ? { ...look, outfitColor: outfit } : look;
    const finalKey = outfit ? `${key}|${outfit}` : key;
    const rig = new CharacterRig(
      b,
      finalLook,
      this.looks.get(b, finalLook, finalKey),
    );
    rig.group.position.set(...at);
    rig.group.rotation.y = yaw;
    this.ctx.scene.add(rig.group);
    this.cleanup.push(() => this.ctx.scene.remove(rig.group));
    const animator = new CharacterAnimator(proportions(b));
    const actor: Actor = {
      rig,
      animator,
      position: at,
      yaw,
      animate: (dt, moved, action) => {
        rig.applyPose(
          animator.update({
            distance: moved,
            dt,
            grounded: true,
            ...(action ? { action } : {}),
          }),
        );
        rig.group.position.set(...actor.position);
        rig.group.rotation.y = actor.yaw;
      },
    };
    return actor;
  }

  dispose() {
    for (const fn of this.cleanup.reverse()) fn();
    this.cleanup.length = 0;
    this.looks?.dispose();
    this.looks = undefined;
  }
}

/** Yaw (three.js) that faces from a to b. */
export const yawTo = (a: readonly number[], b: readonly number[]) =>
  Math.atan2(-(b[0]! - a[0]!), -(b[2]! - a[2]!));

/** Move `p` toward `t` by at most `step` (horizontal); returns distance moved. */
export function stepToward(
  p: Vec3,
  t: readonly number[],
  step: number,
): number {
  const dx = t[0]! - p[0],
    dz = t[2]! - p[2];
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return 0;
  const k = Math.min(1, step / d);
  p[0] += dx * k;
  p[2] += dz * k;
  return d * k;
}

/** Hold the primary button to charge (0..1 over `seconds`); release fires. */
export class Charger {
  private held = 0;
  private holding = false;
  constructor(private readonly seconds = 1) {}
  /** Returns the charge when released this frame. */
  update(dt: number, down: boolean): number | undefined {
    if (down) {
      this.holding = true;
      this.held = Math.min(this.seconds, this.held + dt);
      return undefined;
    }
    if (!this.holding) return undefined;
    const value = Math.max(0.15, this.held / this.seconds);
    this.holding = false;
    this.held = 0;
    return value;
  }
  get value() {
    return this.holding ? this.held / this.seconds : 0;
  }
}
