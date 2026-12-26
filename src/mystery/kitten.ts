import * as THREE from 'three';
import { CatBody } from '../realism/cat';
import type { CatMind } from '../realism/cat-mind';
import { gltfLoader } from '../realism/world';
import { loadFile } from '../world/packed';
import type { Spot } from './places';
import type { CatPlace } from './schema';
import { chime } from './sounds';

/**
 * Biskut, a small ginger cat with a new place every day. The body is the campus
 * cat's own (art/cat.py), smaller and in another fur; it only ever sits or lies,
 * looks at whoever comes near, and has opinions.
 */
const SIZE = 0.72;
const FUR = '#ffa95e';
const HEARTS = 5;
/** Photo in the diary (px). */
const PHOTO_W = 288,
  PHOTO_H = 192;

type Mind = Pick<
  CatMind,
  | 'x'
  | 'z'
  | 'heading'
  | 'speed'
  | 'turn'
  | 'sit'
  | 'lie'
  | 'lookYaw'
  | 'lookPitch'
> & { ground: { height: () => number } };

let model: Promise<THREE.SkinnedMesh> | undefined;
/** The file is asked for when somebody first comes near the cat. */
const loadModel = () =>
  (model ??= loadFile('world/cat.glb')
    .then((data) => gltfLoader.parseAsync(data, ''))
    .then(({ scene }) => {
      let found: THREE.SkinnedMesh | undefined;
      scene.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) found = o;
      });
      if (!found) throw new Error('cat.glb has no skinned mesh');
      return found;
    })
    .catch((error: unknown) => {
      model = undefined;
      throw error;
    }));

function heartTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ff5d73';
  c.beginPath();
  c.moveTo(32, 56);
  c.bezierCurveTo(-8, 30, 8, 4, 32, 20);
  c.bezierCurveTo(56, 4, 72, 30, 32, 56);
  c.fill();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Kitten {
  private readonly holder = new THREE.Group();
  private readonly mind: Mind = {
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    turn: 0,
    sit: 1,
    lie: 0,
    lookYaw: 0,
    lookPitch: 0,
    ground: { height: () => 0 },
  };
  private body: CatBody | undefined;
  private at: CatPlace | undefined;
  private yaw = 0;
  private said = false;
  private patted = 99;
  private hearts: THREE.Sprite[] = [];
  private heartMap: THREE.Texture | undefined;

  constructor(
    private readonly parent: THREE.Group,
    private readonly warm: (o: THREE.Object3D) => Promise<unknown>,
  ) {
    this.holder.name = 'mystery-cat';
    this.holder.scale.setScalar(SIZE);
  }

  get ready(): boolean {
    return Boolean(this.at && this.body?.group.parent);
  }

  /** `quiet`: it says nothing by itself when somebody is near. */
  place(at: CatPlace | undefined, spot: Spot | undefined, quiet = false) {
    if (at?.id === this.at?.id) return;
    this.at = at;
    if (!at || !spot) {
      this.at = undefined;
      this.worn?.removeFromParent();
      this.worn = undefined;
      this.holder.removeFromParent();
      return;
    }
    this.holder.position.set(...spot.position);
    this.mind.sit = at.pose === 'sit' ? 1 : 0;
    this.mind.lie = at.pose === 'lie' ? 1 : 0;
    // The cat looks along its own +x; yaw 0 of the world looks to -z.
    this.yaw = spot.yaw + Math.PI / 2;
    this.mind.heading = this.yaw;
    this.said = quiet;
    this.parent.add(this.holder);
    if (this.body) this.body.forget();
    else
      void loadModel()
        .then(async (source) => {
          if (this.body) return;
          const body = (this.body = new CatBody(source));
          (body.mesh.material as THREE.MeshStandardMaterial).color.set(FUR);
          await this.warm(body.group).catch(() => undefined);
          this.holder.add(body.group);
          this.hang();
        })
        .catch(() => {
          // Without the file there is simply no cat today.
        });
  }

  /** Hangs something around its neck, until it is placed anew. */
  wear(thing: THREE.Object3D) {
    this.worn = thing;
    this.hang();
  }
  private worn: THREE.Object3D | undefined;
  private hang() {
    if (!this.worn || !this.body) return;
    // In front of the chest; the cat sits with its chest upright.
    this.worn.position.set(0.155, 0.2, 0);
    this.worn.rotation.set(0, Math.PI / 2, 0);
    this.body.group.add(this.worn);
  }
  /** For a picture taken from where it sits. */
  hide(hidden: boolean) {
    this.holder.visible = !hidden;
  }

  pat() {
    this.patted = 0;
    chime('purr');
    if (this.hearts.length) return;
    this.heartMap = heartTexture();
    for (let i = 0; i < HEARTS; i += 1) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.heartMap,
          transparent: true,
          depthWrite: false,
          opacity: 0,
        }),
      );
      sprite.scale.setScalar(0.11);
      this.hearts.push(sprite);
      this.holder.add(sprite);
    }
  }

  update(dt: number, seconds: number, x: number, y: number, z: number) {
    if (!this.at || !this.body) return;
    const { position } = this.holder,
      dx = x - position.x,
      dz = z - position.z,
      far = Math.hypot(dx, dz);
    const m = this.mind;
    // It turns its head to a guest; otherwise it looks here and there.
    const close = far < 5 && Math.abs(y - position.y) < 2;
    let yaw = Math.sin(seconds * 0.31) * 0.5 * Math.sin(seconds * 0.13),
      pitch = 0;
    if (close) {
      const to = Math.atan2(-dz, dx) - m.heading;
      yaw = Math.max(-1, Math.min(1, Math.atan2(Math.sin(to), Math.cos(to))));
      pitch = Math.min(0.55, Math.atan2(1.2, far) * 0.7);
      if (!this.said && far < 4) {
        this.said = true;
        chime('mew', [position.x, position.y, position.z]);
      }
    }
    if (this.patted < 2.4) {
      // Eyes half closed, head into the hand.
      yaw = Math.sin(seconds * 3) * 0.25;
      pitch = 0.45;
    }
    const k = 1 - Math.exp(-dt * 4);
    m.lookYaw += (yaw * 0.6 - m.lookYaw) * k;
    m.lookPitch += (pitch * 0.6 - m.lookPitch) * k;
    this.body.pose(m as unknown as CatMind, dt, seconds);
    this.patted += dt;
    for (let i = 0; i < this.hearts.length; i += 1) {
      const t = this.patted - i * 0.28,
        s = this.hearts[i]!;
      s.visible = t > 0 && t < 1.7;
      if (!s.visible) continue;
      s.position.set(
        Math.sin(i * 2.4) * 0.16 + Math.sin(t * 3 + i) * 0.03,
        0.38 + t * 0.34,
        Math.cos(i * 2.4) * 0.16,
      );
      s.material.opacity = Math.min(1, (1.7 - t) * 1.6);
    }
  }

  /**
   * One picture from the side of the guest, drawn before the frame itself, so
   * nothing of it is seen on the screen.
   */
  photo(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    feet: readonly [number, number, number],
  ): string | undefined {
    if (!this.ready) return undefined;
    const { position } = this.holder,
      source = gl.domElement;
    const way = Math.atan2(feet[2] - position.z, feet[0] - position.x);
    const camera = new THREE.PerspectiveCamera(
      34,
      source.width / source.height,
      0.05,
      600,
    );
    camera.position.set(
      position.x + Math.cos(way) * 1.15,
      position.y + 0.42,
      position.z + Math.sin(way) * 1.15,
    );
    camera.lookAt(position.x, position.y + 0.17, position.z);
    camera.updateMatrixWorld();
    gl.render(scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = PHOTO_W;
    canvas.height = PHOTO_H;
    const h = Math.min(source.height, (source.width * PHOTO_H) / PHOTO_W),
      w = (h * PHOTO_W) / PHOTO_H;
    canvas
      .getContext('2d')!
      .drawImage(
        source,
        (source.width - w) / 2,
        (source.height - h) / 2,
        w,
        h,
        0,
        0,
        PHOTO_W,
        PHOTO_H,
      );
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  dispose() {
    this.holder.removeFromParent();
    if (this.body) {
      // The shape belongs to the loaded file; only what is ours goes.
      (this.body.mesh.material as THREE.Material).dispose();
      this.body.mesh.skeleton.dispose();
      this.body = undefined;
    }
    this.hearts.forEach((h) => h.material.dispose());
    this.heartMap?.dispose();
    this.at = undefined;
  }
}
