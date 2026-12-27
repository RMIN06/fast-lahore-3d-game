import * as THREE from 'three';
import type { Vec3 } from '../types';

// The safe line: posts with a striped tape, a table and the big red button.

const POSTS = 9,
  GAP = 1.9;
/** The table stands so far in front of the point of the line (m): near enough, and in view. */
export const TABLE = 1.25;
const WAIT = 0xff5a1e,
  READY = 0x2bff6a;

/** The board on the table: a sign, so that nobody looks for a button on a keyboard. */
function sign(): THREE.CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas'),
    g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = 512;
  canvas.height = 144;
  g.fillStyle = '#f1b51e';
  g.fillRect(0, 0, 512, 144);
  g.fillStyle = '#26272a';
  for (let x = -40; x < 540; x += 58)
    for (const y of [0, 120]) {
      g.beginPath();
      g.moveTo(x, y + 24);
      g.lineTo(x + 22, y);
      g.lineTo(x + 50, y);
      g.lineTo(x + 28, y + 24);
      g.fill();
    }
  g.font = '900 64px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RED BUTTON', 256, 75, 470);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function tape(): THREE.CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas'),
    g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = 128;
  canvas.height = 16;
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 128, 16);
  g.fillStyle = '#d12a20';
  for (let x = -16; x < 128; x += 32) {
    g.beginPath();
    g.moveTo(x, 16);
    g.lineTo(x + 16, 0);
    g.lineTo(x + 32, 0);
    g.lineTo(x + 16, 16);
    g.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = 6;
  return t;
}

export class SafeLine {
  readonly group = new THREE.Group();
  private readonly cap: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly map;
  private readonly board;
  private readonly bulb: THREE.MeshStandardMaterial;
  private down = 0;
  private want = 0;
  private ready = false;
  /** Top of the button in the world. */
  readonly button = new THREE.Vector3();

  constructor(
    parent: THREE.Object3D,
    at: Vec3,
    /** The table looks this way (yaw towards the block). */
    yaw: number,
    /** Metres between the table and the tape. */
    ahead: number,
  ) {
    const steel = new THREE.MeshStandardMaterial({
        color: 0x8b8f92,
        roughness: 0.4,
        metalness: 0.7,
      }),
      wood = new THREE.MeshStandardMaterial({
        color: 0x9a6a3e,
        roughness: 0.7,
      }),
      yellow = new THREE.MeshStandardMaterial({
        color: 0xf1b51e,
        roughness: 0.45,
      }),
      dark = new THREE.MeshStandardMaterial({
        color: 0x26272a,
        roughness: 0.6,
      });
    const add = (
      g: THREE.BufferGeometry,
      m: THREE.Material,
      x: number,
      y: number,
      z: number,
      parentOf: THREE.Object3D = this.group,
    ) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parentOf.add(mesh);
      return mesh;
    };
    // Forward is -z, as for people.
    const post = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.03, 0.035, 1.05, 10).translate(0, 0.525, 0),
      steel,
      POSTS,
    );
    const m = new THREE.Matrix4();
    for (let i = 0; i < POSTS; i += 1)
      post.setMatrixAt(
        i,
        m.makeTranslation((i - (POSTS - 1) / 2) * GAP, 0, -ahead),
      );
    post.castShadow = true;
    post.frustumCulled = false;
    this.group.add(post);
    // It sags between the posts.
    const long = (POSTS - 1) * GAP,
      band = new THREE.PlaneGeometry(long, 0.08, (POSTS - 1) * 6, 1),
      p = band.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      const s = ((p.getX(i) + long / 2) / GAP) % 1;
      p.setY(i, p.getY(i) - 0.28 * s * (1 - s));
    }
    this.map = tape();
    add(
      band,
      new THREE.MeshStandardMaterial({
        roughness: 0.6,
        side: THREE.DoubleSide,
        ...(this.map ? { map: this.map } : { color: 0xd12a20 }),
      }),
      0,
      0.98,
      -ahead,
    );
    add(new THREE.BoxGeometry(1.25, 0.045, 0.62), wood, 0, 0.74, -TABLE);
    for (const x of [-0.56, 0.56])
      for (const z of [-TABLE - 0.24, -TABLE + 0.24])
        add(new THREE.BoxGeometry(0.045, 0.72, 0.045), steel, x, 0.36, z);
    add(new THREE.BoxGeometry(0.34, 0.1, 0.34), yellow, 0, 0.812, -TABLE);
    add(
      new THREE.CylinderGeometry(0.128, 0.135, 0.03, 28),
      dark,
      0,
      0.876,
      -TABLE,
    );
    this.cap = add(
      new THREE.CylinderGeometry(0.1, 0.108, 0.075, 28),
      new THREE.MeshStandardMaterial({
        color: 0xd81f16,
        emissive: 0xff1a0a,
        emissiveIntensity: 0.25,
        roughness: 0.28,
      }),
      0,
      0.92,
      -TABLE,
    ) as typeof this.cap;
    // Its name hangs at the side where one stands, a lamp stands at its corner:
    // orange while somebody is inside, green when the button works.
    this.board = sign();
    const plain = new THREE.MeshStandardMaterial({
        roughness: 0.6,
        ...(this.board ? { map: this.board } : { color: 0xf1b51e }),
      }),
      board = add(
        new THREE.PlaneGeometry(1.16, 0.32),
        plain,
        0,
        0.545,
        -TABLE + 0.32,
      );
    board.rotation.x = -0.08;
    add(
      new THREE.CylinderGeometry(0.013, 0.013, 0.54, 8),
      dark,
      -0.54,
      1.03,
      -TABLE - 0.2,
    );
    this.bulb = new THREE.MeshStandardMaterial({
      color: 0x33302a,
      emissive: WAIT,
      emissiveIntensity: 1,
      roughness: 0.3,
    });
    add(
      new THREE.SphereGeometry(0.062, 18, 12),
      this.bulb,
      -0.54,
      1.35,
      -TABLE - 0.2,
    );
    add(
      new THREE.CylinderGeometry(0.05, 0.066, 0.045, 16),
      dark,
      -0.54,
      1.3,
      -TABLE - 0.2,
    );
    this.group.position.set(...at);
    this.group.rotation.y = yaw;
    this.group.updateMatrixWorld(true);
    this.button.set(0, 0.95, -TABLE).applyMatrix4(this.group.matrixWorld);
    parent.add(this.group);
  }
  press(on: boolean) {
    this.want = on ? 1 : 0;
  }
  /** `calls`: the button waits to be pressed and glows. */
  update(dt: number, t: number, calls: boolean) {
    this.down += (this.want - this.down) * Math.min(1, dt * 26);
    this.cap.position.y = 0.92 - 0.045 * this.down;
    const beat = Math.sin(t * 5);
    this.cap.material.emissiveIntensity = calls
      ? 0.9 + 0.8 * beat
      : 0.25 + this.down;
    this.cap.scale.setScalar(calls ? 1.08 + 0.08 * beat : 1);
    if (calls) this.ready = true;
    this.bulb.emissive.setHex(this.ready ? READY : WAIT);
    this.bulb.emissiveIntensity = this.ready ? 1.6 : 1 + 0.7 * beat;
  }
  dispose() {
    this.map?.dispose();
    this.board?.dispose();
  }
}
