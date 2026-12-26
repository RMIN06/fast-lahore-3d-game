import * as THREE from 'three';
import { raze } from '../../../state/razed';
import { gltfLoader } from '../../../realism/world';
import { patch } from '../../../realism/materials';
import { loadFile } from '../../../world/downloads';
import type { Vec2 } from '../../../types/campus';
import type { Pieces, Plan, Skin } from './cut';
import type { Film } from './fall';
import { BIG, LONG } from './fall';
import { makeClouds } from './clouds';
import { Debris } from './debris';
import { Dust } from './dust';
import type { Heap } from './heap';
import { matrixOf, onlyAsItself, Ruin } from './ruin';
import type { Frame } from './ruin';
import type { News, Order } from './worker';

// The whole demolition as a film that can be set to any moment.

export interface Block {
  id: string;
  footprint: readonly Vec2[];
  frame: Frame;
  plan: Plan;
}

interface Made {
  pieces: Pieces;
  puffs: Uint8Array;
  film?: Film;
  heap?: Heap;
}
/** A second round needs no second fall: the first one is kept until the page closes. */
let kept: Made | undefined;

/** The outside of the block in its own coordinates. */
async function skinsOf(block: Block): Promise<Skin[]> {
  const { scene } = await gltfLoader.parseAsync(
    await loadFile(`world/block-${block.id}.glb`),
    '',
  );
  const { origin: o, u, v } = block.frame,
    out: Skin[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = (m.geometry as THREE.BufferGeometry).applyMatrix4(m.matrixWorld);
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      t = g.getAttribute('uv'),
      c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const position = new Float32Array(p.count * 3),
      normal = new Float32Array(p.count * 3),
      uv = new Float32Array(p.count * 2),
      color = c && new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i) - o[0],
        z = p.getZ(i) - o[1];
      position[i * 3] = x * u[0] + z * u[1];
      position[i * 3 + 1] = p.getY(i);
      position[i * 3 + 2] = x * v[0] + z * v[1];
      normal[i * 3] = n.getX(i) * u[0] + n.getZ(i) * u[1];
      normal[i * 3 + 1] = n.getY(i);
      normal[i * 3 + 2] = n.getX(i) * v[0] + n.getZ(i) * v[1];
      uv[i * 2] = t.getX(i);
      uv[i * 2 + 1] = t.getY(i);
      if (color && c) {
        color[i * 3] = c.getX(i);
        color[i * 3 + 1] = c.getY(i);
        color[i * 3 + 2] = c.getZ(i);
      }
    }
    out.push({
      name: (m.material as THREE.Material).name,
      position,
      normal,
      uv,
      ...(color ? { color } : {}),
      index: Uint32Array.from(g.index!.array),
    });
    g.dispose();
    (m.material as THREE.Material).dispose();
  });
  return out;
}

/** Grey dust that comes to lie over lawns, paths and cars' tracks. */
function blanket(
  plan: Plan,
  grown: { value: number },
): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> {
  const [x0, x1, z0, z1] = plan.room,
    size = 250;
  const m = new THREE.MeshStandardMaterial({
    color: 0x9c8c74,
    roughness: 1,
    transparent: true,
    depthWrite: false,
  });
  patch(m, 'bomb-blanket', (s) => {
    s.uniforms.uGrown = grown;
    s.uniforms.uHalf = {
      value: new THREE.Vector2((x1 - x0) / 2, (z1 - z0) / 2),
    };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlat;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFlat = position.xz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFlat; uniform float uGrown; uniform vec2 uHalf;',
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
  float bAway = length(max(abs(vFlat) - uHalf, 0.0));
  float bN = nFbm(vFlat * 0.11) * 0.6 + nFbm(vFlat * 0.9 + 5.0) * 0.4;
  float bFront = uGrown * 78.0;
  float bLie = smoothstep(bFront, bFront * 0.35, bAway + (bN - 0.47) * 34.0) * smoothstep(0.0, 0.12, uGrown);
  diffuseColor.a = bLie * (0.42 + 0.5 * smoothstep(34.0, 0.0, bAway) + 0.5 * (nFbm(vFlat * 3.1) - 0.47));
  diffuseColor.rgb *= 0.86 + 0.34 * nFbm(vFlat * 1.7 + 11.0);
  if (diffuseColor.a < 0.01) discard;`,
      );
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    m,
  );
  mesh.name = 'blanket';
  mesh.position.set((x0 + x1) / 2, 0.14, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  // After the ground, before the dust.
  mesh.renderOrder = 5;
  onlyAsItself(mesh);
  return mesh;
}

export class Show {
  readonly root = new THREE.Group();
  /** 0..1: how far the fall is worked out. */
  share = 0;
  failed = false;
  private worker?: Worker | undefined;
  private made?: Made;
  private ruin?: Ruin;
  private dust?: Dust;
  private debris?: Debris;
  private readonly grown = { value: 0 };
  private readonly blanket;
  private back?: (() => void) | undefined;
  private over = false;
  private fog?: { density: number; color: THREE.Color } | undefined;
  private readonly pale = new THREE.Color(0.62, 0.54, 0.43);
  private drawn = NaN;
  /** Seconds since the first blast, as last drawn. */
  t = -1;

  constructor(
    parent: THREE.Object3D,
    private readonly block: Block,
    private readonly aniso: number,
  ) {
    this.root.name = 'show';
    this.root.visible = false;
    this.root.userData.shared = true;
    this.root.matrixAutoUpdate = false;
    this.root.matrix.copy(matrixOf(block.frame));
    this.root.updateMatrixWorld(true);
    this.blanket = blanket(block.plan, this.grown);
    this.root.add(this.blanket);
    parent.add(this.root);
    void this.work().catch((error: unknown) => {
      console.warn('The block cannot fall', error);
      this.failed = true;
    });
  }

  private async work() {
    if (kept?.film) {
      this.take(kept);
      this.roll(kept.film);
      return;
    }
    const skins = await skinsOf(this.block);
    if (this.over) return;
    const worker = (this.worker = new Worker(
      new URL('./worker.ts', import.meta.url),
      { type: 'module' },
    ));
    worker.onerror = (e) => {
      console.warn('The block cannot fall', e.message);
      this.failed = true;
    };
    worker.onmessage = ({ data }: MessageEvent<News>) => {
      if (this.over) return;
      if (data.kind === 'pieces') this.take(data);
      else if (data.kind === 'share') this.share = data.share;
      else {
        this.made = { ...this.made!, film: data.film, heap: data.heap };
        this.roll(data.film);
        kept = this.made;
        worker.terminate();
        this.worker = undefined;
      }
    };
    const order: Order = { skins, plan: this.block.plan };
    worker.postMessage(order, {
      transfer: skins.flatMap((s) => [
        s.position.buffer as ArrayBuffer,
        s.normal.buffer as ArrayBuffer,
      ]),
    });
  }
  private take(made: Made) {
    this.made = made;
    this.ruin = new Ruin(made.pieces, this.block.plan, this.aniso);
    this.root.add(this.ruin.group);
  }
  private roll(film: Film) {
    const { pieces, puffs } = this.made!,
      { plan } = this.block;
    this.ruin!.play(film);
    this.dust = new Dust(this.root, makeClouds(plan, film.hits), puffs);
    this.debris = new Debris(this.root, pieces, film, plan);
    this.share = 1;
  }

  /** The film is there. */
  get ready(): boolean {
    return Boolean(this.debris);
  }
  get film(): Film | undefined {
    return this.made?.film;
  }
  get heap(): Heap | undefined {
    return this.made?.heap;
  }
  get pieces(): Pieces | undefined {
    return this.made?.pieces;
  }

  /** The pieces take the place of the block; nobody can see a difference yet. */
  begin(): void {
    if (this.back || !this.ready) return;
    this.back = raze(this.block.id, this.block.footprint);
    this.root.visible = true;
  }

  /** The picture at `t` seconds. `cover`: how much dust hangs around the camera (0..1). */
  set(t: number, camera: THREE.Camera, scene: THREE.Scene, cover = 0): void {
    this.t = t;
    if (!this.ready || !this.back) return;
    // Once everything lies still there is nothing to move.
    const now = Math.min(t, LONG);
    if (now !== this.drawn) this.ruin!.show((this.drawn = now));
    const since = t - BIG;
    this.ruin!.settled.value = Math.min(0.92, Math.max(0, (since - 1) / 11));
    this.grown.value = Math.min(1, Math.max(0, (since - 1.4) / 9.5));
    this.debris!.update(t);
    const fog = scene.fog as THREE.FogExp2 | null;
    if (fog) {
      this.fog ??= { density: fog.density, color: fog.color.clone() };
      fog.density = this.fog.density + cover * 0.075;
      fog.color.copy(this.fog.color).lerp(this.pale, Math.min(1, cover * 1.6));
    }
    this.dust!.update(t, camera, scene);
  }
  /** For the speed panel and tests. */
  get puffs(): number {
    return this.dust?.count ?? 0;
  }

  dispose(scene?: THREE.Scene): void {
    this.over = true;
    this.worker?.terminate();
    this.back?.();
    const fog = scene?.fog as THREE.FogExp2 | null | undefined;
    if (fog && this.fog) {
      fog.density = this.fog.density;
      fog.color.copy(this.fog.color);
    }
    this.ruin?.dispose();
    this.dust?.dispose();
    this.debris?.dispose();
    this.blanket.geometry.dispose();
    this.blanket.material.dispose();
    this.root.removeFromParent();
  }
}
