import * as THREE from 'three';
import { powered } from './power';
import { washed } from './wall-wash';

/**
 * Materials of the six block exteriors (built by art/facade.py). Few materials with the variety in vertex
 * data, because every material of every block is one draw call:
 *  - `block_brick`: campus brick, vertex colour = baked shade inside recesses; much less blue than red marks the
 *    one-brick-wide edges of the stepped window frames, where some bricks are tan
 *  - `paint`: every plain coloured part, colour in the vertices
 *  - `pattern`: tiles, lattices, blinds. Vertex colour = (pattern id / 16, shade, variant), UV in metres
 *    Window grilles (ids 12 and 13): vertex colour = (id + random -0.4..0.4) / 16, width / 4 (+ 0.5: no opening),
 *    height / 4; UV in metres from the middle of the sill (v arrives as 1 - height, as in every .glb)
 *  - `door`: door leaves. Vertex colour = (width / 4, height / 4, 0 glass or 1 wood), UV in metres
 *  - `doorway`: dark box behind an open door. Hide it while that block's interior is shown.
 *  - `doorway_up`: the same upstairs, at a terrace. Hide it for somebody on that terrace or inside.
 *  - `dome_stone`: cream stone slabs. UV in metres
 * Block F only:
 *  - `brick_f`: its brick portal, data as in `block_brick`; brighter orange-red, paler joints, few dark bricks
 *  - `wall_f`: cream plaster, colour in the vertices, UV in metres; its teal bands get a key pattern
 *  - `steel_f`: polished handrails
 *  - `glass_green`: tall glazing, UV counted in panes (one bar on every whole number)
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
    mean = vec3(0.011, 0.16, 0.24); rough = mix(0.3, 0.8, var);
  } else if (kind < 1.5) {     // pale aqua and cream small stars
    float star = max(a.x + a.y, max(a.x, a.y) * 1.38);
    float patchy = nValue(p * 1.7);
    vec3 base = mix(vec3(0.62, 0.72, 0.66), vec3(0.78, 0.70, 0.60), smoothstep(0.45, 0.75, patchy));
    base = mix(base, vec3(0.42, 0.66, 0.66), 0.5 * step(0.62, h));
    col = mix(base, vec3(0.10, 0.42, 0.48), ln(star - 0.44, 0.045, f));
    col = mix(col, vec3(0.55, 0.42, 0.32), 1.0 - smoothstep(0.09, 0.09 + f, star));
    mean = vec3(0.52, 0.62, 0.57);
  } else if (kind < 2.5) {     // brick-red dots in grey-teal stars on mauve brown; from afar a warm grey, darker than the brick
    float star = max(a.x + a.y, max(a.x, a.y) * 1.35);
    col = mix(vec3(0.36, 0.10, 0.06), vec3(0.135, 0.145, 0.125) * (0.8 + 0.4 * h), smoothstep(0.24, 0.24 + f, star));
    col = mix(col, vec3(0.15, 0.105, 0.085), smoothstep(0.42, 0.42 + f, star));
    mean = vec3(0.168, 0.116, 0.092);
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

/**
 * Metal window grilles on one flat quad: bars, an arch and mesh in front, and behind them a niche with an arched
 * window, found by following the view ray. Everything thinner than a pixel melts into an even veil.
 * 12 = olive mesh with a pointed arch (block D, photo set3-17), 13 = pale lattice (block C).
 */
const GRILLES = /* glsl */ `
vec3 gGlow = vec3(0.0);
float wire(float x, float w, float f){
  float a = x - 0.5 * f, b = x + 0.5 * f;
  return clamp((floor(b) * w + min(fract(b), w) - floor(a) * w - min(fract(a), w)) / f, 0.0, 1.0);
}
float rod(float d, float w, float f){ return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
/** Distance to a pointed arch of half width a that springs at height s and rises r; negative inside. */
float archTo(vec2 p, float a, float s, float r){
  float x = abs(p.x), k = 1.225 * a / r, c = 0.25 * a;
  if (p.y < s) return x - a;
  vec2 v = vec2(x + c, (p.y - s) * k); float l = length(v);
  return (l - a - c) / length(vec2(v.x, v.y * k) / l);
}
void grille(float kind, float seed, vec2 p, vec2 size, vec3 n, vec3 px, out vec3 col, out float rough){
  bool lace = kind > 12.5, blank = size.x > 1.99 && lace;
  if (blank) size.x -= 2.0;
  float hx = size.x * 0.5, H = size.y, f = max(px.x, 1e-4);
  // The mesh and its bars.
  vec2 cell = lace ? vec2(0.066, 0.27) : vec2(0.056, 0.22), m = vec2(p.x + p.y, p.x - p.y) * 0.7071 / cell.x, mf = max(px.yz * 0.7071 / cell.x, 1e-4);
  float mesh = 1.0 - (1.0 - wire(m.x, cell.y, mf.x)) * (1.0 - wire(m.y, cell.y, mf.y));
  float a = (lace ? 0.27 : 0.22) * size.x, foot = (lace ? 0.2 : 0.14) * H, top = (lace ? 0.76 : 0.71) * H, rise = lace ? a * 0.5 : a * 0.95;
  float arch = archTo(p, a, top - rise, rise), bx = (lace ? 0.31 : 0.33) * size.x;
  if (blank) arch = 1.0;
  if (p.y > foot) mesh *= clamp(arch / f + 0.5, 0.0, 1.0);
  float bars = max(rod(hx - 0.02 - abs(p.x), 0.02, f), max(rod(p.y - 0.02, 0.02, f), rod(H - 0.02 - p.y, 0.02, f)));
  bars = max(bars, max(rod(abs(p.x) - bx, 0.012, f), max(rod(p.y - foot, 0.012, f), rod(p.y - (H - foot), 0.012, f))));
  if (!blank && p.y > foot) bars = max(bars, rod(arch, 0.013, f));
  if (lace) bars = max(bars, max(rod(abs(p.x) - bx - 0.07, 0.009, f), max(rod(p.y - foot + 0.07, 0.009, f), rod(p.y - (H - foot) - 0.07, 0.009, f))));
  // What the eye sees behind it: the niche, the arched window in its back wall, the reveal of that window.
  vec3 side = normalize(vec3(n.z, 0.0, -n.x)), eye = normalize(vW - cameraPosition);
  vec2 slope = vec2(dot(eye, side), eye.y) / max(-dot(eye, n), 0.1);
  float depth = lace ? 0.18 : 0.4;
  vec2 wall = vec2(slope.x > 0.0 ? hx : -hx, slope.y > 0.0 ? H : 0.0);
  vec2 way = (wall - p) / (slope + vec2(slope.x > 0.0 ? 1e-4 : -1e-4, slope.y > 0.0 ? 1e-4 : -1e-4));
  float hit = min(way.x, way.y);
  vec3 back; rough = 0.95; float seen = 0.0;
  if (blank) back = vec3(0.085, 0.07, 0.055);
  else if (hit < depth) back = (lace ? 0.4 : 1.0) * mix(vec3(0.36, 0.31, 0.235), vec3(0.17, 0.14, 0.105), hit / depth) * (way.y < way.x ? 0.25 : 0.8);
  else {
    vec2 q = p + slope * depth, g = q + slope * 0.11;
    float w = archTo(q, a * 0.98, top - rise, rise), v = archTo(g, a * 0.98, top - rise, rise);
    back = vec3(0.05, 0.041, 0.033);
    if (w < 0.0 && q.y > foot - 0.1) {
      if (v < 0.0 && g.y > foot - 0.1) {
        float pane = step(0.0, g.x), cloth = step(0.55, fract(seed * 7.3 + pane * 0.37));
        back = mix(vec3(0.02, 0.024, 0.032), vec3(0.10, 0.095, 0.08) * (0.75 + 0.25 * sin(g.x * 70.0)), cloth * step(g.y, top - rise));
        float frame = max(max(rod(g.x, 0.026, f), rod(g.y - top + rise, 0.028, f)), rod(v + 0.024, 0.028, f));
        back = mix(back, vec3(0.014, 0.012, 0.011), frame);
        rough = mix(0.08, 0.6, frame); seen = 1.0 - frame;
      } else back = vec3(0.21, 0.175, 0.12) * (lace ? 0.45 : 1.0);
    }
  }
  float cover = max(mesh, bars), old = 0.8 + 0.4 * nValue(vW.xy * 3.0 + vW.z * 2.0);
  vec3 metal = lace ? mix(vec3(0.27, 0.245, 0.22), vec3(0.36, 0.335, 0.31), bars) : mix(vec3(0.135, 0.118, 0.072), vec3(0.235, 0.205, 0.115), bars);
  col = mix(back, metal * old, cover);
  rough = mix(rough, 0.62, cover);
  #ifdef USE_FOG
  gGlow = vec3(1.0, 0.62, 0.3) * (1.0 - smoothstep(0.05, 0.6, uDay)) * step(0.62, seed) * mix(0.06, 0.85, seen) * (1.0 - cover);
  #endif
}`;

/**
 * Glazing of block F. Drawn on flat quads: dark bars between the panes, trees and sky mirrored in glass that is
 * never quite flat, and the ceiling lights of the storey behind it.
 */
const GLAZING = {
  bars: /* glsl */ `
    vec2 gId = floor(vMetre), gC = 0.5 - abs(fract(vMetre) - 0.5), gPx = fwidth(vMetre);
    vec2 gBar = (1.0 - smoothstep(vec2(0.022, 0.018), vec2(0.022, 0.018) + gPx, gC)) * clamp(0.05 / gPx, 0.0, 1.0);
    float bar = max(gBar.x, gBar.y), gHash = nHash(gId + 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.94 + 0.12 * gHash), vec3(0.022, 0.02, 0.018), bar);
    fRough = mix(roughness, 0.85, bar);`,
  /** Each pane hangs a hair out of true and bulges a little, so reflections break at the bars as in the photos. */
  normal: /* glsl */ `
    vec3 gFlat = inverseTransformDirection(normal, viewMatrix);
    vec3 gSide = normalize(vec3(gFlat.z, 0.0, -gFlat.x) + 1e-5);
    vec2 gTilt = (vec2(gHash, nHash(gId.yx + 7.5)) - 0.5) * 0.022 + (fract(vMetre) - 0.5) * 0.007;
    vec3 gWorld = normalize(gFlat + gSide * gTilt.x + vec3(0.0, gTilt.y, 0.0));
    normal = normalize((viewMatrix * vec4(gWorld, 0.0)).xyz);`,
  mirror: /* glsl */ `
    #if defined( RE_IndirectSpecular )
    {
      vec3 eye = normalize(vW - cameraPosition), ray = reflect(eye, gWorld);
      // Mirrored trees: the reflected ray meets a row of crowns some way in front of the wall.
      float ahead = max(dot(ray, gFlat), 0.02), trees = 0.0;
      for (int i = 0; i < 2; i++) {
        float away = 21.0 + 17.0 * float(i);
        vec3 hit = vW + ray * (away / ahead);
        float along = dot(hit, gSide) + 57.0 * float(i);
        float crown = 3.2 + 7.5 * smoothstep(0.3, 0.75, nValue(vec2(along * 0.105, 3.5))) + 2.6 * nValue(vec2(along * 0.42, 9.5))
          + 5.0 * (nFbm(vec2(along, hit.y) * 0.7) - 0.47) + 2.6 * (nFbm(vec2(hit.y, along) * 2.7) - 0.47);
        trees = max(trees, smoothstep(0.3, -0.3, hit.y - crown) * smoothstep(-0.6, 0.4, hit.y) * (1.0 - 0.3 * float(i)));
      }
      trees *= smoothstep(260.0, 60.0, 21.0 / ahead);
      radiance *= mix(vec3(1.0), vec3(0.13, 0.17, 0.12), trees * (1.0 - bar));
      // The room behind: a dark ceiling with rows of light panels.
      vec3 into = refract(eye, gFlat, 0.8);
      float rise = max(into.y, 0.02), up = 3.9 - mod(vW.y - 0.65, 3.9);
      vec3 roof = vW + into * (up / rise);
      vec2 floorPlan = vec2(dot(roof, gSide), -dot(roof - vW, gFlat)), room = floor(vec2(dot(vW, gSide) / 7.8, (vW.y - 0.65) / 3.9));
      vec2 cell = abs(fract(floorPlan / vec2(2.6, 2.4)) - 0.5) * vec2(2.6, 2.4), soft = fwidth(floorPlan) + 0.02;
      float panel = (1.0 - smoothstep(0.3, 0.3 + soft.x, cell.x)) * (1.0 - smoothstep(0.3, 0.3 + soft.y, cell.y)) * step(0.05, into.y);
      float used = step(0.5, nHash(room + 2.5)) * (1.0 - bar);
      panel *= exp(-floorPlan.y * 0.16) * used * clamp(0.5 / max(soft.x, soft.y), 0.0, 1.0);
      float night = 0.0;
      #ifdef USE_FOG
      night = 1.0 - smoothstep(0.05, 0.6, uDay);
      #endif
      totalEmissiveRadiance += vec3(1.0, 0.9, 0.72) * (panel * (0.022 + 0.9 * night) + night * used * (0.03 + 0.035 * fract((vW.y - 0.65) / 3.9)));
    }
    #endif`,
};

/** Key pattern on the teal tile bands of block F: a small bitmap, one bit per square. */
const KEY_BAND = /* glsl */ `
vec3 keyBand(vec3 teal, vec2 p){
  vec2 t = vec2(p.x / 0.25, (mod(2.11 - p.y, 3.9)) / 0.22);
  vec2 cell = vec2(fract(t.x) * 8.0, t.y * 9.0);
  int row = int(floor(cell.y)), bits = row == 1 ? 255 : row == 2 ? 128 : row == 3 ? 190 : row == 4 ? 162 : row == 5 ? 186 : row == 6 ? 130 : row == 7 ? 254 : 0;
  float on = float((bits >> int(7.0 - floor(cell.x))) & 1), px = max(fwidth(p.x), fwidth(p.y));
  return teal * mix(mix(0.5, 1.75, on), 1.05, smoothstep(0.014, 0.04, px));
}`;

/**
 * Behind every pane lies a plain room at night. No two are the same: some lamps are warm, some white, some
 * weak, and `dark` of all rooms are off.
 */
export function roomsBehind(s: Shader, dark: number): void {
  s.fragmentShader = s.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
          if (totalEmissiveRadiance.r > 0.0) {
            // Behind every lit pane lies a plain room, found by following the view ray: ceiling with lamps,
            // walls with a darker lower part, floor, and something that stands at the back.
            const vec3 L = vec3(5.2, 3.9, 5.0);
            vec3 lN = inverseTransformDirection(normalize(vNormal), viewMatrix), lT = normalize(vec3(-lN.z, 0.0, lN.x) + 1e-5);
            vec3 lD = normalize(vW - cameraPosition), lAt = vec3(dot(vW, lT), vW.y - 0.65, 0.0);
            vec2 lRoom = floor(lAt.xy / L.xy);
            lAt.xy -= lRoom * L.xy;
            lD = vec3(dot(lD, lT), lD.y, max(-dot(lD, lN), 0.04));
            lD.xy += vec2(lD.x < 0.0 ? -1e-4 : 1e-4, lD.y < 0.0 ? -1e-4 : 1e-4);
            vec3 lTo = (step(0.0, lD) * L - lAt) / lD;
            float lNear = min(lTo.x, min(lTo.y, lTo.z));
            vec3 lHit = lAt + lD * lNear;
            float lHow = nHash(lRoom + 3.5), lSeen = 0.5 + 0.28 * lHit.y / L.y;
            if (lNear == lTo.y) {
              vec2 lGrid = abs(fract(lHit.xz / vec2(1.73, 1.66)) - 0.5);
              lSeen = lD.y > 0.0 ? mix(0.62, 2.3, step(lGrid.x, 0.36) * step(lGrid.y, 0.13)) : 0.3;
            } else {
              lSeen *= mix(0.6, 1.0, smoothstep(1.15, 1.2, lHit.y)) * (lNear == lTo.x ? 0.82 : 1.0);
              float lShelf = floor(lHit.x / 1.04);
              if (lNear == lTo.z && lHit.y < 2.2 * nHash(vec2(lShelf, lRoom.x + 5.5))) lSeen *= 0.42;
            }
            totalEmissiveRadiance *= mix(vec3(1.05, 1.0, 0.95), vec3(0.72, 1.1, 2.1), step(0.62, nHash(lRoom + 9.5)))
              * (lHow < ${dark.toFixed(2)} ? 0.05 : 0.5 + 0.75 * lHow) * lSeen;
          }`,
  );
}

export function facadeMaterial(
  name: string,
  { patch, brick }: FacadeTools,
): THREE.MeshStandardMaterial | undefined {
  switch (name) {
    case 'block_brick':
    case 'brick_f': {
      const m = brick(),
        bright = name === 'brick_f';
      m.name = name;
      m.vertexColors = true;
      // A little warmer than the raw texture, as in the photos; block F is clearly orange-red.
      if (bright) m.color.setRGB(1.12, 0.8, 0.52);
      else m.color.setRGB(1.06, 0.86, 0.74);
      // The walls in the photos are calmer than the texture: pull single bricks towards the mean, from afar
      // almost all the way, where the eye sees clumps of light and dark bricks instead of bricks. The colour there
      // is a brown between pink and tan (red to green 1.15 to 1.46 in seven photos), not the texture's deep red.
      const weathered = m.onBeforeCompile;
      m.customProgramCacheKey = () => name;
      const calm = bright
        ? /* glsl */ `
          vec3 cMean = diffuse * textureLod(map, vMapUv, 7.0).rgb, cRaw = diffuseColor.rgb / diffuse, cLum = vec3(0.3, 0.6, 0.1);
          // Joints are grey, bricks are red or tan; the dark bricks of the other blocks are rare here.
          float cJoint = smoothstep(0.38, 0.55, cRaw.b / max(cRaw.r, 0.001));
          float cDark = 1.0 - smoothstep(0.4, 1.0, dot(diffuseColor.rgb, cLum) / max(dot(cMean, cLum), 0.001));
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, cMean, 0.4 * cDark), diffuse * cRaw * vec3(1.35, 1.7, 1.9), cJoint);`
        : /* glsl */ `
          float bFar = smoothstep(0.25, 1.2, fwidth(vMapUv.y) * 40.0);
          diffuseColor.rgb = mix(diffuse * textureLod(map, vMapUv, 11.0).rgb, diffuseColor.rgb, mix(0.95, 0.5, bFar));
          float bGrey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, bGrey * vec3(1.76, 0.77, 0.45), 0.7);
          // Weather: soot runs down from the parapet, dust and damp creep up from the ground, and salt blooms in pale clouds.
          float wAcross = vW.x * 0.71 + vW.z * 0.71 + (vW.x - vW.z) * 0.37;
          float wRun = smoothstep(0.42, 0.78, nFbm(vec2(wAcross * 2.1, vW.y * 0.13))) * smoothstep(3.0, 10.5, vW.y);
          float wFoot = 1.0 - smoothstep(0.1, 0.5 + 1.1 * nFbm(vec2(wAcross * 0.55, 3.7)), vW.y);
          float wSalt = smoothstep(0.6, 0.82, nFbm(vec2(wAcross, vW.y) * 0.62)) * (1.0 - smoothstep(4.0, 8.0, vW.y));
          diffuseColor.rgb *= 1.0 - 0.34 * wRun;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.085, 0.062), 0.42 * wFoot);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.34, 0.28), 0.2 * wSalt);`;
      m.onBeforeCompile = (q, renderer) => {
        weathered.call(m, q, renderer);
        washed(q);
        q.fragmentShader = q.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>${calm}`,
        );
        // Stepped window frames: about every second brick end is a tan or pale pink one.
        q.fragmentShader = q.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float eTone = vColor.b / max(vColor.r, 0.001); // 0.6: every second brick tan, 0.35: nearly all
          if (eTone < 0.8) {
            float eRow = vMapUv.y * 40.0, ePick = nHash(vec2(floor(eRow), floor((vW.x - vW.z) * 1.7)));
            float eFar = smoothstep(0.35, 1.0, fwidth(eRow)), eCut = eTone * 1.5 - 0.48;
            float eTan = mix(smoothstep(eCut, eCut + 0.08, ePick) * (0.6 + 0.4 * fract(ePick * 13.0)), 0.72 - 0.5 * eCut, eFar);
            vec3 eBrick = diffuseColor.rgb / vec3(1.0, 1.0, eTone);
            float eGrey = dot(eBrick, vec3(0.3, 0.6, 0.1));
            diffuseColor.rgb = mix(eBrick * vec3(1.12, 1.0, 1.0), mix(eBrick * vec3(1.7, 2.4, 2.2), eGrey * vec3(2.9, 1.95, 1.25), 0.55), eTan);
          }`,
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
        washed(s);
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
        washed(s);
        data(s);
        surface(
          s,
          PATTERNS + GRILLES,
          `vec3 pc, pm; float ppx, pKind = floor(vData.r * 16.0 + 0.5);
          vec3 gPx = vec3(max(fwidth(vMetre.x), fwidth(vMetre.y)), fwidth(vMetre.x + vMetre.y), fwidth(vMetre.x - vMetre.y));
          if (pKind > 11.5) {
            vec3 gFace = inverseTransformDirection(normalize(vNormal), viewMatrix);
            grille(pKind, clamp((vData.r * 16.0 - pKind) * 1.25 + 0.5, 0.0, 1.0), vec2(vMetre.x, 1.0 - vMetre.y), vData.gb * 4.0, gFace, gPx, diffuseColor.rgb, fRough);
          } else {
            pattern(pKind, vMetre, vData.b, pc, pm, ppx, fRough);
            diffuseColor.rgb = mix(pc, pm, smoothstep(0.3, 0.9, ppx)) * vData.g;
            // Blinds with a light behind them (cloth() in art/facade.py), brightest at the top.
            float bLit = fract(vData.b / 0.44 + 0.04);
            if (pKind > 9.5 && pKind < 10.5 && bLit > 0.15 && bLit < 0.5)
              gGlow = pc * vec3(1.0, 0.8, 0.5) * (1.0 - smoothstep(0.05, 0.6, uDay)) * (0.5 + 0.5 * nHash(floor(vW.xz * 0.4)));
          }`,
        );
        s.fragmentShader = s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;',
        );
        // Sun on glazed tiles shines, but never bleaches the blue to white.
        s.fragmentShader = s.fragmentShader.replace(
          '#ifdef USE_FOG\n  if (uDay < 0.6)',
          'reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.12));\n#ifdef USE_FOG\n  if (uDay < 0.6)',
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
          // Long push handle straight across the leaf, with a short post at each end.
          float side = abs(vMetre.x - leaf.x * 0.5) - leaf.x * 0.5 + 0.11;
          float pull = (1.0 - smoothstep(0.0, 0.005, side)) * (1.0 - smoothstep(0.018, 0.022, abs(vMetre.y - 1.08 + 0.03 * smoothstep(-0.04, -0.03, side))));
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
    case 'doorway_up':
      return new THREE.MeshStandardMaterial({
        name,
        color: 0x14110e,
        roughness: 1,
        envMapIntensity: 0.4,
      });
    case 'glass_lit': {
      // Same look as `glass` by day; its own name so the game can make these panes glow at night.
      const m = new THREE.MeshStandardMaterial({
        name,
        color: 0x0b1114,
        roughness: 0.06,
        metalness: 0.55,
        envMapIntensity: 1.5,
      });
      patch(m, 'powered', (s) => {
        roomsBehind(s, 0.12);
        powered(s);
      });
      return m;
    }
    case 'glass_green': {
      const m = new THREE.MeshStandardMaterial({
        name,
        roughness: 0.05,
        metalness: 0.92,
        envMapIntensity: 1.25,
      });
      m.color.setRGB(0.125, 0.16, 0.145);
      patch(m, 'glazing', (s) => {
        data(s);
        surface(s, '', GLAZING.bars);
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <metalnessmap_fragment>',
            '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - bar;',
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>\n${GLAZING.normal}`,
          )
          .replace(
            '#include <lights_fragment_maps>',
            `#include <lights_fragment_maps>\n${GLAZING.mirror}`,
          )
          // The sun in a pane shines, but does not bloom over half the front.
          .replace(
            '#include <lights_fragment_end>',
            '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(1.5));',
          );
      });
      return m;
    }
    case 'wall_f': {
      const m = new THREE.MeshStandardMaterial({
        name,
        roughness: 0.86,
        color: 0xf9f4ea,
        vertexColors: true,
      });
      patch(m, 'wall-f', (s) => {
        washed(s);
        s.vertexShader = s.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying vec2 vMetre;',
          )
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvMetre = uv;',
          );
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying vec2 vMetre;',
          )
          .replace('void main() {', `${KEY_BAND}\nvoid main() {`)
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (vColor.g > vColor.r * 2.0 && vColor.b < vColor.g * 1.2) diffuseColor.rgb = keyBand(diffuseColor.rgb, vMetre);
            else {
              // The pale walls are nearly white, as on the walking tour; darker paint keeps its colour.
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.985, 0.955) * max(diffuseColor.r, diffuseColor.g), 0.75 * smoothstep(0.35, 0.6, vColor.r));
              // Sponged plaster, rain streaks below the ledges and dust near the ground.
              float wAlong = vW.x + vW.z, wFar = smoothstep(9.0, 28.0, length(vW - cameraPosition));
              float wGrain = mix(nValue(vMetre * 31.0) * 0.6 + nValue(vMetre * 73.0) * 0.4, 0.5, wFar);
              float wStreak = smoothstep(0.52, 0.86, nFbm(vec2(wAlong * 2.1, vW.y * 0.13)));
              float wFoot = smoothstep(1.1, 0.0, vW.y + nValue(vec2(wAlong * 1.7, 4.0)) * 0.5);
              diffuseColor.rgb *= 0.93 + 0.14 * wGrain + (nFbm(vec2(wAlong, vW.y) * 0.42) - 0.47) * 0.13;
              diffuseColor.rgb *= vec3(1.0) - vec3(0.09, 0.105, 0.125) * wStreak - vec3(0.12, 0.15, 0.18) * wFoot;
            }`,
          );
      });
      return m;
    }
    case 'steel_f':
      return new THREE.MeshStandardMaterial({
        name,
        color: 0xc9c8c4,
        roughness: 0.3,
        metalness: 1,
        envMapIntensity: 1.2,
      });
    case 'dome_stone': {
      const m = new THREE.MeshStandardMaterial({ name, roughness: 0.78 });
      patch(m, 'dome-stone', (s) => {
        data(s);
        surface(
          s,
          '',
          `vec2 dt = vMetre / vec2(0.62, 0.42); dt.x += 0.5 * mod(floor(dt.y), 2.0);
          vec2 dc = 0.5 - abs(fract(dt) - 0.5);
          float dpx = max(fwidth(vMetre.x), fwidth(vMetre.y));
          float joint = (1.0 - smoothstep(0.0, 0.012 + dpx, min(dc.x * 0.62, dc.y * 0.42))) * (1.0 - smoothstep(0.02, 0.12, dpx));
          float dh = nHash(floor(dt));
          vec3 stone = mix(vec3(0.72, 0.58, 0.40), vec3(0.78, 0.66, 0.48), dh);
          // Hardly any stains: in the photos every facet is one clean, flat tone.
          stone *= 1.0 + (nFbm(vMetre * 1.4) - 0.47) * 0.12;
          stone *= 1.0 - 0.05 * smoothstep(0.5, 0.8, nFbm(vec2((vW.x - vW.z) * 1.8, vW.y * 0.2)));
          diffuseColor.rgb = stone * (1.0 - 0.16 * joint);`,
        );
      });
      return m;
    }
    default:
      return undefined;
  }
}
