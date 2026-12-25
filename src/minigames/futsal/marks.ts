import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
} from 'three';
import type { BufferGeometry, Camera, Object3D } from 'three';

// Marks on the court for the player: where the shot goes, who gets the pass,
// where the ball is put and whom you are. Flat rings, one draw call each and
// only while they are needed.

const WHITE = 0xffffff,
  YELLOW = 0xffd84a,
  GREEN = 0x7df0a0;

export class Marks {
  private readonly shapes: BufferGeometry[] = [];
  private readonly paints: MeshBasicMaterial[] = [];
  private readonly aimed: Mesh;
  private readonly dot: Mesh;
  private readonly mate: Mesh;
  private readonly you: Mesh;
  private readonly spot: Mesh;
  private readonly away: Mesh;
  private time = 0;

  constructor(
    private readonly parent: Object3D,
    away: number,
  ) {
    const ring = (inner: number, outer: number, n = 40) =>
      new RingGeometry(inner, outer, n);
    // The aim is seen through people, the others lie on the ground.
    this.aimed = this.add(ring(0.15, 0.2), YELLOW, 0.95, false);
    this.dot = this.add(ring(0, 0.045, 16), YELLOW, 0.95, false);
    this.mate = this.add(ring(0.5, 0.6), GREEN, 0.9);
    this.you = this.add(ring(0.36, 0.41), WHITE, 0.45);
    this.spot = this.add(ring(0.3, 0.42), YELLOW, 0.9);
    this.away = this.add(ring(away - 0.05, away, 64), WHITE, 0.4);
  }

  private add(
    shape: PlaneGeometry | RingGeometry,
    color: number,
    opacity: number,
    depthTest = true,
  ) {
    const paint = new MeshBasicMaterial({
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      depthTest,
      toneMapped: false,
      fog: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const m = new Mesh(shape, paint);
    m.visible = false;
    m.renderOrder = depthTest ? 2 : 6;
    this.shapes.push(shape);
    this.paints.push(paint);
    this.parent.add(m);
    return m;
  }

  /** Nothing is shown until it is asked for again this frame. */
  clear(dt: number) {
    this.time += dt;
    this.aimed.visible = this.dot.visible = this.mate.visible = false;
    this.you.visible = this.spot.visible = this.away.visible = false;
  }
  private flat(m: Mesh, x: number, y: number, z: number, size = 1) {
    m.visible = true;
    m.position.set(x, y + 0.012, z);
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.scale.setScalar(size);
  }

  /** Where the ball goes: on the ground, or in the air facing the camera. */
  aim(x: number, y: number, z: number, floor: number, camera: Camera) {
    const far = Math.hypot(
      camera.position.x - x,
      camera.position.y - y,
      camera.position.z - z,
    );
    const size = Math.max(1, far / 9);
    for (const m of [this.aimed, this.dot]) {
      if (y - floor < 0.16) this.flat(m, x, floor, z, size * 1.3);
      else {
        m.visible = true;
        m.position.set(x, y, z);
        m.quaternion.copy(camera.quaternion);
        m.scale.setScalar(size);
      }
    }
  }
  /** Who gets the pass. */
  passTo(x: number, floor: number, z: number) {
    this.flat(this.mate, x, floor, z, 1 + Math.sin(this.time * 7) * 0.05);
  }
  me(x: number, floor: number, z: number) {
    this.flat(this.you, x, floor, z);
  }
  /** Where the ball is put; `keepOff` also shows how far to stay away. */
  place(x: number, floor: number, z: number, keepOff: boolean) {
    this.flat(this.spot, x, floor, z, 1 + Math.sin(this.time * 5) * 0.15);
    if (keepOff) this.flat(this.away, x, floor, z);
  }

  dispose() {
    for (const s of this.shapes) s.dispose();
    for (const p of this.paints) p.dispose();
  }
}
