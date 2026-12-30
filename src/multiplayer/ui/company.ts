import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { driver } from '../../driving/hook';
import { useGuideStore } from '../../state/guide-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { loadedCampus } from '../../world/campus';
import { placeName } from '../../world/places';
import { isIn } from '../games/court';
import { placeRound } from '../games/aside';
import { POSE_STATES } from '../protocol';
import type { Match, PoseState, Sample } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore, wire } from '../store';
import { gameWords } from './words';

// Where every friend is and what he does, for the list of friends, the news and
// "Go there". It listens to the same line as the drawn friends (../scene/).

const newest = new Map<string, Sample>();
wire.onMoves((id, samples) => {
  const last = samples.at(-1);
  if (last) newest.set(id, last);
});
useRoomStore.subscribe((s, was) => {
  if (s.peers === was.peers) return;
  for (const id of newest.keys())
    if (!s.peers.some((p) => p.id === id)) newest.delete(id);
});
const sampleOf = (id: string): Sample | undefined =>
  newest.get(id) ??
  useRoomStore.getState().peers.find((p) => p.id === id)?.last;

/** "CS Dept" or "Love Garden". */
export function placeAt(x: number, z: number): string {
  const inside = loadedCampus.campus.buildings.find(
    (b) => b.footprint && pointInPolygon([x, z], b.footprint),
  );
  return inside?.label ?? placeName(x, z);
}

const WHEELS: readonly PoseState[] = ['bike', 'hatch', 'sedan', 'van', 'suv'];
/** In two or three words what somebody does. */
export function doingOf(of: {
  state: PoseState | undefined;
  /** Somebody who sits in the car of a friend has a number there. */
  along?: boolean;
  /** Title of the game he is in. */
  game?: string | undefined;
  away?: boolean;
}): string {
  if (of.away) return 'line lost';
  if (of.game) return `plays ${of.game}`;
  if (!of.state) return 'arrives';
  if (of.state === 'bike') return 'rides a motorbike';
  if (WHEELS.includes(of.state)) return 'drives';
  if (of.state === 'sit') return of.along ? 'rides along' : 'sits';
  if (of.state === 'pray') return 'in prayer';
  if (of.state === 'run') return 'runs';
  if (of.state === 'walk') return 'walks';
  return 'stands';
}

export interface Whereabouts {
  id: string;
  doing: string;
  /** Unknown until the first word of him comes. */
  place: string | undefined;
  /** From you (m). */
  metres: number | undefined;
}

const titleIn = (id: string, match: Match | undefined) => {
  const own = useSideStore.getState().solos[id]?.match;
  const game = match && isIn(match, id) ? match : own;
  return game && gameWords(game.game, game.mode)?.title;
};
export function whereabouts(): Whereabouts[] {
  const { peers, match } = useRoomStore.getState();
  const [x, , z] = usePlayerStore.getState().position;
  return peers.map(({ id, away }) => {
    const s = sampleOf(id);
    return {
      id,
      doing: doingOf({
        state: s && POSE_STATES[s[5]],
        along: Boolean(s?.[6]),
        game: titleIn(id, match),
        away,
      }),
      place: s && placeAt(s[1], s[3]),
      metres: s && Math.round(Math.hypot(s[1] - x, s[3] - z)),
    };
  });
}
/** Looked at once a second while a list is on the screen. */
export function useWhereabouts(): ReadonlyMap<string, Whereabouts> {
  const peers = useRoomStore((s) => s.peers);
  const [all, setAll] = useState(whereabouts);
  useEffect(() => {
    const look = () => setAll(whereabouts());
    look();
    const timer = window.setInterval(look, 1000);
    return () => window.clearInterval(timer);
  }, [peers]);
  return new Map(all.map((w) => [w.id, w]));
}

/** So long it gets dark on the way (ms), as with "Take me there" of the guide. */
const FADE_MS = 280;
/** Why one cannot go to this friend now, or nothing. */
export function whyNotGo(id: string): string | undefined {
  const s = sampleOf(id);
  if (!s) return 'Nobody knows yet where this friend is.';
  if (useMiniGameStore.getState().active) return 'Finish your game first.';
  if (driver.seat) return 'Get out of the vehicle first.';
  const state = POSE_STATES[s[5]];
  if ((state && WHEELS.includes(state)) || (state === 'sit' && s[6]))
    return 'Your friend is on the road. Wait until the vehicle stops.';
  return undefined;
}
/** You stand beside this friend and look at him. Words when it does not work. */
export function goTo(id: string): string | undefined {
  const why = whyNotGo(id);
  if (why) return why;
  const [, x, y, z] = sampleOf(id)!;
  const { you } = useRoomStore.getState();
  // Two who go to the same friend do not meet on one spot.
  const own = (Number(you?.slice(1)) || 1) % 8;
  const feet: [number, number, number] = [x, y, z];
  const at = [1 + own, 1]
    .map((i) => placeRound(loadedCampus.campus, feet, i))
    .find((p) => p !== feet);
  if (!at) return 'There is no free place beside your friend.';
  if (useGuideStore.getState().dark) return undefined;
  useGuideStore.setState({ dark: true, goal: undefined });
  setTimeout(() => {
    const task = useTaskStore.getState();
    if (task.seated) task.setSeated(undefined);
    usePlayerStore.getState().requestTeleport({
      position: at,
      yaw: Math.atan2(at[0] - x, at[2] - z),
    });
    setTimeout(() => useGuideStore.setState({ dark: false }), FADE_MS);
  }, FADE_MS);
  return undefined;
}

/** The last room of this page: after a lost line it is one press away. */
export const useLastRoom = create<{ code: string | undefined }>(() => ({
  code: undefined,
}));
