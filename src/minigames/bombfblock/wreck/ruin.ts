import * as THREE from 'three';
import { patch, worldMaterial } from '../../../realism/materials';
import type { Pieces, Plan } from './cut';
import type { Film } from './fall';
import { FPS } from './fall';

// Draws the pieces of the block: one mesh for each material of the outside and
// one for everything that was inside. The graphics chip moves them; every frame
// it gets one small picture with the place and the turn of each piece.

/** Leaves in one row of that picture, two dots each. */
const ROW = 128;

export interface Frame {
  origin: readonly [number, number];
  u: readonly [number, number];
  v: readonly [number, number];
}
/** From the block's own coordinates to those of the campus. */
export const matrixOf = ({ origin: o, u, v }: Frame): THREE.Matrix4 =>
  // prettier-ignore
  new THREE.Matrix4().set(
    u[0], 0, v[0], o[0],
    0, 1, 0, 0,
    u[1], 0, v[1], o[1],
    0, 0, 0, 1,
  );

const MOVE = /* glsl */ `
attribute float aLeaf;
uniform sampler2D uFilm;
vec3 fRot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
ivec2 fAt(int dot){ int i = int(aLeaf + 0.5) * 2 + dot; return ivec2(i % ${ROW * 2}, i / ${ROW * 2}); }
`;
/** A turn of nothing at all: gone. */
const PLACE = /* glsl */ `
vec4 fPlace = texelFetch(uFilm, fAt(0), 0), fTurn = texelFetch(uFilm, fAt(1), 0);
transformed = fPlace.w > 0.5 && GOES ? vec3(0.0, -50.0, 0.0) : fRot(fTurn, transformed) + fPlace.xyz;
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Teaches a material to follow the film. `goes`: it is gone once its piece breaks (glass). */
function follow(
  m: THREE.Material,
  film: { value: THREE.Texture },
  goes: boolean,
  rest: boolean,
  settled?: { value: number },
): void {
  const before = m.onBeforeCompile.bind(m) as (
      s: Shader,
      r: THREE.WebGLRenderer,
    ) => void,
    key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s: Shader, r: THREE.WebGLRenderer) => {
    before(s, r);
    s.uniforms.uFilm = film;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n#define GOES ${goes}\n${MOVE}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = fRot(texelFetch(uFilm, fAt(1), 0), objectNormal);',
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`);
    if (settled) {
      s.uniforms.uSettled = settled;
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uSettled;',
        )
        .replace(
          // Last of all: some of these materials paint their bricks after the colour.
          '#include <lights_physical_fragment>',
          /* glsl */ `
  float dUp = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
  float dGrain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.445, 0.365) * (0.8 + 0.12 * dGrain + 0.5 * dot(diffuseColor.rgb, vec3(0.33))), uSettled * clamp(0.3 + 0.6 * smoothstep(0.05, 0.7, dUp), 0.0, 0.88));
#include <lights_physical_fragment>`,
        );
    }
    // Stains and grain stay on their piece while it turns.
    if (rest && s.vertexShader.includes('varying vec3 vW;'))
      s.vertexShader = s.vertexShader.replace(
        '#include <fog_vertex>',
        '#include <fog_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;',
      );
  };
  m.customProgramCacheKey = () =>
    `bomb-${goes}-${rest}-${Boolean(settled)}-${key()}`;
}

/** Broken concrete, brick, plaster, floor and steel in one material; dust settles on all. */
function rubbleMaterial(
  settled: { value: number },
  room: THREE.Vector4,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'rubble', roughness: 0.94 });
  patch(m, 'bomb-rubble', (s) => {
    s.uniforms.uSettled = settled;
    s.uniforms.uRoom = { value: room };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aPaint;\nvarying vec4 vPaint; varying vec3 vAt; varying vec3 vSide; varying vec3 vNow;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPaint = vec4(aPaint.rgb * aPaint.rgb, aPaint.w * 255.0 / 40.0); vAt = position; vSide = normal;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvNow = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uSettled; uniform vec4 uRoom; varying vec4 vPaint; varying vec3 vAt; varying vec3 vSide; varying vec3 vNow; float rGrain; float rRough;',
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
  vec3 rN = abs(vSide);
  vec2 rUv = rN.y > max(rN.x, rN.z) ? vAt.xz : rN.x > rN.z ? vAt.zy : vAt.xy;
  float rKind = floor(vPaint.w + 0.5), rNear = 1.0 - smoothstep(9.0, 26.0, length(vNow - cameraPosition));
  vec3 rC = vPaint.rgb;
  float rBig = nFbm(rUv * 0.9 + vPaint.x * 40.0), rFine = nFbm(rUv * 7.0);
  rGrain = 0.0; rRough = 0.94;
  if (rKind < 0.5) {
    // Stones in grey cement.
    vec2 g = rUv * 17.0; float stone = smoothstep(0.52, 0.72, nValue(g) * 0.7 + nValue(g * 2.3) * 0.3);
    rC *= 0.72 + 0.55 * rFine + 0.3 * (rBig - 0.47);
    rC = mix(rC, vec3(0.5, 0.45, 0.38) * (0.7 + 0.6 * nHash(floor(g))), stone * 0.5 * rNear);
    rGrain = (rFine * 1.4 + stone * 0.5) * rNear;
  } else if (rKind < 1.5) {
    // Courses of brick; where the cut runs across them they are ragged.
    vec2 b = vec2(rUv.x / 0.235, rUv.y / 0.085); b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 cell = floor(b), in1 = abs(fract(b) - 0.5);
    float gap = max(smoothstep(0.44, 0.49, in1.x), smoothstep(0.36, 0.46, in1.y)), lost = step(0.8, nHash(cell + 3.0));
    rC *= 0.55 + 0.75 * nHash(cell) + 0.4 * (rFine - 0.47);
    rC = mix(rC, vec3(0.45, 0.41, 0.35) * (0.7 + 0.6 * rFine), max(gap, lost * 0.75));
    rC = mix(vec3(0.36, 0.2, 0.14) * (0.6 + 0.8 * rBig), rC, 0.35 + 0.65 * rNear);
    rGrain = (rFine - gap * 0.9) * rNear;
  } else if (rKind < 2.5) {
    float crack = smoothstep(0.035, 0.0, abs(nFbm(rUv * 1.3 + 7.0) - 0.47)) * step(0.45, rBig);
    float off = smoothstep(0.6, 0.66, nFbm(rUv * 1.7 + 21.0));
    rC *= 0.86 + 0.28 * rBig;
    rC = mix(rC, vec3(0.36, 0.3, 0.24) * (0.7 + 0.6 * rFine), off);
    rC *= 1.0 - 0.6 * crack * rNear;
    rGrain = off * rFine * rNear;
  } else if (rKind < 3.5) {
    vec2 t = abs(fract(rUv / 0.4) - 0.5);
    float line = smoothstep(0.485, 0.497, max(t.x, t.y)) * rNear;
    rC *= (0.82 + 0.3 * nHash(floor(rUv / 0.4)) + 0.25 * (nHash(floor(rUv * 90.0)) - 0.5) * rNear) * (1.0 - 0.45 * line);
    rRough = 0.6;
  } else rC *= 0.6 + 0.9 * rFine;
  // Dust lies on everything that looks up, and hangs in every corner.
  float rUp = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
  float rDust = uSettled * clamp(0.3 + 0.6 * smoothstep(0.1, 0.75, rUp) + 0.6 * (rBig - 0.5) + 0.3 * (rFine - 0.5), 0.0, 0.92);
  rC = mix(rC, vec3(0.5, 0.445, 0.365) * (0.86 + 0.3 * rFine), rDust);
  // While the roof is on it is dim inside.
  float rIn = min(min(vAt.x - uRoom.x, uRoom.y - vAt.x), min(vAt.z - uRoom.z, uRoom.w - vAt.z));
  rC *= mix(1.0, 0.3, smoothstep(0.1, 4.5, rIn) * (1.0 - smoothstep(0.0, 0.5, uSettled)));
  // Deep between the pieces it is dark.
  rC *= mix(1.0, 0.42 + 0.58 * smoothstep(0.0, 3.4, vNow.y + (rBig - 0.5) * 2.0 + rUp * 1.3), uSettled);
  diffuseColor.rgb = rC;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = rRough;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
  if (rNear > 0.01) {
    vec3 rX = dFdx(-vViewPosition), rY = dFdy(-vViewPosition);
    vec3 rA = cross(rY, normal), rB = cross(normal, rX);
    float rDet = dot(rX, rA);
    vec3 rG = sign(rDet) * (dFdx(rGrain) * rA + dFdy(rGrain) * rB) * 0.02;
    normal = normalize(abs(rDet) * normal - rG);
  }`,
      );
  });
  return m;
}

/** Not drawn where a pass brings a material of its own (ambient occlusion): it would stand still there. */
export function onlyAsItself(mesh: THREE.Mesh): void {
  const { geometry } = mesh;
  mesh.onBeforeRender = (_r, _s, _c, _g, used) => {
    const own = used === mesh.material;
    if (own) {
      const { shown } = geometry.userData as { shown?: number };
      geometry.setDrawRange(0, shown ?? Infinity);
    } else {
      geometry.setDrawRange(0, 0);
    }
  };
  mesh.onAfterRender = () => geometry.setDrawRange(0, Infinity);
}

const GOES = new Set(['glass_green', 'glass_lit', 'window']);

export class Ruin {
  readonly group = new THREE.Group();
  readonly settled = { value: 0 };
  private readonly data: Float32Array<ArrayBuffer>;
  private readonly film: { value: THREE.DataTexture };
  private readonly centers: Float32Array;
  private track?: Film;
  private readonly pane: Uint8Array;

  constructor(pieces: Pieces, plan: Plan, aniso: number) {
    const n = pieces.leaves.length,
      rows = Math.ceil(n / ROW);
    this.group.name = 'ruin';
    this.data = new Float32Array(ROW * 2 * rows * 4);
    this.centers = new Float32Array(n * 3);
    this.pane = new Uint8Array(n);
    pieces.leaves.forEach((l, i) => {
      this.centers.set(l.center, i * 3);
      this.data[i * 8 + 7] = 1;
    });
    const texture = new THREE.DataTexture(
      this.data,
      ROW * 2,
      rows,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    texture.needsUpdate = true;
    this.film = { value: texture };
    for (const b of pieces.batches) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 4, true));
      g.setAttribute('aLeaf', new THREE.BufferAttribute(b.leaf, 1));
      if (b.uv) g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
      if (b.color)
        g.setAttribute('color', new THREE.BufferAttribute(b.color, 3));
      if (b.paint)
        g.setAttribute('aPaint', new THREE.BufferAttribute(b.paint, 4, true));
      g.setIndex(new THREE.BufferAttribute(b.index, 1));
      const rubble = b.name === 'rubble',
        goes = GOES.has(b.name);
      const m = rubble
        ? rubbleMaterial(this.settled, new THREE.Vector4(...plan.room))
        : worldMaterial(b.name, aniso);
      follow(m, this.film, goes, !goes, rubble ? undefined : this.settled);
      const mesh = new THREE.Mesh(g, m);
      mesh.name = `ruin:${b.name}`;
      mesh.frustumCulled = false;
      mesh.castShadow = !goes;
      mesh.receiveShadow = true;
      if (!goes) {
        const depth = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
        });
        follow(depth, this.film, false, false);
        mesh.customDepthMaterial = depth;
      }
      onlyAsItself(mesh);
      this.group.add(mesh);
    }
  }

  get ready(): boolean {
    return Boolean(this.track);
  }
  play(film: Film): void {
    this.track = film;
  }

  /** The picture `t` seconds after the first blast. */
  show(t: number): void {
    const film = this.track;
    if (!film) return;
    const { data, centers, pane } = this,
      { track, count, loose } = film;
    const f = Math.min(film.frames - 1.001, Math.max(0, t * FPS)),
      i0 = Math.floor(f),
      k = f - i0;
    const a = i0 * count * 7,
      b = a + count * 7;
    for (let l = 0; l < count; l += 1) {
      const p = a + l * 7,
        q = b + l * 7,
        o = l * 8;
      // The shorter way round.
      const near =
        track[p + 3]! * track[q + 3]! +
          track[p + 4]! * track[q + 4]! +
          track[p + 5]! * track[q + 5]! +
          track[p + 6]! * track[q + 6]! <
        0
          ? -1
          : 1;
      let x = track[p + 3]! * (1 - k) + near * track[q + 3]! * k,
        y = track[p + 4]! * (1 - k) + near * track[q + 4]! * k,
        z = track[p + 5]! * (1 - k) + near * track[q + 5]! * k,
        w = track[p + 6]! * (1 - k) + near * track[q + 6]! * k;
      const s = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
      x *= s;
      y *= s;
      z *= s;
      w *= s;
      const cx = centers[l * 3]!,
        cy = centers[l * 3 + 1]!,
        cz = centers[l * 3 + 2]!;
      const tx = y * cz - z * cy + w * cx,
        ty = z * cx - x * cz + w * cy,
        tz = x * cy - y * cx + w * cz;
      const still = loose[l]! > t;
      data[o] = still
        ? 0
        : (track[p]! * (1 - k) + track[q]! * k) / 100 -
          (cx + 2 * (y * tz - z * ty));
      data[o + 1] = still
        ? 0
        : (track[p + 1]! * (1 - k) + track[q + 1]! * k) / 100 -
          (cy + 2 * (z * tx - x * tz));
      data[o + 2] = still
        ? 0
        : (track[p + 2]! * (1 - k) + track[q + 2]! * k) / 100 -
          (cz + 2 * (x * ty - y * tx));
      // Panes burst a moment after their wall begins to move.
      pane[l] = t > loose[l]! + 0.12 + (l % 7) * 0.03 ? 1 : 0;
      data[o + 3] = pane[l]!;
      data[o + 4] = still ? 0 : x;
      data[o + 5] = still ? 0 : y;
      data[o + 6] = still ? 0 : z;
      data[o + 7] = still ? 1 : w;
    }
    this.film.value.needsUpdate = true;
  }

  dispose(): void {
    this.film.value.dispose();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
      o.customDepthMaterial?.dispose();
    });
    this.group.removeFromParent();
  }
}
