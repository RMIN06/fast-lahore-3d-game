import * as THREE from 'three';
import { time } from './materials';

/** Birds over the campus: kites gliding in wide circles and a small, quick flock. All movement runs on the graphics card. */
interface Bird {
  /** Centre and radius of the circle, height, metres per second, wing span. */
  x: number;
  z: number;
  r: number;
  y: number;
  speed: number;
  span: number;
  /** 0 glides, 1 beats its wings all the time. */
  flap: number;
  start: number;
}

export function birds(): Bird[] {
  const out: Bird[] = [];
  const spots = [
    [10, 45],
    [70, 120],
    [120, 215],
    [35, 95],
    [-20, 150],
  ] as const;
  spots.forEach(([x, z], i) => {
    for (let k = 0; k < 2; k++)
      out.push({
        x: x + k * 9,
        z: z - k * 14,
        r: 26 + ((i * 13 + k * 17) % 24),
        y: 38 + ((i * 11 + k * 7) % 26),
        speed: (k ? -1 : 1) * (7 + (i % 3)),
        span: 1.4,
        flap: 0.12,
        start: i * 1.9 + k * 3.1,
      });
  });
  for (let k = 0; k < 9; k++)
    out.push({
      x: 48,
      z: 105,
      r: 62 + ((k * 7) % 9),
      y: 21 + ((k * 5) % 7) * 0.7,
      speed: 11,
      span: 0.62,
      flap: 1,
      start: ((k * 0.37) % 1.3) * 0.16,
    });
  return out;
}

/** Body, tail and two wings of two pieces each, 1 m from tip to tip, flying to +x. */
function birdShape(): THREE.BufferGeometry {
  const v: number[] = [];
  const tri = (...p: [number, number, number][]) =>
    p.forEach((q) => v.push(...q));
  tri([0.3, 0, 0], [-0.1, 0, -0.045], [-0.1, 0, 0.045]);
  tri([-0.08, 0, 0], [-0.36, 0, -0.1], [-0.36, 0, 0.1]);
  for (const s of [-1, 1]) {
    tri([0.14, 0, 0], [0.12, 0, s * 0.24], [-0.07, 0, 0]);
    tri([0.12, 0, s * 0.24], [-0.09, 0, s * 0.22], [-0.07, 0, 0]);
    tri([0.12, 0, s * 0.24], [-0.02, 0, s * 0.5], [-0.09, 0, s * 0.22]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}

export function makeBirds(): THREE.Mesh {
  const list = birds(),
    shape = birdShape(),
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', shape.getAttribute('position'));
  g.instanceCount = list.length;
  g.setAttribute(
    'ring',
    new THREE.InstancedBufferAttribute(
      new Float32Array(list.flatMap((b) => [b.x, b.y, b.z, b.r])),
      4,
    ),
  );
  g.setAttribute(
    'wing',
    new THREE.InstancedBufferAttribute(
      new Float32Array(list.flatMap((b) => [b.speed, b.span, b.flap, b.start])),
      4,
    ),
  );
  const material = new THREE.MeshBasicMaterial({
    color: 0x2b2520,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader =
      `uniform float uTime; attribute vec4 ring; attribute vec4 wing;\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        `
        float way = sign(wing.x), drift = sin(uTime * 0.05 + wing.w * 3.0);
        float a = wing.w * 6.2832 / 1.3 + uTime * wing.x / ring.w;
        float beat = mix(smoothstep(0.75, 1.0, sin(uTime * 0.35 + wing.w * 5.0)), 1.0, step(0.5, wing.z));
        float lift = 0.16 + sin(uTime * mix(7.0, 13.0, wing.z) + wing.w * 9.0) * 0.75 * beat;
        vec3 b = position * wing.y;
        b.y += abs(b.z) * lift;
        float bank = 0.32 * way;
        b.yz = mat2(cos(bank), sin(bank), -sin(bank), cos(bank)) * b.yz;
        vec2 f = vec2(-sin(a), cos(a)) * way, n = vec2(-f.y, f.x);
        vec3 transformed = vec3(ring.x + cos(a) * ring.w + drift * 14.0, ring.y + drift * 4.0 + b.y, ring.z + sin(a) * ring.w);
        transformed.xz += f * b.x + n * b.z;`,
      );
  };
  material.customProgramCacheKey = () => 'birds';
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'birds';
  mesh.frustumCulled = false; // they fly far from the origin of the mesh
  mesh.layers.set(1); // left out of the water mirror
  return mesh;
}
