import * as THREE from 'three';
import type { Pieces, Plan } from './cut';
import type { Film } from './fall';
import { BIG, CORNERS } from './fall';
import { onlyAsItself } from './ruin';
import { dice } from './solid';

// Small things by the thousand: stones, splinters of glass and exam papers.
// Each begins once, flies, hops two times and lies still. The graphics chip
// works out where it is at any moment; nothing is done in a frame.

type V3 = readonly [number, number, number];
interface Bit {
  at: V3;
  v: V3;
  begin: number;
  size: number;
}

const FLY = /* glsl */ `
attribute vec4 iAt; attribute vec4 iGo; attribute vec2 iDice;
uniform float uShow;
varying float vDice;
vec3 bRot(vec3 k, float a, vec3 v){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
vec3 bAt; float bTurned; float bFlat;
void fly(){
  float t = uShow - iAt.w, g = 9.81, low = 0.03 + iGo.w * 0.22;
  vec3 p = iAt.xyz, v = iGo.xyz;
  bFlat = 0.0; bTurned = 0.0;
#ifdef PAPER
  float drop = 0.75 + 0.5 * iDice.x, high = p.y - low, all = high / drop;
  float gone = min(t, all), wind = 1.0 - exp(-gone * 0.9);
  bAt = p + vec3(v.x * wind + sin(gone * 2.1 + iDice.x * 40.0) * 0.9 + gone * 0.35, -drop * gone - 0.25 * sin(gone * 4.2 + iDice.y * 9.0), v.z * wind + cos(gone * 1.7 + iDice.y * 40.0) * 0.9);
  bAt.y = max(bAt.y + v.y * wind * (1.0 - gone / all), low);
  bFlat = smoothstep(all - 0.25, all + 0.05, t);
  bTurned = gone * (1.5 + iDice.y * 2.0);
#else
  for (int i = 0; i < 3; i++) {
    float hit = (v.y + sqrt(max(0.0, v.y * v.y + 2.0 * g * max(0.0, p.y - low)))) / g;
    if (t < hit || i == 2) { float s = min(t, hit); p += v * s; p.y -= 0.5 * g * s * s; bTurned += s * length(v); break; }
    p.xz += v.xz * hit; p.y = low; bTurned += hit * length(v); t -= hit;
    v = vec3(v.x * 0.42, (g * hit - v.y) * 0.3, v.z * 0.42);
    if (v.y < 0.4) { bFlat = 1.0; break; }
  }
  bAt = vec3(p.x, max(p.y, low), p.z);
  #ifdef SHEET
    bFlat = max(bFlat, step(p.y, low + 0.01));
  #endif
#endif
}
vec3 bTurn(vec3 v){
  vec3 k = normalize(vec3(iDice.x - 0.5, 0.35, iDice.y - 0.5) + 1e-3);
#if defined(SHEET) || defined(PAPER)
  vec3 flatly = bRot(vec3(0.0, 1.0, 0.0), iDice.x * 6.28, vec3(v.x, v.z, -v.y));
  return mix(bRot(k, bTurned * (2.0 + iDice.y * 3.0) + iDice.x * 6.0, v), flatly, bFlat);
#else
  return bRot(k, bTurned * (0.8 + 1.4 * iDice.y) + iDice.x * 6.0, v);
#endif
}
`;

function flying(
  m: THREE.MeshStandardMaterial,
  show: { value: number },
  define: string,
): THREE.MeshStandardMaterial {
  const before = m.onBeforeCompile.bind(m) as (
    s: THREE.WebGLProgramParametersWithUniforms,
    r: THREE.WebGLRenderer,
  ) => void;
  m.onBeforeCompile = (s, r) => {
    before(s, r);
    s.uniforms.uShow = show;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${define}\n${FLY}`)
      .replace(
        '#include <beginnormal_vertex>',
        'fly(); vec3 objectNormal = bTurn(normal);',
      )
      .replace(
        '#include <begin_vertex>',
        'vDice = iDice.x; vec3 transformed = uShow < iAt.w ? vec3(0.0, -50.0, 0.0) : bAt + bTurn(position * iGo.w);',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDice;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= 0.65 + 0.7 * fract(vDice * 7.0);',
      );
  };
  m.customProgramCacheKey = () => `bomb-bits-${define}`;
  return m;
}

/** A stone with eight uneven corners. */
function stone(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 0),
    p = g.getAttribute('position'),
    r = dice(5),
    moved = new Map<string, number>();
  for (let i = 0; i < p.count; i += 1) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)]
      .map((v) => v.toFixed(2))
      .join();
    const k = moved.get(key) ?? 0.65 + r() * 0.6;
    moved.set(key, k);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.75, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export class Debris {
  private readonly show = { value: -1 };
  private readonly meshes: THREE.Mesh[] = [];

  constructor(parent: THREE.Object3D, pieces: Pieces, film: Film, plan: Plan) {
    const r = dice(31),
      span = (a: number, b: number) => a + (b - a) * r();
    const stones: Bit[] = [],
      glass: Bit[] = [],
      papers: Bit[] = [];
    const [x0, x1, z0, z1] = plan.room,
      mx = (x0 + x1) / 2,
      mz = (z0 + z1) / 2;
    const { leaves } = pieces,
      { loose } = film;
    /** Straight out of the nearest side. */
    const out = (x: number, z: number): [number, number] => {
      const side = [x - x0, x1 - x, z - z0, z1 - z],
        n = side.indexOf(Math.min(...side));
      return n === 0 ? [-1, 0] : n === 1 ? [1, 0] : n === 2 ? [0, -1] : [0, 1];
    };
    CORNERS.forEach((t, k) => {
      const x = k === 0 || k === 3 ? x1 : x0,
        z = k < 2 ? z0 : z1;
      const a0 =
        Math.atan2(z - mz, x - mx) * 0.4 +
        Math.atan2(Math.sign(z - mz), Math.sign(x - mx)) * 0.6;
      for (let i = 0; i < 170; i += 1) {
        const a = a0 + span(-1.3, 1.3),
          v = 5 + 19 * r() * r() + 3 * r();
        stones.push({
          at: [x + span(-1, 1), span(1, 4), z + span(-1, 1)],
          v: [Math.cos(a) * v, span(1, 13), Math.sin(a) * v],
          begin: t + r() * 0.04,
          size: 0.05 + 0.4 * r() ** 4,
        });
      }
    });
    leaves.forEach((l, i) => {
      const t = loose[i]!;
      if (!Number.isFinite(t) || !i) return;
      const [ox, oz] = out(l.center[0], l.center[2]),
        low = l.center[1] < plan.levels[1]!;
      const n = l.kind === 'skin' ? (low ? 2 : 1) : r() < 0.35 ? 1 : 0;
      for (let q = 0; q < n; q += 1) {
        const v = low ? span(4, 17) : span(0.5, 4);
        stones.push({
          at: [
            l.center[0] + span(-1, 1) * l.half[0],
            Math.max(0.4, l.center[1] + span(-1, 1) * l.half[1]),
            l.center[2] + span(-1, 1) * l.half[2],
          ],
          v: [
            ox * v + span(-2, 2),
            low ? span(1, 9) : span(-1, 2),
            oz * v + span(-2, 2),
          ],
          begin: t + r() * 0.5,
          size: 0.05 + 0.34 * r() ** 3,
        });
      }
    });
    for (const h of film.hits) {
      const n = Math.min(7, 1 + Math.floor(h.power / 60));
      for (let q = 0; q < n; q += 1) {
        const a = r() * Math.PI * 2,
          v = span(2, 8);
        stones.push({
          at: [h.x, Math.max(0.3, h.y), h.z],
          v: [Math.cos(a) * v, span(1, 6), Math.sin(a) * v],
          begin: h.t,
          size: 0.05 + 0.26 * r() ** 3,
        });
      }
    }
    const { panes } = pieces;
    for (let i = 0; i < panes.length; i += 8) {
      const t = loose[panes[i + 3]!]!;
      if (!Number.isFinite(t)) continue;
      const low = panes[i + 1]! < plan.levels[1]!,
        n = Math.min(4, 1 + Math.floor(panes[i + 4]! * 0.9));
      for (let q = 0; q < n; q += 1) {
        const v = low ? span(4, 16) : span(1, 5);
        glass.push({
          at: [
            panes[i]! + span(-0.6, 0.6),
            Math.max(0.5, panes[i + 1]! + span(-0.7, 0.7)),
            panes[i + 2]! + span(-0.6, 0.6),
          ],
          v: [
            panes[i + 5]! * v + span(-1.5, 1.5),
            span(-0.5, low ? 5 : 1.5),
            panes[i + 7]! * v + span(-1.5, 1.5),
          ],
          begin: t + 0.08 + r() * 0.16,
          size: 0.07 + 0.38 * r() * r(),
        });
      }
    }
    for (let i = 0; i < 260; i += 1) {
      const front = r() < 0.6,
        x = front ? span(x0, x1) : r() < 0.5 ? x0 : x1,
        z = front ? (r() < 0.75 ? z0 : z1) : span(z0, z1);
      const [ox, oz] = front ? [0, z === z0 ? -1 : 1] : [x === x0 ? -1 : 1, 0];
      const v = span(3, 17);
      papers.push({
        at: [x + ox, span(6, 16), z + oz],
        v: [ox * v + span(-5, 5), span(0, 9), oz * v + span(-5, 5)],
        begin: BIG + 0.6 + r() * 2.4,
        size: 0.31,
      });
    }
    const make = (
      name: string,
      shape: THREE.BufferGeometry,
      m: THREE.MeshStandardMaterial,
      define: string,
      bits: readonly Bit[],
      shadow: boolean,
    ) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', shape.getAttribute('position'));
      g.setAttribute('normal', shape.getAttribute('normal'));
      if (shape.index) g.setIndex(shape.index);
      const at = new Float32Array(bits.length * 4),
        go = new Float32Array(bits.length * 4),
        chance = new Float32Array(bits.length * 2);
      bits.forEach((b, i) => {
        at.set([...b.at, b.begin], i * 4);
        go.set([...b.v, b.size], i * 4);
        chance.set([r(), r()], i * 2);
      });
      g.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 4));
      g.setAttribute('iGo', new THREE.InstancedBufferAttribute(go, 4));
      g.setAttribute('iDice', new THREE.InstancedBufferAttribute(chance, 2));
      g.instanceCount = bits.length;
      const mesh = new THREE.Mesh(g, flying(m, this.show, define));
      mesh.name = `bits:${name}`;
      mesh.frustumCulled = false;
      mesh.receiveShadow = shadow;
      onlyAsItself(mesh);
      parent.add(mesh);
      this.meshes.push(mesh);
    };
    make(
      'stones',
      stone(),
      new THREE.MeshStandardMaterial({ color: 0xa3937c, roughness: 1 }),
      '#define STONE',
      stones,
      true,
    );
    const shard = new THREE.BufferGeometry();
    shard.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.5, -0.35, 0, 0.5, -0.2, 0, 0.1, 0.5, 0],
        3,
      ),
    );
    shard.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
    );
    make(
      'glass',
      shard,
      new THREE.MeshStandardMaterial({
        color: 0x9fd0c4,
        roughness: 0.06,
        metalness: 0.75,
        envMapIntensity: 1.8,
        side: THREE.DoubleSide,
      }),
      '#define SHEET',
      glass,
      false,
    );
    const sheet = new THREE.PlaneGeometry(0.72, 1);
    sheet.deleteAttribute('uv');
    make(
      'papers',
      sheet,
      new THREE.MeshStandardMaterial({
        color: 0xf6f3ea,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      '#define PAPER',
      papers,
      true,
    );
  }

  update(t: number): void {
    this.show.value = t;
  }
  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.removeFromParent();
    }
  }
}
