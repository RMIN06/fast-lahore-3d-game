import { Group, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANKLE,
  BALL,
  bodyShade,
  CAPACITY,
  ContactShade,
  footShade,
  groundPlane,
  lampCast,
  shadeBodies,
  shadeVehicle,
} from './contact-shade';
import type { ShadeBody } from './contact-shade';

const oval = () => ({ a: 0, b: 0, alpha: 0, lying: 0 });

describe('under a foot', () => {
  it('is dark and small on the ground, pale and wider when lifted', () => {
    const down = footShade(0),
      up = footShade(0.15),
      gone = footShade(0.6);
    expect(down.alpha).toBeGreaterThan(0.55);
    expect(down.size).toBe(1);
    expect(up.alpha).toBeLessThan(down.alpha / 2);
    expect(up.size).toBeGreaterThan(1.3);
    expect(gone.alpha).toBe(0);
  });

  it('changes without a jump, so nothing flickers', () => {
    for (let lift = 0; lift < 0.7; lift += 0.005)
      expect(
        Math.abs(footShade(lift + 0.005).alpha - footShade(lift).alpha),
      ).toBeLessThan(0.04);
  });
});

describe('under a body', () => {
  it('is larger and darker under somebody who sits or lies', () => {
    const stands = bodyShade(0.95, 1.6, 0.1, oval());
    const sits = bodyShade(0.5, 1.2, 0.4, oval());
    const lies = bodyShade(0.12, 0.15, 1.5, oval());
    expect(sits.a).toBeGreaterThan(stands.a);
    expect(sits.alpha).toBeGreaterThan(stands.alpha);
    expect(lies.a).toBeGreaterThan(0.9);
    expect(lies.b).toBeLessThan(lies.a / 2);
    expect(lies.alpha).toBeGreaterThan(sits.alpha);
    expect(stands.a).toBeCloseTo(stands.b);
  });

  it('goes away in the air', () => {
    expect(bodyShade(1.8, 2.4, 0.1, oval()).alpha).toBe(0);
  });
});

describe('the ground under an oval', () => {
  const plane = () => ({ gx: 0, gz: 0, rough: 0 });
  it('lies on a slope', () => {
    // Rising to the east by 0.1 per metre, looking east.
    const p = groundPlane(1, 1.03, 0.97, 1, 1, 1, 0, 0.3, 0.3, plane());
    expect(p.gx).toBeCloseTo(0.1);
    expect(p.gz).toBeCloseTo(0);
    expect(p.rough).toBeCloseTo(0);
  });

  it('turns with the direction it looks in', () => {
    // Looking south (+z) on ground that rises to the south.
    const p = groundPlane(0, 0.03, -0.03, 0, 0, 0, 1, 0.3, 0.3, plane());
    expect(p.gx).toBeCloseTo(0);
    expect(p.gz).toBeCloseTo(0.1);
  });

  it('knows a step from a slope and stays flat there', () => {
    const p = groundPlane(0, 0.16, 0, 0, 0, 1, 0, 0.3, 0.3, plane());
    expect(p.rough).toBeCloseTo(0.16);
    expect(p.gx).toBeCloseTo(0);
    expect(p.gz).toBeCloseTo(0);
  });
});

describe('the shadow of a lamp at night', () => {
  const cast = () => ({ dx: 1, dz: 0, length: 0, alpha: 0 });
  const lamp = (x: number, z: number, w = 1) => ({ x, y: 3.2, z, w });

  it('falls away from the nearest lamp and grows with the distance', () => {
    const close = lampCast(1, 0, 0, [lamp(0, 0)], cast());
    expect(close.dx).toBeCloseTo(1);
    expect(close.alpha).toBeGreaterThan(0.2);
    const far = lampCast(0, 0, 3, [lamp(0, 0)], cast());
    expect(far.dz).toBeCloseTo(1);
    expect(far.length).toBeGreaterThan(close.length);
  });

  it('is nothing by day, far from lamps or between two that are alike', () => {
    expect(lampCast(1, 0, 0, [lamp(0, 0, 0)], cast()).alpha).toBe(0);
    expect(lampCast(30, 0, 0, [lamp(0, 0)], cast()).alpha).toBe(0);
    expect(
      lampCast(2, 0, 0, [lamp(0, 0), lamp(4, 0)], cast()).alpha,
    ).toBeLessThan(0.01);
  });

  it('does not jump on the way from one lamp to the next', () => {
    const lamps = [lamp(0, 0), lamp(8, 0)];
    let before = lampCast(1, 0, 0.5, lamps, cast());
    let was = before.alpha * before.dx;
    for (let x = 1.05; x < 7; x += 0.05) {
      before = lampCast(x, 0, 0.5, lamps, cast());
      const now = before.alpha * before.dx;
      expect(Math.abs(now - was)).toBeLessThan(0.08);
      was = now;
    }
  });
});

/** Somebody who stands at the group, looking to −Z, the left foot lifted. */
function person(group: Object3D, lift = 0, name = ''): ShadeBody {
  group.name = name;
  const joints: Record<string, [number, number, number]> = {
    pelvis: [0, 0.95, 0],
    head: [0, 1.6, 0],
    foot_l: [-0.1, ANKLE + lift, 0.05],
    ball_l: [-0.1, BALL + lift, -0.09],
    foot_r: [0.1, ANKLE, 0.05],
    ball_r: [0.1, BALL, -0.09],
  };
  return {
    group,
    joint: (n: string, out: Vector3) => {
      out.fromArray(joints[n]!).add(group.position);
      return true;
    },
  };
}

describe('the mesh', () => {
  afterEach(() => shadeBodies.clear());

  const world = () => {
    const scene = new Scene(),
      camera = new PerspectiveCamera();
    camera.position.set(0, 2, 5);
    camera.updateMatrixWorld();
    return { scene, camera };
  };
  const add = (scene: Scene, lift = 0, name = '') => {
    const group = new Group();
    scene.add(group);
    const body = person(group, lift, name);
    shadeBodies.add(body);
    return body;
  };
  const drawn = (shade: ContactShade, scene: Scene, camera: PerspectiveCamera) => {
    scene.updateMatrixWorld();
    shade.update(scene, camera);
    return shade.quads();
  };

  it('has one quad under each foot and one under the body', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    add(scene, 0.2);
    const quads = drawn(shade, scene, camera);
    expect(quads).toHaveLength(3);
    const [left, right, body] = quads;
    expect(left!.dark).toBeLessThan(right!.dark / 2);
    expect(left!.a).toBeGreaterThan(right!.a);
    expect(body!.a).toBeGreaterThan(right!.a);
    // Just over the ground.
    for (const q of quads) expect(q.y).toBeCloseTo(0.012);
    shade.dispose();
  });

  it('takes each foot down to its own step', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    const body = add(scene);
    shadeBodies.delete(body);
    shadeBodies.add({
      group: body.group,
      joint: (n: string, out: Vector3) => body.joint(n, out),
      ground: (x) => (x < 0 ? 0.16 : 0),
    });
    const [left, right] = drawn(shade, scene, camera);
    expect(left!.y).toBeCloseTo(0.172);
    expect(right!.y).toBeCloseTo(0.012);
    shade.dispose();
  });

  it('leaves out who is hidden, sits in a car or is far away', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    add(scene).group.visible = false;
    add(scene, 0, 'ride:friend');
    add(scene).group.position.set(0, 0, -80);
    expect(drawn(shade, scene, camera)).toHaveLength(0);
    shade.dispose();
  });

  it('forgets who is in no scene, and keeps who is in another one', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    const gone = add(scene);
    add(new Scene());
    gone.group.removeFromParent();
    expect(drawn(shade, scene, camera)).toHaveLength(0);
    expect(shadeBodies.size).toBe(1);
    shade.dispose();
  });

  it('never writes more quads than it has room for', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    for (let i = 0; i < CAPACITY; i += 1) add(scene);
    expect(drawn(shade, scene, camera)).toHaveLength(CAPACITY);
    shade.dispose();
  });

  it('lies an oval under a vehicle that was driven', () => {
    const { scene, camera } = world();
    const shade = new ContactShade();
    const car = new Group();
    scene.add(car);
    shadeVehicle(car, 4, 2);
    const [quad] = drawn(shade, scene, camera);
    expect(quad!.a).toBeCloseTo(2);
    car.removeFromParent();
    expect(drawn(shade, scene, camera)).toHaveLength(0);
    shade.dispose();
  });
});
