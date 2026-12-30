import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Frustum,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Vector3,
} from 'three';
import type { HemisphereLight, Material, Object3D } from 'three';
import { loadedCampus } from '../world/campus';
import { INTERIOR_BLOCKS, interiorLayouts } from '../world/interiors';
import {
  doorPlates,
  interiorSlabGeometry,
  interiorWallGeometry,
  roomFloorGeometry,
} from '../world/interior-meshes';
import { floorAt, insideInterior, roomAt } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';
import { onTerrace } from '../systems/terrace';
import { roomLevels, seenFromOutside } from '../realism/rooms-light';
import type { Levels } from '../realism/rooms-light';
import { roomUniforms, setRoomLevels } from '../realism/rooms-materials';
import {
  hallDoors,
  halls,
  seesHall,
  setHallSeen,
  setThrough,
} from '../realism/rooms-doors';
import { linkViews, roomGates, seesFar } from '../realism/rooms-links';
import { BlockView } from '../realism/rooms-view';
import { outlooksOf } from '../realism/outlook';
import { leaveOutUnseen, outsideShows } from '../realism/unseen';
import { setRoom } from '../realism/plants-material';
import { leafCut } from '../realism/leaves-out';
import { pretend, skyMinutes } from '../state/pretend';
import { npcFeet } from '../state/npc-store';
import { razed } from '../state/razed';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { useDebugStore } from '../state/debug-store';
import type { Confidence } from '../types/campus';

// The inside of the blocks: streamed per building (load within 40 m of a door or
// when inside; unload beyond 70 m), plus the location used by the HUD. The look
// comes from src/realism/rooms-*.ts; the confidence view keeps the plain boxes.

// Dev only: /?dev=room&id=... opens the game inside a room (see src/dev/room-start.ts).
if (import.meta.env.DEV) void import('../dev/room-start');
const RoomCamera = import.meta.env.DEV
  ? lazy(() => import('../dev/RoomCamera'))
  : null;

const LOAD_DISTANCE = 40;
const UNLOAD_DISTANCE = 70;
/** The floor behind a passage is built when the player comes this close to it (m). */
const LINK_DISTANCE = 16;
/** A hall that is not finished when the player is this close to its door is finished at once (m). */
const BUILT_AT = 10;
const CONFIDENCE: Record<Confidence, string> = {
  measured: '#7fd6ab',
  traced: '#82bbec',
  estimated: '#e5c373',
  placeholder: '#ee6f6f',
};

/** Debug view: rooms as boxes coloured by how sure the data is. */
function ConfidenceChunk({ layout }: { layout: InteriorLayout }) {
  const parts = useMemo(
    () => ({
      walls: interiorWallGeometry(layout),
      slabs: interiorSlabGeometry(layout),
      floors: roomFloorGeometry(layout),
      plates: doorPlates(layout),
    }),
    [layout],
  );
  const materials = useMemo(
    () => ({
      // Generated layout = placeholder: walls tinted.
      wall: new MeshStandardMaterial({ color: '#e9a3a3', roughness: 0.9 }),
      slab: new MeshStandardMaterial({ color: '#9b958a', roughness: 0.95 }),
      plate: parts.plates
        ? new MeshBasicMaterial({ map: parts.plates.texture })
        : undefined,
      floors: new Map(
        parts.floors.map(({ confidence }) => [
          confidence,
          new MeshStandardMaterial({
            color: CONFIDENCE[confidence],
            roughness: 0.9,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          }),
        ]),
      ),
    }),
    [parts],
  );
  useEffect(
    () => () => {
      parts.walls?.dispose();
      parts.slabs?.dispose();
      parts.floors.forEach((f) => f.geometry.dispose());
      parts.plates?.geometry.dispose();
      parts.plates?.texture.dispose();
      materials.wall.dispose();
      materials.slab.dispose();
      materials.plate?.dispose();
      materials.floors.forEach((m) => m.dispose());
    },
    [parts, materials],
  );
  return (
    <group name={`interior:${layout.buildingId}`}>
      {parts.walls && <mesh geometry={parts.walls} material={materials.wall} />}
      {parts.slabs && <mesh geometry={parts.slabs} material={materials.slab} />}
      {parts.floors.map(({ confidence, geometry }) => (
        <mesh
          key={confidence}
          geometry={geometry}
          material={materials.floors.get(confidence)!}
        />
      ))}
      {parts.plates && materials.plate && (
        <mesh
          name="door-plates"
          geometry={parts.plates.geometry}
          material={materials.plate}
        />
      )}
    </group>
  );
}

/** Dark panels in far doorways, where the rooms behind are not loaded. */
function makeDoorways(layouts: readonly InteriorLayout[]) {
  const doors = layouts.flatMap((l) =>
    l.doors.map((door) => ({ id: l.buildingId, ground: l.ground, door, l })),
  );
  const mesh = new InstancedMesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ color: '#0b0d0e' }),
    doors.length,
  );
  mesh.name = 'doorways';
  mesh.frustumCulled = false;
  const matrix = new Matrix4(),
    size = new Vector3();
  return {
    mesh,
    /** Leaves out the doors of loaded blocks. */
    update(loaded: ReadonlySet<string>) {
      mesh.count = 0;
      for (const { id, ground, door, l } of doors) {
        if (loaded.has(id)) continue;
        // Just behind the facade opening, facing out.
        const { u0, u1, v0, v1 } = door.vestibule;
        const f = l.frame;
        const cu = (u0 + u1) / 2,
          cv = (v0 + v1) / 2;
        const ix = f.origin[0] + f.u[0] * cu + f.v[0] * cv - door.position[0],
          iz = f.origin[1] + f.u[1] * cu + f.v[1] * cv - door.position[1];
        const len = Math.hypot(ix, iz) || 1;
        matrix
          .makeRotationY(Math.atan2(-ix, -iz))
          .scale(size.set(door.width, door.height, 1))
          .setPosition(
            door.position[0] + (ix / len) * 0.05,
            ground + door.height / 2,
            door.position[1] + (iz / len) * 0.05,
          );
        mesh.setMatrixAt(mesh.count, matrix);
        mesh.count += 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
      mesh.dispose();
    },
  };
}

/**
 * The block models close their open doors with a dark box (material `doorway`).
 * It goes away while the real hall behind it is loaded.
 */
function openDoors(scene: Object3D, loaded: readonly string[]): void {
  for (const id of INTERIOR_BLOCKS)
    scene.getObjectByName(`part:block-${id}`)?.traverse((o) => {
      if (o instanceof Mesh && (o.material as Material).name === 'doorway')
        o.visible = !loaded.includes(id);
    });
}

/** The same for the doors to the terraces: open for somebody on one of them or inside. */
function openUpstairs(scene: Object3D, building: string): void {
  for (const id of INTERIOR_BLOCKS)
    scene.getObjectByName(`part:block-${id}`)?.traverse((o) => {
      if (o instanceof Mesh && (o.material as Material).name === 'doorway_up')
        o.visible = id !== building;
    });
}

/** Soft shadows on the floor under the player and the nearest people. */
function placeFeet(x: number, y: number, z: number): void {
  const feet = roomUniforms.uFeet.value;
  feet.forEach((f) => f.set(0, -1000, 0, 0));
  feet[0]!.set(x, y, z, 1);
  for (const [nx, ny, nz] of npcFeet) {
    const d = (nx - x) ** 2 + (nz - z) ** 2;
    if (Math.abs(ny - y) > 1 || d > 400) continue;
    // The furthest slot makes room for somebody closer.
    let slot = 1;
    for (let i = 1; i < feet.length; i += 1) {
      const f = feet[i]!,
        s = feet[slot]!;
      const far = (q: typeof f) =>
        q.w ? (q.x - x) ** 2 + (q.z - z) ** 2 : Infinity;
      if (far(f) > far(s)) slot = i;
    }
    const s = feet[slot]!;
    if (!s.w || (s.x - x) ** 2 + (s.z - z) ** 2 > d) s.set(nx, ny, nz, 1);
  }
}

export function Interiors() {
  const { campus } = loadedCampus;
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const worldReady = useSceneStore((s) => s.worldReady);
  const joined = useSceneStore((s) => s.joined);
  const layouts = useMemo(() => interiorLayouts(campus), [campus]);
  const active = useWorldStore((s) => s.activeInteriors);
  const confidence = useDebugStore((s) => s.confidenceColors);
  const root = useMemo(() => {
    const g = new Group();
    g.name = 'interiors'; // looked up by src/realism/unseen.ts
    return g;
  }, []);
  const views = useMemo(() => new Map<string, BlockView>(), []);
  const doorways = useMemo(() => makeDoorways(layouts), [layouts]);
  const fill = useRef<HemisphereLight>(null);
  const sight = useMemo(
    () => ({
      doors: new Map(layouts.map((l) => [l.buildingId, hallDoors(l)])),
      view: new Frustum(),
      lens: new Matrix4(),
      // Passages, the rooms' doorways and the "block:floor" each one shows.
      links: linkViews(layouts).map((link) => ({
        link,
        gates: roomGates(
          layouts.find((l) => l.buildingId === link.buildingId)!,
        ),
        shows: [`${link.far.buildingId}:${link.far.floorId}`],
      })),
    }),
    [layouts],
  );
  const state = useRef({
    timer: 1,
    quarter: -1,
    levels: undefined as Levels | undefined,
    seen: 1,
    cut: '',
    upstairs: '',
  });

  useEffect(() => () => doorways.dispose(), [doorways]);
  useEffect(
    () => leaveOutUnseen(gl, scene, camera, outlooksOf(layouts)),
    [gl, scene, camera, layouts],
  );
  // Blocks close to the player are in memory, others are freed.
  useEffect(() => {
    const keep = new Set(confidence ? [] : active);
    for (const [id, view] of views)
      if (!keep.has(id)) {
        view.dispose();
        views.delete(id);
      }
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    for (const id of keep) {
      if (views.has(id)) continue;
      const view = new BlockView(
        layouts.find((l) => l.buildingId === id)!,
        aniso,
      );
      views.set(id, view);
      root.add(view.group);
    }
    doorways.update(new Set(active));
  }, [active, confidence, views, layouts, root, gl, doorways]);
  useEffect(
    () => () => {
      views.forEach((v) => v.dispose());
      views.clear();
      setRoom();
      state.current.cut = '';
    },
    [views],
  );

  // After the frame in which the outdoor world joined the scene.
  useEffect(() => {
    if (!worldReady) return;
    const loaded = confidence ? [] : active;
    const frame = requestAnimationFrame(() => {
      openDoors(scene, loaded);
      openUpstairs(scene, state.current.upstairs);
    });
    return () => cancelAnimationFrame(frame);
  }, [worldReady, joined, active, confidence, scene]);

  useFrame(({ camera }, delta) => {
    const s = state.current;
    const [x, y, z] = usePlayerStore.getState().position;
    // Lamps and daylight follow the clock.
    // Rooms get their light back when every part of the campus has power.
    const power = Math.min(1, ...pretend.power.map((p) => p.on));
    const quarter = Math.floor(skyMinutes() * 4) + power / 2,
      changed = quarter !== s.quarter;
    const levels = changed || !s.levels ? roomLevels(skyMinutes()) : s.levels;
    if (power < 1 && levels !== s.levels) {
      levels.panel *= 0.05 + 0.95 * power;
      levels.emit *= power;
      levels.fill *= 0.08 + 0.92 * power;
    }
    s.quarter = quarter;
    s.levels = levels;
    const eye = camera.position;
    let indoors = false,
      toDoor = Infinity,
      // The block whose rooms are seen; of several, the one with the nearest door.
      open: InteriorLayout | undefined,
      openAt = Infinity,
      upstairs = '';
    sight.view.setFromProjectionMatrix(
      sight.lens.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const isIn = (l: InteriorLayout) =>
      insideInterior(l, [eye.x, eye.z]) &&
      eye.y > l.floors[0]!.base &&
      eye.y < l.floors.at(-1)!.top + 4;
    // The block next door, seen through a passage.
    let next: (typeof sight.links)[number] | undefined,
      whole = false,
      throughTo: string | undefined;
    for (const link of sight.links) {
      const { buildingId, far, ball } = link.link,
        l = views.get(buildingId)?.layout;
      if (!l || !views.has(far.buildingId) || !isIn(l)) continue;
      const away = Math.hypot(eye.x - ball.center.x, eye.z - ball.center.z);
      if (away < LINK_DISTANCE && Math.abs(eye.y - ball.center.y) < 2)
        views.get(far.buildingId)!.prepare(far.floorId);
      const much = seesFar(link.link, l, link.gates, eye);
      if (!much || (next && whole)) continue;
      throughTo = far.buildingId;
      if (away > 2 && !sight.view.intersectsSphere(ball)) continue;
      next = link;
      whole = much > 1;
    }
    setThrough(whole ? next?.shows : undefined);
    if (useWorldStore.getState().throughTo !== throughTo)
      useWorldStore.setState({ throughTo });
    for (const view of views.values()) {
      const l = view.layout;
      const inside = isIn(l);
      indoors ||= inside;
      let near = inside ? -1 : Infinity;
      for (const { position: p } of l.doors)
        near = Math.min(near, Math.hypot(eye.x - p[0], eye.z - p[1]));
      // The camera may hang a little outside the rail.
      const terrace = inside
        ? undefined
        : l.terraces.find((t) => onTerrace(t, eye.x, eye.y, eye.z, 3));
      if (terrace) {
        const { position: p } = terrace;
        near = Math.min(near, Math.hypot(eye.x - p[0], eye.z - p[1]));
      }
      if (inside || terrace) upstairs = l.buildingId;
      if (!inside) toDoor = Math.min(toDoor, near);
      const through =
        next?.link.far.buildingId === l.buildingId
          ? { floorId: next.link.far.floorId, whole }
          : undefined;
      view.update(
        eye,
        inside || Boolean(terrace),
        through,
        near < BUILT_AT || Boolean(through),
      );
      const seen =
        inside ||
        Boolean(terrace) ||
        (outsideShows.now &&
          view.ready &&
          seesHall(sight.doors.get(l.buildingId)!, eye, sight.view));
      view.group.visible = seen || Boolean(through);
      setHallSeen(
        l.buildingId,
        seen,
        terrace && `${l.buildingId}:${terrace.floorId}`,
      );
      if (seen && near < openAt) {
        open = l;
        openAt = near;
      }
    }
    if (upstairs !== s.upstairs) {
      s.upstairs = upstairs;
      openUpstairs(scene, upstairs);
    }
    const cut = open ? `${open.buildingId} ${openAt < 0}` : '';
    if (cut !== s.cut) {
      s.cut = cut;
      setRoom(open && leafCut(open, openAt < 0));
    }
    // Halls behind open doors are dark for somebody who stands in the sun.
    const share = indoors ? 1 : seenFromOutside(toDoor, levels.daytime);
    if (changed || Math.abs(share - s.seen) > 0.004) {
      s.seen = share;
      setRoomLevels(levels, share);
      halls.light.value = share;
    }
    // Lamp light for people; the rooms themselves carry their own.
    if (fill.current) fill.current.intensity = indoors ? levels.fill : 0;
    if (indoors) placeFeet(x, y, z);

    s.timer += delta;
    if (s.timer < 0.15) return;
    s.timer = 0;
    const world = useWorldStore.getState();
    const current = new Set(world.activeInteriors);
    let location = {};
    for (const layout of layouts) {
      if (razed.has(layout.buildingId)) {
        current.delete(layout.buildingId);
        continue;
      }
      const inside =
        insideInterior(layout, [x, z]) &&
        y > layout.floors[0]!.base - 1 &&
        y < layout.floors.at(-1)!.top + 1;
      const distance = Math.min(
        ...layout.doors.map((d) =>
          Math.hypot(x - d.position[0], z - d.position[1]),
        ),
        ...layout.links.map((d) =>
          Math.hypot(x - d.position[0], z - d.position[2]),
        ),
      );
      if (inside || distance < LOAD_DISTANCE) current.add(layout.buildingId);
      else if (distance > UNLOAD_DISTANCE) current.delete(layout.buildingId);
      if (inside) {
        const floor = floorAt(layout, y);
        const room = roomAt(layout, [x, z], floor.floorId);
        const building = campus.buildings.find(
          (b) => b.id === layout.buildingId,
        )!;
        location = {
          buildingId: building.id,
          buildingLabel: building.label,
          floorId: floor.floorId,
          floorLabel: floor.label,
          ...(room
            ? {
                spaceId: room.spaceId,
                roomCode: room.code,
                roomName: room.name,
              }
            : {}),
        };
      }
    }
    world.setLocation(location);
    world.setActiveInteriors(
      layouts.map((l) => l.buildingId).filter((id) => current.has(id)),
    );
  });

  return (
    <>
      <primitive object={doorways.mesh} />
      <primitive object={root} />
      <hemisphereLight ref={fill} args={['#fff4e2', '#8d8377', 0]} />
      {confidence &&
        layouts
          .filter((l) => active.includes(l.buildingId))
          .map((layout) => (
            <ConfidenceChunk key={layout.buildingId} layout={layout} />
          ))}
      {RoomCamera && (
        <Suspense fallback={null}>
          <RoomCamera />
        </Suspense>
      )}
    </>
  );
}
