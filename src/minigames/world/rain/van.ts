import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  AdditiveBlending,
} from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { NavMeshQuery } from 'recast-navigation';
import { loadVehicle } from '../../../realism/vehicles';
import { fxLoop, fxPlay } from '../../../fx/sound';
import type { FxLoop } from '../../../fx/sound';
import { pointInPolygon } from '../../../systems/campus-geometry';
import type { Campus } from '../../../types/campus';
import { groundTypeAt, HARD } from '../../../world/ground-map';
import type { GroundMap } from '../../../world/ground-map';
import type { MiniGameContext, Vec3 } from '../../types';
import { ground, pointAlong, wayLength } from '../routes';

// The canteen's van: it waits with its lamps on at one end of a straight piece
// of paving, drives through a big pool beside the way and stops at the other
// end. It never touches anybody: for somebody in its lane it brakes and honks.

/** From the pool to where the van waits, and to where it stops (m). */
const ROOM = [
  [15, 11],
  [11, 8],
] as const;
const WIDE = 1.05;
/** Pools lie on the ground of the campus, not on terraces (m). */
const LOW = 0.2;

export interface Lane {
  from: Vec3;
  /** Middle of the pool. */
  pool: Vec3;
  to: Vec3;
  /** Direction on the ground. */
  dx: number;
  dz: number;
  /** From where it waits to the pool, and from there to where it stops (m). */
  before: number;
  after: number;
  /** Metres along the way of the player where the pool lies. */
  along: number;
}

export const insideBuilding = (campus: Campus, x: number, z: number) =>
  campus.buildings.some(
    (b) => b.footprint && pointInPolygon([x, z], b.footprint),
  );

/** Straight pieces of paving beside the way, wide enough for a van and somebody walking. */
export function lanesBeside(
  query: NavMeshQuery,
  map: GroundMap,
  way: readonly Vec3[],
  /** Under a roof or in a building no van drives. */
  indoors: (x: number, z: number) => boolean,
  most = 2,
  apart = 45,
): Lane[] {
  const out: Lane[] = [],
    long = wayLength(way);
  const free = (x: number, y: number, z: number) => {
    if (groundTypeAt(map, x, z) !== HARD || indoors(x, z)) return undefined;
    const at = ground(query, [x, y, z], 0.35);
    return at && at[1] < LOW && Math.hypot(at[0] - x, at[2] - z) < 0.12
      ? at
      : undefined;
  };
  for (const [before, after] of ROOM)
    for (
      let along = 22;
      along < long - 14 && out.length < (before > 12 ? most : 1);
      along += 2
    ) {
      if (out.some((l) => Math.abs(l.along - along) < apart)) continue;
      const { at, yaw } = pointAlong(way, along);
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      const lane = ((): Lane | undefined => {
        for (const side of [2.1, -2.1, 2.7, -2.7, 1.6, -1.6, 3.6, -3.6])
          // The way itself is never quite straight: a few directions near it.
          for (const turn of [0, 0.12, -0.12, 0.25, -0.25])
            for (const way1 of [-1, 1]) {
              const c = Math.cos(turn) * way1,
                s = Math.sin(turn) * way1;
              const dx = fx * c - fz * s,
                dz = fx * s + fz * c;
              const px = at[0] - fz * side,
                pz = at[2] + fx * side;
              const points: Vec3[] = [];
              for (let d = -before - 2.2; d <= after + 2.2; d += 1.1) {
                let mid: Vec3 | undefined;
                for (const w of [-WIDE, WIDE, 0]) {
                  mid = free(px + dx * d - dz * w, at[1], pz + dz * d + dx * w);
                  if (!mid) break;
                }
                if (!mid || Math.abs(mid[1] - at[1]) > 0.25) break;
                points.push(mid);
              }
              if (points.length < Math.floor((before + after + 4.4) / 1.1) + 1)
                continue;
              const y = (d: number) =>
                points[Math.round((d + before + 2.2) / 1.1)]![1];
              const spot = (d: number): Vec3 => [
                px + dx * d,
                y(d),
                pz + dz * d,
              ];
              return {
                from: spot(-before),
                pool: spot(0),
                to: spot(after),
                dx,
                dz,
                before,
                after,
                along,
              };
            }
        return undefined;
      })();
      if (lane) out.push(lane);
    }
  return out;
}

/** Share of the water sheet that reaches somebody (0..1): near the pool, beside the van. */
export function reachOf(
  lane: Lane,
  x: number,
  z: number,
  speed: number,
): number {
  const along = (x - lane.pool[0]) * lane.dx + (z - lane.pool[2]) * lane.dz,
    aside = Math.abs(
      (x - lane.pool[0]) * -lane.dz + (z - lane.pool[2]) * lane.dx,
    );
  const near = Math.max(0, 1 - Math.max(0, Math.abs(along) - 2.2) / 2.2),
    close = Math.max(0, Math.min(1, 1 - (aside - 2.6) / 2.2));
  return near * close * Math.min(1, speed / 7);
}

const LONG = 1.75,
  HALF = 0.8,
  TOP = 1.8;

export class Van {
  readonly group = new Group();
  phase: 'waits' | 'drives' | 'stopped' = 'waits';
  /** Metres from the start of the lane. */
  private gone = 0;
  speed = 0;
  /** Its wheels are in the pool: true for one frame. */
  splashes = false;
  private wet = false;
  private horn = 0;
  private held = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly lamps: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private readonly tyres: FxLoop;
  private mesh: InstancedMesh | undefined;
  private dead = false;

  constructor(
    private readonly ctx: MiniGameContext,
    parent: Group,
    readonly lane: Lane,
    private readonly floor: (x: number, z: number) => number,
  ) {
    this.group.rotation.y = Math.atan2(-lane.dz, lane.dx);
    parent.add(this.group);
    const { R, world } = ctx;
    this.body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(lane.from[0], lane.from[1] + TOP / 2, lane.from[2])
        .setRotation({
          x: 0,
          y: Math.sin(this.group.rotation.y / 2),
          z: 0,
          w: Math.cos(this.group.rotation.y / 2),
        }),
    );
    world.createCollider(R.ColliderDesc.cuboid(LONG, TOP / 2, HALF), this.body);
    const glow = (x: number, z: number, color: string, size: number) => {
      const m = new Mesh(
        new PlaneGeometry(size, size),
        new MeshBasicMaterial({
          color,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      // Soft round light without a picture: the corners fade in the shader.
      m.material.defines = { USE_UV: '' };
      m.material.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <map_fragment>',
          'float lampR = length(vUv - 0.5) * 2.0; diffuseColor.rgb *= pow(max(0.0, 1.0 - lampR), 2.2) + 1.6 * smoothstep(0.24, 0.12, lampR);',
        );
      };
      m.position.set(x, 0.78, z);
      m.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.group.add(m);
      this.lamps.push(m);
    };
    for (const z of [-0.55, 0.55]) {
      glow(1.72, z, '#ffe9bd', 0.95);
      glow(-1.72, z, '#ff2a18', 0.5);
    }
    this.tyres = fxLoop('fx-rain-tyres', { gain: 0 });
    void loadVehicle('van').then(
      ({ geometry, material }) => {
        if (this.dead) {
          geometry.dispose();
          material.dispose();
          return;
        }
        const mesh = new InstancedMesh(geometry, material, 1);
        mesh.setMatrixAt(0, new Matrix4());
        mesh.setColorAt(0, new Color('#d9d8d3'));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.mesh = mesh;
        this.group.add(mesh);
      },
      () => undefined, // without the model the pool is still a pool
    );
    this.put();
  }

  private put() {
    const { from, dx, dz } = this.lane;
    const x = from[0] + dx * this.gone,
      z = from[2] + dz * this.gone,
      y = this.floor(x, z);
    this.group.position.set(x, y, z);
    this.body.setNextKinematicTranslation({ x, y: y + TOP / 2 + 0.02, z });
  }
  start() {
    if (this.phase !== 'waits') return;
    this.phase = 'drives';
    this.honk();
  }
  private honk() {
    if (this.horn > 0) return;
    this.horn = 1.6;
    const { x, y, z } = this.group.position;
    fxPlay('fx-rain-horn', { at: [x, y + 1, z], gain: 0.8 });
  }

  update(dt: number, feet: Vec3): void {
    this.splashes = false;
    this.horn -= dt;
    const { from, dx, dz } = this.lane,
      whole = this.lane.before + this.lane.after;
    if (this.phase === 'drives') {
      const ahead = (feet[0] - from[0]) * dx + (feet[2] - from[2]) * dz,
        aside = Math.abs((feet[0] - from[0]) * -dz + (feet[2] - from[2]) * dx);
      const gap = ahead - this.gone - LONG;
      const blocked = gap > -0.5 && aside < HALF + 0.55;
      // Room to stop: for somebody in the lane, and at its end.
      const room = Math.min(whole - this.gone, blocked ? gap - 1.3 : 99);
      const top = Math.min(9.5, Math.sqrt(Math.max(0, 2 * 6 * room)));
      this.speed =
        this.speed < top ? Math.min(top, this.speed + 4.6 * dt) : top;
      if (blocked && gap < 9) {
        this.honk();
        this.held += this.speed < 0.2 ? dt : 0;
      }
      this.gone = Math.min(whole, this.gone + this.speed * dt);
      this.put();
      // The front wheels sit a good metre before the middle.
      if (!this.wet && this.gone + 1.1 > this.lane.before) {
        this.wet = true;
        this.splashes = this.speed > 1.5;
      }
      if (whole - this.gone < 0.05 || this.held > 6) {
        this.phase = 'stopped';
        this.speed = 0;
      }
    }
    const { x, y, z } = this.group.position;
    this.tyres.set({
      gain: Math.min(1, this.speed / 8) * 0.9,
      rate: 0.85 + this.speed * 0.025,
      at: [x, y + 0.3, z],
    });
  }

  dispose(): void {
    this.dead = true;
    this.tyres.stop(0.2);
    this.ctx.world.removeRigidBody(this.body);
    this.mesh?.dispose();
  }
}
