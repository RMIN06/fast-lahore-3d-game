import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Mesh,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Vec3 } from '../../minigames/types';
import type { Stage } from '../kit/stage';

// What everybody came for: paper planes over the rows, lamps in the grass, or a
// fleet of paper boats. One shape each, many times; nothing is made in a frame.

/** Drops that fall into the puddle at a time. */
const DROPS = 16;

const M = new Matrix4(),
  Q = new Quaternion(),
  E = new Euler(),
  P = new Vector3(),
  S = new Vector3(1, 1, 1);

const flat = (points: number[]) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
};

/** Nose to −z, 30 cm long. */
const planeShape = () =>
  flat([
    ...[0, 0, -0.16, -0.11, 0.02, 0.14, -0.012, 0, 0.14],
    ...[0, 0, -0.16, 0.012, 0, 0.14, 0.11, 0.02, 0.14],
    ...[0, 0, -0.16, -0.012, 0, 0.14, 0, -0.045, 0.14],
    ...[0, 0, -0.16, 0, -0.045, 0.14, 0.012, 0, 0.14],
  ]);

/** A folded boat, 26 cm long, on the water at y = 0. */
const boatShape = () => {
  const out: number[] = [];
  for (const s of [-1, 1])
    for (const e of [-1, 1])
      out.push(
        ...[0, -0.01, 0, 0.055 * s, 0.05, 0, 0, 0.075, 0.13 * e],
        ...[0, 0.13, 0, 0.03 * s, 0.03, 0, 0, 0.03, 0.06 * e],
      );
  return flat(out);
};

/** Frees what a show has made when the story ends. */
function many(
  s: Stage,
  shape: BufferGeometry,
  material: MeshStandardMaterial | MeshBasicMaterial,
  count: number,
) {
  const mesh = new InstancedMesh(shape, material, count);
  mesh.frustumCulled = false;
  s.add(mesh);
  s.onEnd(() => {
    mesh.removeFromParent();
    mesh.dispose();
    shape.dispose();
    material.dispose();
  });
  return mesh;
}
const paper = () =>
  new MeshStandardMaterial({
    color: '#fbf8ee',
    roughness: 0.9,
    side: DoubleSide,
  });

/** Every guest throws a plane towards the stage; they glide, turn and land. */
export function planes(s: Stage, from: readonly Vec3[], stage: Vec3): void {
  if (!s.drawn || !from.length) return;
  const n = from.length * 2;
  const mesh = many(s, planeShape(), paper(), n);
  mesh.castShadow = true;
  const flights = Array.from({ length: n }, (_, i) => {
    const a = from[i % from.length]!;
    const dx = stage[0] - a[0],
      dz = stage[2] - a[2];
    const far = Math.hypot(dx, dz) || 1;
    return {
      a,
      dx: dx / far,
      dz: dz / far,
      reach: far * (0.55 + 0.6 * s.random()),
      rise: 1.4 + s.random() * 1.5,
      bend: (s.random() - 0.5) * 3.4,
      wait: (i % from.length) * 0.05 + (i >= from.length ? 3.2 : 0),
      time: 2.6 + s.random() * 1.8,
      floor: stage[1],
      roll: s.random() * 6,
    };
  });
  let t = 0;
  const point = (f: (typeof flights)[number], k: number, out: Vector3) => {
    const along = f.reach * (1 - (1 - k) ** 1.5);
    const aside = f.bend * k * k;
    const start = f.a[1] + 1.45;
    const y =
      start +
      f.rise * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.62) -
      k * k * (start + f.rise * 0.55 - f.floor - 0.05);
    return out.set(
      f.a[0] + f.dx * along - f.dz * aside,
      Math.max(f.floor + 0.05, y),
      f.a[2] + f.dz * along + f.dx * aside,
    );
  };
  const ahead = new Vector3();
  const place = () => {
    flights.forEach((f, i) => {
      const k = Math.min(1, Math.max(0, (t - f.wait) / f.time));
      point(f, k, P);
      point(f, Math.min(1, k + 0.02), ahead).sub(P);
      const flying = k > 0 && k < 1;
      const pitch = flying
        ? Math.atan2(ahead.y, Math.hypot(ahead.x, ahead.z))
        : 0;
      if (k < 0.99) f.roll = Math.atan2(-ahead.x, -ahead.z);
      Q.setFromEuler(E.set(pitch, f.roll, flying ? f.bend * 0.16 : 0, 'YXZ'));
      S.setScalar(k > 0 ? 1.25 : 0.0001);
      mesh.setMatrixAt(i, M.compose(P, Q, S));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place();
  s.each((dt) => {
    if (t > 9) return;
    t += dt;
    place();
  });
}

/** Lamps in rings on the grass; `light` lets them grow bright. */
export function lamps(s: Stage, at: Vec3, count: number): { light(): void } {
  if (!s.drawn) return { light() {} };
  const shade = new MeshBasicMaterial({ color: '#7a4a1e', toneMapped: false });
  const mesh = many(
    s,
    new CylinderGeometry(0.075, 0.095, 0.2, 10).translate(0, 0.1, 0),
    shade,
    count,
  );
  const glow = new MeshBasicMaterial({
    color: '#ffb35c',
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
  });
  const pools = many(
    s,
    new CircleGeometry(0.62, 24).rotateX(-Math.PI / 2),
    glow,
    count,
  );
  for (let i = 0; i < count; i += 1) {
    const ring = i % 2 ? 4.9 : 1.75;
    const a = (i / count) * 2 * Math.PI + (i % 2 ? 0 : 0.2);
    P.set(at[0] + Math.cos(a) * ring, at[1] + 0.02, at[2] + Math.sin(a) * ring);
    Q.identity();
    S.setScalar(1);
    mesh.setMatrixAt(i, M.compose(P, Q, S));
    P.y += 0.015;
    pools.setMatrixAt(i, M.compose(P, Q, S));
  }
  let goal = 0.45,
    now = 0.3;
  s.each((dt) => {
    now += (goal - now) * Math.min(1, dt * 1.5);
    const flicker = now * (1 + 0.05 * Math.sin(s.clock * 9));
    shade.color.setRGB(1.0 * flicker, 0.66 * flicker, 0.3 * flicker);
    glow.opacity = 0.22 * flicker;
  });
  return {
    light: () => {
      goal = 1.25;
    },
  };
}

/** A puddle of official size and its fleet; `start` begins the race. */
export function boats(
  s: Stage,
  at: Vec3,
  yaw: number,
  count: number,
): { start(): void } {
  if (!s.drawn) return { start() {} };
  const water = new Mesh(
    new CircleGeometry(1, 72).rotateX(-Math.PI / 2),
    // Rain water shows the sky more than the mud under it.
    new MeshStandardMaterial({
      color: '#8796a3',
      roughness: 0.1,
      metalness: 0.6,
      transparent: true,
      opacity: 0.9,
    }),
  );
  // No puddle is round.
  const edge = water.geometry.getAttribute('position');
  for (let i = 1; i < edge.count; i += 1) {
    const a = ((i - 1) / 72) * Math.PI * 2;
    const r = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + 2.4);
    edge.setXYZ(i, edge.getX(i) * r, 0, edge.getZ(i) * r);
  }
  water.scale.set(3.1, 1, 1.7);
  water.position.set(at[0], at[1] + 0.03, at[2]);
  water.rotation.y = yaw;
  water.receiveShadow = true;
  s.add(water);
  s.onEnd(() => {
    water.removeFromParent();
    water.geometry.dispose();
    water.material.dispose();
  });
  const mesh = many(s, boatShape(), paper(), count);
  const fleet = Array.from({ length: count }, (_, i) => ({
    lane: ((i + 0.5) / count - 0.5) * 2.1,
    speed: 0.32 + s.random() * 0.22,
    phase: s.random() * 6,
    x: -2.3,
  }));
  // Rings where the drops fall.
  const rings = many(
    s,
    new RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: '#dfe8ee',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
    DROPS,
  );
  const drops = Array.from({ length: DROPS }, () => ({
    x: 0,
    z: 0,
    age: s.random(),
  }));
  let racing = false;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const place = () => {
    fleet.forEach((b, i) => {
      const z =
        b.lane * (1 - 0.25 * Math.abs(b.x / 2.4)) +
        0.05 * Math.sin(b.phase * 2);
      P.set(
        at[0] + cos * b.x + sin * z,
        at[1] + 0.035 + 0.006 * Math.sin(b.phase * 3),
        at[2] - sin * b.x + cos * z,
      );
      Q.setFromEuler(
        E.set(
          0,
          yaw + Math.PI / 2 + 0.25 * Math.sin(b.phase),
          0.1 * Math.sin(b.phase * 2.3),
        ),
      );
      S.setScalar(1.35);
      mesh.setMatrixAt(i, M.compose(P, Q, S));
    });
    mesh.instanceMatrix.needsUpdate = true;
    drops.forEach((d, i) => {
      const x = d.x * 2.7,
        z = d.z * 1.4;
      P.set(
        at[0] + cos * x + sin * z,
        at[1] + 0.036,
        at[2] - sin * x + cos * z,
      );
      rings.setMatrixAt(
        i,
        M.compose(P, Q.identity(), S.setScalar(0.03 + d.age * 0.24)),
      );
    });
    rings.instanceMatrix.needsUpdate = true;
  };
  place();
  s.each((dt) => {
    for (const d of drops)
      if ((d.age += dt * 1.6) > 1) {
        const a = Math.random() * Math.PI * 2,
          r = Math.sqrt(Math.random());
        d.x = Math.cos(a) * r;
        d.z = Math.sin(a) * r;
        d.age = 0;
      }
    for (const b of fleet) {
      b.phase += dt;
      if (racing)
        b.x = Math.min(
          2.35,
          b.x + b.speed * dt * (1 + 0.5 * Math.sin(b.phase)),
        );
    }
    place();
  });
  return {
    start: () => {
      racing = true;
    },
  };
}
