import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
} from 'three';
import type { Object3D } from 'three';
import south from '../../../data/details/south.json';
import { air } from '../../realism/atmosphere';
import { gameClock } from '../../state/clock-store';
import { skyAt } from '../../systems/sky';
import { cricketCourt } from '../sports/courts';
import { pretendNow } from '../world/conditions';
import type { Ground } from './play';

// A match at night: on the dark ground as the campus has it, or with all
// floodlights on. The light itself is the torch that every material knows
// already (`air.uTorch`, atmosphere.ts), hung high over the ground: no shader
// gets longer for it, and nothing is compiled again.

export type Light = 'evening' | 'dark' | 'lit' | 'outside';

/** Hour of a night match that is played by day: the sky is black, the stars are out. */
export const NIGHT = 21 * 60;
/**
 * Late in the afternoon: gold light on the trees and houses, their long shadows
 * over the grass with some sun between them. Later than this the whole ground
 * lies in the shade.
 */
export const EVENING = 16 * 60 + 2;
/** How bright the ground gets. White paint in the midday sun is about 1.6 on this scale. */
const STRENGTH = 0.85;
/** The lamps are on already then, and lift the players out of the shade. */
const EARLY = 0.26;
/**
 * Height of the one lamp (m) and the cosine at the edge of its beam: from up there the light is even over
 * the ground, half gone 25 m behind the boundary and dark after 60 m.
 */
const HIGH = 300,
  BEAM = 0.93;
/** Share of the light that comes from the sides, so that players are not only lit from above. */
const AROUND = 0.55;
/** What the shader makes of strength 1 in the middle of that beam. */
const TAKEN = 1.25 / (1 + 0.028 * HIGH * HIGH);
/** Masts farther than this from the middle of the ground belong to something else (m). */
const MASTS = 70;

/** Is it dark on the campus now? The hour of the clock counts, not the one a game shows. */
export const isNight = (minutes: number = gameClock.minutes): boolean =>
  skyAt(minutes).day < 0.3;

/** The choices of the setup screen; the first one is the usual one. */
export function lightRow(night: boolean): { id: Light; label: string }[] {
  return night
    ? [
        { id: 'dark', label: 'Dark' },
        { id: 'lit', label: 'All lights on' },
      ]
    : [
        { id: 'outside', label: 'As outside' },
        { id: 'dark', label: 'Night, dark' },
        { id: 'lit', label: 'Night, all lights on' },
      ];
}

/** The same for somebody who plays alone: by day the evening light comes first. */
export function lightsAlone(night: boolean): { id: Light; label: string }[] {
  return night
    ? lightRow(night)
    : [{ id: 'evening', label: 'Late afternoon' }, ...lightRow(night)];
}

/** What was chosen the last time, or the usual light where that is not offered now. */
export function lightOf(
  kept: unknown,
  night: boolean,
  row = lightRow(night),
): Light {
  return (row.find((r) => r.id === kept) ?? row[0]!).id;
}

/** Middle of the ground and its radius on the campus: x, z, metres. */
export function lightCircle(ground: Ground): [number, number, number] {
  // The logic knows the ground from its pitch; only the drawn court knows where that lies.
  const { center, u, v } = cricketCourt({
    id: 'cricket',
    label: '',
    y: 0,
    center: [0, 0],
    u: [1, 0],
    v: [0, 1],
    length: 0,
    width: 0,
  });
  const side = (i: 0 | 1) => {
    const all = ground.edge.map((p) => p[i]);
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  const a = side(0),
    b = side(1);
  return [
    center[0] + u[0] * a + v[0] * b,
    center[1] + u[1] * a + v[1] * b,
    Math.max(...ground.edge.map((p) => Math.hypot(p[0] - a, p[1] - b))),
  ];
}

/** Heads of the masts round the ground: x, y, z (data/details/south.json). */
export function mastHeads(x: number, z: number): [number, number, number][] {
  const { floodlights, floodlight_h } = south.furniture;
  const { origin, u } = south.frame;
  // The car park frame of that file, as in sports/courts.ts.
  const southPoint = ([a, b]: number[]) => [
    origin[0]! + u[0]! * a! - u[1]! * b!,
    origin[1]! + u[1]! * a! + u[0]! * b!,
  ];
  return floodlights
    .map((f) => ('campus' in f ? f.campus! : southPoint(f.uv!)))
    .filter((p) => Math.hypot(p[0]! - x, p[1]! - z) < MASTS)
    .map((p) => [p[0]!, floodlight_h - 0.15, p[1]!]);
}

/** The blinding white of the lamp heads, all masts in one draw call. */
function glare(heads: readonly [number, number, number][]): Mesh {
  const g = new InstancedBufferGeometry();
  g.setAttribute(
    'position',
    new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute(
    'head',
    new InstancedBufferAttribute(new Float32Array(heads.flat()), 3),
  );
  g.instanceCount = heads.length;
  const m = new Mesh(
    g,
    new ShaderMaterial({
      name: 'flood-glare',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
attribute vec3 head; varying vec2 vAt; varying float vSize;
void main() {
  vec4 p = viewMatrix * vec4(head, 1.0);
  float far = length(p.xyz);
  p.xyz *= 1.0 - min(1.2 / far, 0.5); // in front of its own frame
  vSize = 2.0 + 0.03 * far;
  vAt = position.xy * vSize;
  p.xy += vAt;
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt; varying float vSize;
void main() {
  // Four lamps, two above two, then the haze round them and a faint cross in the lens.
  vec2 q = abs(vAt);
  float lamp = 1.0 - smoothstep(0.12, 0.34, length(max(abs(q - vec2(0.38, 0.27)) - vec2(0.16, 0.08), 0.0)));
  float r = max(1.0 - length(vAt) / vSize, 0.0);
  float ray = max(exp(-q.y * 9.0) * exp(-q.x * 1.3), exp(-q.x * 9.0) * exp(-q.y * 1.6));
  vec3 light = vec3(1.0, 1.0, 0.98) * lamp * 5.0 + vec3(0.82, 0.92, 1.0) * (r * r * r * r * 0.5 + r * r * 0.05 + ray * r * 0.35);
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  m.name = 'flood-glare';
  m.frustumCulled = false;
  m.renderOrder = 11; // after the sky
  return m;
}

let last: (() => void) | undefined;

/**
 * Puts the chosen light over the ground; the function it returns takes it away
 * again, also when it is called twice. A second call replaces the first one.
 * With `root` (what the game draws into) the lamp heads glare as well.
 */
export function lightUp(
  ground: Ground,
  light: Light,
  root?: Object3D,
): () => void {
  last?.();
  const undo: (() => void)[] = [];
  const night = isNight();
  // The hour stands still under the lights: no morning comes during the match.
  if (light === 'evening')
    undo.push(pretendNow({ minutes: EVENING, hold: true }));
  else if (light !== 'outside' && (!night || light === 'lit'))
    undo.push(
      pretendNow({ minutes: night ? gameClock.minutes : NIGHT, hold: true }),
    );
  if (light === 'lit' || light === 'evening') {
    const strength = light === 'lit' ? STRENGTH : EARLY;
    const [x, z, r] = lightCircle(ground);
    const { uTorch, uTorchDir, uTorchShade, uFlood } = air;
    const was = [uTorch.value.clone(), uTorchDir.value.clone()] as const,
      shade = uTorchShade.value;
    uTorch.value.set(x, HIGH, z, strength / TAKEN);
    uTorchDir.value.set(0, -1, 0, BEAM);
    uTorchShade.value = -AROUND;
    uFlood.value.set(x, z, r, strength);
    undo.push(() => {
      uTorch.value.copy(was[0]);
      uTorchDir.value.copy(was[1]);
      uTorchShade.value = shade;
      uFlood.value.set(0, 0, 0, 0);
    });
    if (root) {
      const m = glare(mastHeads(x, z));
      root.add(m);
      undo.push(() => {
        m.removeFromParent();
        m.geometry.dispose();
        (m.material as ShaderMaterial).dispose();
      });
    }
  }
  const back = () => {
    if (last === back) last = undefined;
    for (const f of undo.splice(0)) f();
  };
  return (last = back);
}
