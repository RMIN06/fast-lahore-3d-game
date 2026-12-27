import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { Camera } from 'three';
import { PAST_FURNITURE } from '../systems/furniture-colliders';
import { fxPlay, fxWant } from '../fx/sound';
import type { MotionInput } from '../realism/people-motion';
import { useAppStore } from '../state/app-store';
import { gameWaits } from '../state/game-waits';
import { guard, useHealthStore } from '../state/health-store';
import { dcNotice, useConductStore } from '../state/conduct-store';
import { gameInput, physicsRef } from '../state/minigame-store';
import { walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { crowd, playerBody } from '../state/salam-store';
import type { CrowdPerson } from '../state/salam-store';
import { extras } from '../state/extras-store';
import { actorPoses, useTaskStore } from '../state/task-store';
import { loadedCampus } from '../world/campus';
import { gateSpawn } from '../systems/campus-geometry';
import { SKIN_TONES } from '../systems/save';
import { CharacterRig } from '../world/character-mesh';
import { EXTRA, Fight } from './fight';
import type { Deeds, Keys, Me, Surroundings } from './fight';
import { fighting } from './hook';
import { Hands } from './keys';
import { whyNot } from './now';
import { spared } from './rules';
import type { Person } from './rules';
import { QUIET, tellFight, useFightStore } from './store';

// Wires the fight to the campus: who is near, what is in the way, the bar over
// his head. What happens is decided in fight.ts and brain.ts.

/** People further away than this have nothing to do with it (m). */
const NEAR = 48;
/** Over the head (m). */
const BAR = 2.02;
/** The view from behind stays this long after the last blow (s). */
const VIEW = 3;
/** Nobody takes a step where the walking map is further away than this (m). */
const OFF = 0.3;

/** `sits`, `prays` and `still` come from the plan: the drawn body may be fighting. */
function personOf({ npc, yaw, motion }: CrowdPerson, out: Person): Person {
  const doing = npc.day.activities[npc.index];
  const there = npc.status === 'dwell';
  const moved = fighting.person?.(npc.day.id) !== undefined;
  out.id = npc.day.id;
  out.body = npc.day.body;
  out.archetype = npc.day.archetype;
  out.at = npc.position;
  out.yaw = yaw;
  out.sits =
    (!moved && motion.state === 'sit') || (there && Boolean(doing?.sit));
  out.prays = motion.activity === 'pray' || doing?.kind === 'prayer';
  out.still = there || npc.status === 'queue';
  return out;
}

/** Somebody who is on no plan of the day. */
const guest = (
  { id, position }: { id: string; position: Person['at'] },
  body: Person['body'],
): Person => ({
  id,
  body,
  archetype: 'faculty',
  at: position,
  yaw: 0,
  sits: false,
  prays: false,
  still: false,
});

const point = new Vector3();

export class Around implements Surroundings {
  constructor(private readonly camera: Camera) {}

  /** Nothing between these two points, at the height of the belly. */
  private clear(
    x: number,
    y: number,
    z: number,
    toX: number,
    toY: number,
    toZ: number,
    more = 0,
  ): boolean {
    const p = physicsRef.current;
    if (!p) return true;
    const d = Math.hypot(toX - x, toY - y, toZ - z);
    if (d < 1e-4) return true;
    const ray = new p.R.Ray(
      { x, y, z },
      { x: (toX - x) / d, y: (toY - y) / d, z: (toZ - z) / d },
    );
    return !p.world.castRay(
      ray,
      d + more,
      true,
      undefined,
      more ? undefined : PAST_FURNITURE,
      p.player.collider,
    );
  }
  free(x: number, y: number, z: number, fromX: number, fromZ: number): boolean {
    const near = walkMap.query?.findClosestPoint(
      { x, y, z },
      { halfExtents: { x: 0.5, y: 0.8, z: 0.5 } },
    );
    if (
      near &&
      (!near.success ||
        Math.hypot(near.point.x - x, near.point.z - z) > OFF ||
        // No step down from an edge.
        Math.abs(near.point.y - y) > 0.45)
    )
      return false;
    return this.clear(fromX, y + 0.7, fromZ, x, y + 0.7, z, 0.2);
  }
  open(x: number, y: number, z: number, fromX: number, fromZ: number): boolean {
    return this.clear(fromX, y + 1.1, fromZ, x, y + 1.1, z);
  }
  height(x: number, y: number, z: number): number {
    const near = walkMap.query?.findClosestPoint(
      { x, y, z },
      { halfExtents: { x: 0.5, y: 0.8, z: 0.5 } },
    );
    return near?.success ? near.point.y : y;
  }
  way(from: [number, number, number], to: [number, number, number]) {
    return walkMap.route?.(from, to);
  }
  seen(x: number, y: number, z: number): boolean {
    point.set(x, y + 1, z).project(this.camera);
    if (point.z > 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.2)
      return false;
    const { x: cx, y: cy, z: cz } = this.camera.position;
    return this.clear(cx, cy, cz, x, y + 1.4, z);
  }
  sound(name: string, x: number, y: number, z: number, gain = 1): void {
    fxPlay(name, { at: [x, y, z], gain, rate: 0.95 + Math.random() * 0.1 });
  }
  fromGate(to: [number, number, number]) {
    const { campus } = loadedCampus;
    // From the nearest gate that has a way to here.
    const gates = campus.gates
      .flatMap((g) => (g.position ? [g.position] : []))
      .sort(
        (a, b) =>
          Math.hypot(a[0] - to[0], a[1] - to[2]) -
          Math.hypot(b[0] - to[0], b[1] - to[2]),
      );
    for (const [x, z] of [...gates, gateSpawn(campus).position]) {
      const way = walkMap.route?.([x, 0, z], to);
      if (way && way.length > 1) return way;
    }
    return undefined;
  }
}

/**
 * The one place where a fight and the health of the player meet: what the
 * opponent does goes to the store, and a dodge is asked for before every hit.
 */
export function joinHealth(fight: () => Fight | undefined): {
  hurt: Deeds['hurt'];
  leave: () => void;
} {
  const leave = guard((h) => fight()?.dodges(h) ?? false);
  return { hurt: (h) => useHealthStore.getState().hurt(h), leave };
}

const NOBODY: Keys = {
  punch: false,
  kick: false,
  dodge: false,
  forward: 0,
  right: 0,
};

export default function FightScene() {
  const { camera, scene } = useThree();
  const parts = useMemo(() => {
    const fight: Fight = new Fight(new Around(camera), {
      hurt: (h) => health.hurt(h),
      notice: dcNotice,
      say: (text) => useTaskStore.getState().notify(text),
    });
    const health = joinHealth(() => fight);
    return { fight, health, hands: new Hands(() => fight.on) };
  }, [camera]);
  const extra = useRef<{ rig: CharacterRig; motion: MotionInput }>();
  const view = useRef<{ changed: boolean; calm: number }>({
    changed: false,
    calm: 0,
  });
  const people = useRef<Person[]>([]);
  const me = useRef<Me>({ x: 0, y: 0, z: 0, yaw: 0, body: 'male' });
  const keys = useRef<Keys>({ ...NOBODY });

  useEffect(() => {
    const { fight, health, hands } = parts;
    const quiet = hands.listen();
    fighting.person = (id) => {
      const s = crowd.people.get(id);
      return s && fight.person(id, s.npc.position);
    };
    if (import.meta.env.DEV)
      (window as unknown as { __fight?: object }).__fight = {
        fight,
        // The nearest man who can be hit, for tests and tools.
        men: () =>
          [...crowd.people.values()]
            .map((s) => personOf(s, {} as Person))
            .filter((p) => !spared(p)),
        why: (at: [number, number, number]) => whyNot(playerBody(), at),
      };
    return () => {
      quiet();
      health.leave();
      fighting.person = undefined;
      fighting.own = undefined;
      useFightStore.setState(QUIET);
      if (extra.current) {
        scene.remove(extra.current.rig.group);
        extra.current.rig.dispose();
        extra.current = undefined;
      }
    };
  }, [parts, scene]);

  useFrame((_, delta) => {
    const { fight, hands } = parts;
    const player = physicsRef.current?.player;
    if (!player || useAppStore.getState().screen !== 'game') return;
    const { overlay } = useAppStore.getState();
    // Behind a menu everything stands still, also a raised fist.
    if (gameWaits() || overlay !== null) {
      hands.clear();
      if (useHealthStore.getState().down || useConductStore.getState().wasted) {
        fight.stop();
        fighting.own = undefined;
        tellFight(QUIET);
      }
      return;
    }
    const hand = hands.take(fight.free);
    if (!hand && !fight.busy) return;
    const dt = Math.min(delta, 0.1);
    const k = keys.current;
    k.punch = hand === 'punch';
    k.kick = hand === 'kick';
    k.dodge = hand === 'dodge';
    const axes = gameInput.axes();
    k.forward = axes.forward;
    k.right = axes.right;
    const feet = player.feet();
    const m = me.current;
    [m.x, m.y, m.z] = feet;
    m.yaw = player.yaw();
    m.body = playerBody();
    if (hand && m.body === 'male') fxWant('fight', 'laughs', 'drive');

    // Written once for each picture, only while something goes on.
    let count = -1;
    const near = () => {
      const list = people.current;
      if (count < 0) {
        count = 0;
        for (const s of crowd.people.values()) {
          const p = s.npc.position;
          if (
            Math.hypot(p[0] - m.x, p[2] - m.z) > NEAR &&
            !fight.person(s.npc.day.id, p)
          )
            continue;
          list[count] = personOf(s, list[count] ?? ({} as Person));
          count += 1;
        }
        // People of tasks, friends in the garden, the cat: nobody lifts a hand to them.
        const { engine } = useTaskStore.getState();
        for (const a of actorPoses(engine)) list[count++] = guest(a, a.body);
        for (const t of extras.targets)
          if (t.type === 'actor') list[count++] = guest(t, 'female');
        list.length = count;
      }
      return list;
    };
    fight.update(dt, m, k, near, () => whyNot(m.body, feet));
    fighting.own = fight.own;

    // One sees nothing of one's own fists: the view from behind, and back again.
    const v = view.current;
    const { mode, setMode } = usePlayerStore.getState();
    if (fight.on || fight.swings) {
      v.calm = 0;
      if (mode === 'first' && !v.changed) {
        v.changed = true;
        setMode('third');
      }
    } else if (v.changed && (v.calm += dt) > VIEW) {
      v.changed = false;
      if (mode === 'third') setMode('first');
    }

    // The guard who is on no plan.
    const g = fight.guard;
    if (g?.extra) {
      extra.current ??= {
        rig: new CharacterRig('male', {
          skinTone: SKIN_TONES[2]!,
          hair: 'short',
          outfitColor: '#27324a',
          person: 'guard',
        }),
        motion: { state: 'idle', distance: 0, dt: 0 },
      };
      const { rig, motion } = extra.current;
      if (rig.group.parent !== scene) {
        rig.group.name = EXTRA;
        scene.add(rig.group);
      }
      rig.group.position.set(g.x, g.y, g.z);
      rig.group.rotation.y = g.yaw;
      motion.state = g.state;
      motion.distance = g.moved;
      motion.dt = dt;
      motion.act = g.act;
      motion.actTime = g.actTime;
      rig.move(motion);
    } else if (extra.current) {
      scene.remove(extra.current.rig.group);
      extra.current.rig.dispose();
      extra.current = undefined;
    }

    const o = fight.on ? fight.opponent : undefined;
    tellFight(
      o
        ? {
            on: true,
            left: Math.ceil((o.meter.value / o.meter.full) * 100),
            warns: o.warns,
            tame: o.tame,
          }
        : QUIET,
    );
    const { bar } = fighting;
    if (bar && o) {
      point.set(o.x, o.y + BAR, o.z).project(camera);
      const shown = point.z < 1;
      bar.style.visibility = shown ? 'visible' : 'hidden';
      if (shown)
        bar.style.transform = `translate(${((point.x + 1) / 2) * window.innerWidth}px, ${((1 - point.y) / 2) * window.innerHeight}px)`;
    }
  });
  return null;
}
