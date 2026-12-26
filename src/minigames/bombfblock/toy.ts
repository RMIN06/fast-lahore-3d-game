import * as THREE from 'three';
import type { Vec3 } from '../types';

// The bomb of this game: an invented toy. A painted box with a handle, a star
// that says BOOM and a red lamp. There is nothing in it.

const WIDE = 0.4,
  HIGH = 0.26,
  DEEP = 0.28;

/** Stripes and the star. Drawn here, no picture files. */
function paint(): THREE.CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = 256;
  canvas.height = 166;
  g.fillStyle = '#d8372b';
  g.fillRect(0, 0, 256, 166);
  g.fillStyle = '#f4b92e';
  for (const y of [0, 144]) g.fillRect(0, y, 256, 22);
  g.fillStyle = '#2b2320';
  for (let x = -20; x < 270; x += 34)
    for (const y of [0, 144]) {
      g.beginPath();
      g.moveTo(x, y + 22);
      g.lineTo(x + 14, y);
      g.lineTo(x + 30, y);
      g.lineTo(x + 16, y + 22);
      g.fill();
    }
  g.translate(128, 83);
  const star = (r1: number, r2: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 24; i += 1) {
      const r = i % 2 ? r2 : r1 * (i % 4 ? 0.88 : 1),
        a = (i / 24) * Math.PI * 2;
      g.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 0.86);
    }
    g.fill();
  };
  star(66, 46, '#2b2320');
  star(60, 42, '#ffe27a');
  g.fillStyle = '#c92a20';
  g.font = '900 38px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.rotate(-0.08);
  g.fillText('BOOM!', 0, 2);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** What all boxes share. */
export class ToyKit {
  readonly body: THREE.BufferGeometry;
  readonly rim = new THREE.TorusGeometry(0.075, 0.014, 6, 18).rotateX(
    Math.PI / 2,
  );
  readonly dome = new THREE.SphereGeometry(0.062, 16, 10);
  readonly grip = new THREE.TorusGeometry(0.075, 0.013, 6, 14, Math.PI);
  readonly skin: THREE.MeshStandardMaterial;
  readonly dark = new THREE.MeshStandardMaterial({
    color: 0x2f2a28,
    roughness: 0.5,
    metalness: 0.4,
  });
  readonly halo: THREE.SpriteMaterial;
  private readonly made: THREE.Texture[] = [];

  constructor() {
    this.body = new THREE.BoxGeometry(WIDE, HIGH, DEEP);
    const map = paint();
    if (map) this.made.push(map);
    this.skin = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      ...(map ? { map } : { color: 0xd8372b }),
    });
    const canvas = globalThis.document?.createElement('canvas'),
      g = canvas?.getContext('2d');
    let glow: THREE.Texture | undefined;
    if (canvas && g) {
      canvas.width = canvas.height = 64;
      const soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      soft.addColorStop(0, 'rgba(255,255,255,1)');
      soft.addColorStop(0.12, 'rgba(255,170,140,.85)');
      soft.addColorStop(0.4, 'rgba(255,60,30,.22)');
      soft.addColorStop(1, 'rgba(255,40,20,0)');
      g.fillStyle = soft;
      g.fillRect(0, 0, 64, 64);
      glow = new THREE.CanvasTexture(canvas);
      this.made.push(glow);
    }
    this.halo = new THREE.SpriteMaterial({
      ...(glow ? { map: glow } : {}),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }
  dispose() {
    for (const g of [this.body, this.rim, this.dome, this.grip]) g.dispose();
    for (const m of [this.skin, this.dark, this.halo]) m.dispose();
    this.made.forEach((t) => t.dispose());
  }
}

export class ToyBox {
  readonly group = new THREE.Group();
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly halo: THREE.Sprite;
  /** 0 off .. 1 full. */
  private lit = 0;

  constructor(parent: THREE.Object3D, kit: ToyKit) {
    this.lamp = new THREE.MeshStandardMaterial({
      color: 0x5a0d08,
      emissive: 0xff2412,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const add = (
      g: THREE.BufferGeometry,
      m: THREE.Material,
      y: number,
      x = 0,
    ) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, 0);
      this.group.add(mesh);
      return mesh;
    };
    const body = add(kit.body, kit.skin, HIGH / 2);
    body.castShadow = body.receiveShadow = true;
    add(kit.rim, kit.dark, HIGH + 0.004);
    add(kit.dome, this.lamp, HIGH + 0.012);
    for (const s of [-1, 1]) {
      const grip = add(kit.grip, kit.dark, HIGH * 0.52, s * (WIDE / 2 + 0.004));
      grip.rotation.y = Math.PI / 2;
    }
    this.halo = new THREE.Sprite(kit.halo);
    this.halo.position.y = HIGH + 0.05;
    this.halo.visible = false;
    this.group.add(this.halo);
    this.group.traverse((o) => (o.userData.shared = true));
    parent.add(this.group);
  }
  put(at: Vec3 | THREE.Vector3, yaw = 0) {
    if (Array.isArray(at)) this.group.position.set(...at);
    else this.group.position.copy(at);
    this.group.rotation.set(0, yaw, 0);
  }
  get at(): Vec3 {
    const { x, y, z } = this.group.position;
    return [x, y, z];
  }
  /** The lamp: `on` 0..1, and how big its light looks from afar. */
  light(on: number, size = 0.7) {
    this.lit = on;
    this.lamp.emissiveIntensity = on * 5;
    this.halo.visible = on > 0.02;
    this.halo.scale.setScalar(size * (0.35 + 0.65 * on));
  }
  get on() {
    return this.lit > 0.02;
  }
  dispose() {
    this.lamp.dispose();
    this.group.removeFromParent();
  }
}
