import { useEffect, useMemo, useRef, useState } from 'react';
import { presetOf } from '../systems/presets';
import { curtainOpen } from '../state/curtain';
import { useAppStore } from '../state/app-store';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getNavMeshPositionsAndIndices,
  importNavMesh,
  init,
} from 'recast-navigation';
import { CharacterRig } from '../world/character-mesh';
import { NpcGeometryCache, npcLook } from '../world/npc-meshes';
import { createNpcSim, wayBetween } from '../world/npc-world';
import { loadFile } from '../world/packed';
import { loadedCampus } from '../world/campus';
import type { Activity, MotionInput } from '../realism/people-motion';
import { RUN_FROM, WALK_FROM } from '../systems/character';
import { ACTIVE_CAP, ACTIVE_RADIUS } from '../systems/npc-sim';
import type { NpcState } from '../systems/npc-sim';
import { hash, rng } from '../systems/npc';
import { inSlices } from '../systems/slices';
import type { Vec3 } from '../systems/npc';
import { gameClock } from '../state/clock-store';
import { usePlayerStore } from '../state/player-store';
import { walkers } from '../state/steps-store';
import type { Walker } from '../state/steps-store';
import { PhaseSteps } from '../systems/footsteps';
import { npcCurtain, npcFeet, useNpcStore, walkMap } from '../state/npc-store';
import { walkRef } from '../state/guide-store';
import { pretend } from '../state/pretend';
import { isWet } from '../state/weather-store';
import { useDebugStore } from '../state/debug-store';
import { crowd } from '../state/greeting-store';

// M9 NPCs: loads the baked campus navmesh, runs the schedule/crowd simulation
// (src/systems/npc-sim.ts) and draws the nearest NPCs as realistic people.

/** Where people look when they notice the player (m above the feet). */
const EYES = 1.55;
/** Never draw more NPCs than can be crowd agents. */
const RENDER_CAP = ACTIVE_CAP;
const CHOOSE_EVERY = 0.25;
const PUBLISH_EVERY = 0.5;
/** Stool under seated NPCs, who sit anywhere in a room (seat top 0.45 m). */
const STOOL = 0.45;
/** The nearest few get every triangle, the next ones the middle level. */
const FULL_DETAIL = 5;
const MIDDLE_DETAIL = 19;
/** Only this many cast a shadow (a second draw call each). */
const SHADOWS = 10;
/** People notice the player from this close (m). */
const NOTICE = 4.5;
/** Standing this close to someone means talking to them (m). */
const TALK = 1.7;

interface Shown {
  npc: NpcState;
  rig: CharacterRig;
  last: Vec3;
  yaw: number;
  /** 0..1, fixed per person: offsets habits so that nobody acts in step. */
  habit: number;
  company: boolean;
  /** Smoothed ground speed (m/s). */
  speed: number;
  /** Reused every frame. */
  motion: MotionInput;
  /** Their footsteps. */
  steps: PhaseSteps;
  walker: Walker;
}

/** A plain wooden stool: round seat, four legs. */
function stoolGeometry() {
  const seat = new CylinderGeometry(0.17, 0.165, 0.035, 20);
  seat.translate(0, STOOL - 0.0175, 0);
  const parts: BufferGeometry[] = [seat];
  for (let i = 0; i < 4; i += 1) {
    const leg = new CylinderGeometry(0.016, 0.013, STOOL - 0.03, 6);
    leg.rotateX(-0.12);
    leg.translate(0, (STOOL - 0.03) / 2, 0.115);
    leg.rotateY((Math.PI / 2) * i + Math.PI / 4);
    parts.push(leg);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Someone alone checks a phone now and then; two people standing close talk. */
function activityOf(s: Shown, clock: number): Activity {
  if (s.company) return 'talk';
  return Math.sin(clock * 0.09 + s.habit * 40) > 0.55 ? 'phone' : 'none';
}

type World = ReturnType<typeof createNpcSim> & {
  /** Navmesh triangle edges for the debug viewer (lifted 20 cm above the surface layers). */
  wire: BufferGeometry;
  destroy: () => void;
};

/** Edge list of the navmesh triangles, for the dev overlay's Navmesh toggle. */
function navMeshWire(positions: number[], indices: number[]) {
  const out: number[] = [];
  const at = (i: number) => [
    positions[i * 3]!,
    positions[i * 3 + 1]! + 0.2,
    positions[i * 3 + 2]!,
  ];
  for (let t = 0; t < indices.length; t += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const)
      out.push(...at(indices[t + a]!), ...at(indices[t + b]!));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  return g;
}

export function Npcs() {
  const { camera } = useThree();
  const [world, setWorld] = useState<World>();
  const showNavmesh = useDebugStore((s) => s.navmesh);
  const root = useMemo(() => new Group(), []);
  const cache = useMemo(() => new NpcGeometryCache(), []);
  const shown = useRef(new Map<string, Shown>());
  // The people who may greet (src/game/Greetings.tsx).
  useEffect(() => void (crowd.people = shown.current), []);
  const stools = useMemo(() => {
    const mesh = new InstancedMesh(
      stoolGeometry(),
      new MeshStandardMaterial({ color: '#6b5a46', roughness: 0.9 }),
      RENDER_CAP,
    );
    mesh.name = 'npc-stools';
    mesh.count = 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  }, [root]);
  const scratch = useMemo(
    () => ({ dummy: new Object3D(), hips: new Vector3(), eyes: new Vector3() }),
    [],
  );
  const timers = useRef({ choose: 0, publish: 0, clock: 0 });

  useEffect(() => {
    let disposed = false;
    let created: World | undefined;
    useNpcStore.setState({ status: 'loading' });
    void (async () => {
      try {
        await init();
        const bytes = new Uint8Array(await loadFile('navmesh/campus.bin'));
        if (disposed) return;
        const { navMesh } = importNavMesh(bytes);
        const sim = createNpcSim(navMesh, loadedCampus.campus);
        await inSlices(
          sim.sim.prepare(() => gameClock),
          () => !disposed,
        );
        if (disposed) {
          sim.crowd.destroy();
          navMesh.destroy();
          return;
        }
        const wire = navMeshWire(...getNavMeshPositionsAndIndices(navMesh));
        created = {
          ...sim,
          wire,
          destroy: () => {
            walkMap.route = undefined;
            sim.crowd.destroy();
            navMesh.destroy();
            wire.dispose();
          },
        };
        walkMap.query = sim.query;
        setWorld(created);
        walkMap.route = sim.sim.route;
        walkRef.find = (from, to) => wayBetween(sim.query, from, to);
        useNpcStore.setState({ status: 'ready' });
      } catch (error) {
        console.warn('NPCs unavailable:', error);
        useNpcStore.setState({ status: 'error' });
      }
    })();
    return () => {
      disposed = true;
      walkRef.find = undefined;
      walkMap.query = undefined;
      created?.destroy();
    };
  }, []);

  useEffect(() => {
    const map = shown.current;
    return () => {
      map.forEach((s) => {
        root.remove(s.rig.group);
        s.rig.dispose();
      });
      map.clear();
      cache.dispose();
      stools.geometry.dispose();
      (stools.material as MeshStandardMaterial).dispose();
    };
  }, [cache, root, stools]);

  useFrame((_, delta) => {
    if (!world || useAppStore.getState().screen !== 'game') return;
    root.visible = !pretend.empty;
    if (pretend.empty) {
      npcFeet.length = 0;
      walkers.length = 0;
      return;
    }
    const { sim } = world;
    const dt = Math.min(delta, 0.1);
    const player = usePlayerStore.getState();
    const observer: Vec3 =
      player.mode === 'free'
        ? [camera.position.x, 0, camera.position.z]
        : player.position;
    sim.setMinute(gameClock.minuteSeconds);
    sim.setRain(isWet());
    if (!gameClock.paused)
      sim.update(
        dt,
        { day: gameClock.day, minutes: gameClock.minutes },
        observer,
      );

    const t = timers.current;
    t.clock += dt;
    t.choose += delta;
    // Bodies are downloaded after the campus: buildings must not wait for them.
    if (t.choose >= CHOOSE_EVERY && curtainOpen()) {
      t.choose = 0;
      const near = sim.present
        .map((npc) => ({
          npc,
          d: Math.hypot(
            npc.position[0] - observer[0],
            npc.position[2] - observer[2],
          ),
        }))
        .filter((x) => x.d <= ACTIVE_RADIUS)
        .filter((x) => !npcCurtain.current?.(x.npc.position))
        .sort((a, b) => a.d - b.d)
        // Presets draw fewer NPCs on Low (the simulation is unchanged).
        .slice(0, presetOf(useAppStore.getState().settings).npcCap);
      // A new plan (another day, a changed clock) has new people with the same ids.
      const keep = new Set(near.map((x) => x.npc));
      for (const [id, s] of shown.current)
        if (!keep.has(s.npc)) {
          root.remove(s.rig.group);
          s.rig.dispose();
          shown.current.delete(id);
        }
      near.forEach(({ npc }, rank) => {
        let s = shown.current.get(npc.day.id);
        if (!s) {
          const { body, look, key } = npcLook(npc.day);
          const rig = new CharacterRig(body, look, cache.get(body, look, key));
          rig.group.name = `npc:${npc.day.id}`;
          root.add(rig.group);
          s = {
            npc,
            rig,
            last: npc.position,
            yaw: npc.heading,
            habit: rng(hash(`habit:${npc.day.id}`))(),
            company: false,
            speed: 0,
            motion: { state: 'idle', distance: 0, dt: 0 },
            steps: new PhaseSteps(),
            walker: { at: npc.position, gait: 'walk', fell: false },
          };
          shown.current.set(npc.day.id, s);
        }
        s.rig.minLevel = rank < FULL_DETAIL ? 0 : rank < MIDDLE_DETAIL ? 1 : 2;
        s.rig.castShadow = rank < SHADOWS;
        s.company =
          s.motion.state !== 'walk' &&
          near.some(
            ({ npc: other }) =>
              other !== npc &&
              Math.abs(other.position[1] - npc.position[1]) < 1 &&
              Math.hypot(
                other.position[0] - npc.position[0],
                other.position[2] - npc.position[2],
              ) < TALK,
          );
      });
    }

    let seated = 0;
    npcFeet.length = 0;
    walkers.length = 0;
    scratch.eyes.set(observer[0], observer[1] + EYES, observer[2]);
    for (const s of shown.current.values()) {
      npcFeet.push(s.npc.position);
      const p = s.npc.position;
      let moved = Math.hypot(p[0] - s.last[0], p[2] - s.last[2]);
      if (moved > 2) moved = 0; // a re-plan jump is not a step
      s.last = p;
      const diff = Math.atan2(
        Math.sin(s.npc.heading - s.yaw),
        Math.cos(s.npc.heading - s.yaw),
      );
      const turn = diff * Math.min(1, dt * 8);
      s.yaw += turn;
      if (dt > 0) s.speed += (moved / dt - s.speed) * Math.min(1, dt * 10);
      s.rig.group.position.set(p[0], p[1], p[2]);
      s.rig.group.rotation.y = s.yaw;
      // A glance when the player comes close, not a stare.
      const close =
        Math.abs(p[0] - observer[0]) < NOTICE &&
        Math.abs(p[2] - observer[2]) < NOTICE &&
        Math.abs(p[1] - observer[1]) < 2;
      const prayer = s.speed > WALK_FROM ? undefined : sim.praying(s.npc);
      s.rig.lookAt =
        !prayer && close && Math.sin(t.clock * 0.7 + s.habit * 60) > -0.35
          ? scratch.eyes
          : undefined;
      s.motion.state = sim.sitting(s.npc)
        ? 'sit'
        : s.speed > RUN_FROM
          ? 'run'
          : s.speed > WALK_FROM
            ? 'walk'
            : 'idle';
      s.motion.distance = moved;
      s.motion.dt = dt;
      s.motion.turning = dt > 0 ? turn / dt : 0;
      s.motion.activity = prayer ? 'pray' : activityOf(s, t.clock);
      // Nobody stands on a mat with shoes on.
      s.rig.shoesOff = prayer !== undefined;
      if (prayer) {
        const second = gameClock.minuteSeconds / gameClock.speed;
        s.motion.prayed = (gameClock.minutes - prayer.begins) * second;
        // Upright again a moment before it is time to go.
        s.motion.prayer = (prayer.ends - prayer.begins) * second - 1;
      }
      s.rig.move(s.motion);
      // Their steps are heard when the drawn foot comes down.
      const { state } = s.motion;
      const walks = state === 'walk' || state === 'run';
      if (walks) s.walker.gait = state;
      s.walker.fell = s.steps.update(
        walks ? s.rig.motion?.phase : undefined,
        s.walker.gait,
      );
      if (walks) {
        s.walker.at = p;
        walkers.push(s.walker);
      }
      // A stool for everybody who does not sit on a chair of the room.
      if (
        s.motion.state === 'sit' &&
        !sim.onChair(s.npc) &&
        s.rig.joint('pelvis', scratch.hips)
      ) {
        const d = scratch.dummy;
        d.position.set(scratch.hips.x, p[1], scratch.hips.z);
        d.rotation.set(0, s.yaw, 0);
        d.updateMatrix();
        stools.setMatrixAt(seated, d.matrix);
        seated += 1;
      }
    }
    stools.count = seated;
    stools.instanceMatrix.needsUpdate = true;

    t.publish += delta;
    if (t.publish >= PUBLISH_EVERY) {
      t.publish = 0;
      useNpcStore.setState({
        present: sim.present.length,
        active: sim.active.length,
        rendered: shown.current.size,
        stuck: sim.stats.stuck,
        pathFailures: sim.stats.pathFailures,
      });
    }
  });

  return (
    <>
      <primitive object={root} />
      {showNavmesh && world && (
        <lineSegments name="navmesh" geometry={world.wire}>
          <lineBasicMaterial color="#36e0c8" />
        </lineSegments>
      )}
    </>
  );
}
