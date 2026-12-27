import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ConeGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { useDriveStore } from '../driving/store';
import { useFriendsStore } from '../multiplayer/open';
import { actClock, forcedActs } from '../state/acts-store';
import { useAppStore } from '../state/app-store';
import { curtainOpen } from '../state/curtain';
import { viewIsOpen } from '../state/first-look';
import { useFirstStepsStore } from '../state/first-steps-store';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { npcCurtain, npcWaits, useNpcStore, walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { crowd, playerBody } from '../state/salam-store';
import type { CrowdPerson } from '../state/salam-store';
import { useWorldStore } from '../state/world-store';
import { chooseGuide, nameOf } from '../systems/first-steps';
import { PAST_FURNITURE } from '../systems/furniture-colliders';

// A new student's first steps in the world: who invites them, the mark over that
// student's head, and what the player has done so far. The rules are in
// src/systems/first-steps.ts, the words in src/ui/FirstSteps.tsx.

const LOOK_EVERY = 0.1,
  CHOOSE_EVERY = 0.4;
/** E is for the student from here (m), when the player looks about their way (rad). */
const REACH = 2.8,
  AHEAD = 1.1;
/** Rather somebody who is seen at once: half the width of the view (rad). */
const VIEW = 0.75;
/**
 * After so long also somebody who stands behind the player, and then nobody at all (s): on a
 * slow line the people come 15 to 20 s into play, and the goal must not wait for them.
 */
const ANYWHERE = 3,
  NOBODY = 8;
/** Too far off by now: somebody else invites (m). */
const LOST = 45;
/** Who passes the goal by for so long does not want it (s). */
const PASSED_BY = 150;
/** At the start the student stands this far off, with friends, a little to the side (m, rad). */
const PLACES = [4.7, 5.5, 6.5, 7.5, 9, 11] as const,
  SIDES = [0, -0.14, 0.14, -0.3, 0.3, -0.5, 0.5] as const,
  /** Out of sight for those who come when the player already looks: the arrow leads there. */
  BESIDE = [1.25, -1.25, 1.5, -1.5, 1.8, -1.8, 2.2, -2.2] as const;
/** The friends: across the way to the player, and behind (m). */
const FRIENDS = [
  [-0.75, 0.55],
  [0.75, 0.55],
] as const;
/** They come from no further than this (m), before the eyes only in the first moment (s). */
const CALLED = 90,
  FIRST_MOMENT = 1.5;
const EYES = 1.5,
  OVER_HEAD = 2.15;

const turnTo = (x: number, z: number, yaw: number) => {
  const a = Math.atan2(-x, -z) - yaw;
  return Math.atan2(Math.sin(a), Math.cos(a));
};

/** No wall between the eyes of the two. */
function clear(from: readonly number[], to: readonly number[]): boolean {
  const p = physicsRef.current;
  if (!p) return false;
  const dx = to[0]! - from[0]!,
    dy = to[1]! - from[1]!,
    dz = to[2]! - from[2]!;
  const d = Math.hypot(dx, dy, dz) || 1;
  const ray = new p.R.Ray(
    { x: from[0]!, y: from[1]! + EYES, z: from[2]! },
    { x: dx / d, y: dy / d, z: dz / d },
  );
  return !p.world.castRay(
    ray,
    d,
    true,
    undefined,
    PAST_FURNITURE,
    p.player.collider,
  );
}

/** A student on foot who is not in the middle of something. */
const suits = ({ npc, motion }: CrowdPerson) =>
  npc.day.archetype === 'student' &&
  motion.state !== 'sit' &&
  motion.activity !== 'pray' &&
  !npc.queue;

function choose(anywhere: boolean) {
  const { position, yaw } = usePlayerStore.getState();
  const from = { x: position[0], z: position[2] };
  const people = [...crowd.people.values()]
    .filter((p) => {
      const at = p.npc.position;
      return (
        suits(p) &&
        Math.abs(at[1] - position[1]) < 1.5 &&
        (anywhere ||
          Math.abs(turnTo(at[0] - from.x, at[2] - from.z, yaw)) < VIEW) &&
        clear(position, at)
      );
    })
    .map(({ npc }) => ({
      id: npc.day.id,
      x: npc.position[0],
      z: npc.position[2],
      woman: npc.day.body === 'female',
      standing: npc.speed < 0.2,
    }));
  const woman = playerBody() === 'female';
  const id = chooseGuide(people, from, woman);
  return id === undefined ? undefined : { id, name: nameOf(id, woman) };
}

type At = [number, number, number];
/** Ground people walk on, right here. */
function ground(x: number, y: number, z: number): At | undefined {
  const found = walkMap.query?.findClosestPoint(
    { x, y, z },
    { halfExtents: { x: 0.3, y: 1, z: 0.3 } },
  );
  if (!found?.success) return undefined;
  const { point } = found;
  return Math.hypot(point.x - x, point.z - z) < 0.12
    ? [point.x, point.y, point.z]
    : undefined;
}
/** Places for the student and two friends near the player, open and easy to walk to. */
function placesNear(sides: readonly number[]): At[] | undefined {
  const { position, yaw } = usePlayerStore.getState();
  const [x, y, z] = position;
  for (const far of PLACES)
    for (const side of sides) {
      const dx = -Math.sin(yaw + side),
        dz = -Math.cos(yaw + side);
      const at = ground(x + dx * far, y, z + dz * far);
      if (!at || !clear(position, at)) continue;
      const way = walkMap.route?.([x, y, z], at);
      const long = way?.reduce(
        (sum, p, i) =>
          i
            ? sum + Math.hypot(p[0] - way[i - 1]![0], p[2] - way[i - 1]![2])
            : 0,
        0,
      );
      if (long === undefined || long > far * 1.25) continue;
      const friends = FRIENDS.map(([across, behind]) =>
        ground(
          at[0] + dx * behind - dz * across,
          at[1],
          at[2] + dz * behind + dx * across,
        ),
      );
      if (!friends.every((f) => f !== undefined)) continue;
      const all = [at, ...friends];
      if (!all.some((p) => npcCurtain.current?.(p))) return all;
    }
  return undefined;
}

/** Three who are on their way between two classes meet near the player. */
function gather(sides: readonly number[]) {
  const { position } = usePlayerStore.getState();
  const body = playerBody();
  const near = [...crowd.people.values()]
    .filter((p) => suits(p) && p.npc.day.body === body)
    .map((p) => ({
      id: p.npc.day.id,
      d: Math.hypot(
        p.npc.position[0] - position[0],
        p.npc.position[2] - position[2],
      ),
    }))
    .filter((p) => p.d < CALLED)
    .sort((a, b) => a.d - b.d)
    .slice(0, 1 + FRIENDS.length);
  const [first] = near;
  // Looking for places takes a moment: only when somebody can stand there.
  const places = first && placesNear(sides);
  if (!places) return undefined;
  near.forEach((p, i) => npcWaits.set(p.id, places[i]));
  return {
    guide: { id: first.id, name: nameOf(first.id, body === 'female') },
    friends: near.slice(1).map((p) => p.id),
  };
}

export function FirstMark() {
  const running = useFirstStepsStore((s) => s.step !== 'done');
  return running ? <Mark /> : null;
}

function Mark() {
  const mark = useMemo(() => {
    const group = new Group();
    const cone = new Mesh(
      new ConeGeometry(0.13, 0.26, 4),
      // Seen through people and leaves: it says where to go.
      new MeshBasicMaterial({
        color: '#ffc531',
        depthTest: false,
        transparent: true,
        fog: false,
        toneMapped: false,
      }),
    );
    cone.rotation.x = Math.PI;
    cone.renderOrder = 10;
    group.add(cone);
    group.visible = false;
    return { group, cone };
  }, []);
  const state = useRef({
    clock: 0,
    look: 0,
    choose: 0,
    /** Without anybody who invites, and since the start (s). */
    waited: 0,
    since: 0,
    held: [] as string[],
    /** Friends of the student who invites, who stand with them. */
    friends: [] as string[],
    last: undefined as { x: number; z: number; yaw: number } | undefined,
  });

  const letGo = () => {
    for (const id of state.current.held) {
      npcWaits.delete(id);
      forcedActs.delete(id);
    }
    state.current.held = [];
    state.current.friends = [];
  };
  useEffect(
    () => () => {
      letGo();
      mark.cone.geometry.dispose();
      mark.cone.material.dispose();
    },
    [mark],
  );

  useFrame((_, delta) => {
    const s = state.current;
    if (!curtainOpen()) return;
    s.clock += delta;
    const { guide, step } = useFirstStepsStore.getState();
    const person = guide && crowd.people.get(guide.id);
    const { cone, group } = mark;
    group.visible = Boolean(
      person &&
      (step === 'walk' || step === 'meet') &&
      !useMiniGameStore.getState().active,
    );
    if (person && group.visible) {
      const [x, y, z] = person.npc.position;
      group.position.set(x, y + OVER_HEAD + 0.06 * Math.sin(s.clock * 3), z);
      cone.rotation.y = s.clock * 1.4;
      const [px, , pz] = usePlayerStore.getState().position;
      group.scale.setScalar(
        Math.min(3, Math.max(0.75, Math.hypot(x - px, z - pz) / 8)),
      );
    }
    s.look += delta;
    if (s.look < LOOK_EVERY) return;
    const dt = Math.min(s.look, 0.5);
    s.look = 0;
    look(dt);
  });

  const look = (dt: number) => {
    const s = state.current;
    const steps = useFirstStepsStore.getState();
    const app = useAppStore.getState();
    const games = useMiniGameStore.getState();
    // With friends, at the wheel or in another game the first goal is over.
    if (
      games.active ||
      useDriveStore.getState().on ||
      useFriendsStore.getState().on
    ) {
      if (!steps.going) steps.see({ played: true });
      return;
    }
    if (app.overlay || steps.going) return;

    const { position, yaw } = usePlayerStore.getState();
    const [x, y, z] = position;
    const { last } = s;
    s.last = { x, z, yaw };
    if (last) {
      const walked = Math.hypot(x - last.x, z - last.z);
      const turned = Math.abs(
        Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw)),
      );
      // A jump to another place is no walk.
      if ((walked > 0.01 && walked < 2) || turned > 0.005)
        steps.see({
          walked: steps.seen.walked + (walked < 2 ? walked : 0),
          turned: steps.seen.turned + turned,
        });
    }

    const { step } = useFirstStepsStore.getState();
    if (step === 'phone' || step === 'done') {
      letGo();
      return;
    }
    s.since += dt;
    if (s.since > PASSED_BY) return steps.see({ played: true });

    let person = steps.guide && crowd.people.get(steps.guide.id);
    const away = person
      ? Math.hypot(person.npc.position[0] - x, person.npc.position[2] - z)
      : Infinity;
    if (steps.guide && (!person || away > LOST)) {
      // They are gone, or the player is: somebody else, if the talk has not begun.
      letGo();
      person = undefined;
      useFirstStepsStore.setState({ guide: undefined, near: false });
    }
    if (!person) {
      if (step === 'play') return;
      const open = viewIsOpen();
      if (open) s.waited += dt;
      s.choose += dt;
      // Still on their way, or an empty campus at night: the game is offered all the same.
      if (s.waited > NOBODY) return steps.see({ talked: true });
      if (useNpcStore.getState().status === 'loading') return;
      // On a slow line nobody appears in front of the eyes (src/state/first-look.ts).
      if (s.choose < CHOOSE_EVERY && s.waited > FIRST_MOMENT) return;
      s.choose = 0;
      const outside = !useWorldStore.getState().location.buildingId;
      const early = !open || s.since < FIRST_MOMENT;
      // While nobody may appear before the player's eyes, they come from the side.
      const group =
        outside &&
        (npcCurtain.current ? gather(BESIDE) : early && gather(SIDES));
      const guide = group
        ? group.guide
        : outside && !early
          ? choose(s.waited > ANYWHERE)
          : undefined;
      if (guide) {
        s.waited = 0;
        s.friends = group ? group.friends : [];
        s.held = [guide.id, ...s.friends];
        if (!group) npcWaits.set(guide.id, undefined);
        useFirstStepsStore.setState({ guide });
      }
      return;
    }

    const at = person.npc.position;
    const turn = turnTo(at[0] - x, at[2] - z, yaw);
    // They look at the player and wait; now and then they wave.
    const waves = step !== 'play' && away > 5 && actClock.now % 7 < 2.4;
    forcedActs.set(steps.guide!.id, {
      quiet: true,
      yaw: Math.atan2(-(x - at[0]), -(z - at[2])),
      eyes: [x, y + EYES, z],
      ...(waves ? { act: 'social.waveFar' as const } : {}),
      ...(step === 'play' ? { act: 'social.heart' as const } : {}),
    });
    for (const id of s.friends) {
      const friend = crowd.people.get(id);
      if (!friend) continue;
      const [fx, fy, fz] = friend.npc.position;
      forcedActs.set(id, {
        yaw: Math.atan2(-(at[0] - fx), -(at[2] - fz)),
        eyes: away < 4 ? [x, y + EYES, z] : [at[0], fy + EYES, at[2]],
      });
    }
    const metres = Math.round(away);
    const rounded = Math.round(turn * 20) / 20;
    const near =
      step !== 'play' &&
      away < REACH &&
      Math.abs(turn) < AHEAD &&
      Math.abs(at[1] - y) < 1.5;
    if (
      metres !== steps.metres ||
      rounded !== steps.turn ||
      near !== steps.near
    )
      useFirstStepsStore.setState({ metres, turn: rounded, near });
  };

  return <primitive object={mark.group} />;
}
