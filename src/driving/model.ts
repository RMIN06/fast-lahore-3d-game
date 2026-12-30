import * as THREE from 'three';
import { loadVehicle } from '../realism/vehicles';
import { shadeVehicle, VEHICLE_SHADE } from '../realism/contact-shade';
import type { VehicleKind } from '../realism/manifest';
import { Bikes } from '../minigames/parkingpuzzle/bike';
import { makeCabin, makeSteering, wheelPlace } from './cabin';
import { catchesDash, Dials } from './dash';
import { takeApart } from './cut';
import type { Part } from './cut';
import { WHOLE } from './damage';
import type { Dent, Glass, Panes } from './damage';
import type { Motion } from './motion';
import type { VehicleSpec } from './specs';
import { SPECS } from './specs';
import { beside } from '../systems/soon';

/** Which of the two lamps. */
export type Side = 'none' | 'right' | 'left' | 'both';

// What one sees of a vehicle somebody drives or has driven: its own wheels that
// turn and steer, a body on springs, lamps, a door that opens, a cabin.

/** What has happened to one, as far as one sees it. */
export interface Look {
  dents: readonly Dent[];
  glass: Panes;
  /** A burnt wreck: black all over. */
  burnt: boolean;
  /** Its head lamps that are broken; `true`: the right one. */
  dark: boolean | Side;
}

/**
 * Dents: up to four places (xyz in the frame of the vehicle) where the skin is
 * pushed in. `w` is the depth, negative in a side; one more: the wreck is burnt.
 * All vehicles of a kind share their corners, so this is done while drawing. It
 * is part of the paint from the start, so nothing is built at the first dent.
 */
const DENT = `
  void dentIn(vec4 d, vec3 at, inout vec3 p, inout float worn) {
    float k = abs(d.w); if (k > 0.5) k -= 1.0;
    if (k < 0.002) return;
    float f = 1.0 - smoothstep(0.0, 0.62, distance(at, d.xyz));
    worn = max(worn, f * k * 8.3);
    f *= 0.76 + 0.24 * sin(at.x * 23.0 + at.y * 31.0 + at.z * 19.0);
    p += (d.w > 0.0 ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(d.z))) * k * f;
  }
  void dentTurn(vec4 d, vec3 at, inout vec3 n) {
    float k = abs(d.w); if (k > 0.5) k -= 1.0;
    if (k < 0.002) return;
    vec3 to = d.xyz - at; float r = length(to);
    float f = 1.0 - smoothstep(0.0, 0.62, r);
    n += to / max(r, 0.02) * k * 22.0 * f * (1.0 - f);
  }`;
const FOUR = [0, 1, 2, 3];
const BROKE: Record<Glass, number> = { whole: 0, cracked: 1, gone: 2 };

/** @param name how the four are called: attributes of an instance, or uniforms. */
function dented(vertex: string, head: string, name: (i: number) => string) {
  return vertex
    .replace('#include <common>', `#include <common>\n${head}\n${DENT}`)
    .replace(
      '#include <morphnormal_vertex>',
      `#include <morphnormal_vertex>\n${FOUR.map((i) => `dentTurn(${name(i)}, position, objectNormal);`).join('\n')}`,
    )
    .replace(
      '#include <morphtarget_vertex>',
      `#include <morphtarget_vertex>\nfloat worn = 0.0;\n${FOUR.map((i) => `dentIn(${name(i)}, position, transformed, worn);`).join('\n')}`,
    );
}

type Shader = { vertexShader: string; fragmentShader: string };
/** Paint that knows dents, scratches and soot; from attributes of the instance. */
function wears(s: Shader): void {
  s.vertexShader = dented(
    s.vertexShader,
    `${FOUR.map((i) => `attribute vec4 aDent${i};`).join(' ')} varying vec3 vWear;`,
    (i) => `aDent${i}`,
  ).replace(
    'float worn = 0.0;',
    'float worn = 0.0; vWear = vec3(0.0, step(0.5, abs(aDent0.w)), position.x);',
  );
  s.vertexShader = s.vertexShader.replace(
    '#include <project_vertex>',
    'vWear.x = min(1.0, worn);\n#include <project_vertex>',
  );
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWear;')
    .replace(
      '#include <normal_fragment_begin>',
      `if (vWear.x > 0.01) {
        float scratch = step(0.84, fract(sin(floor((vLook.w + 0.13 * vWear.z) * 95.0)) * 437.5)) * smoothstep(0.2, 0.75, vWear.x);
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.5 * vWear.x), vec3(0.42, 0.41, 0.4), scratch * 0.7);
        roughnessFactor = mix(roughnessFactor, 0.7, vWear.x);
      }
      if (vWear.y > 0.5) {
        float ash = nFbm(vW.xz * 5.0 + vW.y * 7.0);
        diffuseColor.rgb = mix(vec3(0.012, 0.011, 0.01), vec3(0.085, 0.06, 0.045), ash * ash);
        roughnessFactor = 0.96; metalnessFactor = 0.0;
      }
      #include <normal_fragment_begin>`,
    );
}

/** The four places as the shader wants them. */
function writeDents(
  look: Look,
  put: (i: number, x: number, y: number, z: number, w: number) => void,
): void {
  for (const i of FOUR) {
    const d = look.dents[i];
    const deep = (d?.depth ?? 0) + (look.burnt ? 1 : 0);
    put(i, d?.x ?? 0, d?.y ?? 0, d?.z ?? 0, d?.side ? -deep : deep);
  }
}
function addDents(g: THREE.BufferGeometry, most: number) {
  return FOUR.map((i) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    g.setAttribute(`aDent${i}`, a);
    return a;
  });
}

/** One piece of one car: the corners of its kind and dents of its own. */
interface Skin {
  geometry: THREE.BufferGeometry;
  dents: THREE.InstancedBufferAttribute[];
}
function makeSkin(from: THREE.BufferGeometry, most: number): Skin {
  const geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(from.attributes))
    geometry.setAttribute(name, a);
  geometry.setIndex(from.index);
  geometry.boundingSphere = from.boundingSphere;
  geometry.boundingBox = from.boundingBox;
  return { geometry, dents: addDents(geometry, most) };
}

/**
 * Windows. Whole and broken ones are drawn by the same program.
 * @param panes front, back, right, left: 0 whole, 1 cracked, 2 gone. All four numbers are
 * given: a plain `Vector4` ends with 1, and every car had a cracked left side.
 */
function glassOf(
  panes = new THREE.Vector4(0, 0, 0, 0),
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: 'car-glass',
    color: 0x10181a,
    roughness: 0.04,
    metalness: 0.75,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.2,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPanes = { value: panes };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPane; varying float vLooks;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPane = position;
        // The way it looks: to a side, or to the front or the back.
        vLooks = abs(normal.z);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPane; varying float vLooks; uniform vec4 uPanes;
        vec2 crackAt(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5); }
        float crackLine(vec2 p) {
          vec2 c = floor(p); float a = 9.0, b = 9.0;
          for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) {
            vec2 o = c + vec2(float(i), float(j)); float d = distance(p, o + crackAt(o));
            if (d < a) { b = a; a = d; } else b = min(b, d);
          }
          return 1.0 - smoothstep(0.015, 0.06, b - a);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float crack = vLooks > 0.7 ? (vPane.z > 0.0 ? uPanes.z : uPanes.w) : (vPane.x > 0.0 ? uPanes.x : uPanes.y);
        if (crack > 1.5) discard;
        if (crack > 0.5) {
          vec2 pane = vec2(vPane.z + 0.9 * vPane.x, vPane.y * 1.3);
          float line = max(crackLine(pane * 5.0), 0.7 * crackLine(pane * 13.0 + 3.7));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.86, 0.88), 0.12 + 0.8 * line);
          diffuseColor.a = 0.4 + 0.45 * line;
          roughnessFactor = mix(roughnessFactor, 0.7, line);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'car-glass';
  return m;
}

/** The same paint as on the parked ones, and a grey lining on the inside. */
function lined(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = m.onBeforeCompile.bind(m);
  m.side = THREE.DoubleSide;
  m.shadowSide = THREE.FrontSide;
  m.onBeforeCompile = (s, r) => {
    before(s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `if (!gl_FrontFacing) {
        diffuseColor.rgb = vec3(0.17, 0.165, 0.155);
        roughnessFactor = 0.95; metalnessFactor = 0.0;
      }
      #include <normal_fragment_begin>`,
    );
    wears(s);
  };
  m.customProgramCacheKey = () => 'vehicle-lined';
  // The lining of doors and roof gets the light inside as well.
  return catchesDash(m, false, 'gl_FrontFacing ? 0.0 : 1.0');
}

/** Parts of one kind, shared by all cars of it. */
class Kit {
  readonly steering: THREE.BufferGeometry;
  readonly inside = catchesDash(
    new THREE.MeshStandardMaterial({
      name: 'cabin',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
    }),
    true,
  );
  readonly glass = glassOf();
  /** Cabin of a wreck. */
  readonly soot = catchesDash(
    new THREE.MeshStandardMaterial({
      name: 'cabin',
      color: 0x1b1816,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
    }),
    true,
  );
  /** Pieces that no car uses now. They share buffers, so they go all at once. */
  private readonly free = new Map<string, Skin[]>();
  private readonly skins: Skin[] = [];
  constructor(
    readonly spec: VehicleSpec,
    readonly parts: Map<Part, THREE.BufferGeometry>,
    readonly paint: THREE.MeshStandardMaterial,
    readonly cabin: THREE.BufferGeometry,
  ) {
    this.steering = makeSteering(wheelPlace(spec).r);
  }
  skin(part: Part, most: number): Skin {
    const waits = this.free.get(part)?.pop();
    if (waits) return waits;
    const made = makeSkin(this.parts.get(part)!, most);
    this.skins.push(made);
    return made;
  }
  giveBack(part: Part, skin: Skin): void {
    for (const a of skin.dents) {
      a.array.fill(0);
      a.needsUpdate = true;
    }
    const list = this.free.get(part);
    if (list) list.push(skin);
    else this.free.set(part, [skin]);
  }
  dispose() {
    for (const s of this.skins) s.geometry.dispose();
    for (const g of this.parts.values()) g.dispose();
    this.cabin.dispose();
    this.steering.dispose();
    this.paint.dispose();
    this.inside.dispose();
    this.glass.dispose();
    this.soot.dispose();
  }
}

/** Lamps as seen on the car: 0..1 each. */
export interface Lamps {
  head: number;
  tail: number;
  brake: number;
  back: number;
  /** Indicators and alarm. */
  blink: number;
}

export interface VehicleModel {
  /** On the ground under the middle, turned with the vehicle. */
  readonly group: THREE.Group;
  /** What sways on the springs; the driver sits in it. */
  readonly body: THREE.Object3D;
  set(m: Motion, lamps: Lamps, stand: number, door: number): void;
  /** Dents, windows, soot: called when something has changed. */
  look(l: Look): void;
  /** Light inside for this picture: of the dials (if they are on) and the street (cars only). */
  shine?(lit?: boolean): void;
  /** Lens positions in the frame of `body`: head right, head left, tail right, tail left. */
  readonly lenses: readonly THREE.Vector3[];
  dispose(): void;
}

const m1 = new THREE.Matrix4(),
  m2 = new THREE.Matrix4(),
  tint = new THREE.Color();
const RED = new THREE.Color(1, 0.03, 0.02),
  WHITE = new THREE.Color(1, 0.94, 0.8);

class CarModel implements VehicleModel {
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  readonly lenses: THREE.Vector3[] = [];
  private readonly tilt = new THREE.Group();
  /**
   * Left front, left rear, right front, right rear. Each is moved as an object: a
   * buffer that is written in every picture makes the graphics chip wait (20 ms
   * for a picture instead of 10).
   */
  private readonly wheels: THREE.InstancedMesh[] = [];
  private readonly steering: THREE.Mesh;
  private readonly dials: Dials;
  private readonly door = new THREE.Group();
  private readonly lamps: Partial<
    Record<'head' | 'tail' | 'back', THREE.MeshStandardMaterial>
  > = {};
  private readonly own: THREE.InstancedMesh[] = [];
  private readonly skins: [Part, Skin][] = [];
  private readonly cabin: THREE.Mesh[] = [];
  private readonly panes: THREE.Mesh[] = [];
  /** Shared by the lamps of this car. */
  private readonly worn = {
    uDents: { value: FOUR.map(() => new THREE.Vector4()) },
    /** The right and the left head lamp are dark (1), and all others too (2). */
    uDark: { value: new THREE.Vector2() },
  };
  private readonly headLens = [new THREE.Vector3(), new THREE.Vector3()];
  /** Its windows once one of them is broken; the program is that of the whole ones. */
  private readonly broke = new THREE.Vector4(0, 0, 0, 0);
  private readonly broken = glassOf(this.broke);

  constructor(
    private readonly kit: Kit,
    colour: number,
  ) {
    const { parts, spec } = kit;
    this.group.name = `drive:${spec.kind}`;
    this.group.add(this.tilt);
    this.tilt.add(this.body);
    const painted = (part: Part, n: number, to: THREE.Object3D) => {
      const skin = kit.skin(part, n);
      this.skins.push([part, skin]);
      const mesh = new THREE.InstancedMesh(skin.geometry, kit.paint, n);
      for (let i = 0; i < n; i += 1) {
        mesh.setMatrixAt(i, m1.identity());
        mesh.setColorAt(i, tint.setHex(colour));
      }
      mesh.castShadow = mesh.receiveShadow = true;
      to.add(mesh);
      this.own.push(mesh);
      return mesh;
    };
    painted('body', 1, this.body);
    const hinge = doorHinge(spec);
    this.door.position.copy(hinge);
    this.body.add(this.door);
    if (parts.has('door'))
      painted('door', 1, this.door).position.copy(hinge).negate();
    for (const part of ['wheelL', 'wheelR'] as const)
      if (parts.has(part))
        for (let i = 0; i < 2; i += 1) {
          const wheel = painted(part, 1, this.tilt);
          wheel.matrixAutoUpdate = false;
          this.wheels.push(wheel);
        }
    for (const [part, colourOf] of [
      ['head', WHITE],
      ['tail', RED],
      ['back', WHITE],
    ] as const) {
      const g = parts.get(part);
      if (!g) continue;
      const material = new THREE.MeshStandardMaterial({
        name: `lamp-${part}`,
        vertexColors: true,
        roughness: 0.12,
        metalness: 0.4,
        emissive: colourOf,
        emissiveIntensity: 0,
      });
      this.wearLamp(material, part === 'head');
      this.lamps[part] = material;
      const mesh = new THREE.Mesh(g, material);
      this.body.add(mesh);
      if (part !== 'back') {
        const middle = lensMiddle(g);
        for (const side of [1, -1])
          this.lenses.push(
            new THREE.Vector3(
              middle.x + (part === 'head' ? 0.06 : -0.08),
              middle.y,
              side * middle.z,
            ),
          );
      }
    }
    this.headLens.forEach((l, i) => this.lenses[i] && l.copy(this.lenses[i]));
    const inside = new THREE.Mesh(kit.cabin, kit.inside);
    inside.receiveShadow = true;
    this.body.add(inside);
    this.steering = new THREE.Mesh(kit.steering, kit.inside);
    const w = wheelPlace(spec);
    this.steering.position.set(w.x, w.y, w.z);
    this.steering.rotation.order = 'ZYX';
    this.body.add(this.steering);
    this.cabin.push(inside, this.steering);
    this.dials = new Dials(spec, this.body);
    for (const [part, to] of [
      ['glass', this.body],
      ['doorGlass', this.door],
    ] as const) {
      const g = parts.get(part);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, kit.glass);
      if (to === this.door) mesh.position.copy(hinge).negate();
      mesh.renderOrder = 2;
      to.add(mesh);
      this.panes.push(mesh);
    }
  }

  /** A lamp goes in with the metal round it, and one of them can be dark. */
  private wearLamp(m: THREE.MeshStandardMaterial, head: boolean): void {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.worn, { uHead: { value: head ? 1 : 0 } });
      s.vertexShader = dented(
        s.vertexShader,
        'uniform vec4 uDents[4]; varying float vSide;',
        (i) => `uDents[${i}]`,
      ).replace('float worn = 0.0;', 'float worn = 0.0; vSide = position.z;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vSide; uniform float uHead; uniform vec2 uDark;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float dark = vSide > 0.0 ? uDark.x : uDark.y;
          if (dark > 1.5 || (dark > 0.5 && uHead > 0.5)) {
            totalEmissiveRadiance *= 0.0; diffuseColor.rgb *= dark > 1.5 ? 0.06 : 0.35;
          }`,
        );
    };
    m.customProgramCacheKey = () => 'car-lamp-2';
  }

  look(l: Look): void {
    const { kit } = this;
    for (const [part, skin] of this.skins) {
      const wheel = part === 'wheelL' || part === 'wheelR';
      writeDents(l, (i, x, y, z, w) => {
        const a = skin.dents[i]!;
        // Wheels turn: they only get black.
        for (let n = 0; n < a.count; n += 1)
          a.setXYZW(n, x, y, z, wheel ? (l.burnt ? 1 : 0) : w);
        a.needsUpdate = true;
      });
    }
    writeDents(l, (i, x, y, z, w) =>
      this.worn.uDents.value[i]!.set(x, y, z, w),
    );
    const dark = l.dark === true ? 'right' : l.dark || 'none';
    const out = [
      dark === 'right' || dark === 'both',
      dark === 'left' || dark === 'both',
    ];
    const worst = (gone: boolean) => (l.burnt ? 2 : gone ? 1 : 0);
    this.worn.uDark.value.set(worst(out[0]!), worst(out[1]!));
    // No glow before a dark one: its place goes under the ground.
    this.headLens.forEach((at, i) => {
      const lens = this.lenses[i];
      if (!lens) return;
      lens.copy(at);
      if (l.burnt || out[i]) lens.y = -900;
    });
    for (const mesh of this.cabin)
      mesh.material = l.burnt ? kit.soot : kit.inside;
    this.dials.group.visible = !l.burnt;
    this.broke.fromArray(l.glass.map((g) => BROKE[g]));
    for (const mesh of this.panes) {
      mesh.visible = !l.burnt;
      mesh.material = l.glass.some((g) => g !== 'whole')
        ? this.broken
        : kit.glass;
    }
  }

  set(m: Motion, lamps: Lamps, _stand: number, door: number): void {
    const { spec } = this.kit;
    this.group.position.set(m.x, m.y, m.z);
    this.group.rotation.y = m.yaw;
    this.tilt.rotation.set(m.bank, 0, m.slope);
    this.body.rotation.set(m.lean, 0, m.nod);
    // Round a point low between the wheels.
    this.body.position.set(m.nod * 0.3, m.heave, -m.lean * 0.3);
    this.wheels.forEach((mesh, n) => {
      const z = n > 1 ? spec.track : -spec.track,
        rear = n % 2 === 1;
      // Each on its own spring: up on the kerb, down in the hole.
      const drop = m.drop[(rear ? 2 : 0) + (n > 1 ? 1 : 0)]!;
      m1.makeTranslation(rear ? spec.rear : spec.front, spec.wheel + drop, z);
      if (!rear) m1.multiply(m2.makeRotationY(m.steer));
      m1.multiply(m2.makeRotationZ(-(rear ? m.rollBack : m.roll)));
      // The piece was cut out at the front axle.
      mesh.matrix
        .copy(m1)
        .multiply(m2.makeTranslation(-spec.front, -spec.wheel, -z));
      mesh.matrixWorldNeedsUpdate = true;
    });
    const w = wheelPlace(spec);
    // Top towards the nose; it turns about its own middle.
    this.steering.rotation.set(-m.steer * 4.2, 0, -w.tilt);
    this.door.rotation.y = door * 1.05;
    const { head, tail, back } = this.lamps;
    if (head) head.emissiveIntensity = lamps.head * 5 + lamps.blink * 2;
    if (tail)
      tail.emissiveIntensity =
        lamps.tail * 0.9 + lamps.brake * 5 + lamps.blink * 2;
    if (back) back.emissiveIntensity = lamps.back * 3;
    this.dials.set(m.speed, m.revs, lamps.tail > 0);
  }
  shine(lit?: boolean): void {
    this.dials.shine(lit);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.dials.dispose();
    this.own.forEach((o) => o.dispose());
    for (const [part, skin] of this.skins) this.kit.giveBack(part, skin);
    for (const m of Object.values(this.lamps)) m.dispose();
    this.broken.dispose();
  }
}

/** Middle of the lamp on the right; the third brake light is not one of a pair. */
function lensMiddle(g: THREE.BufferGeometry): THREE.Vector3 {
  const p = g.getAttribute('position');
  const wide = g.boundingBox!.max.z * 0.5;
  const sum = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < p.count; i += 1) {
    if (p.getZ(i) < wide) continue;
    sum.x += p.getX(i);
    sum.y += p.getY(i);
    sum.z += p.getZ(i);
    n += 1;
  }
  return sum.divideScalar(Math.max(1, n));
}

/** The driver's door turns here (frame of the body). */
export function doorHinge(spec: VehicleSpec): THREE.Vector3 {
  const x = { hatch: 0.68, sedan: 0.8, van: 0.86, suv: 0.8, bike: 0 }[
    spec.kind
  ];
  return new THREE.Vector3(x, 0, spec.half[1] - 0.05);
}

const MOST_BIKES = 32;
class BikeModel implements VehicleModel {
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  readonly lenses = [
    new THREE.Vector3(0.52, 0.87, 0),
    new THREE.Vector3(-0.9, 0.7, 0),
  ];
  private readonly lamp = new THREE.Mesh(
    new THREE.CircleGeometry(0.076, 16).rotateY(Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  private readonly stop = new THREE.Mesh(
    new THREE.PlaneGeometry(0.095, 0.066).rotateY(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  constructor(
    private readonly bikes: Bikes,
    private readonly place: number,
    colour: number,
    private readonly dents: readonly THREE.InstancedBufferAttribute[],
    private readonly free: (place: number) => void,
  ) {
    this.group.name = 'drive:bike';
    this.group.add(this.body);
    this.lamp.position.set(0.518, 0.87, 0);
    this.stop.position.set(-0.903, 0.7, 0);
    this.body.add(this.lamp, this.stop);
    bikes.mesh.setColorAt(place, tint.setHex(colour));
    bikes.mesh.instanceColor!.needsUpdate = true;
  }

  look(l: Look): void {
    writeDents(l, (i, x, y, z, w) => {
      this.dents[i]!.setXYZW(this.place, x, y, z, w);
      this.dents[i]!.needsUpdate = true;
    });
    // It has only one: weak, and gone with the fire.
    this.shines = l.burnt ? 0 : l.dark && l.dark !== 'none' ? 0.45 : 1;
  }
  private shines = 1;

  set(m: Motion, lamps: Lamps, stand: number): void {
    // Fallen over it lies on bars and pegs.
    this.group.position.set(
      m.x,
      m.y + 0.1 * Math.min(1, Math.abs(m.down)),
      m.z,
    );
    this.group.rotation.set(0, m.yaw, 0);
    // On its side stand it leans to the left, as the parked ones do.
    this.body.rotation.set(m.lean - stand * 0.131, 0, m.slope + m.nod);
    this.group.updateMatrixWorld();
    // Bars: left is positive, seen from above.
    this.bikes.set(
      this.place,
      this.body.matrixWorld,
      m.roll * m.spec.wheel,
      m.steer * 0.8 + stand * 0.35,
      stand,
    );
    this.lamp.material.color
      .setRGB(1, 0.94, 0.8)
      .multiplyScalar((lamps.head * 2.5 + lamps.blink) * this.shines);
    this.stop.material.color
      .setRGB(1, 0.04, 0.02)
      .multiplyScalar(lamps.tail * 0.6 + lamps.brake * 2.4 + lamps.blink);
    this.lamp.visible = lamps.head + lamps.blink > 0;
    this.stop.visible = lamps.tail + lamps.brake + lamps.blink > 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of [this.lamp, this.stop]) {
      o.geometry.dispose();
      o.material.dispose();
    }
    this.look({ dents: [], glass: WHOLE, burnt: false, dark: false });
    this.free(this.place);
  }
}

/** The one of this visit, for damage.ts. */
export const garages: { current: Garage | undefined } = { current: undefined };

/** Makes models; what the kinds share is loaded once. */
export class Garage {
  readonly root = new THREE.Group();
  private readonly kits = new Map<VehicleKind, Promise<Kit>>();
  private bikes: Promise<Bikes> | undefined;
  private bikeDents: THREE.InstancedBufferAttribute[] = [];
  private readonly places: boolean[] = [];
  private gone = false;

  /** @param main false: a second one, for the vehicles of friends. */
  constructor(main = true) {
    this.root.name = 'driving';
    if (main) garages.current = this;
  }

  private kit(kind: VehicleKind): Promise<Kit> {
    let kit = this.kits.get(kind);
    if (!kit) {
      kit = loadVehicle(kind).then(async ({ geometry, material }) => {
        const spec = SPECS[kind];
        return new Kit(
          spec,
          await beside(takeApart(spec, geometry), true),
          lined(material),
          await beside(makeCabin(spec), true),
        );
      });
      kit.catch(() => this.kits.delete(kind));
      this.kits.set(kind, kit);
    }
    return kit;
  }

  /** So that the first ride begins at once. */
  want(kind: VehicleKind): void {
    void (kind === 'bike' ? this.allBikes() : this.kit(kind)).catch(
      () => undefined,
    );
  }

  private allBikes(): Promise<Bikes> {
    this.bikes ??= loadVehicle('bike').then(({ geometry, material }) => {
      const bikes = new Bikes(geometry, material, MOST_BIKES);
      this.bikeDents = addDents(geometry, MOST_BIKES);
      const before = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (s, r) => {
        before(s, r);
        wears(s);
      };
      material.customProgramCacheKey = () => 'vehicle-moves-worn';
      bikes.mesh.count = MOST_BIKES;
      const away = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < MOST_BIKES; i += 1) bikes.set(i, away, 0, 0, 0);
      this.root.add(bikes.mesh);
      return bikes;
    });
    return this.bikes;
  }

  async make(
    kind: VehicleKind,
    colour: number,
  ): Promise<VehicleModel | undefined> {
    let model: VehicleModel;
    if (kind === 'bike') {
      const bikes = await this.allBikes();
      let place = this.places.findIndex((used) => !used);
      if (place < 0) place = this.places.length;
      if (place >= MOST_BIKES) return undefined;
      this.places[place] = true;
      model = new BikeModel(bikes, place, colour, this.bikeDents, (i) => {
        this.places[i] = false;
        bikes.set(i, new THREE.Matrix4().makeScale(0, 0, 0), 0, 0, 0);
      });
    } else model = new CarModel(await this.kit(kind), colour);
    if (this.gone) {
      model.dispose();
      return undefined;
    }
    this.root.add(model.group);
    // A parked one has its shade from the car park; this one takes its own with it.
    shadeVehicle(model.group, ...VEHICLE_SHADE[kind]);
    return model;
  }

  dispose(): void {
    this.gone = true;
    if (garages.current === this) garages.current = undefined;
    this.root.removeFromParent();
    for (const k of this.kits.values())
      void k.then(
        (kit) => kit.dispose(),
        () => undefined,
      );
    void this.bikes?.then(
      (b) => b.dispose(),
      () => undefined,
    );
  }
}
