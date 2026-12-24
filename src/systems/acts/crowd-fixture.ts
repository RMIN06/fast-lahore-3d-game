import type { Campus } from '../../types/campus';
import type { InteriorLayout } from '../interior';
import type { NpcSim, NpcState } from '../npc-sim';
import { hash, rng } from '../npc';
import type { Vec3 } from '../npc';
import { NEIGHBOURS, pickAct, placeFinder } from './index';
import { yawTo } from './moment';
import type { ActWish, Neighbour } from './types';

// Tests only: what src/game/Npcs.tsx does with the pickers, without drawing.

const ASK_EVERY = 0.25;
/** Seconds a one-shot is seen (the longest greeting takes 3.9 s). */
const ONE_SHOT = 4;

export interface SeenAct {
  act: string;
  id: string;
  with?: string | undefined;
  /** Seconds since the beginning. */
  at: number;
  /** Metres from the player. */
  far: number;
  npc: NpcState;
}

/** Lets the crowd live around a player who stands still, and notes every act that begins. */
export function watchCrowd(
  sim: NpcSim,
  campus: Campus,
  layouts: InteriorLayout[],
  scene: {
    player: Vec3;
    day: number;
    minutes: number;
    seconds: number;
    /** Real seconds in a game minute: 1 on a fast day, 60 on Lahore time. */
    minute: number;
    /** How many people are drawn. */
    cap?: number;
  },
): { seen: SeenAct[]; drawn: number; still: number } {
  const placeOf = placeFinder(campus, layouts);
  const wishes = new Map<
    string,
    { wish: ActWish | undefined; since: number; yaw: number; speed: number }
  >();
  const seen: SeenAct[] = [];
  const { player, day, minute, cap = 24 } = scene;
  const step = 0.05;
  let drawn = 0;
  let still = 0;
  let rounds = 0;
  sim.setMinute(minute);
  for (let k = 0; k * step < scene.seconds; k += 1) {
    const clock = 1000 + k * step;
    const minutes = scene.minutes + (k * step) / minute;
    sim.update(step, { day, minutes }, player);
    if (k % Math.round(ASK_EVERY / step)) continue;
    const d = (n: NpcState) =>
      Math.hypot(n.position[0] - player[0], n.position[2] - player[2]);
    const near = sim.present
      .filter((n) => d(n) <= 90)
      .sort((a, b) => d(a) - d(b))
      .slice(0, cap);
    const people = near.map((npc) => {
      const { id } = npc.day;
      let s = wishes.get(id);
      if (!s) {
        s = { wish: undefined, since: clock, yaw: npc.heading, speed: 0 };
        wishes.set(id, s);
      }
      s.speed = npc.speed;
      s.yaw = s.wish?.yaw ?? npc.heading;
      return { npc, id, s, free: npc.speed < 0.25 && !sim.praying(npc) };
    });
    const lists = people.map((p) =>
      people
        .flatMap((o): Neighbour[] => {
          const at = p.npc.position;
          const to = o.npc.position;
          const distance = Math.hypot(to[0] - at[0], to[2] - at[2]);
          if (o === p || distance > NEIGHBOURS || Math.abs(to[1] - at[1]) >= 1)
            return [];
          const { act } = o.s.wish ?? {};
          return [
            {
              id: o.id,
              npc: o.npc,
              body: o.npc.day.body,
              distance,
              bearing: yawTo(at, to),
              heading: o.s.yaw,
              free: o.free,
              seated: sim.sitting(o.npc),
              ...(act ? { act } : {}),
            },
          ];
        })
        .sort((a, b) => a.distance - b.distance),
    );
    const nearest = people.map((_, i) => lists[i]!.find((n) => n.free)?.id);
    for (const list of lists)
      for (const n of list) {
        const id = nearest[people.findIndex((p) => p.id === n.id)];
        if (id) n.nearest = id;
      }
    drawn += people.length;
    rounds += 1;
    people.forEach(({ npc, id, s, free }, i) => {
      if (free) still += 1;
      const doing = sim.doing(npc);
      const before = s.wish;
      const wish =
        doing && free
          ? pickAct({
              npc,
              id,
              body: npc.day.body,
              doing: doing.kind,
              seated: sim.sitting(npc),
              ...(npc.queue ? { queue: npc.queue.counter } : {}),
              place: placeOf(npc.position, doing.spaceId),
              clock,
              minutes,
              day,
              minuteSeconds: minute,
              habit: rng(hash(`habit:${id}`))(),
              playerDistance: d(npc),
              playerBearing: yawTo(npc.position, player),
              sinceTalk: Infinity,
              neighbours: lists[i]!,
              ...(before ? { last: before } : {}),
              since: s.since,
              ended:
                before?.act !== undefined &&
                clock > (before.start ?? s.since) + ONE_SHOT,
            })
          : before;
      const changed =
        wish?.act !== before?.act || wish?.start !== before?.start;
      if (changed) {
        s.since = clock;
        if (wish?.act)
          seen.push({
            act: wish.act,
            id,
            with: wish.with,
            at: clock - 1000,
            far: d(npc),
            npc,
          });
      }
      s.wish = wish;
    });
  }
  return { seen, drawn: drawn / rounds, still: still / rounds };
}

const HANDS = /^social\.(shake|shakeWarm|clap)$/;
/** Handshakes of two within this distance of the player: both have to hold out a hand. */
export const handshakes = (seen: readonly SeenAct[], within: number) =>
  seen.filter(
    (a) =>
      HANDS.test(a.act) &&
      a.far <= within &&
      a.id < (a.with ?? '') &&
      seen.some(
        (b) =>
          b.id === a.with &&
          b.with === a.id &&
          b.act === a.act &&
          Math.abs(b.at - a.at) < 0.3,
      ),
  );
