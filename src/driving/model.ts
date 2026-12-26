import * as THREE from 'three';
import { loadVehicle } from '../realism/vehicles';
import type { VehicleKind } from '../realism/manifest';
import { Bikes } from '../minigames/parkingpuzzle/bike';
import { makeCabin, makeSteering, wheelPlace } from './cabin';
import { catchesDash, Dials } from './dash';
import { takeApart } from './cut';
import type { Part } from './cut';
import type { Motion } from './motion';
import type { VehicleSpec } from './specs';
import { SPECS } from './specs';

// What one sees of a vehicle somebody drives or has driven: its own wheels that
// turn and steer, a body on springs, lamps, a door that opens, a cabin.

/** The same paint as on the parked ones, and a grey lining on the inside. */
function lined(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = m.onBeforeCompile.bind(m);
  m.side = THREE.DoubleSide;
  m.shadowSide = THREE.FrontSide;
  m.onBeforeCompile = (s, r) => {
    before(s, r);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `if (!gl_FrontFacing) {
          diffuseColor.rgb = vec3(0.17, 0.165, 0.155);
          roughnessFactor = 0.95; metalnessFactor = 0.0;
        }
        #include <normal_fragment_begin>`,
      );
  };
  m.customProgramCacheKey = () => 'vehicle-lined';
  return m;
}

/** Parts of one kind, shared by all cars of it. */
class Kit {
  readonly cabin: THREE.BufferGeometry;
  readonly steering: THREE.BufferGeometry;
  readonly inside = catchesDash(
    new THREE.MeshStandardMaterial({
      name: 'cabin',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
    }),
  );
  readonly glass = new THREE.MeshStandardMaterial({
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
  constructor(
    readonly spec: VehicleSpec,
    readonly parts: Map<Part, THREE.BufferGeometry>,
    readonly paint: THREE.MeshStandardMaterial,
  ) {
    this.cabin = makeCabin(spec);
    this.steering = makeSteering(wheelPlace(spec).r);
  }
  dispose() {
    for (const g of this.parts.values()) g.dispose();
    this.cabin.dispose();
    this.steering.dispose();
    this.paint.dispose();
    this.inside.dispose();
    this.glass.dispose();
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
  /** Lets the dials light up what is round them (cars only). */
  shine?(): void;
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
  private readonly wheels: THREE.InstancedMesh[] = [];
  private readonly steering: THREE.Mesh;
  private readonly dials: Dials;
  private readonly door = new THREE.Group();
  private readonly lamps: Partial<
    Record<'head' | 'tail' | 'back', THREE.MeshStandardMaterial>
  > = {};
  private readonly own: THREE.InstancedMesh[] = [];

  constructor(
    private readonly kit: Kit,
    colour: number,
  ) {
    const { parts, spec } = kit;
    this.group.name = `drive:${spec.kind}`;
    this.group.add(this.tilt);
    this.tilt.add(this.body);
    const painted = (
      g: THREE.BufferGeometry,
      n: number,
      to: THREE.Object3D,
    ) => {
      const mesh = new THREE.InstancedMesh(g, kit.paint, n);
      for (let i = 0; i < n; i += 1) {
        mesh.setMatrixAt(i, m1.identity());
        mesh.setColorAt(i, tint.setHex(colour));
      }
      mesh.castShadow = mesh.receiveShadow = true;
      // The sphere of the geometry would not follow the wheels.
      mesh.frustumCulled = n === 1;
      to.add(mesh);
      this.own.push(mesh);
      return mesh;
    };
    painted(parts.get('body')!, 1, this.body);
    const hinge = doorHinge(spec);
    this.door.position.copy(hinge);
    this.body.add(this.door);
    const leaf = parts.get('door');
    if (leaf) painted(leaf, 1, this.door).position.copy(hinge).negate();
    for (const part of ['wheelL', 'wheelR'] as const) {
      const g = parts.get(part);
      if (g) this.wheels.push(painted(g, 2, this.tilt));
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
    const inside = new THREE.Mesh(kit.cabin, kit.inside);
    inside.receiveShadow = true;
    this.body.add(inside);
    this.steering = new THREE.Mesh(kit.steering, kit.inside);
    const w = wheelPlace(spec);
    this.steering.position.set(w.x, w.y, w.z);
    this.steering.rotation.order = 'ZYX';
    this.body.add(this.steering);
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
    this.wheels.forEach((mesh, side) => {
      const z = side ? spec.track : -spec.track;
      for (let i = 0; i < 2; i += 1) {
        const x = i ? spec.rear : spec.front;
        m1.makeTranslation(x, spec.wheel, z);
        if (!i) m1.multiply(m2.makeRotationY(m.steer));
        m1.multiply(m2.makeRotationZ(-(i ? m.rollBack : m.roll)));
        // The piece was cut out at the front axle.
        m1.multiply(m2.makeTranslation(-spec.front, -spec.wheel, -z));
        mesh.setMatrixAt(i, m1);
      }
      mesh.instanceMatrix.needsUpdate = true;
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
  shine(): void {
    this.dials.shine();
  }

  dispose(): void {
    this.group.removeFromParent();
    this.dials.dispose();
    this.own.forEach((o) => o.dispose());
    for (const m of Object.values(this.lamps)) m.dispose();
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

  set(m: Motion, lamps: Lamps, stand: number): void {
    this.group.position.set(m.x, m.y, m.z);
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
      .multiplyScalar(lamps.head * 2.5 + lamps.blink);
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
    this.free(this.place);
  }
}

/** Makes models; what the kinds share is loaded once. */
export class Garage {
  readonly root = new THREE.Group();
  private readonly kits = new Map<VehicleKind, Promise<Kit>>();
  private bikes: Promise<Bikes> | undefined;
  private readonly places: boolean[] = [];
  private gone = false;

  constructor() {
    this.root.name = 'driving';
  }

  private kit(kind: VehicleKind): Promise<Kit> {
    let kit = this.kits.get(kind);
    if (!kit) {
      kit = loadVehicle(kind).then(
        ({ geometry, material }) =>
          new Kit(
            SPECS[kind],
            takeApart(SPECS[kind], geometry),
            lined(material),
          ),
      );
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
      model = new BikeModel(bikes, place, colour, (i) => {
        this.places[i] = false;
        bikes.set(i, new THREE.Matrix4().makeScale(0, 0, 0), 0, 0, 0);
      });
    } else model = new CarModel(await this.kit(kind), colour);
    if (this.gone) {
      model.dispose();
      return undefined;
    }
    this.root.add(model.group);
    return model;
  }

  dispose(): void {
    this.gone = true;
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
