import {
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import type { MeshStandardMaterial, Object3D } from 'three';
import { outdoorBaseAt } from '../../../world/interiors';
import type { Kite } from './rules';

/** Directions of the game: along the wind, to its right, and the hand. */
export interface Wind {
  along: Vector3;
  right: Vector3;
}
const UP = new Vector3(0, 1, 0);

/** World position of a kite. */
export function kiteAt(w: Wind, hand: Vector3, k: Kite, out: Vector3): Vector3 {
  const c = Math.cos(k.up) * k.line;
  return out
    .copy(hand)
    .addScaledVector(w.along, c * Math.cos(k.side))
    .addScaledVector(w.right, c * Math.sin(k.side))
    .addScaledVector(UP, Math.sin(k.up) * k.line);
}

const POINTS = 22;
const line = new Vector3(),
  east = new Vector3(),
  north = new Vector3(),
  nose = new Vector3(),
  wing = new Vector3(),
  face = new Vector3(),
  p = new Vector3();
const basis = new Matrix4();

/** A kite with its line. */
export class PaperKite {
  readonly at = new Vector3();
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly string: Line<BufferGeometry, LineBasicMaterial>;
  private readonly points = new Float32Array(POINTS * 3);
  private readonly goal = new Quaternion();
  private t: number;
  /** After the cut: falls and turns, carried by the wind. */
  loose = false;
  private readonly speed = new Vector3();
  private spin = 0;

  constructor(
    parent: Object3D,
    shape: BufferGeometry,
    material: MeshStandardMaterial,
    readonly hand: Vector3,
    seed: number,
  ) {
    this.t = seed * 7.3;
    this.mesh = new Mesh(shape, material);
    this.mesh.frustumCulled = false;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.points, 3));
    this.string = new Line(
      g,
      new LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.string.frustumCulled = false;
    parent.add(this.mesh, this.string);
  }

  /** `meet`: where another line presses against this one, with its place 0..1. */
  update(w: Wind, k: Kite, dt: number, meet?: { at: Vector3; share: number }) {
    this.t += dt;
    kiteAt(w, this.hand, k, this.at);
    this.mesh.position.copy(this.at);
    line.subVectors(this.at, this.hand).normalize();
    // Right and up on the sphere of the line.
    east.crossVectors(line, UP).normalize();
    if (east.dot(w.right) < 0) east.negate();
    north.crossVectors(east, line);
    if (north.y < 0) north.negate();
    const flutter = 1 - Math.min(1, k.tension * 1.3);
    const roll = k.nose + 0.05 * Math.sin(this.t * 9) * (0.4 + flutter);
    nose
      .copy(north)
      .multiplyScalar(Math.cos(roll))
      .addScaledVector(east, Math.sin(roll));
    // The paper looks back down the line, its nose leaning towards the flyer.
    face
      .copy(line)
      .negate()
      .addScaledVector(nose, 0.16 + 0.22 * flutter * Math.sin(this.t * 5.3))
      .normalize();
    wing.crossVectors(nose, face).normalize();
    nose.crossVectors(face, wing);
    this.mesh.quaternion.setFromRotationMatrix(
      basis.makeBasis(wing, nose, face),
    );
    this.mesh.scale.set(1 - 0.06 * k.tension, 1, 0.6 + 0.9 * k.tension);
    // The line hangs through when it is slack.
    const sag = k.line * (0.012 + 0.075 * (1 - Math.min(1, k.tension * 1.6)));
    for (let i = 0; i < POINTS; i += 1) {
      const s = i / (POINTS - 1);
      p.lerpVectors(this.hand, this.at, s);
      p.y -= sag * 4 * s * (1 - s);
      if (meet) {
        // Bent towards the point where the lines touch.
        const near =
          s < meet.share
            ? s / meet.share
            : (1 - s) / Math.max(0.05, 1 - meet.share);
        this.bend.lerpVectors(this.hand, this.at, meet.share);
        p.addScaledVector(
          this.bend.subVectors(meet.at, this.bend),
          Math.max(0, near),
        );
      }
      p.toArray(this.points, i * 3);
    }
    this.string.geometry.getAttribute('position').needsUpdate = true;
    // A worn line turns red.
    this.string.material.color.setRGB(
      1,
      0.25 + 0.75 * k.health,
      0.15 + 0.85 * k.health,
    );
  }
  private readonly bend = new Vector3();
  point(share: number, out: Vector3) {
    return out.lerpVectors(this.hand, this.at, share);
  }

  /** The line is through: the kite sails away. */
  cut(w: Wind) {
    this.loose = true;
    this.string.visible = false;
    this.speed.copy(w.along).multiplyScalar(5);
    this.speed.y = 1.2;
    this.spin = 0;
  }
  fall(dt: number) {
    this.t += dt;
    this.spin += dt;
    this.speed.y = Math.max(-2.6, this.speed.y - 2.2 * dt);
    this.at.addScaledVector(this.speed, dt);
    this.at.x += Math.sin(this.t * 1.7) * dt * 1.5;
    const ground = outdoorBaseAt(this.at.x, this.at.z);
    this.at.y = Math.max(ground + 0.4, this.at.y);
    this.mesh.position.copy(this.at);
    if (this.at.y > ground + 0.45) {
      this.goal.setFromAxisAngle(
        p.set(0.4, 0.8, 0.45).normalize(),
        dt * (1.6 + Math.sin(this.t * 3)),
      );
      this.mesh.quaternion.multiply(this.goal);
    }
  }
  hang(design: MeshStandardMaterial) {
    this.mesh.material = design;
    this.loose = false;
    this.string.visible = true;
  }
}

/** Other people's kites far away; one draw call for each design. */
export class FarKites {
  private readonly meshes: InstancedMesh[] = [];
  private readonly list: {
    mesh: number;
    slot: number;
    at: Vector3;
    seed: number;
  }[] = [];
  private readonly q = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly s = new Vector3(1.35, 1.35, 1.35);
  private readonly m = new Matrix4();
  private readonly rest = new Quaternion();
  private t = 0;

  constructor(
    parent: Object3D,
    shape: BufferGeometry,
    materials: readonly MeshStandardMaterial[],
    w: Wind,
    hand: Vector3,
    random: () => number,
    each = 4,
  ) {
    materials.forEach((material, mesh) => {
      const im = new InstancedMesh(shape, material, each);
      im.frustumCulled = false;
      this.meshes.push(im);
      parent.add(im);
      for (let slot = 0; slot < each; slot += 1) {
        // All around, most of them in front, none near the duel.
        const side = (random() - 0.5) * 3.6,
          far = 85 + 130 * random();
        const at = hand
          .clone()
          .addScaledVector(w.along, Math.cos(side) * far)
          .addScaledVector(w.right, Math.sin(side) * far);
        at.y = 22 + 55 * random();
        this.list.push({ mesh, slot, at, seed: random() * 40 });
      }
    });
    face.copy(w.along).negate().addScaledVector(UP, -0.7).normalize();
    wing.crossVectors(UP, face).normalize();
    nose.crossVectors(face, wing);
    this.rest.setFromRotationMatrix(basis.makeBasis(wing, nose, face));
    this.update(0);
  }
  update(dt: number) {
    this.t += dt;
    for (const { mesh, slot, at, seed } of this.list) {
      const t = this.t * 0.35 + seed;
      p.set(
        at.x + 7 * Math.sin(t) + 2 * Math.sin(t * 3.1),
        at.y + 4 * Math.sin(t * 1.37 + 1),
        at.z + 7 * Math.cos(t * 0.83),
      );
      this.turn.setFromAxisAngle(face.set(0, 0, 1), 0.7 * Math.sin(t * 1.9));
      this.q.copy(this.rest).multiply(this.turn);
      this.meshes[mesh]!.setMatrixAt(slot, this.m.compose(p, this.q, this.s));
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
}
