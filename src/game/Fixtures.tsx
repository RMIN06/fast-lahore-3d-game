import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DoorField,
  FurnitureField,
  furnitureClock,
  furnitureMaterials,
  loadFurniture,
} from '../realism/furniture';
import type { DoorSpot, Viewpoint } from '../realism/furniture';
import { outlooksOf } from '../realism/outlook';
import { Around } from '../realism/rooms-cull/around';
import { roomsOf } from '../realism/rooms-cull/places';
import { glassDoors, halls, leaves } from '../realism/rooms-doors';
import { CharacterRig } from '../world/character-mesh';
import { loadedCampus } from '../world/campus';
import { markerGeometry } from '../world/fixture-meshes';
import { interiorLayouts } from '../world/interiors';
import { NpcGeometryCache, npcLook } from '../world/npc-meshes';
import { CharacterAnimator, proportions } from '../systems/character';
import { campusFurniture } from '../systems/fixtures';
import type { Fixture } from '../systems/fixtures';
import { freeOnes } from '../systems/interaction';
import { DOOR_LEAF_HEIGHT, DOOR_WIDTH } from '../systems/interior';
import type { Archetype } from '../systems/npc';
import { useDebugStore } from '../state/debug-store';
import { useMiniGameStore } from '../state/minigame-store';
import { npcFeet } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useWorldStore } from '../state/world-store';
import { furnitureShown, seatAt, seatMissing } from '../state/seats';
import type { Under } from '../systems/seats';
import { actorPoses, taskData, useTaskStore } from '../state/task-store';
import { SPOKEN_TO } from '../state/acts-store';

// Furniture, doors, task actors and target markers. Thin: where things stand
// comes from src/systems/fixtures.ts, how they are drawn from
// src/realism/furniture.ts, door and task state from the task store.
// Only the viewer's floor is drawn (ground floors of nearby blocks from
// outside), with simpler models further away.

const PLACEHOLDER = '#ee6f6f';
const MAX_MARKERS = 8;
/** Strength of the neutral room light in reflections. */
const ROOM_LIGHT = 0.55;

/** Furniture and doors, once furniture.glb is in memory. */
function makeFields(gl: Parameters<typeof roomLight>[0]) {
  const { campus } = loadedCampus;
  const layouts = interiorLayouts(campus);
  const light = roomLight(gl);
  const indoor = furnitureMaterials(light.texture, halls.light);
  indoor.list.forEach((m) => (m.envMapIntensity = ROOM_LIGHT));
  const outdoor = furnitureMaterials();
  const { fixtures } = taskData();
  const doors = fixtures.filter(
    (f): f is Fixture & DoorSpot => f.kind === 'door' && Boolean(f.buildingId),
  );
  const furniture = new FurnitureField(
    campusFurniture(campus, layouts),
    doors.map((d) => ({
      spaceId: d.spaceId!,
      x: d.position[0],
      z: d.position[2],
    })),
    indoor,
    outdoor,
    roomsOf(layouts),
  );
  const doorways = new DoorField(
    doors,
    DOOR_WIDTH,
    DOOR_LEAF_HEIGHT,
    indoor,
    glassDoors(layouts),
  );
  // An open hall under a floor with an atrium (the cafe of F Block) is seen from there.
  const below = new Map<string, string>();
  for (const l of layouts)
    l.floors.forEach((f, i) => {
      const under = l.floors[i - 1];
      if (
        under?.rooms.some((r) => r.open && r.kind === 'cafe') &&
        l.voids.some((v) => v.floorId === f.floorId)
      )
        below.set(
          `${l.buildingId}:${f.floorId}`,
          `${l.buildingId}:${under.floorId}`,
        );
    });
  return {
    furniture,
    doorways,
    around: new Around(outlooksOf(layouts)),
    below,
    materials: [...indoor.list, ...outdoor.list],
    /** "building:ground floor" of each block, drawn from outside. */
    ground: new Map(
      layouts.map((l) => [
        l.buildingId,
        `${l.buildingId}:${(l.floors.find((f) => f.level === 0) ?? l.floors[0]!).floorId}`,
      ]),
    ),
    dispose() {
      furniture.dispose();
      doorways.dispose();
      indoor.dispose();
      outdoor.dispose();
      light.dispose();
    },
  };
}

/** Soft ceiling-lit reflections, so rooms do not mirror the open sky. */
function roomLight(gl: ConstructorParameters<typeof PMREMGenerator>[0]) {
  const generator = new PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const target = generator.fromScene(room, 0.04);
  room.dispose();
  generator.dispose();
  return target;
}

export function Fixtures() {
  const gl = useThree((s) => s.gl);
  const confidenceColors = useDebugStore((s) => s.confidenceColors);
  const root = useMemo(() => new Group(), []);
  const [fields, setFields] = useState<ReturnType<typeof makeFields>>();

  useEffect(() => {
    let live = true;
    let made: ReturnType<typeof makeFields> | undefined;
    loadFurniture()
      .then(() => {
        if (!live) return;
        made = makeFields(gl);
        root.add(made.furniture.group, made.doorways.group);
        const { furniture } = made;
        furnitureShown.shows = (item) => furniture.shows(item);
        setFields(made);
      })
      .catch((e: unknown) =>
        // The next game tries again (loadFurniture forgets a failed download).
        console.warn('Furniture and doors are not available', e),
      );
    return () => {
      live = false;
      if (!made) return;
      furnitureShown.shows = () => false;
      root.remove(made.furniture.group, made.doorways.group);
      made.dispose();
    };
  }, [gl, root]);

  // Markers over the current task's targets (one draw call).
  const markers = useMemo(() => {
    const mesh = new InstancedMesh(
      markerGeometry(),
      new MeshStandardMaterial({
        color: '#f0c040',
        emissive: '#a07000',
        emissiveIntensity: 0.6,
      }),
      MAX_MARKERS,
    );
    mesh.name = 'task-markers';
    mesh.count = 0;
    mesh.frustumCulled = false;
    return mesh;
  }, []);

  useEffect(() => {
    root.add(markers);
    return () => {
      root.remove(markers);
      markers.geometry.dispose();
      (markers.material as MeshStandardMaterial).dispose();
    };
  }, [markers, root]);

  // Placeholders stay visually obvious in debug mode (AGENTS.md rule 2).
  useEffect(() => {
    fields?.materials.forEach((m) =>
      m.color.set(confidenceColors ? PLACEHOLDER : '#ffffff'),
    );
  }, [confidenceColors, fields]);

  const dummy = useMemo(() => new Object3D(), []);
  const clock = useRef(0);
  const byId = useMemo(
    () => new Map(taskData().fixtures.map((f) => [f.id, f])),
    [],
  );
  const targets = useRef({ list: [] as [number, number, number][], age: 1 });
  const view = useRef<Viewpoint>({ x: 0, y: 0, z: 0 });
  const nearby = useRef<{ of?: string[]; seen: number; keys: string[] }>({
    seen: -1,
    keys: [],
  });
  const openOf = useMemo(
    () => (id: string) =>
      useTaskStore.getState().doors.doors.get(id)?.openness ?? 1,
    [],
  );

  useEffect(() => {
    leaves.shut = (id) => openOf(id) === 0;
    return () => {
      leaves.shut = () => false;
    };
  }, [openOf]);

  useFrame(({ camera }, delta) => {
    clock.current += delta;
    furnitureClock.value = clock.current;
    const { engine } = useTaskStore.getState();

    if (fields) {
      const { location, activeInteriors } = useWorldStore.getState();
      const near = nearby.current;
      if (near.of !== activeInteriors || near.seen !== halls.version) {
        near.of = activeInteriors;
        near.seen = halls.version;
        // Furniture of a hall whose doors are out of sight cannot be seen.
        near.keys = activeInteriors
          .filter((id) => halls.seen.has(id))
          .map((id) => halls.seen.get(id) || fields.ground.get(id)!);
      }
      const v = view.current;
      v.x = camera.position.x;
      v.y = camera.position.y;
      v.z = camera.position.z;
      v.buildingId = location.buildingId;
      v.floorId = location.floorId;
      v.spaceId = location.spaceId;
      v.below =
        location.buildingId && !location.spaceId
          ? fields.below.get(`${location.buildingId}:${location.floorId}`)
          : undefined;
      // The table tennis game brings its own table.
      fields.furniture.hide(
        'table_tennis',
        useMiniGameStore.getState().active?.id === 'tabletennis',
      );
      const { around } = fields;
      if (!location.buildingId) around.leave();
      const other = location.buildingId ? around.look(camera.position) : false;
      fields.furniture.update(v, near.keys, halls.through, around, other);
      fields.doorways.update(
        v,
        near.keys,
        openOf,
        halls.through,
        around,
        other,
      );
    }

    // Markers: nearest targets of the current step (4 Hz), bobbing.
    const t = targets.current;
    t.age += delta;
    if (t.age >= 0.25) {
      t.age = 0;
      t.list = [];
      const hint = engine.hint();
      const feet = usePlayerStore.getState().position;
      if (hint) {
        const list = freeOnes(
          hint.fixtures
            .map((id) => byId.get(id))
            .filter((f): f is Fixture => Boolean(f)),
          npcFeet,
        );
        list.sort((p, q) => dist(p.position, feet) - dist(q.position, feet));
        for (const f of list.slice(0, MAX_MARKERS))
          t.list.push([f.position[0], f.position[1] + 1.6, f.position[2]]);
        if (hint.actor) {
          const pose = actorPoses(engine).find((x) => x.id === hint.actor);
          if (pose)
            t.list.unshift([
              pose.position[0],
              pose.position[1] + 2.2,
              pose.position[2],
            ]);
        }
      }
    }
    const shown = Math.min(MAX_MARKERS, t.list.length);
    const bob = Math.sin(clock.current * 3) * 0.08;
    for (let i = 0; i < shown; i += 1) {
      const m = t.list[i]!;
      dummy.position.set(m[0], m[1] + bob, m[2]);
      dummy.rotation.set(0, clock.current, 0);
      dummy.updateMatrix();
      markers.setMatrixAt(i, dummy.matrix);
    }
    markers.count = shown;
    markers.visible = shown > 0;
    if (shown) markers.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={root} />
      <TaskActors />
    </>
  );
}

const dist = (p: readonly number[], q: readonly number[]) =>
  Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!);

const ROLE: Record<string, Archetype> = {
  faculty: 'faculty',
  librarian: 'librarian',
  cafe_staff: 'cafe_staff',
  medical: 'medical',
  shopkeeper: 'shopkeeper',
  student: 'student',
};

/** The lecturer, doctor, friend… of the active task, standing or sitting. */
function TaskActors() {
  const rev = useTaskStore((s) => s.rev);
  const engine = useTaskStore((s) => s.engine);
  const cache = useMemo(() => new NpcGeometryCache(), []);
  const root = useMemo(() => new Group(), []);
  const rigs = useRef(
    new Map<
      string,
      {
        rig: CharacterRig;
        animator: CharacterAnimator;
        sitting: boolean;
        under?: Under | undefined;
      }
    >(),
  );

  useEffect(() => {
    const poses = actorPoses(engine);
    const keep = new Set(poses.map((p) => `${p.id}:${p.body}:${p.name}`));
    for (const [key, r] of rigs.current)
      if (!keep.has(key)) {
        root.remove(r.rig.group);
        r.rig.dispose();
        rigs.current.delete(key);
      }
    for (const p of poses) {
      const key = `${p.id}:${p.body}:${p.name}`;
      let r = rigs.current.get(key);
      if (!r) {
        const role =
          engine.active?.task.actors?.find((a) => a.id === p.id)?.role ??
          'student';
        const {
          body,
          look,
          key: lookKey,
        } = npcLook({
          id: `actor:${p.name}`,
          archetype: ROLE[role] ?? 'student',
          body: p.body,
          spawn: p.position,
          spawnAt: 0,
          activities: [],
        });
        const rig = new CharacterRig(
          body,
          look,
          cache.get(body, look, lookKey),
        );
        rig.group.name = `actor:${p.id}`;
        r = {
          rig,
          animator: new CharacterAnimator(proportions(body)),
          sitting: p.sitting,
        };
        rigs.current.set(key, r);
        root.add(rig.group);
      }
      r.sitting = p.sitting;
      r.under = p.sitting ? seatAt(p.position) : undefined;
      r.rig.group.position.set(...p.position);
      if (r.under) r.rig.group.position.y = r.under.floor;
      r.rig.group.rotation.y = p.yaw;
    }
  }, [rev, engine, cache, root]);

  useEffect(
    () => () => {
      rigs.current.forEach((r) => root.remove(r.rig.group));
      rigs.current.clear();
      cache.dispose();
    },
    [cache, root],
  );

  useFrame((_, delta) => {
    const talking = useTaskStore.getState().dialogue !== undefined;
    const [x, , z] = usePlayerStore.getState().position;
    for (const r of rigs.current.values()) {
      const at = r.rig.group.position;
      r.rig.group.visible = !seatMissing(r.under);
      r.rig.applyPose(
        r.animator.update({
          distance: 0,
          dt: Math.min(delta, 0.1),
          grounded: true,
          ...(r.sitting ? { action: 'sit' as const } : {}),
        }),
        // The hand on the heart answers the salam at the beginning of a talk.
        talking && Math.hypot(at.x - x, at.z - z) < SPOKEN_TO
          ? 'social.heart'
          : undefined,
        r.under?.height,
      );
    }
  });

  return <primitive object={root} />;
}
