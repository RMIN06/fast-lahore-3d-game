import {
  CanvasTexture,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import { paintLook } from '../../minigames/sports/look';
import { fuse } from '../../minigames/sports/props';
import type { Paint } from '../kit/props';

type At = readonly [number, number, number];

/** Makes things and frees them all together. */
export class PropShop {
  protected readonly geometries: BufferGeometry[] = [];
  protected readonly materials = new Map<string, Material>();
  protected readonly textures: Texture[] = [];
  protected gone = false;

  material<T extends Material>(key: string, make: () => T): T {
    let m = this.materials.get(key);
    if (!m) this.materials.set(key, (m = make()));
    return m as T;
  }
  plain(color: string, rough = 0.7, metal = 0): MeshStandardMaterial {
    return this.material(
      `${color}|${rough}|${metal}`,
      () =>
        new MeshStandardMaterial({ color, roughness: rough, metalness: metal }),
    );
  }
  mesh(
    g: BufferGeometry,
    m: Material,
    parent?: Object3D,
    at?: At,
    shadow = true,
  ): Mesh {
    this.geometries.push(g);
    const mesh = new Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = shadow;
    if (at) mesh.position.set(...at);
    parent?.add(mesh);
    return mesh;
  }
  /** Many coloured parts in one draw. */
  painted(parts: BufferGeometry[], parent?: Object3D): Mesh {
    return this.mesh(fuse(parts), this.material('paint', paintLook), parent);
  }
  /** A flat picture that faces +z. */
  sign(
    wide: number,
    high: number,
    pixels: number,
    paint: Paint,
    parent?: Object3D,
    at?: At,
    two = false,
  ): Mesh {
    // Tests have no pictures.
    if (typeof document === 'undefined')
      return this.mesh(
        new PlaneGeometry(wide, high),
        this.plain('#ffffff'),
        parent,
        at,
      );
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = Math.round((pixels * high) / wide);
    const g = canvas.getContext('2d');
    if (g) paint(g, canvas.width, canvas.height);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    this.textures.push(map);
    const m = new MeshStandardMaterial({
      map,
      roughness: 0.75,
      transparent: true,
      alphaTest: 0.3,
      side: two ? DoubleSide : FrontSide,
    });
    this.materials.set(`sign${this.textures.length}`, m);
    return this.mesh(new PlaneGeometry(wide, high), m, parent, at);
  }

  dispose(): void {
    this.gone = true;
    for (const g of this.geometries) g.dispose();
    this.materials.forEach((m) => m.dispose());
    for (const t of this.textures) t.dispose();
  }
}
