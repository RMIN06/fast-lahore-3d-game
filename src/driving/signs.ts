import {
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { RampEnd } from './ramp';

/** Yellow paint on the floor of each basement: here a vehicle goes up the ramp. */
export class RampSigns {
  readonly root = new Group();
  private readonly plane = new PlaneGeometry(2.4, 3.6).rotateX(-Math.PI / 2);
  private readonly paint: MeshStandardMaterial;

  constructor(ends: readonly RampEnd[]) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 384;
    const c = canvas.getContext('2d')!;
    c.fillStyle = c.strokeStyle = '#e8b626';
    c.lineWidth = 12;
    c.strokeRect(10, 10, 236, 364);
    c.beginPath();
    for (const [x, y] of [
      [128, 40],
      [206, 140],
      [156, 140],
      [156, 250],
      [100, 250],
      [100, 140],
      [50, 140],
    ] as const)
      c.lineTo(x, y);
    c.fill();
    c.font = 'bold 66px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('RAMP', 128, 334);
    // Worn by many tyres.
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i += 1) {
      const n = (k: number) => ((i * 7919 + k * 104729) % 997) / 997;
      c.globalAlpha = 0.5;
      c.fillRect(n(1) * 256, n(2) * 384, 1 + n(3) * 9, 1 + n(4) * 4);
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    this.paint = new MeshStandardMaterial({
      map,
      transparent: true,
      roughness: 0.8,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (const e of ends) {
      if (!e.floor) continue;
      const sign = new Mesh(this.plane, this.paint);
      sign.position.set(e.x, e.y + 0.012, e.z);
      // The arrow points against the way one comes out.
      sign.rotation.y = e.yaw + Math.PI / 2;
      sign.receiveShadow = true;
      this.root.add(sign);
    }
    this.root.visible = false;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.plane.dispose();
    this.paint.map?.dispose();
    this.paint.dispose();
  }
}
