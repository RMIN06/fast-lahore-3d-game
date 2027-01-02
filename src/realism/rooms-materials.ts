import * as THREE from 'three';
import { air, NOISE_GLSL } from './atmosphere';
import { sharedMaterial } from './world';
import { ROOM_STYLES } from './rooms-style';
import type { Levels } from './rooms-light';
import { colourPicture } from './pictures';

/**
 * Shaders of the room shells. They carry their own light (baked per vertex, see
 * rooms-light.ts), so a whole floor of a block costs no real-time lights at all:
 *  - corners and skirtings darken with the exact distance to the next wall;
 *  - polished floors reflect a computed room: ceiling lights, walls and windows at
 *    their true positions, without a mirror pass or an image per room;
 *  - sun patches fall through the same window rule the walls are built from.
 * Main thread only (WebGL).
 */

/** Live values, shared by all room materials; written by `setRoomLevels`. */
export const roomUniforms = {
  uPanel: { value: new THREE.Color(1, 1, 1) },
  uDayL: { value: new THREE.Color(1, 1, 1) },
  uSunL: { value: new THREE.Color(0, 0, 0) },
  uEmit: { value: 2.5 },
  uOutside: { value: 1 },
  /** World x, y, z and strength of soft shadows under people. */
  uFeet: {
    value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -1000, 0, 0)),
  },
  /** Above 0 the torch of atmosphere.ts lights walls, floors and ceilings too. */
  uTorchIn: { value: 0 },
};
const FEET = roomUniforms.uFeet.value.length;

/** `seen` = share of the light that reaches the viewer's eye, see `seenFromOutside`. */
export function setRoomLevels(l: Levels, seen = 1): void {
  const lamps = l.panel * seen;
  roomUniforms.uPanel.value.setRGB(1, 0.985, 0.955).multiplyScalar(lamps);
  roomUniforms.uDayL.value.setRGB(...l.day).multiplyScalar(seen);
  roomUniforms.uSunL.value.setRGB(...l.sun).multiplyScalar(seen);
  roomUniforms.uEmit.value = l.emit * seen;
  roomUniforms.uOutside.value = l.outside;
}

// ---- Style tables as uniform arrays; vertices carry the row number ----

const index = (table: object) =>
  new Map(Object.keys(table).map((name, i) => [name, i]));
const wallRow = index(ROOM_STYLES.walls),
  lightRow = index(ROOM_STYLES.lights),
  windowRow = index(ROOM_STYLES.windows);
const rowOf = (map: Map<string, number>, name: string) => {
  const i = map.get(name);
  if (i === undefined) throw new Error(`Unknown room style ${name}`);
  return i;
};
export const wallIndex = (name: string) => rowOf(wallRow, name);
export const lightIndex = (name: string) => rowOf(lightRow, name);
export const windowIndex = (name: string) => rowOf(windowRow, name);
/** Rows after the wall styles in the data: tile frieze and plain white soffits. */
export const FRIEZE = wallRow.size;
export const SOFFIT = wallRow.size + 1;

const WALL_TYPES = { paint: 0, ceramic: 1, fabric: 2, flowers: 4 } as const;
const rgb = (hex: string, w = 0) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector4(c.r, c.g, c.b, w);
};
const walls = Object.values(ROOM_STYLES.walls),
  lights = Object.values(ROOM_STYLES.lights),
  windows = Object.values(ROOM_STYLES.windows);
const tables = {
  uWallUp: {
    value: [
      ...walls.map((w) => rgb(w.upper, WALL_TYPES[w.type])),
      rgb('#1a93a8', 3),
      rgb('#ecebe6', 0),
    ],
  },
  uWallLow: {
    value: [
      ...walls.map((w) => rgb(w.lower, w.dado)),
      rgb('#0d2f55', 0),
      rgb('#ecebe6', 0),
    ],
  },
  uLampA: {
    value: lights.map((l) => new THREE.Vector4(...l.pitch, ...l.half)),
  },
  uLampB: {
    value: lights.map(
      (l) => new THREE.Vector4(...l.offset, l.round ? 1 : 0, 0),
    ),
  },
  uLampC: { value: lights.map((l) => rgb(l.tint)) },
  uWin: {
    value: windows.map(
      (w) => new THREE.Vector4(w.pitch, w.width, w.sill, w.head),
    ),
  },
  uWinB: { value: windows.map((w) => new THREE.Vector2(w.bars, w.depth)) },
};
const TABLE_GLSL = `
uniform vec4 uWallUp[${walls.length + 2}]; uniform vec4 uWallLow[${walls.length + 2}];
uniform vec4 uLampA[${lights.length}]; uniform vec4 uLampB[${lights.length}]; uniform vec4 uLampC[${lights.length}];
uniform vec4 uWin[${windows.length}]; uniform vec2 uWinB[${windows.length}];`;

const LIGHT_GLSL = `
uniform vec3 uPanel, uDayL, uSunL; uniform float uEmit, uOutside;
varying vec2 vLight;
uniform vec4 uTorch, uTorchDir; uniform float uTorchIn;
vec3 torchIn() {
  vec3 t = uTorch.xyz - vWorld; float d2 = dot(t, t);
  t *= inversesqrt(d2 + 1e-4);
  float aim = dot(-t, uTorchDir.xyz);
  float cone = smoothstep(uTorchDir.w, uTorchDir.w + 0.09, aim) * 0.75 + smoothstep(0.955, 0.992, aim) * 0.6 + smoothstep(0.2, 0.9, aim) * 0.05;
  float face = abs(dot(normalize(cross(dFdx(vWorld), dFdy(vWorld))), t));
  return vec3(0.92, 0.97, 1.0) * uTorch.w * uTorchIn * cone * (face * 0.9 + 0.1) / (1.0 + d2 * 0.028);
}
vec3 lit() { return uPanel * vLight.x + uDayL * vLight.y + (uTorchIn > 0.0 ? torchIn() : vec3(0.0)); }
float corner(float d, float r) { return 1.0 - 0.3 * exp(-max(d, 0.0) / r) - 0.16 * exp(-max(d, 0.0) / (r * 0.18)); }
float falling(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }
// Mirror strength at a flat angle. pow() of a negative number is undefined, and rounding can put c just above 1.
float grazing(float c) { return pow(max(1.0 - c, 0.0), 5.0); }
`;

/** Ceiling lights and windows as functions of the position in the room (twins of rooms-plan.ts). */
const PATTERN_GLSL = `
float lampMask(vec2 p, vec2 size, int id, float blur) {
  vec4 a = uLampA[id], b = uLampB[id];
  vec2 q = p - 0.5 * size - b.xy, k = floor(q / a.xy + 0.5), d = abs(q - k * a.xy);
  vec2 inside = step(abs(k * a.xy + b.xy) + a.zw, 0.5 * size - 0.2);
  float m;
  if (b.z > 0.5) m = falling(a.z - blur, a.z + blur, length(d));
  else m = falling(a.z - blur, a.z + blur, d.x) * falling(a.w - blur, a.w + blur, d.y);
  return m * inside.x * inside.y * min(1.0, (a.z * a.w) / (blur * blur) + 0.12);
}
float windowMask(float s, float L, float y, int id, float clear, float blur, float bars) {
  vec4 w = uWin[id];
  float zone = 0.5 * (L - clear), wide = min(w.y, zone - 0.4);
  if (wide < 0.6) return 0.0;
  float n = max(1.0, floor(zone / w.x)), seg = zone / n, m = min(s, L - s);
  if (m > zone || m < 0.0) return 0.0;
  float c = mod(m, seg) - 0.5 * seg, pane = wide / uWinB[id].x;
  float r = falling(0.5 * wide - blur, 0.5 * wide + blur, abs(c)) * smoothstep(w.z - blur, w.z + blur, y) * falling(w.w - blur, w.w + blur, y);
  float bar = abs(mod(c + 0.5 * wide + 0.5 * pane, pane) - 0.5 * pane);
  return r * (1.0 - bars * falling(0.03, 0.03 + blur * 1.6, bar) * step(1.5, uWinB[id].x));
}
`;

const VERTEX = `
attribute vec4 aBox, aInfo, aMore; attribute vec2 aLight;
varying vec4 vBox; varying vec2 vLight; varying vec3 vP, vN, vEye, vWorld;
flat varying vec4 vInfo, vMore; flat varying vec3 vSun;
uniform vec3 uSunDir;
void main() {
  vP = position; vN = normal; vBox = aBox; vInfo = aInfo; vMore = aMore; vLight = aLight;
  #ifdef USE_INSTANCING
    vP = (instanceMatrix * vec4(position, 1.0)).xyz;
  #endif
  vec4 w = modelMatrix * vec4(vP, 1.0);
  vWorld = w.xyz;
  mat3 back = transpose(mat3(modelMatrix));
  vEye = back * (cameraPosition - modelMatrix[3].xyz);
  vSun = back * uSunDir;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HEAD = `
varying vec4 vBox; varying vec3 vP, vN, vEye, vWorld;
flat varying vec4 vInfo, vMore; flat varying vec3 vSun;
uniform vec3 uHorizon; uniform float uDay;
${TABLE_GLSL}
${LIGHT_GLSL}
`;
const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function texture(name: string, colour: boolean, aniso: number): THREE.Texture {
  const t = colourPicture(`room-${name}`, aniso);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const make = (
  name: string,
  fragment: string,
  uniforms: Record<string, THREE.IUniform>,
  extra: Partial<THREE.ShaderMaterialParameters> = {},
) => {
  const m = new THREE.ShaderMaterial({
    name: `room-${name}`,
    vertexShader: VERTEX,
    fragmentShader: fragment,
    uniforms: {
      ...roomUniforms,
      ...tables,
      uSunDir: air.uSunDir,
      uHorizon: air.uHorizon,
      uMiddle: air.uMiddle,
      uZenith: air.uZenith,
      uSunColor: air.uSunColor,
      uDay: air.uDay,
      uTorch: air.uTorch,
      uTorchDir: air.uTorchDir,
      ...uniforms,
    },
    ...extra,
  });
  // The default hook of the outdoor haze must not touch these.
  m.onBeforeCompile = () => {};
  return m;
};

const FLOOR = `
uniform sampler2D uTex, uGrunge;
uniform int uType; uniform vec2 uSize; uniform float uGloss, uStar;
uniform vec3 uColor, uJoint, uLineColor, uStripColor; uniform vec4 uLines; uniform vec2 uStrip;
uniform vec4 uFeet[${FEET}];
// Marble: share of darker tiles, distance of the stepped border, spacing of the diamonds.
uniform vec3 uMarble, uDark, uTicks;
// Length of the inlaid rectangles; crossings of the two side lines: spacing, distance from the wall.
uniform vec3 uRows;
float outside(vec2 c, vec2 h) { vec2 q = abs(c) - h; return max(q.x, q.y); }
${HEAD}
${PATTERN_GLSL}
${NOISE_GLSL}
const float SIDES_ON[4] = float[4](1.0, 2.0, 4.0, 8.0);
bool hasSide(float mask, int i) { return mod(floor(mask / SIDES_ON[i]), 2.0) > 0.5; }
void main() {
  vec2 p = vBox.xy, size = vBox.zw, uv = vP.xz;
  float mask = vInfo.x, H = vMore.x, clear = vMore.y; int win = int(vInfo.y), lamp = int(vInfo.z), wall = int(vInfo.w), front = int(vMore.z);
  vec4 g = texture2D(uGrunge, uv / 3.1), far = texture2D(uGrunge, uv.yx / 11.7);
  vec3 col = uColor; vec2 tilt = vec2(0.0); float gloss = uGloss;
  float cs = cos(uSize.y), sn = sin(uSize.y);
  vec2 q = mat2(cs, -sn, sn, cs) * (uType == 0 ? p - 0.5 * size : uv) / uSize.x, id = floor(q), f = fract(q);
  vec2 fw = fwidth(q);
  vec2 e = min(f, 1.0 - f) * uSize.x;
  if (uType == 0) {
    float h = nHash(id * 0.37 + 3.1);
    col *= 0.955 + 0.07 * h + 0.1 * (far.g - 0.5) + 0.05 * (texture2D(uGrunge, uv / 1.3 + h * 7.0).g - 0.5);
    if (uMarble.x > 0.0) {
      // Polished marble: every tile its own shade, soft clouds and thin veins, some tiles brown.
      float k = nHash(id * 0.53 + 17.3);
      col = mix(col, uDark, step(k, uMarble.x)) * mix(vec3(1.03, 1.0, 0.95), vec3(0.94, 0.95, 0.98), h * 0.7);
      vec4 vein = texture2D(uGrunge, (uv + h * 5.0) * vec2(0.55, 0.21));
      col *= 1.0 + 0.2 * (vein.g - 0.5) - 0.12 * smoothstep(0.55, 0.75, vein.r);
    }
    float line = falling(0.0016, 0.0016 + max(fw.x, fw.y) * uSize.x * 0.9, min(e.x, e.y));
    col = mix(col, uJoint, line * 0.8 * falling(0.05, 0.4, max(fw.x, fw.y)));
    tilt = (vec2(h, nHash(id * 0.71 + 9.7)) - 0.5) * 0.011;
    gloss *= 1.0 - 0.7 * line;
  } else if (uType == 1) {
    col *= texture2D(uTex, uv / uSize.x).rgb * (1.0 + 0.16 * (far.g - 0.5));
    vec2 t = abs(fract(uv / 1.5) - 0.5) * 1.5;
    float strip = falling(0.003, 0.003 + fwidth(uv.x) + fwidth(uv.y), 0.75 - max(t.x, t.y));
    col = mix(col, uJoint, strip * 0.6);
    tilt = (g.rg - 0.5) * 0.006;
  } else if (uType == 2) {
    float pile = texture2D(uGrunge, uv * 1.7).r - 0.5 + (texture2D(uGrunge, uv.yx * 0.6).r - 0.5) * 0.7;
    col *= 0.92 + pile * 1.1 + 0.3 * (far.g - 0.5);
  } else {
    col *= 0.82 + 0.5 * (g.g - 0.35) + 0.22 * (far.g - 0.5) + 0.12 * (g.r - 0.5);
    col = mix(col, col * 0.55, smoothstep(0.35, 0.95, far.b * 1.4) * 0.7);
    float line = falling(0.006, 0.02, min(e.x, e.y));
    col = mix(col, uJoint, line * 0.7);
  }
  // Inlay lines follow the walls; a star marks the middle of a hall.
  vec2 rim = min(p, size - p); float d = min(rim.x, rim.y), fine = fwidth(d) + 0.001;
  float line = 0.0;
  // Sides without a wall (a corridor running into the hall) have no edge to darken.
  vec4 edge = vec4(p.x, size.x - p.x, p.y, size.y - p.y);
  for (int i = 0; i < 4; i++) if (hasSide(vMore.w, i)) edge[i] += 50.0;
  // A hall behind a glass front: the glass is an edge too. It stands clear metres from the start of the shared space.
  if (front == 0 && clear > 0.0) edge.x = p.x - clear;
  d = min(min(edge.x, edge.y), min(edge.z, edge.w));
  if (uRows.x > 0.0) {
    // Closed rectangles one after the other, the same distance apart as from the wall.
    bool turn = size.y > size.x; float L = turn ? size.y : size.x, s = turn ? p.y : p.x, n = max(1.0, floor(L / uRows.x + 0.5));
    float k = mod(s, L / n); d = min(turn ? min(edge.x, edge.y) : min(edge.z, edge.w), min(k, L / n - k) + 0.1);
  }
  if (uLines.y > 0.0) {
    // A width of 0 means no second line or no strip, not a hairline at the wall.
    line = falling(uLines.y * 0.5, uLines.y * 0.5 + fine, abs(d - uLines.x)) + falling(uLines.w * 0.5, uLines.w * 0.5 + fine, abs(d - uLines.z)) * step(0.001, uLines.w);
    float strip = falling(uStrip.y * 0.5, uStrip.y * 0.5 + fine, abs(d - uStrip.x)) * step(0.001, uStrip.y);
    col = mix(col, uStripColor * (0.9 + 0.2 * g.g), strip);
  }
  if (uStar > 0.0) {
    vec2 c = p - 0.5 * size;
    float a = max(abs(c.x), abs(c.y)), b = (abs(c.x) + abs(c.y)) * 0.7071;
    float s1 = min(a, b) - uStar, s2 = max(a, b) - uStar * 0.62, s3 = min(a, b) - uStar * 1.12;
    float w = 0.04;
    line = max(line, max(falling(w, w + fine, abs(s1)), max(falling(w, w + fine, abs(s2)), falling(w * 0.6, w * 0.6 + fine, abs(s3)))));
  }
  if (uMarble.y > 0.0) {
    // Three overlapping rectangles make a border that steps in at the corners.
    vec2 c = p - 0.5 * size, h = 0.5 * size - uMarble.y; const float s = 0.62;
    float d1 = min(outside(c, h - vec2(0.0, 2.0 * s)), min(outside(c, h - s), outside(c, h - vec2(2.0 * s, 0.0))));
    line = max(line, falling(0.045, 0.045 + fine, abs(d1)));
    // Two linked squares outside every corner of it.
    vec2 q = abs(c) - (h - 0.12);
    float a = abs(outside(q + 0.14, vec2(0.25))), b = abs(outside(q - 0.14, vec2(0.25)));
    line = max(line, falling(0.03, 0.03 + fine, min(a, b)));
  }
  if (uMarble.z > 0.0) {
    vec2 c = p - 0.5 * size; if (size.y > size.x) c = c.yx;
    float t = abs(mod(c.x, uMarble.z) - 0.5 * uMarble.z), o = (t + abs(c.y)) * 0.7071;
    line = max(line, falling(0.035, 0.035 + fine, abs(o - 0.4)));
    line = max(line, falling(0.02, 0.02 + fine, abs(c.y)) * step(0.4, o));
  }
  if (uRows.y > 0.0) {
    bool turn = size.y > size.x; vec2 c = turn ? p.yx - 0.5 * size.yx : p - 0.5 * size; float L = turn ? size.y : size.x;
    float n = max(1.0, floor(L / uRows.y)), t = abs(mod(c.x + 0.5 * L, L / n) - 0.5 * L / n), h = 0.5 * (turn ? size.x : size.y) - uRows.z;
    float o = abs(abs(c.y) - min(h, t)) * (t < h ? 0.7071 : 1.0);
    line = max(line, falling(0.035, 0.035 + fine, o));
  }
  if (uTicks.x > 0.0) {
    bool turn = size.y > size.x; vec2 c = turn ? p.yx : p; float across = turn ? size.x : size.y;
    float w = min(c.y, across - c.y), t = abs(mod(c.x, uTicks.x) - 0.5 * uTicks.x);
    line = max(line, falling(0.025, 0.025 + fine, t) * step(uTicks.y, w) * step(w, uTicks.y + uTicks.z));
    // Every tenth one runs right across.
    float far10 = abs(mod(c.x, uTicks.x * 10.0) - 0.5 * uTicks.x);
    line = max(line, falling(0.03, 0.03 + fine, far10));
  }
  col = mix(col, uLineColor, min(line, 1.0) * 0.94);

  // Wear: dull traffic and dirt gathered along the walls.
  float dirt = falling(0.0, 0.5, d) * (0.35 + 0.5 * g.g);
  col *= 1.0 - 0.22 * dirt;
  gloss *= 1.0 - 0.35 * smoothstep(0.45, 0.8, far.g) - 0.25 * g.b;

  float shade = corner(edge.x, 0.32) * corner(edge.y, 0.32) * corner(edge.z, 0.32) * corner(edge.w, 0.32);
  for (int i = 0; i < ${FEET}; i++) {
    vec3 o = vWorld - uFeet[i].xyz;
    if (abs(o.y) < 0.4) { float r2 = dot(o.xz, o.xz); shade *= 1.0 - uFeet[i].w * (0.42 * exp(-r2 / 0.05) + 0.22 * exp(-r2 / 0.3)); }
  }
  vec3 light = lit() * shade;

  // Sun through the windows of this room.
  if (mask > 0.5 && uSunL.r > 0.01 && vSun.y > 0.05) {
    float sun = 0.0;
    for (int i = 0; i < 4; i++) {
      if (!hasSide(mask, i)) continue;
      bool x = i < 2; float dir = x ? vSun.x : vSun.z, gap = i == 0 ? p.x : i == 1 ? size.x - p.x : i == 2 ? p.y : size.y - p.y;
      float go = (i == 0 || i == 2) ? -dir : dir;
      if (go < 0.02) continue;
      float t = gap / go, t2 = (gap + uWinB[win].y) / go, L = x ? size.y : size.x, s = x ? p.y : p.x, k = x ? vSun.z : vSun.x, c = i + 1 == front ? clear : 0.0;
      sun += windowMask(s + k * t, L, t * vSun.y, win, c, 0.02 + 0.012 * t, 0.0) * windowMask(s + k * t2, L, t2 * vSun.y, win, c, 0.02 + 0.012 * t, 1.0);
    }
    light += uSunL * sun;
  }
  vec3 outc = col * light;

  if (gloss > 0.01) {
    vec3 v = normalize(vP - vEye);
    vec3 r = reflect(v, normalize(vec3(tilt.x, 1.0, tilt.y)));
    float up = max(r.y, 0.004);
    float tc = H / up, tx = (r.x > 0.0 ? size.x - p.x : p.x) / max(abs(r.x), 1e-4), tz = (r.z > 0.0 ? size.y - p.y : p.y) / max(abs(r.z), 1e-4);
    float rough = uType == 0 ? 0.012 : uType == 1 ? 0.035 : 0.12;
    vec3 seen; vec3 dim = uPanel * 0.42 + uDayL * (0.12 + 0.3 * vLight.y);
    if (tc < min(tx, tz)) {
      vec2 hit = p + r.xz * tc;
      seen = vec3(0.8) * dim + uLampC[lamp].rgb * uEmit * lampMask(hit, size, lamp, 0.02 + rough * tc);
    } else {
      bool x = tx < tz; float t = min(tx, tz), y = r.y * t, L = x ? size.y : size.x, s = x ? p.y + r.z * t : p.x + r.x * t;
      int side = x ? (r.x > 0.0 ? 1 : 0) : (r.z > 0.0 ? 3 : 2);
      float b = 0.02 + rough * t;
      seen = mix(uWallLow[wall].rgb, uWallUp[wall].rgb, smoothstep(uWallLow[wall].w - b, uWallLow[wall].w + b, y)) * dim * 1.25;
      if (hasSide(mask, side)) seen = mix(seen, (uHorizon * 0.7 + 0.3) * uDay * 1.5, windowMask(s, L, y, win, side + 1 == front ? clear : 0.0, b, 1.0));
    }
    float fres = 0.035 + 0.75 * grazing(clamp(-v.y, 0.0, 1.0));
    outc = mix(outc, seen, fres * gloss * (uType == 0 ? 1.0 : 0.8) * mix(1.0, shade, 0.5));
  }
  gl_FragColor = vec4(outc, 1.0);
  ${TAIL}
}`;

const CEILING = `
uniform sampler2D uTex, uGrunge; uniform vec3 uTint;
${HEAD}
${PATTERN_GLSL}
${NOISE_GLSL}
void main() {
  vec2 p = vBox.xy, size = vBox.zw; int lamp = int(vInfo.z); float kind = vMore.z;
  vec4 edge = vec4(p.x, size.x - p.x, p.y, size.y - p.y);
  for (int i = 0; i < 4; i++) if (mod(floor(vMore.w / float(1 << i)), 2.0) > 0.5) edge[i] += 50.0;
  float shade = corner(edge.x, 0.3) * corner(edge.y, 0.3) * corner(edge.z, 0.3) * corner(edge.w, 0.3);
  float px = fwidth(p.x) + fwidth(p.y);
  vec3 col = uTint; float lampOn;
  vec2 q = (p - 0.5 * size) / 0.6, id = floor(q), f = fract(q);
  vec2 e = min(f, 1.0 - f) * 0.6;
  if (kind < 0.5) {
    // Mineral-fibre tiles in a white metal grid.
    float h = nHash(id * 0.31 + 5.3);
    vec2 turn = h > 0.5 ? f.yx : f;
    col *= texture2D(uTex, turn * 0.5 + 0.5 * floor(vec2(h * 4.0, h * 2.0))).r * (0.985 + 0.05 * h);
    // A few tiles carry an old water mark.
    if (nHash(id * 0.77 + 1.9) > 0.985) {
      float ring = length(f - 0.5 - 0.25 * (vec2(h, fract(h * 7.0)) - 0.5)) + 0.3 * (texture2D(uGrunge, p / 1.7).g - 0.5);
      col = mix(col, col * vec3(0.86, 0.76, 0.6), falling(0.24, 0.3, ring) * (0.35 + 0.65 * smoothstep(0.16, 0.28, ring)));
    }
    float rim = min(e.x, e.y);
    float bar = falling(0.012, 0.012 + px, rim), gap = falling(0.016, 0.016 + px * 1.5, rim) - bar;
    float calm = falling(0.12, 0.5, px / 0.6);
    col = mix(col, vec3(0.8, 0.81, 0.8), bar * calm) * (1.0 - 0.45 * max(gap, 0.0) * calm);
    lampOn = lampMask(p, size, lamp, 0.004 + px * 0.5) * (1.0 - bar);
    // One lamp in thirty is tired.
    lampOn *= nHash(floor((p - 0.5 * size - uLampB[lamp].xy) / uLampA[lamp].xy + 0.5) * 0.53 + 2.2) > 0.967 ? 0.35 : 1.0;
  } else {
    float cloud = texture2D(uGrunge, p / 5.3).g - 0.5;
    if (kind > 2.5 && kind < 3.5) col = vec3(0.6, 0.595, 0.575) * (0.95 + 0.5 * cloud + 0.2 * (texture2D(uGrunge, p / 1.1).r - 0.5)) * (1.0 - 0.18 * falling(0.004, 0.004 + px, abs(fract(p.y / 1.22) - 0.5) * 1.22));
    else col *= 1.0 + 0.07 * cloud;
    lampOn = lampMask(p, size, lamp, 0.004 + px * 0.5);
    // Trim ring and glow round a downlight.
    if (uLampB[lamp].z > 0.5) {
      float ring = lampMask(p, size, lamp, 0.03 + px * 0.5);
      col = mix(col, vec3(0.62), clamp(ring * 1.6 - lampOn, 0.0, 1.0) * 0.5);
      shade += 0.28 * lampMask(p, size, lamp, 0.26);
    }
  }
  if (kind > 3.5 && kind < 4.5) {
    // Along both long walls: a row of small lamps, then a black groove.
    bool turn = size.y > size.x; float w = turn ? min(edge.x, edge.y) : min(edge.z, edge.w), s = turn ? p.y : p.x;
    col *= 1.0 - 0.9 * falling(0.035, 0.035 + px, abs(w - 0.62));
    float dot2 = length(vec2(mod(s, 1.8) - 0.9, w - 0.34));
    lampOn = max(lampOn, falling(0.05, 0.05 + px, dot2));
    shade += 0.25 * falling(0.05, 0.3, dot2);
  }
  vec3 outc = col * lit() * shade;
  outc = mix(outc, uLampC[lamp].rgb * uEmit, clamp(lampOn, 0.0, 1.0));
  gl_FragColor = vec4(outc, 1.0);
  ${TAIL}
}`;

const WALL = `
uniform sampler2D uGrunge, uWood;
${HEAD}
${NOISE_GLSL}
void main() {
  // s along the wall, h above the floor, wall length, room height.
  float s = vBox.x, h = vBox.y, L = vBox.z, H = vBox.w; int id = int(vInfo.x); float seed = vInfo.y;
  vec4 up = uWallUp[id], low = uWallLow[id];
  vec2 uv = vec2(s + seed * 3.7, h);
  vec4 g = texture2D(uGrunge, uv / 1.6), far = texture2D(uGrunge, uv / 7.9 + seed);
  float px = fwidth(s) + fwidth(h), gloss = 0.0; vec3 col;
  float shade = corner(s, 0.28) * corner(L - s, 0.28) * corner(h, 0.24) * corner(H - h, 0.26);
  if (up.w < 0.5) {
    float edge = low.w + 0.004 * (g.r - 0.5);
    float lower = low.w > 0.0 ? falling(edge - 0.001, edge + 0.001 + px * 0.7, h) : 0.0;
    col = mix(up.rgb, low.rgb, lower);
    // Roller texture, uneven paint, hand marks at door height, shoe scuffs near the floor.
    col *= 1.0 + 0.05 * (g.r - 0.5) + 0.09 * (far.g - 0.5);
    float z = (h - 1.15) / 0.35, hands = exp(-z * z) * smoothstep(0.5, 0.85, far.g) * (1.0 - lower);
    float feet = falling(0.05, 0.42, h) * smoothstep(0.12, 0.6, g.b + 0.4 * far.b);
    col *= 1.0 - 0.1 * hands - 0.3 * feet - 0.12 * smoothstep(0.35, 0.9, g.b) * lower;
    // Chipped paint on the outer corners.
    float chip = falling(0.0, 0.05, min(s, L - s)) * smoothstep(0.58, 0.66, g.g) * falling(0.8, 1.7, h);
    col = mix(col, vec3(0.62, 0.59, 0.53), chip * 0.7 * step(vMore.x, 0.5));
    gloss = 0.35 * lower;
  } else if (up.w < 1.5) {
    // Glazed tiles 0.3 x 0.6 m with a dark band.
    vec2 q = vec2(s / 0.3, h / 0.6), f = fract(q), cell = floor(q), e = min(f, 1.0 - f) * vec2(0.3, 0.6);
    col = h < low.w ? low.rgb : up.rgb;
    col = mix(col, vec3(0.1, 0.2, 0.27), falling(0.035, 0.035 + px, abs(h - low.w)));
    col *= 0.96 + 0.06 * nHash(cell * 0.43 + 1.7);
    col = mix(col, vec3(0.6, 0.6, 0.57) * (0.8 + 0.4 * g.g), falling(0.0015, 0.0015 + px, min(e.x, e.y)) * falling(0.08, 0.3, px / 0.3));
    gloss = 0.8;
  } else if (up.w < 2.5) {
    if (h > low.w + 0.03) {
      // Upholstered panels with a soft roll to each joint.
      float w = L / max(1.0, floor(L / 0.62 + 0.5)), c = abs(fract(s / w) - 0.5) * w, d = 0.5 * w - c;
      float weave = texture2D(uGrunge, uv * 2.3).r - 0.5;
      col = up.rgb * (0.9 + 0.55 * weave + 0.12 * (far.g - 0.5)) * (1.0 - 0.75 * falling(0.0, 0.022 + px, d)) * (0.9 + 0.1 * smoothstep(0.0, 0.09, d));
      // Downlights graze the top of the panels.
      shade *= 0.88 + 0.5 * exp(-(H - h) / 0.55) * (0.55 + 0.45 * cos(6.2832 * s / 1.8));
    } else {
      float rail = step(low.w - 0.05, h);
      float d = abs(fract(s / 1.2) - 0.5) * 1.2;
      vec3 grain = vec3(texture2D(uWood, rail > 0.5 ? vec2(s, h * 2.0) : vec2(h, s * 2.0 + floor(s / 1.2) * 0.37)).r * 1.45);
      col = low.rgb * grain * grain * (1.0 - 0.6 * falling(0.004, 0.004 + px, 0.6 - d) * (1.0 - rail)) * (1.0 - 0.45 * falling(0.004, 0.01 + px, abs(h - low.w + 0.055)));
      gloss = 0.55;
    }
  } else if (up.w > 3.5) {
    // Glazed tiles 0.6 x 0.3 m: white above, blue-grey stripes below, a flower border at the dado and on top.
    vec2 q = vec2(s / 0.6, h / 0.3), f = fract(q), e = min(f, 1.0 - f) * vec2(0.6, 0.3);
    float fine = texture2D(uGrunge, vec2(s * 0.09 + floor(q.x) * 0.37, h * 3.1)).r, wide = texture2D(uGrunge, vec2(s * 0.05, h * 1.3)).g;
    float below = step(h, low.w), detail = falling(0.01, 0.05, px);
    // Stripes 1 to 4 cm high, each with its own blue; far away only their average is left.
    float r = h * 50.0 + 0.2 * sin(h * 131.0), k = floor(r), soft = clamp(px * 75.0, 0.12, 1.0);
    float tone = mix(nHash(vec2(k, 7.0)), nHash(vec2(k + 1.0, 7.0)), smoothstep(1.0 - soft, 1.0, r - k));
    tone = mix(0.5, clamp(tone + 0.3 * (fine - 0.5), 0.0, 1.0), falling(0.006, 0.022, px));
    vec3 stripes = low.rgb * mix(vec3(0.31, 0.445, 0.737), vec3(1.45), tone);
    col = mix(up.rgb * (0.94 + 0.05 * wide + 0.06 * mix(0.5, fine, detail)), stripes, below);
    float line = min(abs(h - low.w), abs(h - (H - 0.16)));
    if (line < 0.055) {
      float y = (abs(h - low.w) < 0.055 ? h - low.w : h - H + 0.16) / 0.055, x = s / 0.2;
      float vine = falling(0.12, 0.2 + px * 14.0, abs(y - 0.45 * sin(x * 6.2832)));
      vec2 petal = vec2(fract(x) - 0.5, (y + 0.1) * 0.275) * vec2(0.2, 0.2);
      float flower = falling(0.016, 0.02 + px, length(petal) * (1.0 + 0.25 * cos(5.0 * atan(petal.y, petal.x))));
      vec3 tile = mix(vec3(0.86, 0.89, 0.92), vec3(0.16, 0.36, 0.72), vine * 0.8 * detail + 0.3 * (1.0 - detail));
      col = mix(tile, vec3(0.05, 0.1, 0.42), flower * detail);
      col = mix(col, vec3(0.2, 0.42, 0.75), smoothstep(0.86, 0.94, abs(y)));
    }
    col = mix(col, vec3(0.66, 0.68, 0.68), falling(0.0012, 0.0012 + px, min(e.x, e.y)) * falling(0.08, 0.3, px / 0.3) * 0.35);
    gloss = 0.9;
  } else {
    // Turquoise frieze: pointed niches in a row, dark blue behind.
    // On a high edge it is a thin band near the top, the rest is cream plaster.
    float high = step(0.3, H), T = mix(H, 0.18, high), y = (h - high * (H - 0.27)) / T;
    float w = 0.13, c = abs(fract(s / w) - 0.5) * w;
    float niche = falling(0.0, 0.004 + px, c - 0.052 * sqrt(clamp((0.8 - y) / 0.5, 0.0, 1.0))) * step(0.18, y);
    col = mix(up.rgb, low.rgb, niche * falling(0.06, 0.2, px / w * 0.5));
    col = mix(col, vec3(0.08, 0.32, 0.42), step(y, 0.08) + step(0.92, y));
    float plain = 1.0 - step(0.0, y) * step(y, 1.0);
    col = mix(col, vec3(0.79, 0.74, 0.62), plain);
    gloss = 0.7 * (1.0 - plain); shade = 1.0;
  }
  vec3 outc = col * lit() * shade;
  if (gloss > 0.0) {
    vec3 v = normalize(vP - vEye); float c = abs(dot(v, normalize(vN)));
    float f = 0.04 + 0.5 * grazing(c);
    outc = mix(outc, (uPanel * 0.5 + uDayL * 0.35), f * gloss);
  }
  gl_FragColor = vec4(outc, 1.0);
  ${TAIL}
}`;

const BRICK = `
uniform sampler2D uTex, uGrunge;
${HEAD}
void main() {
  float s = vBox.x, h = vBox.y, L = vBox.z, H = vBox.w;
  vec2 uv = vec2(s, h) / 2.0;
  vec4 far = texture2D(uGrunge, vec2(s, h) / 6.3);
  float shade = corner(s, 0.28) * corner(L - s, 0.28) * corner(h, 0.24) * corner(H - h, 0.26);
  vec3 col = texture2D(uTex, uv).rgb * (1.1 + 0.3 * (far.g - 0.5));
  gl_FragColor = vec4(col * lit() * shade, 1.0);
  ${TAIL}
}`;

/** aBox = grain u, grain v, gloss, pattern; aInfo = colour. */
const TRIM = `
uniform sampler2D uWood, uGrunge;
${HEAD}
void main() {
  vec3 col = vInfo.rgb; float gloss = vBox.z; int kind = int(vBox.w + 0.5); vec2 uv = vBox.xy;
  vec3 n = normalize(vN);
  if (kind == 1) { float grain = texture2D(uWood, uv * vec2(1.0, 2.0)).r * 1.48; col *= grain * grain; }
  else if (kind == 2) { vec4 g = texture2D(uGrunge, uv * 0.9); col *= 0.94 + 0.34 * (g.g - 0.5) + 0.22 * (texture2D(uGrunge, uv * 3.3).r - 0.5); }
  else if (kind == 3) { col *= uEmit; }
  else if (kind == 4) { col *= 0.92 + 0.22 * (texture2D(uGrunge, uv * vec2(0.3, 9.0)).r - 0.5); }
  vec3 outc = kind == 3 ? col : col * lit();
  if (gloss > 0.0 && kind != 3) {
    vec3 v = normalize(vP - vEye), r = reflect(v, n);
    float f = 0.045 + 0.7 * grazing(abs(dot(v, n)));
    if (kind == 4) f = 0.45;
    // Bright ceiling above, darker room below.
    vec3 seen = (uPanel * 0.85 + uDayL * 0.35) * mix(0.25, 1.15, smoothstep(-0.25, 0.75, r.y));
    seen += uPanel * 1.6 * smoothstep(0.93, 0.985, r.y);
    outc = mix(outc, seen, f * gloss);
  }
  gl_FragColor = vec4(outc, 1.0);
  ${TAIL}
}`;

/** Panes: aBox = across, up, width, height of the pane; aInfo.x 0 clear, 1 frosted, 2 lit shop. */
const PANE = `
uniform sampler2D uGrunge; uniform vec3 uMiddle, uZenith, uSunColor;
${HEAD}
${NOISE_GLSL}
varying vec3 vCamera;
vec3 garden(vec3 from, vec3 d) {
  // Trees stand on a ring 34 m away, ground in front; true parallax from any floor.
  float flat2 = max(length(d.xz), 1e-3), reach = 34.0 / flat2, y = from.y + d.y * reach;
  float az = atan(d.z, d.x) * 34.0;
  float el = d.y / flat2;
  vec3 sky = mix(uHorizon, uMiddle, smoothstep(0.0, 0.5, el));
  sky = mix(sky, uZenith, smoothstep(0.4, 1.6, el));
  float big = texture2D(uGrunge, vec2(az / 61.0, 0.31)).g, mid = texture2D(uGrunge, vec2(az / 17.0, y / 21.0)).g, leaf = texture2D(uGrunge, vec2(az, y) / 4.7).g;
  float top = 5.0 + 11.0 * smoothstep(0.3, 0.7, big) + 5.0 * (mid - 0.5) + 2.4 * (leaf - 0.5);
  float lit2 = clamp(0.35 + 1.1 * (mid - 0.42) + 1.5 * (leaf - 0.5) + 0.03 * y, 0.05, 1.0);
  vec3 tree = mix(vec3(0.028, 0.05, 0.02), vec3(0.2, 0.25, 0.085), lit2);
  // Red brick shows between the trees.
  float house = smoothstep(0.52, 0.56, texture2D(uGrunge, vec2(az / 83.0 + 0.4, 0.77)).g) * step(y, 8.6);
  vec3 brick = vec3(0.24, 0.105, 0.07) * (0.8 + 0.5 * mid) * (1.0 - 0.55 * step(0.62, fract(az / 3.2)) * step(0.45, fract(y / 3.7)));
  vec3 light = (uMiddle * 0.75 + uSunColor * 0.95) * uDay + 0.012;
  vec3 far = mix(brick, tree, clamp(step(y, top * 0.72) * (1.0 - house) + smoothstep(0.42, 0.56, mid), 0.0, 1.0));
  vec3 col = mix(far * light * 1.5, sky * 1.25, step(max(top, house * 8.6), y));
  if (y < 0.0) {
    vec2 q = from.xz + d.xz * (from.y / max(-d.y, 1e-3));
    float gr = texture2D(uGrunge, q / 5.0).g, path = falling(1.1, 1.2, abs(mod(q.x + 0.18 * q.y, 17.0) - 8.5));
    vec3 lawn = mix(vec3(0.07, 0.11, 0.03), vec3(0.17, 0.2, 0.06), gr + 0.5 * (texture2D(uGrunge, q / 0.9).r - 0.5));
    col = mix(lawn, vec3(0.42, 0.29, 0.21) * (0.85 + 0.3 * gr), path) * light * 1.45;
  }
  // Haze and an over-bright day, as a camera indoors sees it.
  float dist = min(reach, from.y / max(-d.y, 1e-3));
  return mix(col, uHorizon * 1.05, 1.0 - exp(-dist * 0.0075));
}
void main() {
  int kind = int(vInfo.x + 0.5); vec2 p = vBox.xy, size = vBox.zw;
  vec3 v = normalize(vWorld - vCamera);
  vec4 g = texture2D(uGrunge, p / 1.9 + vInfo.y);
  vec3 col;
  if (kind == 1) col = (uHorizon * 0.55 + uSunColor * 0.35) * uDay * (0.75 + 0.4 * p.y / size.y) + uPanel * 0.12;
  else col = garden(vWorld, v);
  col *= uOutside * (kind == 1 ? 1.0 : 1.12);
  // Dust on the glass, and the room mirrored in it, clearest at night.
  col = mix(col, vec3(0.62, 0.6, 0.55) * (uDayL * 0.7 + uPanel * 0.1), 0.05 + 0.16 * smoothstep(0.5, 0.9, g.g) + 0.1 * falling(0.0, 0.25, p.y));
  float c = abs(dot(normalize(vP - vEye), normalize(vN)));
  float f = 0.05 + 0.6 * grazing(c);
  col = mix(col, uPanel * 0.42 + uDayL * 0.12, f);
  gl_FragColor = vec4(col, 1.0);
  ${TAIL}
}`;

/** Clear glass with a frosted band; aBox = across, height, width, height; aInfo.x 1 all frosted, 3 tinted front, 4 the same without the band, 5 all clear, 6 green and frosted up to 2.2 m; drawn see-through. */
const GLASS = `
uniform sampler2D uGrunge;
${HEAD}
void main() {
  float h = vBox.y, px = fwidth(h) + 0.001; int kind = int(vInfo.x + 0.5);
  float c = abs(dot(normalize(vP - vEye), normalize(vN)));
  float f = 0.045 + 0.8 * grazing(c);
  float lo = kind == 3 ? 0.5 : 0.62, hi = kind == 3 ? 1.42 : 1.5;
  float frost = kind == 1 ? 1.0 : kind == 4 || kind == 5 ? 0.0 : smoothstep(lo - px, lo + px, h) * falling(hi - px, hi + px, h);
  // Thin clear lines cut into the frosted film.
  if (kind == 0) frost *= 1.0 - falling(0.006, 0.006 + px, abs(h - 1.4)) - falling(0.006, 0.006 + px, abs(h - 0.72));
  vec3 mirror = uPanel * 0.65 + uDayL * 0.3;
  vec3 film = vec3(0.74, 0.78, 0.77) * lit() * 1.05;
  if (kind == 6) {
    frost = smoothstep(0.24, 0.26, h) * falling(2.19, 2.21, h) * (1.0 - falling(0.005, 0.005 + px, abs(h - 1.47)) - falling(0.005, 0.005 + px, abs(h - 1.55)));
    film = vec3(0.38, 0.58, 0.49) * (lit() * 0.3 + uPanel * 0.52); // light from both sides
  }
  float a = clamp(max(f, frost * 0.78) + 0.05, 0.0, 1.0);
  if (kind == 3 || kind == 4) { // slightly tinted front with large grey panels
    mirror = mix(vec3(0.02, 0.028, 0.03), mirror, f);
    film *= 0.62;
    a = max(max(f, 0.34), frost * 0.93);
  }
  if (kind == 6) a = max(max(f, 0.12), frost * 0.95);
  gl_FragColor = vec4(mix(mirror, film, frost), a);
  ${TAIL}
}`;

/** Contact shadow: aBox.xy = place from the middle, aInfo = half size and reach. */
const SHADE = `
${HEAD}
void main() {
  float d = length(max(abs(vBox.xy) - vInfo.xy, 0.0)), k = 1.0 - smoothstep(0.0, vInfo.z, d);
  gl_FragColor = vec4(0.03, 0.025, 0.02, 0.5 * k * k);
}`;
const FLUSH = {
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -4,
};

/** Printed things: aBox.xy = place on the shared sheet, aInfo.x = 1 lit from inside. */
const SIGN = `
uniform sampler2D uTex;
${HEAD}
void main() {
  vec4 t = texture2D(uTex, vBox.xy);
  vec3 col = t.rgb * lit();
  if (vInfo.x > 0.5) col = t.rgb * uEmit * 0.5;
  gl_FragColor = vec4(col, 1.0);
  ${TAIL}
}`;

export interface RoomMaterials {
  floor: (style: string) => THREE.ShaderMaterial;
  ceiling: (tint: string) => THREE.ShaderMaterial;
  wall: THREE.ShaderMaterial;
  brick: THREE.ShaderMaterial;
  trim: THREE.ShaderMaterial;
  pane: THREE.ShaderMaterial;
  glass: THREE.ShaderMaterial;
  /** `sheet` is the printed atlas from rooms-signs.ts. */
  sign: (sheet: THREE.Texture) => THREE.ShaderMaterial;
  /** Trim lying flush in a floor. */
  inlay: THREE.ShaderMaterial;
  /** Soft dark rim under things that stand on the floor. */
  shade: THREE.ShaderMaterial;
}

const FLOOR_TYPES = { tile: 0, terrazzo: 1, carpet: 2, concrete: 3 } as const;
let made: RoomMaterials | undefined;

/**
 * All room materials, created once and shared by every block.
 * @example mesh.material = roomMaterials(8).floor('terrazzo_inlay');
 */
export function roomMaterials(aniso: number): RoomMaterials {
  if (made) return made;
  const grunge = { value: texture('grunge', false, aniso) },
    wood = { value: texture('wood', false, aniso) };
  const terrazzo = { value: texture('terrazzo', true, aniso) },
    fibre = { value: texture('ceiling', false, aniso) };
  const floors = new Map<string, THREE.ShaderMaterial>(),
    ceilings = new Map<string, THREE.ShaderMaterial>();
  const signs = new WeakMap<THREE.Texture, THREE.ShaderMaterial>();
  const pane = make('pane', PANE, { uGrunge: grunge });
  pane.vertexShader = VERTEX.replace(
    'void main() {',
    'varying vec3 vCamera;\nvoid main() {\n  vCamera = cameraPosition;',
  );
  made = {
    floor: (style) => {
      let m = floors.get(style);
      if (m) return m;
      const s = ROOM_STYLES.floors[style];
      if (!s) throw new Error(`Unknown floor style ${style}`);
      const colour = (hex: string) => ({ value: new THREE.Color(hex) });
      m = make(`floor-${style}`, FLOOR, {
        uTex: terrazzo,
        uGrunge: grunge,
        uType: { value: FLOOR_TYPES[s.type] },
        uSize: { value: new THREE.Vector2(s.size, (s.angle * Math.PI) / 180) },
        uGloss: { value: s.gloss },
        uStar: { value: s.star },
        uMarble: { value: new THREE.Vector3(s.dark, s.steps, s.diamonds) },
        uTicks: { value: new THREE.Vector3(...s.ticks) },
        uRows: { value: new THREE.Vector3(s.panels, ...s.knots) },
        uDark: colour(s.darkColor),
        uColor: colour(s.color),
        uJoint: colour(s.joint),
        uLineColor: colour(s.lineColor),
        uStripColor: colour(s.stripColor),
        uLines: { value: new THREE.Vector4(...s.lines) },
        uStrip: { value: new THREE.Vector2(...s.strip) },
      });
      floors.set(style, m);
      return m;
    },
    ceiling: (tint) => {
      let m = ceilings.get(tint);
      if (!m)
        ceilings.set(
          tint,
          (m = make('ceiling', CEILING, {
            uTex: fibre,
            uGrunge: grunge,
            uTint: { value: new THREE.Color(tint) },
          })),
        );
      return m;
    },
    wall: make('wall', WALL, { uGrunge: grunge, uWood: wood }),
    brick: make('brick', BRICK, {
      uTex: { value: sharedMaterial('brick', aniso).map },
      uGrunge: grunge,
    }),
    trim: make('trim', TRIM, { uWood: wood, uGrunge: grunge }),
    pane,
    inlay: make('inlay', TRIM, { uWood: wood, uGrunge: grunge }, FLUSH),
    shade: make(
      'shade',
      SHADE,
      {},
      { ...FLUSH, transparent: true, depthWrite: false },
    ),
    glass: make(
      'glass',
      GLASS,
      { uGrunge: grunge },
      { transparent: true, depthWrite: false, side: THREE.DoubleSide },
    ),
    sign: (sheet) => {
      let m = signs.get(sheet);
      if (!m)
        signs.set(sheet, (m = make('sign', SIGN, { uTex: { value: sheet } })));
      return m;
    },
  };
  return made;
}

/**
 * One small object per kind of room shader, never drawn: compiled behind the
 * loading screen, so the first building the player walks up to is ready.
 */
export function roomSamples(aniso: number): THREE.Group {
  const m = roomMaterials(aniso);
  const group = new THREE.Group(),
    shape = new THREE.BufferGeometry();
  for (const material of [
    ...Object.keys(ROOM_STYLES.floors).map(m.floor),
    m.ceiling('#ffffff'),
    m.sign(new THREE.Texture()),
    m.wall,
    m.brick,
    m.trim,
    m.pane,
    m.glass,
    m.inlay,
    m.shade,
  ])
    group.add(new THREE.Mesh(shape, material));
  group.add(new THREE.InstancedMesh(shape, m.trim, 1)); // balusters
  return group;
}
