import {
  CanvasTexture,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { rng } from '../../systems/npc';
import type { Bin } from './throw';
import { RADIUS } from './throw';
import type { ClassStage } from './stage';

// A page out of an exercise book, crumpled: folds are cut into a ball by many
// planes, and the blue lines of the page run over them. And the bin. Own work.

/** A ball of folds: every plane pushes in what sticks out over it. */
export function crumple(seed: number, radius = RADIUS): BufferGeometry {
  const r = rng(seed);
  const g = new IcosahedronGeometry(radius, 5);
  const planes = Array.from({ length: 26 }, () => {
    const n = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    return { n, d: radius * (0.74 + r() * 0.2) };
  });
  const creases = Array.from({ length: 14 }, () => ({
    n: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
    at: (r() - 0.5) * radius * 1.4,
    deep: radius * (0.05 + r() * 0.11),
  }));
  const p = g.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of planes) {
      const over = v.dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over * 0.92);
    }
    let push = 0;
    for (const { n, at, deep } of creases)
      push += deep * Math.exp(-(((v.dot(n) - at) / (radius * 0.09)) ** 2));
    v.multiplyScalar(1.12 - push / radius);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function paperMaterial(stage: ClassStage): Material {
  let map: CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f4f1e8';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#8fa9d8';
    for (let y = 8; y < 128; y += 16) g.fillRect(0, y, 128, 2);
    g.fillStyle = '#d98a8a';
    g.fillRect(20, 0, 2, 128);
    // Some writing that will never be read again.
    g.strokeStyle = '#2c3f7c';
    g.lineWidth = 1.5;
    const r = rng(7);
    for (let y = 6; y < 128; y += 16) {
      g.beginPath();
      g.moveTo(26, y);
      for (let x = 28; x < 60 + r() * 60; x += 3) g.lineTo(x, y - r() * 7);
      g.stroke();
    }
    map = stage.own(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(2, 1.4);
  }
  return stage.own(
    new MeshStandardMaterial({ map, roughness: 0.92, flatShading: true }),
  );
}

/** So many papers are in the bin before the first throw. */
const HEAP = 11;

/** A bin of grey steel with a rolled rim and paper from before. */
export function binModel(
  stage: ClassStage,
  bin: Bin,
  paper: Material,
  ball: BufferGeometry,
): Group {
  const g = new Group();
  const steel = stage.own(
    new MeshStandardMaterial({
      color: '#6d7a86',
      roughness: 0.42,
      metalness: 0.75,
      side: 2,
    }),
  );
  const wall = new Mesh(
    stage.own(
      new CylinderGeometry(bin.r + 0.008, bin.r * 0.82, bin.h, 32, 1, true),
    ),
    steel,
  );
  wall.position.y = bin.h / 2;
  const floor = new Mesh(
    stage.own(new CylinderGeometry(bin.r * 0.81, bin.r * 0.81, 0.01, 24)),
    steel,
  );
  floor.position.y = 0.01;
  const rim = new Mesh(
    stage.own(new TorusGeometry(bin.r + 0.008, 0.009, 8, 40)),
    steel,
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = bin.h;
  g.add(wall, floor, rim);
  for (let i = 0; i < HEAP; i += 1) {
    const m = new Mesh(ball, paper);
    m.position.set(
      Math.cos(i * 2.4) * bin.r * 0.45,
      0.05 + i * 0.017,
      Math.sin(i * 2.4) * bin.r * 0.45,
    );
    m.rotation.set(i, i * 2, i * 3);
    m.scale.setScalar(1.3);
    g.add(m);
  }
  g.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  g.position.set(bin.x, 0, bin.z);
  return g;
}

/** Where the n-th paper that went in comes to lie: the heap grows to the rim. */
export function pileIn(bin: Bin, n: number) {
  const a = n * 2.4,
    out = bin.r * (n % 3 === 2 ? 0.12 : 0.5);
  return {
    x: bin.x + Math.cos(a) * out,
    y: Math.min(bin.h + 0.02, 0.24 + n * 0.019),
    z: bin.z + Math.sin(a) * out,
  };
}

/** Others have tried before: papers on the floor round the bin. */
export function oldPapers(
  bin: Bin,
  paper: Material,
  shapes: readonly BufferGeometry[],
): Group {
  const g = new Group();
  g.name = 'old-papers';
  const r = rng(23);
  for (let i = 0; i < 9; i += 1) {
    const m = new Mesh(shapes[i % shapes.length], paper);
    const a = r() * Math.PI * 2,
      far = bin.r + 0.12 + r() * r() * 1.1;
    m.position.set(
      bin.x + Math.cos(a) * far,
      RADIUS * 0.86,
      Math.max(0.09, bin.z + Math.sin(a) * far),
    );
    m.rotation.set(r() * 6, r() * 6, r() * 6);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
