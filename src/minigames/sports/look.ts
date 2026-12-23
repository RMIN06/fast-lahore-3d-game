import { DoubleSide, MeshStandardMaterial } from 'three';
import type {
  MeshStandardMaterialParameters,
  WebGLProgramParametersWithUniforms,
} from 'three';
import { air, NOISE_GLSL } from '../../realism/atmosphere';

// Surfaces of the sports equipment: small programs that draw leather, willow,
// pebbled rubber, strings and nets from the shape itself. Own work, no image
// files. Fine detail fades out before it gets smaller than a pixel.

const HELP = /* glsl */ `
varying vec3 vO; varying vec3 vOn;
${NOISE_GLSL}
/** Metres of the object that one pixel covers. */
float pixelSize() { return max(length(fwidth(vO)), 1e-6); }
vec3 bumped(vec3 n, float h) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  float det = dot(px, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
/** Share of a pixel covered by lines of width w (share of a cell), no shimmer. */
float cover(float x, float w) {
  float f = max(fwidth(x), 1e-4), a = x - 0.5 * f, b = x + 0.5 * f;
  return clamp((floor(b) * w + min(fract(b), w) - floor(a) * w - min(fract(a), w)) / f, 0.0, 1.0);
}
float n3(vec3 p) { return (nValue(p.xy) + nValue(p.yz + 7.3) + nValue(p.zx + 13.7)) / 3.0; }
`;

export interface LookCode {
  /** Changes diffuseColor; may set `rough` and `high` (height in metres). */
  map?: string;
  /** Extra declarations. */
  head?: string;
}

/** A standard material whose colour, shine and relief come from `code`. */
export function look(
  key: string,
  params: MeshStandardMaterialParameters,
  code: LookCode,
): MeshStandardMaterial {
  const m = new MeshStandardMaterial(params);
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, air);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vO; varying vec3 vOn;\n#ifdef GLOSSY\nattribute vec2 gloss; varying vec2 vGloss;\n#endif',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvO = position; vOn = normal;\n#ifdef GLOSSY\nvGloss = gloss;\n#endif',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n#ifdef GLOSSY\nvarying vec2 vGloss;\n#endif\n${HELP}\n${code.head ?? ''}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>\nfloat rough = roughness, high = 0.0;\n${code.map ?? ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = rough;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nif (high != 0.0) normal = bumped(normal, high);',
      );
  };
  m.customProgramCacheKey = () => `sport-${key}`;
  return m;
}

/** Plain parts of one thing in one draw: colour and shine per corner. */
export const paintLook = () => {
  const m = look(
    'paint',
    { vertexColors: true, roughness: 0.6 },
    { map: 'rough = vGloss.x;' },
  );
  m.defines = { ...m.defines, GLOSSY: '' };
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    compile.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = vGloss.y;',
    );
  };
  return m;
};

// ---------------------------------------------------------------- balls

/** Red leather, raised cream stitches round the equator, one side shinier. */
export const cricketBallLook = () =>
  look(
    'cricket-ball',
    { color: 0x7a0d10, roughness: 0.42 },
    {
      map: `
    vec3 p = normalize(vO);
    float px = pixelSize() / 0.036, fine = 1.0 - smoothstep(0.012, 0.05, px);
    float lat = asin(clamp(p.y, -1.0, 1.0)), lon = atan(p.z, p.x);
    float wear = nFbm(p.xz * 5.0 + p.y * 3.0);
    diffuseColor.rgb *= 0.78 + 0.45 * wear;
    rough = mix(0.62, 0.3, smoothstep(-0.2, 0.2, p.y)) + 0.12 * wear;
    // Six rows of stitches along the main seam.
    float a = abs(lat);
    float band = 1.0 - smoothstep(0.165, 0.19, a);
    float row = abs(fract(a / 0.056) - 0.5);
    float dash = abs(fract(lon * 13.0 + (lat > 0.0 ? 0.0 : 0.5) + floor(a / 0.056) * 0.33) - 0.5);
    float thread = smoothstep(0.42, 0.26, row) * smoothstep(0.44, 0.3, dash);
    float cream = band * mix(0.42, thread, fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.70, 0.55), cream * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.02, 0.02), (1.0 - smoothstep(0.004, 0.012 + px, a)) * 0.8);
    rough = mix(rough, 0.85, cream);
    // Sewn quarter on each half.
    float q = abs(lat > 0.0 ? p.x : p.z);
    diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.006, 0.014 + px, q)) * (1.0 - band);
    high = (band * 0.0006 + thread * band * 0.0006 + 0.00012 * n3(p * 60.0)) * fine;`,
    },
  );

/** White synthetic panels with charcoal pentagons and glued seams, scuffed. */
export const futsalBallLook = () =>
  look(
    'futsal-ball',
    { color: 0xe9e7e0, roughness: 0.48 },
    {
      head: `
    void panel(float d, float pent, inout vec3 best) {
      if (d > best.x) { best.y = best.x; best.x = d; best.z = pent; } else if (d > best.y) best.y = d;
    }`,
      map: `
    vec3 p = normalize(vO), q = abs(p);
    float px = pixelSize() / 0.101;
    const float G = 1.618034;
    const float A = 0.5257311 / 0.939; // pentagon faces lie a little further out
    const float B = 0.5773503 / 0.9148;
    vec3 best = vec3(-1.0);
    panel((q.y + G * q.z) * A, 1.0, best); panel((q.z + G * q.x) * A, 1.0, best); panel((q.x + G * q.y) * A, 1.0, best);
    panel((q.x + q.y + q.z) * B, 0.0, best);
    panel((q.x / G + G * q.z) * B, 0.0, best); panel((q.y / G + G * q.x) * B, 0.0, best); panel((q.z / G + G * q.y) * B, 0.0, best);
    panel((-q.x / G + G * q.z) * B, 0.0, best); panel((-q.y / G + G * q.x) * B, 0.0, best); panel((-q.z / G + G * q.y) * B, 0.0, best);
    float gap = best.x - best.y;
    float seam = 1.0 - smoothstep(0.008, 0.022 + px, gap);
    float scuff = nFbm(p.xy * 7.0 + p.z * 5.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.024, 0.032), best.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.28), smoothstep(0.52, 0.85, scuff) * 0.4);
    diffuseColor.rgb *= 1.0 - 0.55 * seam;
    rough = 0.4 + 0.3 * scuff;
    high = (smoothstep(0.0, 0.05, gap) * 0.0012 + n3(p * 90.0) * 0.00018) * (1.0 - smoothstep(0.02, 0.06, px));`,
    },
  );

/** Orange composite leather with pebbles and eight panels between black lines. */
export const basketballLook = () =>
  look(
    'basketball',
    { color: 0xb5521c, roughness: 0.62 },
    {
      map: `
    vec3 p = normalize(vO);
    float px = pixelSize() / 0.12, fine = 1.0 - smoothstep(0.004, 0.011, px);
    float bow = abs(abs(p.z) - (0.42 + 0.36 * p.y * p.y));
    float line = min(min(abs(p.x), abs(p.y)), bow / 1.05);
    float ink = 1.0 - smoothstep(0.017, 0.024 + px, line);
    vec2 g = vec2(atan(p.z, p.x) * 34.0, asin(clamp(p.y, -1.0, 1.0)) * 34.0);
    g.x *= max(0.25, sqrt(1.0 - p.y * p.y)); g.x += 0.5 * mod(floor(g.y), 2.0);
    float pebble = 1.0 - smoothstep(0.2, 0.46, length(fract(g) - 0.5));
    float wear = nFbm(p.xy * 6.0 + p.z * 4.0);
    diffuseColor.rgb *= (0.82 + 0.36 * wear) * mix(1.0, 0.8 + 0.3 * pebble, fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.015, 0.014), ink);
    rough = mix(0.55 + 0.2 * wear, 0.75, ink);
    high = (pebble * 0.0005 * (1.0 - ink) + (1.0 - ink) * 0.0009) * fine;`,
    },
  );

export const tableBallLook = () =>
  look(
    'table-ball',
    { color: 0xf3f1ea, roughness: 0.42 },
    {
      map: `
    vec3 p = normalize(vO);
    diffuseColor.rgb *= 1.0 - 0.14 * (1.0 - smoothstep(0.01, 0.03 + pixelSize() / 0.02, abs(p.y)));`,
    },
  );

// ---------------------------------------------------------------- wood, feathers, strings

/** Straight-grained pale willow with ball marks on the face and a dark splice. */
export const willowLook = () =>
  look(
    'willow',
    { color: 0xd9bd8c, roughness: 0.5 },
    {
      map: `
    float fine = 1.0 - smoothstep(0.0015, 0.006, pixelSize());
    float grain = abs(fract(vO.x * 105.0 + nFbm(vec2(vO.y * 2.2, vO.x * 9.0)) * 1.1) - 0.5) * 2.0;
    diffuseColor.rgb *= 0.9 + 0.2 * nFbm(vec2(vO.x * 26.0, vO.y * 2.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.26, 0.12), smoothstep(0.72, 1.0, grain) * 0.4 * fine);
    // Splice: a long V of cane going down into the blade.
    float v = (0.225 + 0.105 * (1.0 - abs(vO.x) / 0.018)) - vO.y;
    float cane = step(abs(vO.x), 0.018) * step(0.0, v);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.33, 0.17), cane * 0.65);
    if (vO.z > 0.0 && vOn.z > 0.5) {
      // Cherry marks where balls were hit, and a plain painted band.
      vec2 at = vO.xy * vec2(18.0, 15.0);
      float mark = smoothstep(0.62, 0.78, nFbm(at + 4.0)) * smoothstep(0.42, 0.55, vO.y) * smoothstep(0.76, 0.66, vO.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.10, 0.07), mark * 0.32);
    }
    float tape = smoothstep(0.330, 0.332, vO.y) * smoothstep(0.408, 0.406, vO.y);
    float stripe = step(0.352, vO.y) * step(vO.y, 0.386);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.03, 0.12, 0.17), vec3(0.72, 0.12, 0.05), stripe), tape * 0.94);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.20, 0.12), smoothstep(0.78, 0.80, vO.y) * 0.5);
    rough = mix(0.5, 0.35, tape);`,
    },
  );

/** Turned ash with varnish: stumps and bails. */
export const ashLook = () =>
  look(
    'ash',
    { color: 0xd8b77c, roughness: 0.38 },
    {
      map: `
    float a = atan(vO.z, vO.x);
    diffuseColor.rgb *= 0.84 + 0.3 * nFbm(vec2(a * 5.0, vO.y * 3.0)) ;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.29, 0.14), smoothstep(0.75, 1.0, abs(fract(a * 3.0 + vO.y * 0.7) - 0.5) * 2.0) * 0.25);
    rough = 0.34 + 0.2 * nFbm(vec2(a * 3.0, vO.y * 14.0));`,
    },
  );

/** Racket strings: a woven bed on one flat piece. */
export const stringLook = () => {
  const m = look(
    'strings',
    {
      color: 0xf2f0e6,
      roughness: 0.35,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    },
    {
      map: `
      float across = cover(vO.x / 0.0098 + 0.5, 0.085), along = cover(vO.y / 0.0098, 0.085);
      diffuseColor.a = max(across, along) + min(across, along) * 0.2;`,
    },
  );
  m.forceSinglePass = true;
  return m;
};

/** One goose feather per card: white vane, clear quill, slanting barbs. */
export const featherLook = () => {
  const m = look(
    'feather',
    { color: 0xf6f4ee, roughness: 0.75, side: DoubleSide, alphaTest: 0.5 },
    {
      head: 'varying vec2 vCard;',
      map: `
      vec2 c = vCard; // x −1…1 across, y 0…1 up
      float w = c.y < 0.36 ? 0.07 : (0.98 - 0.35 * smoothstep(0.75, 1.0, c.y)) * smoothstep(0.34, 0.5, c.y);
      if (abs(c.x) > w || (c.y > 0.93 && length(vec2(c.x * 0.8, (c.y - 0.93) / 0.07)) > 0.95)) discard;
      float barb = abs(fract((c.y - abs(c.x) * 0.16) * 34.0) - 0.5);
      diffuseColor.rgb *= 0.93 + 0.12 * barb;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.68, 0.55), 1.0 - smoothstep(0.03, 0.08, abs(c.x)));`,
    },
  );
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    compile.call(m, s, r);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 card; varying vec2 vCard;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCard = card;',
      );
  };
  return m;
};

// ---------------------------------------------------------------- nets, table, pads

/**
 * Net on a sheet with picture coordinates in metres. `turned` nets hang as
 * diamonds. `tape` is a band along the top (v from 0 downwards), white unless `tapeColor` says otherwise.
 */
export const netLook = (
  key: string,
  cell: number,
  wire: number,
  color: number,
  { turned = false, tape = 0, tapeColor = 'vec3(0.86, 0.85, 0.81)' } = {},
) => {
  const m = look(
    `net-${key}`,
    {
      color,
      roughness: 0.8,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      flatShading: true,
    },
    {
      map: `
      vec2 g = ${turned ? `vec2(vUv.x + vUv.y, vUv.x - vUv.y) * ${(0.7071 / cell).toFixed(3)}` : `vUv / ${cell.toFixed(4)}`};
      diffuseColor.a = max(cover(g.x, ${(wire / cell).toFixed(4)}), cover(g.y, ${(wire / cell).toFixed(4)}));
      ${
        tape
          ? `float edge = 1.0 - smoothstep(${tape.toFixed(3)} - fwidth(vUv.y), ${tape.toFixed(3)} + fwidth(vUv.y), vUv.y);
      diffuseColor.a = max(diffuseColor.a, edge);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${tapeColor} * (0.92 + 0.16 * nValue(vUv * 40.0)), edge);`
          : ''
      }`,
    },
  );
  m.defines = { ...m.defines, USE_UV: '' };
  m.forceSinglePass = true;
  return m;
};

/** Painted table top: matt blue with white lines and a little chalky wear. */
export const tableLook = () =>
  look(
    'table-top',
    { color: 0x123f74, roughness: 0.55 },
    {
      map: `
    vec2 h = vec2(1.37, 0.7625) - abs(vO.xz);
    float px = pixelSize();
    float edge = min(h.x, h.y);
    float line = max(1.0 - smoothstep(0.02 - px, 0.02 + px, edge), 1.0 - smoothstep(0.0015, 0.0015 + px, abs(vO.z)));
    float wear = nFbm(vO.xz * 3.0);
    diffuseColor.rgb *= 0.86 + 0.28 * wear;
    if (vOn.y > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.86), line * 0.94);
    rough = 0.42 + 0.25 * wear;`,
    },
  );

/** Pimpled rubber seen from the smooth side, printed with nothing. */
export const rubberLook = () =>
  look(
    'rubber',
    { vertexColors: true, roughness: 0.5 },
    {
      map: `rough = 0.38 + 0.25 * nFbm(vO.xy * 45.0);
    diffuseColor.rgb *= 0.86 + 0.3 * nFbm(vO.xy * 28.0 + 3.0);`,
    },
  );

/** White canvas over foam: batting pads and gloves. */
export const canvasLook = () =>
  look(
    'canvas',
    { vertexColors: true, roughness: 0.82 },
    {
      map: `
    float w = nFbm(vO.xy * 22.0) ;
    diffuseColor.rgb *= 0.84 + 0.26 * w;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.30, 0.18), smoothstep(0.55, 0.85, w) * 0.18);`,
    },
  );
