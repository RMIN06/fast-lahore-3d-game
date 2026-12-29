import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  TorusGeometry,
} from 'three';
import type { MeshBasicMaterialParameters } from 'three';
import sports from '../../data/details/sports.json';
import { pointInPolygon } from '../systems/campus-geometry';
import { marksAhead, metresLeft } from '../systems/guide';
import type { Point } from '../systems/guide';
import { PAST_FURNITURE } from '../systems/furniture-colliders';
import {
  arrived,
  gamesHere,
  useGuideStore,
  walkRef,
} from '../state/guide-store';
import {
  physicsRef,
  useMiniGameStore,
  venueHere,
} from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { loadedCampus } from '../world/campus';

// "Show the way": small lit arrowheads on the ground lead to the place, and a
// ring marks it. They are hidden by walls like real things, so they never cover
// the view. The way comes from the walking map the people of the campus use.

const MARKS = 14;
/** How often the way is looked up again (s), and the marks are laid (s). */
const LOOK_AGAIN = 1.2,
  LAY = 0.12;
const NEAR = 2.2;
/** Above the ground one walks on: courts and paths are drawn up to 8 cm higher. */
const LIFT = 0.12;
/** The cricket ground is drawn higher still. */
const pitch = loadedCampus.campus.areas.find(
  (a) => a.id === 'cricket-ground',
)?.polygon;
const liftAt = (x: number, z: number) =>
  pitch && pointInPolygon([x, z], pitch) ? sports.cricket.surface + 0.05 : LIFT;

/** Bright tile blue on a dark edge, so they show on pale paving and on grass. */
const EDGE = new Color('#07202c'),
  LIGHT = new Color('#59e6e0');

/** An arrowhead lying flat, pointing to −Z, about 45 cm long. */
function arrowhead() {
  const g = new BufferGeometry();
  // The dark edge first: within one draw what comes later lies on top.
  const outer = [
    [0, -0.27],
    [0.27, 0.17],
    [0, 0.07],
    [-0.27, 0.17],
  ] as const;
  const inner = [
    [0, -0.19],
    [0.19, 0.11],
    [0, 0.03],
    [-0.19, 0.11],
  ] as const;
  const points = [...outer, ...inner];
  g.setAttribute(
    'position',
    new Float32BufferAttribute(
      points.flatMap(([x, z]) => [x, 0, z]),
      3,
    ),
  );
  g.setAttribute(
    'color',
    new Float32BufferAttribute(
      points.flatMap((_, i) => (i < outer.length ? EDGE : LIGHT).toArray()),
      3,
    ),
  );
  g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
  return g;
}

const still = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function Guide() {
  const parts = useMemo(() => {
    const root = new Group();
    root.name = 'guide';
    root.visible = false;
    const lit = (own: MeshBasicMaterialParameters) =>
      new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        ...own,
      });
    const marks = new InstancedMesh(
      arrowhead(),
      lit({ vertexColors: true, opacity: 0.85 }),
      MARKS,
    );
    marks.frustumCulled = false;
    marks.count = 0;
    const ring = new Mesh(
      new TorusGeometry(0.55, 0.035, 6, 40),
      lit({ color: LIGHT, opacity: 0.95 }),
    );
    ring.rotation.x = -Math.PI / 2;
    root.add(marks, ring);
    return {
      root,
      marks,
      ring,
      places: new Float32Array(MARKS * 4),
      dummy: new Object3D(),
      still: still(),
    };
  }, []);
  useEffect(
    () => () => {
      for (const m of [parts.marks, parts.ring]) {
        m.geometry.dispose();
        (m.material as MeshBasicMaterial).dispose();
      }
      parts.marks.dispose();
      useGuideStore.setState({ goal: undefined, here: [], dark: false });
    },
    [parts],
  );
  const state = useRef({
    here: 0,
    look: 0,
    lay: 0,
    clock: 0,
    way: undefined as Point[] | undefined,
    goal: undefined as unknown,
  });

  useFrame((_, delta) => {
    const s = state.current;
    s.clock += delta;
    // What can be played here, for the prompt.
    s.here -= delta;
    if (s.here <= 0) {
      s.here = 0.4;
      const now = useMiniGameStore.getState().active ? [] : gamesHere();
      const was = useGuideStore.getState().here;
      if (now.length !== was.length || now.some((id, i) => id !== was[i]))
        useGuideStore.setState({ here: now });
    }

    const { goal } = useGuideStore.getState();
    const { root, marks, ring, places, dummy } = parts;
    if (goal !== s.goal) {
      s.goal = goal;
      s.look = 0;
      s.lay = 0;
      s.way = undefined;
      root.visible = false;
      if (goal)
        ring.position.set(
          goal.position[0],
          goal.position[1] + liftAt(goal.position[0], goal.position[2]),
          goal.position[2],
        );
    }
    if (!goal || useMiniGameStore.getState().active) {
      root.visible = false;
      return;
    }
    const player = physicsRef.current;
    if (!player) return;
    s.look -= delta;
    s.lay -= delta;
    if (s.lay > 0) return;
    s.lay = LAY;
    const feet = player.player.feet();
    if (s.look <= 0) {
      s.look = LOOK_AGAIN;
      s.way = walkRef.find?.(feet, goal.position);
    }
    const flat = Math.hypot(
      goal.position[0] - feet[0],
      goal.position[2] - feet[2],
    );
    const level = Math.abs(goal.position[1] - feet[1]) < 1.6;
    if (
      level &&
      (flat < NEAR || (goal.game && flat < 9 && venueHere(goal.game).venue))
    ) {
      useGuideStore.getState().stop();
      if (goal.game) arrived(goal.game);
      else useTaskStore.getState().notify(`You are there: ${goal.title}.`);
      return;
    }
    const count = s.way
      ? marksAhead(s.way, feet, places, {
          shift: parts.still ? 0 : (s.clock * 0.9) % 1,
        })
      : 0;
    const { R, world, player: body } = player;
    for (let i = 0; i < count; i += 1) {
      const x = places[i * 4]!,
        y = places[i * 4 + 1]!,
        z = places[i * 4 + 2]!;
      // The way only knows its corners: ask the ground for the height between.
      const down = world.castRay(
        new R.Ray({ x, y: y + 1.1, z }, { x: 0, y: -1, z: 0 }),
        2.4,
        true,
        undefined,
        PAST_FURNITURE,
        body.collider,
      );
      const ground = down ? y + 1.1 - down.timeOfImpact : y;
      dummy.position.set(x, ground + liftAt(x, z), z);
      dummy.rotation.set(0, places[i * 4 + 3]!, 0);
      // Small at both ends: they fade in and out instead of popping.
      dummy.scale.setScalar(
        Math.min(1, (i + 0.4) / 1.5, (count - i) / 4 + 0.15),
      );
      dummy.updateMatrix();
      marks.setMatrixAt(i, dummy.matrix);
    }
    marks.count = count;
    marks.instanceMatrix.needsUpdate = true;
    ring.scale.setScalar(parts.still ? 1 : 1 + 0.12 * Math.sin(s.clock * 3));
    root.visible = true;

    // The card: metres, and which way to turn towards the next few steps.
    const ahead = count > 2 ? 2 : -1;
    const tx = ahead < 0 ? goal.position[0] : places[ahead * 4]!,
      tz = ahead < 0 ? goal.position[2] : places[ahead * 4 + 2]!;
    const yaw = usePlayerStore.getState().yaw;
    const to = Math.atan2(-(tx - feet[0]), -(tz - feet[2]));
    const turn =
      Math.round(Math.atan2(Math.sin(yaw - to), Math.cos(yaw - to)) * 12) / 12;
    const metres = Math.round(s.way ? metresLeft(s.way, feet) : flat);
    const was = useGuideStore.getState();
    if (was.metres !== metres || was.turn !== turn)
      useGuideStore.setState({ metres, turn });
  });

  return <primitive object={parts.root} />;
}
