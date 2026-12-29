import { useEffect, useMemo, useRef, useState } from 'react';
import { presetOf } from '../systems/presets';
import { messagesOn } from '../opening/store';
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
import { ContactShade } from '../realism/contact-shade';
import { air } from '../realism/atmosphere';
import { NpcGeometryCache, npcLook } from '../world/npc-meshes';
import { Footing, soleAt } from '../world/footing';
import { createNpcSim, wayBetween } from '../world/npc-world';
import { loadFile } from '../world/packed';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import type { Activity, MotionInput } from '../realism/people-motion';
import { RUN_FROM, WALK_FROM } from '../systems/character';
import { ACTIVE_CAP, ACTIVE_RADIUS } from '../systems/npc-sim';
import type { NpcState } from '../systems/npc-sim';
import { hash, rng } from '../systems/npc';
import { BESIDE, inSlices } from '../systems/slices';
import type { Vec3 } from '../systems/npc';
import {
  NEIGHBOURS,
  pickAct,
  placeFinder,
  spreadOf,
  tableFinder,
  yawTo,
} from '../systems/acts';
import type { ActWish, Neighbour } from '../systems/acts';
import { HELD_NEAR, HeldThings } from '../realism/held';
import type { HeldSpec } from '../realism/acts';
import { ActNoises } from '../realism/acts/noises';
import {
  actClock,
  drawnPeople,
  forcedActs,
  talkedAt,
} from '../state/acts-store';
import { gameClock } from '../state/clock-store';
import { usePlayerStore } from '../state/player-store';
import { walkers } from '../state/steps-store';
import type { Walker } from '../state/steps-store';
import { PhaseSteps } from '../systems/footsteps';
import {
  npcCurtain,
  npcFeet,
  npcWaits,
  useNpcStore,
  walkMap,
} from '../state/npc-store';
import { walkRef } from '../state/guide-store';
import { pretend } from '../state/pretend';
import { isWet } from '../state/weather-store';
import { useDebugStore } from '../state/debug-store';
import { crowd } from '../state/salam-store';
import { driver } from '../driving/hook';
import { fighting } from '../fight/hook';
import { seatAt, seatMissing } from '../state/seats';
import { STOOL } from '../systems/seats';
import type { Under } from '../systems/seats';
import { actorPoses, useTaskStore } from '../state/task-store';
import type { ActorPose } from '../state/task-store';

// M9 NPCs: loads the baked campus navmesh, runs the schedule/crowd simulation
// (src/systems/npc-sim.ts) and draws the nearest NPCs as realistic people.

/** Where people look when they notice the player (m above the feet). */
const EYES = 1.55;
/** Never draw more NPCs than can be crowd agents. */
const RENDER_CAP = ACTIVE_CAP;
const CHOOSE_EVERY = 0.25;
const PUBLISH_EVERY = 0.5;
/** The nearest few get every triangle, the next ones the middle level. */
const FULL_DETAIL = 5;
const MIDDLE_DETAIL = 19;
/** Only this many cast a shadow (a second draw call each). */
const SHADOWS = 10;
/** People notice the player from this close (m). */
const NOTICE = 4.5;
/** Standing this close to someone means talking to them (m). */
const TALK = 1.7;
/** Someone who turns to a friend takes a moment for it (rad/s). */
const TURN_SPEED = 3;
/** Closer than this two people would be on one chair; this close two teachers have one class (m). */
const SAME_CHAIR = 0.45;
const SAME_CLASS = 7;

// Browser tests and pictures can make people act: `__acts`.
if (import.meta.env.DEV) void import('../dev/acts');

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
  /** What a picker asked for, and since when (s). */
  wish: ActWish | undefined;
  since: number;
  /** What stands on the table before them. */
  spread: readonly HeldSpec[] | undefined;
  /** The chair or bench they have, and whether it is in the picture. */
  under: Under | undefined;
  /** Floor under their seat (m), and how far they are let down to it by now. */
  floor: number | undefined;
  drop: number | undefined;
  /** Outdoors they stand on the ground, not on the walking map. */
  footing: Footing;
  /** Turned away from where the plan says. */
  turned: boolean;
  /** Where the wish wants them to look. */
  eyes: Vector3;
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
const onFloor = (npc: NpcState, [, y]: Vec3) =>
  Math.abs(npc.position[1] - y) < 1.5;
/** One chair for one person, and one teacher for one class: a character of a task comes first. */
function inPlaceOf(actor: ActorPose, npc: NpcState): boolean {
  if (!onFloor(npc, actor.position)) return false;
  const teaches = npc.day.activities[npc.index]?.post;
  return (
    Math.hypot(
      npc.position[0] - actor.position[0],
      npc.position[2] - actor.position[2],
    ) < (teaches && !actor.sitting ? SAME_CLASS : SAME_CHAIR)
  );
}

function activityOf(s: Shown, clock: number): Activity {
  if (s.company) return 'talk';
  return Math.sin(clock * 0.09 + s.habit * 40) > 0.55 ? 'phone' : 'none';
}

/** Not walking and not praying: free for an act. */
const isStill = (s: Shown) =>
  (s.motion.state === 'idle' || s.motion.state === 'sit') &&
  s.motion.activity !== 'pray';

/** Who is close to whom, nearest first. */
function neighboursOf(people: readonly Shown[]): Neighbour[][] {
  const lists = people.map((s) => {
    const list: Neighbour[] = [];
    const at = s.npc.position;
    for (const other of people) {
      const p = other.npc.position;
      if (other === s || Math.abs(p[1] - at[1]) >= 1) continue;
      const distance = Math.hypot(p[0] - at[0], p[2] - at[2]);
      if (distance > NEIGHBOURS) continue;
      list.push({
        id: other.npc.day.id,
        npc: other.npc,
        body: other.npc.day.body,
        distance,
        bearing: yawTo(at, p),
        heading: other.yaw,
        free: isStill(other),
        seated: other.motion.state === 'sit',
        act: other.wish?.act,
      });
    }
    return list.sort((a, b) => a.distance - b.distance);
  });
  const nearest = new Map(
    people.map((s, i) => [s.npc, lists[i]!.find((n) => n.free)?.id]),
  );
  for (const list of lists)
    for (const n of list) n.nearest = nearest.get(n.npc);
  return lists;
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
  const { camera, scene } = useThree();
  // One mesh for the dark under everybody's feet and under the vehicles that were driven.
  useEffect(() => {
    const shade = new ContactShade(air.uLamps.value);
    scene.add(shade.mesh);
    return () => shade.dispose();
  }, [scene]);
  const [world, setWorld] = useState<World>();
  const showNavmesh = useDebugStore((s) => s.navmesh);
  const root = useMemo(() => {
    const g = new Group();
    g.name = 'npcs'; // looked up by src/realism/unseen.ts
    return g;
  }, []);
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
  const held = useMemo(() => new HeldThings(root), [root]);
  const noises = useMemo(() => new ActNoises(), []);
  const placeOf = useMemo(
    () =>
      placeFinder(loadedCampus.campus, interiorLayouts(loadedCampus.campus)),
    [],
  );
  const tableOf = useMemo(
    () =>
      tableFinder(loadedCampus.campus, interiorLayouts(loadedCampus.campus)),
    [],
  );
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
        // The map comes after what play cannot begin without, and its program after the map.
        const bytes = new Uint8Array(await loadFile('navmesh/campus.bin'));
        await init();
        if (disposed) return;
        const { navMesh } = importNavMesh(bytes);
        const sim = createNpcSim(navMesh, loadedCampus.campus);
        sim.sim.waiting = npcWaits;
        await inSlices(
          sim.sim.prepare(() => gameClock),
          () => !disposed,
          // Who comes late is planned while the player already walks.
          () => (curtainOpen() || messagesOn() ? BESIDE : undefined),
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
    drawnPeople.list = () =>
      [...map.values()].map((s) => ({
        id: s.npc.day.id,
        body: s.npc.day.body,
        state: s.motion.activity === 'pray' ? 'pray' : s.motion.state,
        position: s.npc.position,
        yaw: s.yaw,
        distance: Math.hypot(
          s.npc.position[0] - usePlayerStore.getState().position[0],
          s.npc.position[2] - usePlayerStore.getState().position[2],
        ),
        act: s.rig.motion?.act,
        ended: s.rig.motion?.actEnded,
      }));
    return () => {
      drawnPeople.list = () => [];
      map.forEach((s) => {
        root.remove(s.rig.group);
        s.rig.dispose();
      });
      map.clear();
      cache.dispose();
      held.dispose();
      stools.geometry.dispose();
      (stools.material as MeshStandardMaterial).dispose();
    };
  }, [cache, held, root, stools]);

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
    actClock.now = t.clock;
    t.choose += delta;
    // Bodies are downloaded after the campus: buildings must not wait for them.
    if (t.choose >= CHOOSE_EVERY && curtainOpen()) {
      t.choose = 0;
      const { engine, seated } = useTaskStore.getState();
      const actors = actorPoses(engine);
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
        .filter(
          (x) => !(seated && x.d < SAME_CHAIR && onFloor(x.npc, observer)),
        )
        .filter((x) => !actors.some((a) => inPlaceOf(a, x.npc)))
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
          rig.ground = soleAt;
          rig.group.name = `npc:${npc.day.id}`;
          root.add(rig.group);
          const habit = rng(hash(`habit:${npc.day.id}`))();
          rig.restyle(habit);
          npc.brisk = rig.style.speed;
          s = {
            npc,
            rig,
            last: npc.position,
            yaw: npc.heading,
            habit,
            company: false,
            speed: 0,
            motion: { state: 'idle', distance: 0, dt: 0 },
            steps: new PhaseSteps(),
            walker: { at: npc.position, gait: 'walk', fell: false },
            wish: undefined,
            since: t.clock,
            spread: undefined,
            under: undefined,
            floor: undefined,
            drop: undefined,
            footing: new Footing(),
            turned: false,
            eyes: new Vector3(),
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

      const people = near.map(({ npc }) => shown.current.get(npc.day.id)!);
      const neighbours = neighboursOf(people);
      people.forEach((s, i) => {
        const { npc } = s;
        const { id, body } = npc.day;
        const doing = sim.doing(npc);
        let wish = forcedActs.get(id);
        const chair =
          doing?.yaw === undefined
            ? undefined
            : { position: doing.position, yaw: doing.yaw };
        if (!wish && doing && isStill(s))
          wish = pickAct({
            npc,
            id,
            body,
            doing: doing.kind,
            seated: s.motion.state === 'sit',
            chair,
            table: tableOf(chair),
            queue: npc.queue?.counter,
            place: placeOf(npc.position, doing.spaceId),
            clock: t.clock,
            minutes: gameClock.minutes,
            day: gameClock.day,
            minuteSeconds: gameClock.minuteSeconds,
            habit: s.habit,
            playerDistance: near[i]!.d,
            playerBearing: yawTo(npc.position, observer),
            sinceTalk: t.clock - (talkedAt.get(id) ?? -Infinity),
            neighbours: neighbours[i]!,
            last: s.wish,
            since: s.since,
            ended:
              s.wish?.act !== undefined &&
              s.rig.motion?.actEnded === s.wish.act,
          });
        if (wish?.act !== s.wish?.act || wish?.start !== s.wish?.start)
          s.since = t.clock;
        s.wish = wish;
        s.spread = chair && spreadOf(npc, wish?.act);
        s.under = chair && doing?.sit ? seatAt(doing.position) : undefined;
        s.floor =
          s.under?.floor ?? (doing?.sit ? doing.position[1] : undefined);
        // People on a stool of their own sit as high as it is.
        if (doing?.sit) s.motion.seat = s.under?.height ?? STOOL;
        if (wish?.eyes) s.eyes.fromArray(wish.eyes);
      });
    }

    let seated = 0;
    held.begin();
    noises.tick(dt);
    npcFeet.length = 0;
    walkers.length = 0;
    scratch.eyes.set(observer[0], observer[1] + EYES, observer[2]);
    for (const s of shown.current.values()) {
      npcFeet.push(s.npc.position);
      const p = s.npc.position;
      let moved = Math.hypot(p[0] - s.last[0], p[2] - s.last[2]);
      if (moved > 2) moved = 0; // a re-plan jump is not a step
      s.last = p;
      if (dt > 0) s.speed += (moved / dt - s.speed) * Math.min(1, dt * 10);
      const prayer = s.speed > WALK_FROM ? undefined : sim.praying(s.npc);
      const sits = sim.sitting(s.npc);
      const wish =
        prayer || (!sits && s.speed > WALK_FROM) ? undefined : s.wish;
      // A car or a motorbike comes: they jump aside (src/driving/dodge.ts).
      // Who fights, looks on or comes as a guard (src/fight) goes before that.
      const bout = fighting.person?.(s.npc.day.id);
      const aside =
        bout ?? (prayer || sits ? undefined : driver.dodge?.(s.npc.day.id));
      const facing =
        aside?.yaw ?? (sits ? undefined : wish?.yaw) ?? s.npc.heading;
      const diff = Math.atan2(
        Math.sin(facing - s.yaw),
        Math.cos(facing - s.yaw),
      );
      let turn = diff * Math.min(1, dt * 8);
      if (!sits && wish?.yaw !== undefined) s.turned = true;
      else if (sits || s.speed > WALK_FROM || Math.abs(diff) < 0.05)
        s.turned = false;
      if (s.turned)
        turn = Math.min(Math.max(turn, -TURN_SPEED * dt), TURN_SPEED * dt);
      s.yaw += turn;
      // The walking mesh lies up to 10 cm above the floor; whoever sits must not,
      // or seat, plates and hands hang in the air.
      const down = sits && s.floor !== undefined ? s.floor - p[1] : 0;
      const drop = Math.abs(down) < 0.3 ? down : 0;
      s.drop ??= drop;
      s.drop += (drop - s.drop) * Math.min(1, dt * 6);
      // Behind a counter off the map the place itself has the right height.
      const y =
        p[1] + s.drop + s.footing.update(p, s.yaw, !sits && !s.npc.offMesh, dt);
      s.rig.group.position.set(
        p[0] + (aside?.x ?? 0),
        y + (aside?.y ?? 0),
        p[2] + (aside?.z ?? 0),
      );
      s.rig.group.visible = !(sits && seatMissing(s.under));
      s.rig.group.rotation.y = s.yaw;
      // A glance when the player comes close, not a stare.
      const close =
        Math.abs(p[0] - observer[0]) < NOTICE &&
        Math.abs(p[2] - observer[2]) < NOTICE &&
        Math.abs(p[1] - observer[1]) < 2;
      const glances =
        !prayer && close && Math.sin(t.clock * 0.7 + s.habit * 60) > -0.35;
      s.rig.lookAt = wish?.eyes
        ? s.eyes
        : glances && wish?.eyes !== null
          ? scratch.eyes
          : undefined;
      s.motion.act = wish?.act;
      s.rig.partner = wish?.with
        ? shown.current.get(wish.with)?.rig
        : undefined;
      s.motion.actTime =
        wish?.start === undefined ? undefined : t.clock - wish.start;
      s.motion.table = wish?.table;
      s.motion.state = sits
        ? 'sit'
        : s.speed > RUN_FROM
          ? 'run'
          : s.speed > WALK_FROM
            ? 'walk'
            : 'idle';
      s.motion.distance = moved;
      s.motion.dt = dt;
      s.motion.turning = dt > 0 ? turn / dt : 0;
      s.motion.activity = prayer
        ? 'pray'
        : wish?.quiet
          ? 'none'
          : activityOf(s, t.clock);
      if (aside?.state) {
        s.motion.state = aside.state;
        s.motion.distance = aside.moved;
        s.motion.act = bout?.act;
        s.motion.actTime = bout?.actTime;
        s.motion.activity = 'none';
      }
      // Nobody stands on a mat with shoes on.
      s.rig.shoesOff = prayer !== undefined;
      if (prayer) {
        const second = gameClock.minuteSeconds / gameClock.speed;
        s.motion.prayed = (gameClock.minutes - prayer.begins) * second;
        // Upright again a moment before it is time to go.
        s.motion.prayer = (prayer.ends - prayer.begins) * second - 1;
      }
      s.rig.move(s.motion);
      if (
        s.rig.group.visible &&
        Math.hypot(p[0] - observer[0], p[2] - observer[2]) < HELD_NEAR &&
        Math.abs(p[1] - observer[1]) < 3
      ) {
        held.add(s.rig, sits ? s.spread : undefined);
        if (s.rig.motion)
          noises.hear(
            s.rig.motion,
            p,
            Math.hypot(p[0] - observer[0], p[2] - observer[2]),
          );
      }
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
        d.position.set(scratch.hips.x, y, scratch.hips.z);
        d.rotation.set(0, s.yaw, 0);
        d.updateMatrix();
        stools.setMatrixAt(seated, d.matrix);
        seated += 1;
      }
    }
    held.end();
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
