import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { Object3D } from 'three';
import type { MiniGameContext, Vec3 } from '../../types';

/** The front of the box: number, lightning sign, slots. Drawn here, no picture files. */
function face(number: number): CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = 256;
  canvas.height = 384;
  g.fillStyle = '#7d8a86';
  g.fillRect(0, 0, 256, 384);
  g.strokeStyle = '#4b5553';
  g.lineWidth = 6;
  g.strokeRect(14, 14, 228, 356);
  g.fillStyle = '#4b5553';
  for (let i = 0; i < 5; i += 1) g.fillRect(60, 318 + i * 9, 136, 4);
  // Warning triangle with a flash.
  g.fillStyle = '#f2c230';
  g.beginPath();
  g.moveTo(128, 60);
  g.lineTo(196, 178);
  g.lineTo(60, 178);
  g.closePath();
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#1b1b1b';
  g.stroke();
  g.fillStyle = '#1b1b1b';
  g.beginPath();
  for (const [x, y] of [
    [134, 88],
    [108, 134],
    [126, 134],
    [118, 168],
    [148, 122],
    [130, 122],
  ] as const)
    g.lineTo(x, y);
  g.closePath();
  g.fill();
  g.fillStyle = '#f3eee4';
  g.font = '700 96px sans-serif';
  g.textAlign = 'center';
  g.fillText(String(number), 128, 286);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A grey breaker box on the ground, as they stand along many streets. */
export class BreakerBox {
  readonly group = new Group();
  private readonly led: MeshStandardMaterial;
  private readonly free: () => void;

  constructor(
    ctx: MiniGameContext,
    parent: Object3D,
    number: number,
    readonly at: Vec3,
    yaw: number,
  ) {
    const paint = new MeshStandardMaterial({
      color: 0x7d8a86,
      roughness: 0.55,
    });
    const dark = new MeshStandardMaterial({ color: 0x3a4140, roughness: 0.8 });
    const texture = face(number);
    const front = new MeshStandardMaterial({
      roughness: 0.55,
      ...(texture ? { map: texture } : { color: 0x7d8a86 }),
    });
    this.led = new MeshStandardMaterial({ color: 0x220000, roughness: 0.3 });
    const add = (
      g: BoxGeometry | PlaneGeometry | CylinderGeometry,
      m: MeshStandardMaterial,
      x: number,
      y: number,
      z: number,
    ) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = false;
      this.group.add(mesh);
      return mesh;
    };
    add(new BoxGeometry(0.86, 0.16, 0.5), dark, 0, 0.08, 0);
    add(new BoxGeometry(0.78, 1.12, 0.42), paint, 0, 0.72, 0);
    add(new BoxGeometry(0.88, 0.06, 0.52), paint, 0, 1.31, 0);
    add(new PlaneGeometry(0.72, 1.06), front, 0, 0.73, -0.2115).rotation.y =
      Math.PI;
    add(new BoxGeometry(0.035, 0.16, 0.04), dark, -0.29, 0.8, -0.235);
    add(
      new CylinderGeometry(0.035, 0.035, 0.03, 14),
      this.led,
      0.25,
      1.17,
      -0.222,
    ).rotation.x = Math.PI / 2;
    this.group.position.set(...at);
    this.group.rotation.y = yaw;
    parent.add(this.group);
    const { R, world } = ctx;
    const body = world.createCollider(
      R.ColliderDesc.cuboid(0.42, 0.66, 0.24)
        .setTranslation(at[0], at[1] + 0.66, at[2])
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        }),
    );
    this.free = () => {
      world.removeCollider(body, false);
      texture?.dispose();
    };
    this.light(false);
  }
  light(on: boolean) {
    this.led.color = new Color(on ? 0x0a3d12 : 0x3d0a0a);
    this.led.emissive = new Color(on ? 0x39ff6a : 0xff3a2a);
    this.led.emissiveIntensity = on ? 3 : 2.2;
  }
  dispose() {
    this.free();
  }
}
