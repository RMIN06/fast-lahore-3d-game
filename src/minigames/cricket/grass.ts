import {
  CustomBlending,
  DoubleSide,
  DstColorFactor,
  Mesh,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SrcColorFactor,
  Vector2,
} from 'three';
import type { Stage } from '../sports/stage';
import type { Ground } from './play';

// The outfield as a mower leaves it: broad stripes up and down that are light
// or dark after the way the blades lean from where one looks, a closer cut
// round the pitch, worn earth where the bowlers run in. It only brightens and
// darkens the grass of the campus under it (one draw call, no light of its
// own), so it fits every hour and the floodlights as well.

/** One way of the mower (m). */
const STRIPE = 3.6;
/** Radius of the closer cut round each wicket (m). */
const SQUARE = 9;

export class Grass {
  private readonly mesh: Mesh<ShapeGeometry, ShaderMaterial> | undefined;

  constructor(stage: Stage, ground: Ground) {
    // Nothing to see in unit tests.
    if (typeof document === 'undefined') return;
    const shape = new Shape(ground.edge.map(([a, b]) => new Vector2(a, b)));
    const { u, v } = stage.court;
    const mesh = new Mesh(
      new ShapeGeometry(shape),
      new ShaderMaterial({
        name: 'cricket-grass',
        uniforms: {
          uAlong: { value: new Vector2(u[0], u[1]) },
          uAcross: { value: new Vector2(v[0], v[1]) },
          uHalf: { value: ground.half },
        },
        vertexShader: /* glsl */ `
varying vec2 vAt; varying vec3 vWorld;
void main() {
  vAt = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragmentShader: /* glsl */ `
varying vec2 vAt; varying vec3 vWorld;
uniform vec2 uAlong, uAcross; uniform float uHalf;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
/** -1 or 1 from stripe to stripe, soft where one pixel covers much. */
float way(float x) {
  float s = x / ${STRIPE.toFixed(1)}, w = max(fwidth(s) * 1.5, 0.05);
  float t = abs(fract(s * 0.5) - 0.5) * 2.0;
  return (smoothstep(0.5 - w, 0.5 + w, t) * 2.0 - 1.0) * (1.0 - smoothstep(0.35, 0.9, w));
}
void main() {
  vec3 to = normalize(vWorld - cameraPosition);
  float wobble = (noise(vAt * 0.35) - 0.5) * 0.5;
  // The blades lean away along the way of the mower: light from behind, dark from the front.
  float lean = way(vAt.y + wobble) * dot(to.xz, uAlong) * 0.7 + way(vAt.x + wobble) * dot(to.xz, uAcross) * 0.45;
  float g = 1.0 + 0.17 * lean + 0.07 * (noise(vAt * 1.7) - 0.5) + 0.08 * (noise(vAt * 0.16) - 0.5);
  vec3 c = vec3(g);
  // Shorter and drier round the pitch.
  vec2 q = vec2(max(abs(vAt.x) - uHalf, 0.0), vAt.y);
  float near = length(q) + (noise(vAt * 0.8) - 0.5) * 1.6;
  float square = 1.0 - smoothstep(${(SQUARE - 0.8).toFixed(1)}, ${SQUARE.toFixed(1)}, near);
  c *= mix(vec3(1.0), vec3(1.13, 1.09, 0.93), square);
  // Trodden where they run in, behind both wickets, and where the keeper squats.
  vec2 r = vec2(abs(vAt.x) - uHalf - 5.5, abs(vAt.y) - 0.7);
  float worn = (1.0 - smoothstep(0.3, 1.0, length(r * vec2(0.17, 0.95)))) * (0.4 + 0.9 * noise(vAt * 3.1));
  c *= mix(vec3(1.0), vec3(1.2, 1.03, 0.78), clamp(worn, 0.0, 1.0));
  // The pitch has a picture of its own.
  float strip = smoothstep(1.5, 2.1, abs(vAt.y)) + smoothstep(uHalf + 1.8, uHalf + 2.6, abs(vAt.x));
  float far = 1.0 - smoothstep(60.0, 110.0, distance(vWorld, cameraPosition));
  c = mix(vec3(1.0), c, min(strip, 1.0) * far);
  // Half is "as it was" (source times ground, twice).
  gl_FragColor = vec4(c * 0.5, 1.0);
}`,
        blending: CustomBlending,
        blendSrc: DstColorFactor,
        blendDst: SrcColorFactor,
        side: DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        transparent: true,
        toneMapped: false,
      }),
    );
    mesh.name = 'cricket-grass';
    mesh.renderOrder = -1;
    stage.p(0, 0, 0.006, mesh.position);
    // Shape space: x along the pitch, y across it, z up.
    mesh.matrixAutoUpdate = false;
    const { x, y, z } = mesh.position;
    mesh.matrix.set(u[0], v[0], 0, x, 0, 0, 1, y, u[1], v[1], 0, z, 0, 0, 0, 1);
    stage.root.add((this.mesh = mesh));
  }
  dispose() {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
  }
}
