import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { Material, Object3D, Texture } from 'three';
import type { Vec3 } from '../../minigames/types';
import type { Stage } from './stage';

// Things a story puts on the campus for a while: tables, posters, screens.
// `Props` remembers all of it, so nothing is left when the story ends.

export type Paint = (
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
) => void;

export const SIGN = 'Bahnschrift, "Arial Narrow", sans-serif';
export const TEXT = '"Segoe UI", system-ui, sans-serif';

/** Text in lines that fit; returns the y below the last one. */
export function paragraph(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  line: number,
): number {
  let row = '';
  for (const word of text.split(' ')) {
    const longer = row ? `${row} ${word}` : word;
    if (row && g.measureText(longer).width > width) {
      g.fillText(row, x, y);
      y += line;
      row = word;
    } else row = longer;
  }
  if (row) g.fillText(row, x, y);
  return y + line;
}

export class Props {
  readonly group = new Group();
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly textures: Texture[] = [];

  constructor(private readonly stage: Stage) {
    this.group.name = 'story-props';
    stage.add(this.group);
    stage.onEnd(() => this.dispose());
  }

  /** One shared material per colour. */
  paint(color: string, roughness = 0.85, metalness = 0): MeshStandardMaterial {
    const key = `${color}|${roughness}|${metalness}`;
    let m = this.materials.get(key);
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness, metalness });
      this.materials.set(key, m);
    }
    return m;
  }

  box(
    size: Vec3,
    at: Vec3,
    color: string | Material,
    parent: Object3D = this.group,
  ): Mesh {
    const mesh = new Mesh(
      new BoxGeometry(...size),
      typeof color === 'string' ? this.paint(color) : color,
    );
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** A flat picture (faces +z of its parent). `lit` glows like a screen. */
  picture(
    width: number,
    height: number,
    pixels: number,
    paint: Paint,
    { lit = false, parent = this.group as Object3D } = {},
  ): { mesh: Mesh; canvas: HTMLCanvasElement; redraw: () => void } {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = Math.round((pixels * height) / width);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    this.textures.push(texture);
    const mesh = new Mesh(
      new PlaneGeometry(width, height),
      lit
        ? new MeshBasicMaterial({ map: texture, toneMapped: false })
        : new MeshStandardMaterial({ map: texture, roughness: 0.9 }),
    );
    parent.add(mesh);
    const redraw = () => {
      const g = canvas.getContext('2d');
      if (!g) return;
      g.save();
      paint(g, canvas.width, canvas.height);
      g.restore();
      texture.needsUpdate = true;
    };
    redraw();
    return { mesh, canvas, redraw };
  }

  /** An invisible solid box the player cannot walk through. */
  solid(size: Vec3, center: Vec3, yaw: number): void {
    const { R, world } = this.stage.ctx;
    const body = world.createRigidBody(R.RigidBodyDesc.fixed());
    world.createCollider(
      R.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
        .setTranslation(...center)
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        }),
      body,
    );
    this.stage.onEnd(() => world.removeRigidBody(body));
  }

  private dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material])
        m.dispose();
    });
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}

/** A point given in the frame of something that stands at `at` and faces `yaw`:
 * `right` and `ahead` in metres. */
export const beside = (
  at: Vec3,
  yaw: number,
  right: number,
  ahead: number,
  up = 0,
): Vec3 => [
  at[0] + Math.cos(yaw) * right - Math.sin(yaw) * ahead,
  at[1] + up,
  at[2] - Math.sin(yaw) * right - Math.cos(yaw) * ahead,
];
