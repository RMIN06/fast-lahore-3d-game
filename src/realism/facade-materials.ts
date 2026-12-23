import * as THREE from 'three';

/**
 * Materials of the six block exteriors (built by art/facade.py). Few materials with the variety in vertex
 * data, because every material of every block is one draw call:
 *  - `block_brick`: campus brick, vertex colour = baked shade inside recesses
 *  - `paint`: every plain coloured part, colour in the vertices
 *  - `pattern`: tiles, lattices, blinds. Vertex colour = (pattern id / 16, shade, variant), UV in metres
 *  - `door`: door leaves. Vertex colour = (width / 4, height / 4, 0 glass or 1 wood), UV in metres
 *  - `doorway`: dark box behind an open door. Hide it while that block's interior is shown.
 *  - `dome_stone`: cream stone slabs. UV in metres
 */
type Shader = THREE.WebGLProgramParametersWithUniforms;
export interface FacadeTools {
  patch: (
    mat: THREE.MeshStandardMaterial,
    key: string,
    fn: (s: Shader) => void,
  ) => void;
  /** A fresh copy of the shared brick wall material. */
  brick: () => THREE.MeshStandardMaterial;
}

/** Own varyings: three only declares UVs and vertex colours when a map or `vertexColors` needs them. */
function data(s: Shader): void {
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nattribute vec3 color; varying vec3 vData; varying vec2 vMetre;',
    )
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvData = color; vMetre = uv;',
    );
  s.fragmentShader = s.fragmentShader.replace(
    '#include <common>',
    '#include <common>\nvarying vec3 vData; varying vec2 vMetre;',
  );
}

function surface(s: Shader, helpers: string, code: string): void {
  s.fragmentShader = s.fragmentShader
    .replace('void main() {', `${helpers}\nvoid main() {`)
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>\nfloat fRough = roughness;\n${code}`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = fRough;',
    );
}

/**
 * One tile pattern per id. `c` is the place inside the tile (-0.5..0.5), `a` its absolute value, `id` the tile.
 * Each returns its average colour in `mean`, used where the pattern is smaller than a pixel.
 */
const PATTERNS = /* glsl */ `
float ln(float d, float w, float f){ return 1.0 - smoothstep(w - f, w + f, abs(d)); }
void pattern(float kind, vec2 p, float var, out vec3 col, out vec3 mean, out float px, out float rough){
  float size = kind < 0.5 ? 0.2 : kind < 1.5 ? 0.13 : kind < 2.5 ? 0.115 : kind < 3.5 ? 0.16 : kind < 4.5 ? 0.12 : kind < 5.5 ? 0.12
    : kind < 6.5 ? 0.085 : kind < 7.5 ? 0.12 : kind < 8.5 ? 0.26 : kind < 9.5 ? 1.05 : kind < 10.5 ? 0.09 : 0.2;
  vec2 t = p / size;
  if (kind > 6.5 && kind < 7.5) t.y *= 1.9;
  px = max(fwidth(t.x), fwidth(t.y));
  float f = clamp(px, 0.01, 0.3);
  vec2 c = fract(t) - 0.5, a = abs(c), id = floor(t);
  float edge = 0.5 - max(a.x, a.y), h = nHash(id);
  rough = 0.3;
  if (kind < 0.5) {            // turquoise straps in an X and diamond over navy recesses
    float strap = max(max(ln(a.x - a.y, 0.055, f), ln(a.x + a.y - 0.38, 0.05, f)), 1.0 - smoothstep(0.055, 0.055 + f, edge));
    col = mix(vec3(0.012, 0.03, 0.11), vec3(0.010, 0.25, 0.34) * (0.85 + 0.3 * h), strap);
    mean = vec3(0.011, 0.16, 0.24);
  } else if (kind < 1.5) {     // pale aqua and cream small stars
    float star = max(a.x + a.y, max(a.x, a.y) * 1.38);
    float patchy = nValue(p * 1.7);
    vec3 base = mix(vec3(0.62, 0.72, 0.66), vec3(0.78, 0.70, 0.60), smoothstep(0.45, 0.75, patchy));
    base = mix(base, vec3(0.42, 0.66, 0.66), 0.5 * step(0.62, h));
    col = mix(base, vec3(0.10, 0.42, 0.48), ln(star - 0.44, 0.045, f));
    col = mix(col, vec3(0.55, 0.42, 0.32), 1.0 - smoothstep(0.09, 0.09 + f, star));
    mean = vec3(0.52, 0.62, 0.57);
  } else if (kind < 2.5) {     // grey-blue stars with brick-red dots
    float star = max(a.x + a.y, max(a.x, a.y) * 1.35);
    col = mix(vec3(0.34, 0.09, 0.07), vec3(0.20, 0.23, 0.29) * (0.8 + 0.4 * h), smoothstep(0.17, 0.17 + f, star));
    col = mix(col, vec3(0.10, 0.11, 0.16), smoothstep(0.42, 0.42 + f, star));
    mean = vec3(0.175, 0.165, 0.205);
  } else if (kind < 3.5) {     // turquoise octagons and navy four-petal stars, set like a chess board
    float oct = max(max(a.x, a.y), (a.x + a.y) * 0.72);
    vec3 glaze = mix(vec3(0.012, 0.25, 0.38), vec3(0.006, 0.15, 0.27), nHash(id + 3.0));
    vec3 tile = mix(glaze, vec3(0.06, 0.36, 0.44), ln(oct - 0.4, 0.025, f));
    float petal = abs(a.x - a.y) - 0.13 * smoothstep(0.62, 0.12, max(a.x, a.y)) - 0.02;
    vec3 star = mix(vec3(0.010, 0.022, 0.12), vec3(0.02, 0.24, 0.35), smoothstep(-f, f, max(petal, max(a.x, a.y) - 0.45)));
    col = mod(id.x + id.y, 2.0) < 0.5 ? tile : star;
    mean = vec3(0.012, 0.155, 0.255);
  } else if (kind < 4.5) {     // turquoise and cream checker
    float k = mod(id.x + id.y, 2.0);
    col = mix(vec3(0.03, 0.27, 0.35), vec3(0.50, 0.58, 0.48), k * smoothstep(0.1, 0.1 + f, length(c)));
    mean = vec3(0.22, 0.38, 0.38);
  } else if (kind < 5.5) {     // cobalt with small light flowers
    float an = atan(c.y, c.x), petal = length(c) / (0.27 + 0.11 * cos(an * 4.0));
    col = mix(vec3(0.17, 0.33, 0.60), vec3(0.012, 0.04, 0.27), smoothstep(1.0 - f, 1.0 + f, petal));
    col = mix(vec3(0.7), col, smoothstep(0.05, 0.05 + f, length(c)));
    mean = vec3(0.06, 0.12, 0.34);
  } else if (kind < 6.5) {     // pierced brick lattice in the parapet
    vec2 q = abs(fract(vec2(t.x + t.y, t.x - t.y) * 0.5 + 0.25) - 0.5);
    float hole = 1.0 - smoothstep(0.3 - f, 0.3 + f, max(q.x, q.y));
    col = mix(vec3(0.42, 0.33, 0.26), vec3(0.018, 0.013, 0.012), hole);
    mean = vec3(0.16, 0.12, 0.095); rough = 0.9;
  } else if (kind < 7.5) {     // expanded steel sheet
    vec2 q = abs(fract(vec2(t.x + t.y, t.x - t.y) * 0.5) - 0.5);
    float hole = 1.0 - smoothstep(0.36 - f, 0.36 + f, max(q.x, q.y));
    col = mix(vec3(0.33, 0.33, 0.32), vec3(0.012), hole);
    mean = vec3(0.15); rough = 0.6;
  } else if (kind < 8.5) {     // pierced red sandstone
    float hole = max(1.0 - smoothstep(0.17 - f, 0.17 + f, a.x + a.y), 1.0 - smoothstep(0.13 - f, 0.13 + f, length(a - 0.36)));
    col = mix(vec3(0.42, 0.15, 0.10), vec3(0.02, 0.018, 0.014), hole);
    mean = vec3(0.32, 0.12, 0.08); rough = 0.9;
  } else if (kind < 9.5) {     // solar modules
    vec2 q = abs(fract(p / 0.175) - 0.5);
    col = mix(vec3(0.02, 0.03, 0.07), vec3(0.10, 0.12, 0.17), smoothstep(0.46, 0.49, max(q.x, q.y)) * (1.0 - smoothstep(0.1, 0.5, px * 6.0)));
    vec2 m = abs(fract(p / vec2(1.05, 2.1)) - 0.5) * vec2(1.05, 2.1);
    col = mix(col, vec3(0.6), max(smoothstep(0.49, 0.505, m.x), smoothstep(1.015, 1.03, m.y)));
    mean = vec3(0.10, 0.11, 0.15); rough = 0.12;
  } else if (kind < 10.5) {    // vertical blinds seen through the glass
    vec3 cloth = var < 0.25 ? vec3(0.34, 0.24, 0.085) : var < 0.75 ? vec3(0.19, 0.22, 0.17) : vec3(0.36, 0.33, 0.26);
    float fold = 0.60 + 0.20 * sin((t.x + 0.3 * nHash(vec2(id.x, 3.0))) * 6.2832);
    cloth *= mix(0.55, 1.0, smoothstep(0.0, 0.7, nValue(vec2(p.x * 1.3 + 9.0, 2.0))));
    col = cloth * mix(fold, 0.6, smoothstep(0.2, 0.7, px)); mean = col; rough = 0.08;
  } else {                     // plain turquoise strip
    col = vec3(0.015, 0.27, 0.36); mean = col;
  }
}`;

export function facadeMaterial(
  name: string,
  { patch, brick }: FacadeTools,
): THREE.MeshStandardMaterial | undefined {
  switch (name) {
    case 'block_brick': {
      const m = brick();
      m.name = name;
      m.vertexColors = true;
      m.color.setRGB(1.06, 0.93, 0.85); // a little warmer than the raw texture, as in the photos
      // The walls in the photos are calmer than the texture: pull single bricks towards the mean.
      const weathered = m.onBeforeCompile;
      m.customProgramCacheKey = () => 'block_brick';
      m.onBeforeCompile = (q, renderer) => {
        weathered.call(m, q, renderer);
        q.fragmentShader = q.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          diffuseColor.rgb = mix(diffuse * textureLod(map, vMapUv, 7.0).rgb, diffuseColor.rgb, 0.68);`,
        );
      };
      return m;
    }
    case 'paint': {
      const m = new THREE.MeshStandardMaterial({
        name,
        roughness: 0.62,
        vertexColors: true,
      });
      patch(m, 'paint', (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Rain streaks and dust on large plain walls.
          float pStreak = smoothstep(0.5, 0.85, nFbm(vec2((vW.x + vW.z) * 2.3, vW.y * 0.14)));
          diffuseColor.rgb *= 1.0 - 0.12 * pStreak + (nFbm(vec2(vW.x + vW.z, vW.y) * 0.5) - 0.47) * 0.16;`,
        );
      });
      return m;
    }
    case 'pattern': {
      const m = new THREE.MeshStandardMaterial({
        name,
        roughness: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      patch(m, 'pattern', (s) => {
        data(s);
        surface(
          s,
          PATTERNS,
          `vec3 pc, pm; float ppx;
          pattern(floor(vData.r * 16.0 + 0.5), vMetre, vData.b, pc, pm, ppx, fRough);
          diffuseColor.rgb = mix(pc, pm, smoothstep(0.3, 0.9, ppx)) * vData.g;`,
        );
      });
      return m;
    }
    case 'door': {
      const m = new THREE.MeshStandardMaterial({
        name,
        roughness: 0.2,
        envMapIntensity: 1.2,
      });
      patch(m, 'door', (s) => {
        data(s);
        surface(
          s,
          '',
          `vec2 leaf = vData.rg * 4.0;
          float rim = min(min(vMetre.x, leaf.x - vMetre.x), min(vMetre.y, leaf.y - vMetre.y));
          float bar = max(1.0 - smoothstep(0.065, 0.07, rim), 1.0 - smoothstep(0.05, 0.055, abs(vMetre.y - 1.0)));
          float pull = (1.0 - smoothstep(0.014, 0.018, abs(vMetre.x - leaf.x + 0.12))) * (1.0 - smoothstep(0.24, 0.245, abs(vMetre.y - 1.12)));
          vec3 pane = vec3(0.012, 0.015, 0.018);
          if (vData.b > 0.5) {
            vec2 q = abs(fract(vMetre / vec2(leaf.x * 0.5, leaf.y * 0.25)) - 0.5);
            float ridge = smoothstep(0.36, 0.4, max(q.x, q.y)) * (1.0 - smoothstep(0.42, 0.46, max(q.x, q.y)));
            pane = vec3(0.13, 0.055, 0.025) * (0.8 + 0.35 * nValue(vMetre * vec2(38.0, 2.5))) * (1.0 - 0.45 * ridge);
            fRough = 0.45; bar *= 0.35;
          }
          diffuseColor.rgb = mix(pane, vec3(0.06, 0.045, 0.034), bar); fRough = mix(fRough, 0.45, bar);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.52, 0.45), pull);`,
        );
      });
      return m;
    }
    case 'doorway':
      return new THREE.MeshStandardMaterial({
        name,
        color: 0x14110e,
        roughness: 1,
        envMapIntensity: 0.4,
      });
    case 'glass_lit':
      // Same look as `glass` by day; its own name so the game can make these panes glow at night.
      return new THREE.MeshStandardMaterial({
        name,
        color: 0x0b1114,
        roughness: 0.06,
        metalness: 0.55,
        envMapIntensity: 1.5,
      });
    case 'glass_green':
      // Big dark green panes of the modern block.
      return new THREE.MeshStandardMaterial({
        name,
        color: 0x0c2a24,
        roughness: 0.07,
        metalness: 0.5,
        envMapIntensity: 1.3,
      });
    case 'dome_stone': {
      const m = new THREE.MeshStandardMaterial({ name, roughness: 0.78 });
      patch(m, 'dome-stone', (s) => {
        data(s);
        surface(
          s,
          '',
          `vec2 dt = vMetre / vec2(0.34, 0.62); dt.x += 0.5 * mod(floor(dt.y), 2.0);
          vec2 dc = 0.5 - abs(fract(dt) - 0.5);
          float dpx = max(fwidth(vMetre.x), fwidth(vMetre.y));
          float joint = (1.0 - smoothstep(0.0, 0.012 + dpx, min(dc.x * 0.34, dc.y * 0.62))) * (1.0 - smoothstep(0.02, 0.12, dpx));
          float dh = nHash(floor(dt));
          vec3 stone = mix(vec3(0.72, 0.56, 0.36), vec3(0.80, 0.67, 0.48), dh);
          stone *= 1.0 + (nFbm(vMetre * 1.4) - 0.47) * 0.3;
          stone *= 1.0 - 0.18 * smoothstep(0.5, 0.8, nFbm(vec2((vW.x - vW.z) * 1.8, vW.y * 0.2)));
          diffuseColor.rgb = stone * (1.0 - 0.3 * joint);`,
        );
      });
      return m;
    }
    default:
      return undefined;
  }
}
