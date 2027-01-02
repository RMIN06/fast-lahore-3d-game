import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { air } from './atmosphere';
import type { Pool } from './manifest';
import { patch, time } from './materials';

/** Tileable ripple normal map, made from sine waves. */
function ripples(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4),
    waves: number[][] = [];
  for (let i = 0; i < 22; i++)
    waves.push([
      Math.round(Math.sin(i * 7.1) * 9),
      Math.round(Math.cos(i * 3.7) * 9),
      i * 1.9,
      1 / (1 + (i % 7)),
    ]);
  // The pattern repeats after `size` points, so every wave has only that many heights.
  const heights = waves.map(([, , ph, a]) =>
    Float64Array.from(
      { length: size },
      (_, i) => Math.cos((i / size) * Math.PI * 2 + ph!) * a!,
    ),
  );
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let dx = 0,
        dy = 0;
      for (let w = 0; w < waves.length; w++) {
        const kx = waves[w]![0]!,
          ky = waves[w]![1]!,
          at = (((x * kx + y * ky) % size) + size) % size,
          c = heights[w]![at]!;
        dx += c * kx * 0.02;
        dy += c * ky * 0.02;
      }
      const l = Math.hypot(dx, dy, 1),
        i = (y * size + x) * 4;
      data.set(
        [
          127.5 + (dx / l) * 127,
          127.5 + (dy / l) * 127,
          127.5 + (1 / l) * 127,
          255,
        ],
        i,
      );
    }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Sky-reflecting water: see-through from above, mirror-like at a low angle. */
function calmWater(normals: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x0c3d63,
    roughness: 0.04,
    metalness: 0,
    normalMap: normals,
    transparent: true,
    depthWrite: false,
  });
  m.normalScale.setScalar(0.35);
  patch(m, 'water', (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
        vec3 wa = texture2D(normalMap, vW.xz * 0.55 + uTime * vec2(0.03, 0.021)).xyz + texture2D(normalMap, vW.xz * 0.9 - uTime * vec2(0.024, 0.035)).xyz - 1.0;
        normal = normalize((viewMatrix * vec4(wa.x * 0.22, 1.0, wa.y * 0.22, 0.0)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        float fres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);
        diffuseColor.a = mix(0.28, 0.96, fres);
        #include <opaque_fragment>`,
      );
  });
  return m;
}

export interface Pools {
  group: THREE.Group;
  update: (camera: THREE.Camera) => void;
  /** Change the reflection image size (0 = off) while the game runs. */
  setMirror: (pixels: number) => void;
}

/**
 * Every pool shows moving water with sky reflections. When `mirror` is above 0
 * the pool nearest to the camera also reflects the buildings (one extra scene
 * pass at mirror x mirror pixels).
 */
export function makePools(pools: Pool[], mirror: number): Pools {
  const group = new THREE.Group(),
    normals = ripples(),
    calm = calmWater(normals);
  const items = pools.map((p) => {
    const shape = new THREE.Shape(
      p.polygon.map(([x, z]) => new THREE.Vector2(x, -z)),
    );
    const geo = new THREE.ShapeGeometry(shape);
    const flat = new THREE.Mesh(geo, calm);
    flat.rotation.x = -Math.PI / 2;
    flat.position.y = p.y;
    flat.receiveShadow = true;
    group.add(flat);
    geo.computeBoundingSphere();
    const c = geo.boundingSphere!.center;
    return {
      flat,
      geo,
      y: p.y,
      x: c.x,
      z: -c.y,
      r: geo.boundingSphere!.radius,
      water: undefined as Water | undefined,
    };
  });

  const jets = pools.flatMap((p) => p.jets ?? []);
  if (jets.length) {
    const per = 60,
      data = new Float32Array(jets.length * per * 3),
      at = new Float32Array(jets.length * per * 3);
    jets.forEach(([x, z, h], j) => {
      for (let i = 0; i < per; i++) {
        const k = (j * per + i) * 3;
        data.set([Math.random(), Math.random(), Math.random()], k);
        at.set([x, h, z], k);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data, 3));
    geo.setAttribute('jet', new THREE.BufferAttribute(at, 3));
    const drops = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uTime: time, uDay: air.uDay },
        transparent: true,
        depthWrite: false,
        vertexShader: `uniform float uTime; attribute vec3 jet; varying float vA; void main(){
        float t = fract(uTime * 0.8 + position.x), a = position.y * 6.2832, k = 0.08 + 0.32 * position.z;
        vec3 p = vec3(jet.x + cos(a) * k * t, jet.y * 4.0 * t * (1.0 - t), jet.z + sin(a) * k * t);
        vA = 0.55; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 22.0 / -mv.z; }`,
        fragmentShader: `uniform float uDay; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.95, 0.9) * mix(0.25, 1.0, uDay), vA * smoothstep(0.5, 0.1, d)); }`,
      }),
    );
    drops.frustumCulled = false;
    group.add(drops);
  }

  const setMirror = (pixels: number) => {
    if (pixels === mirror) return;
    mirror = pixels;
    if (pixels) return;
    // Hidden, not rebuilt: three's Water cannot free its picture, so a new one per change would pile up.
    for (const it of items) {
      if (it.water) it.water.visible = false;
      it.flat.visible = true;
    }
  };

  const update = (camera: THREE.Camera) => {
    if (!mirror) return;
    let best: (typeof items)[number] | undefined,
      near = 45;
    for (const it of items) {
      const d =
        Math.hypot(camera.position.x - it.x, camera.position.z - it.z) - it.r;
      if (d < near) {
        best = it;
        near = d;
      }
    }
    for (const it of items) {
      if (it === best && !it.water) {
        it.water = new Water(it.geo, {
          textureWidth: mirror,
          textureHeight: mirror,
          waterNormals: normals,
          sunDirection: air.uSunDir.value,
          sunColor: air.uSunColor.value.getHex(),
          waterColor: 0x0a3a5c,
          distortionScale: 1.2,
          fog: true,
        });
        const mat = it.water.material as THREE.ShaderMaterial;
        mat.uniforms.fogDensity = air.fogDensity;
        mat.fragmentShader = mat.fragmentShader
          .replace('float rf0 = 0.3;', 'float rf0 = 0.06;')
          .replace(
            'vec4( outgoingLight, alpha )',
            'vec4( outgoingLight, mix( 0.22, 1.0, reflectance ) )',
          );
        mat.transparent = true;
        mat.uniforms.size!.value = 6;
        it.water.rotation.x = -Math.PI / 2;
        it.water.position.y = it.y;
        group.add(it.water);
      }
      if (it.water) {
        it.water.visible = it === best;
        const u = (it.water.material as THREE.ShaderMaterial).uniforms;
        u.time!.value = time.value * 0.35;
        u.sunDirection!.value = air.uSunDir.value;
        (u.sunColor!.value as THREE.Color).copy(air.uSunColor.value);
      }
      it.flat.visible = !(it.water && it === best);
    }
  };
  return { group, update, setMirror };
}
