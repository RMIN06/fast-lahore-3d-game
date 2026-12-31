import { create } from 'zustand';
import { useMiniGameStore } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { isIn } from './games/court';
import { placesOf } from './games';
import type { Match, Member } from './protocol';
import type { Note } from './net/notes';
import { useSideStore } from './side';
import { useRoomStore, wire } from './store';

// The next match without a menu: a friend comes in while the others play, or all
// want one more. The room server knows neither, so the page of the leader ends the
// match and offers the same game at once, everybody's page says yes by itself, and
// the new match goes on from the score of the old one. Pages from before
// 30 December 2026 do not say yes by themselves: then it is an offer like any other.

/** Games that can go on from where another match has stopped; once more is for all. */
export const GOES_ON: ReadonlySet<string> = new Set(['futsal', 'cricket']);
/** So long all pages have to say yes by themselves (ms). */
const PATIENCE = 7000;
/** What the leader announced counts for so long (ms). */
const EXPECTED = 15_000;
/** A friend waits at most so long for a break in the match (ms). */
export const NO_BREAK = 25_000;

/** What a new match takes over from the old one. */
export interface Kept {
  /** The toss stays the same. */
  seed: number;
  state: unknown;
}
export type Teams = [string[], string[]];

interface AgainState {
  /** The next match is on its way: no start screen, no result. */
  on: boolean;
  /** You have asked to come in. */
  asked: number | undefined;
  /** Friends who want to come in, for the leader. */
  comers: readonly string[];
  /** The match that has just been played to its end, and who wants one more. */
  ended: Match | undefined;
  more: readonly string[];
  /** The leader has moved people since: the teams of the next match, captains first. */
  teams: Teams | undefined;
}
const NOTHING: AgainState = {
  on: false,
  asked: undefined,
  comers: [],
  ended: undefined,
  more: [],
  teams: undefined,
};
export const useAgainStore = create<AgainState>(() => NOTHING);

const idsOf = (team: readonly Member[]) =>
  team.flatMap((m) => ('id' in m ? [m.id] : []));
export const playersOf = (m: Match) => idsOf(m.teams.flat());

/** The teams with the newcomers, each in the smaller team; undefined: no place. */
export function teamsWith(
  match: Pick<Match, 'teams'>,
  comers: readonly string[],
  most: number,
): Teams | undefined {
  const teams: Teams = [idsOf(match.teams[0]), idsOf(match.teams[1])];
  for (const id of comers) {
    if (teams.flat().includes(id)) continue;
    const team = teams[0].length <= teams[1].length ? teams[0] : teams[1];
    if (team.length >= most) return undefined;
    team.push(id);
  }
  return teams;
}
const goesOn = (m: Match | undefined, leader: string | undefined): m is Match =>
  Boolean(
    m &&
    m.sides === 'two' &&
    !m.second &&
    GOES_ON.has(m.game) &&
    isIn(m, leader),
  );

/**
 * The same players may play this once more. Not with a second court: there the
 * others may still be playing.
 */
const repeats = (
  m: Match | undefined,
  leader: string | undefined,
): m is Match => Boolean(m && !m.second && isIn(m, leader));

/** You may come into the match of the room: there is a place, and its leader plays. */
export function mayComeIn(): boolean {
  const { match, you, leader } = useRoomStore.getState();
  if (!you || !goesOn(match, leader) || isIn(match, you)) return false;
  return Boolean(teamsWith(match, [you], placesOf(match.game)));
}
export function comeIn() {
  const { match } = useRoomStore.getState();
  if (!match || !mayComeIn()) return;
  useAgainStore.setState({ asked: match.id });
  wire.sendNote({ k: 'join', id: match.id }, 'join');
}
/** All who have played want one more: the last one to say it starts it. */
export function onceMore() {
  const { ended, more } = useAgainStore.getState();
  const { you } = useRoomStore.getState();
  if (!ended || !you || more.includes(you)) return;
  useAgainStore.setState({ more: [...more, you] });
  wire.sendNote({ k: 'more', id: ended.id }, 'more');
  count();
}
/** Who of the last match is still here. */
export function stillHere(m: Match): string[] {
  const { you, peers } = useRoomStore.getState();
  const here = new Set([you, ...peers.filter((p) => !p.away).map((p) => p.id)]);
  return playersOf(m).filter((id) => here.has(id));
}
export const mayRepeat = (m: Match | undefined): m is Match => {
  const { leader, you } = useRoomStore.getState();
  return repeats(m, leader) && isIn(m, you);
};
/** The leader may move people before the next match: two teams, one court. */
export const mayRearrange = (m: Match | undefined): m is Match => {
  const { leader, you } = useRoomStore.getState();
  return mayRepeat(m) && m.sides === 'two' && you === leader;
};
/** Everybody sees it at once; it counts when all want one more. */
export function rearrange(teams: Teams) {
  const { ended } = useAgainStore.getState();
  if (!mayRearrange(ended)) return;
  useAgainStore.setState({ teams });
  wire.sendNote({ k: 'teams', id: ended.id, t: teams }, 'teams');
}
function count() {
  const { ended, more, on, teams } = useAgainStore.getState();
  const { you, leader } = useRoomStore.getState();
  if (on || !mayRepeat(ended) || you !== leader) return;
  const here = stillHere(ended);
  if (here.length && here.every((id) => more.includes(id)))
    regroup(ended, [], undefined, teams);
}

/** A match was played to its end on this page. */
export const ended = (m: Match) =>
  useAgainStore.setState({ ended: m, more: [], teams: undefined });

// ------------------------------------------------------------- the leader

let plan:
  | {
      match: Match;
      teams: Teams;
      changed: boolean;
      kept: Kept | undefined;
      offer: number | undefined;
      begun: boolean;
      /** The teams were told again after everybody had said yes. */
      placed: boolean;
      timer: ReturnType<typeof setTimeout>;
    }
  | undefined;
/** For the new match with this number. */
let carried: { id: number; kept: Kept } | undefined;
export const keptFor = (id: number): Kept | undefined =>
  carried?.id === id ? carried.kept : undefined;

/** The leader's page: this match makes way for the next one. */
export function regroup(
  match: Match,
  comers: readonly string[],
  kept: Kept | undefined,
  /** Not the old ones: captains first. */
  changed?: Teams,
) {
  const room = useRoomStore.getState();
  const may = comers.length || kept ? goesOn : repeats;
  if (plan || room.you !== room.leader || !may(match, room.leader)) return;
  const here = new Set([
    room.you,
    ...room.peers.filter((p) => !p.away).map((p) => p.id),
  ]);
  const wanted =
    changed ??
    teamsWith(
      match,
      comers.filter((id) => here.has(id)),
      placesOf(match.game),
    );
  if (!wanted) return void useAgainStore.setState({ comers: [] });
  const teams = wanted.map((t) => t.filter((id) => here.has(id))) as Teams;
  plan = {
    match,
    teams,
    changed: Boolean(changed),
    kept,
    offer: undefined,
    begun: false,
    placed: false,
    timer: setTimeout(giveUp, PATIENCE),
  };
  // In the match it comes before its end; the others hear the note.
  if (room.match) wire.sendPlay({ k: NEXT, id: match.id });
  wire.sendNote({ k: 'next', id: match.id }, 'next');
  expect(match.id);
  if (room.match) room.endMatch();
  step();
}
/** Somebody has not said yes by himself: the offer stays, with the start screen. */
function giveUp() {
  if (!plan) return;
  clearTimeout(plan.timer);
  plan = undefined;
  useAgainStore.setState({ on: false, comers: [] });
}
function step() {
  if (!plan) return;
  const { match, offer, offerGame, arrange, begin } = useRoomStore.getState();
  if (match) {
    if (match.id === plan.match.id) return;
    if (plan.kept && match.id === plan.offer)
      carried = { id: match.id, kept: plan.kept };
    return giveUp();
  }
  if (plan.offer === undefined) {
    if (!offer) {
      const { game, mode, sides } = plan.match;
      plan.offer = -1;
      return offerGame(game, mode, sides, placesOf(game));
    }
    return;
  }
  if (!offer) return;
  const [a, b] = plan.teams;
  if (plan.offer < 0) {
    plan.offer = offer.id;
    if (plan.match.sides === 'each') return start();
    return place();
  }
  start();

  function place() {
    const old = plan!.changed ? [] : plan!.match.captains;
    arrange({
      teams: [a, b],
      captains: [
        old[0] && a.includes(old[0]) ? old[0] : (a[0] ?? null),
        old[1] && b.includes(old[1]) ? old[1] : (b[0] ?? null),
      ],
      spare: [],
    });
  }

  function start() {
    if (!plan || !offer || plan.begun) return;
    if (![a, b].flat().every((id) => offer.joined.includes(id))) return;
    const seated = (t: 0 | 1) => idsOf(offer.teams[t]).join();
    // Everybody for himself: nobody has a place that must be right first.
    const placed = seated(0) === a.join() && seated(1) === b.join();
    if (plan.match.sides === 'two' && !placed) {
      // Whoever says yes later goes to the smaller team: once more, with all of them.
      if (!plan.placed) place();
      plan.placed = true;
      return;
    }
    plan.begun = true;
    begin();
  }
}

// ------------------------------------------------------------- everybody

/** Event of the match before its end: the next one comes, say yes. */
export const NEXT = '~next';
let expected:
  | { after: number; until: number; plays: boolean; watches: boolean }
  | undefined;

/** The leader has announced the match after number `id`. */
export function expect(id: number) {
  const { match, you } = useRoomStore.getState();
  const { asked, ended } = useAgainStore.getState();
  const until = Date.now() + EXPECTED;
  if (expected && expected.until > Date.now()) return;
  const old = match?.id === id ? match : ended?.id === id ? ended : undefined;
  const plays = asked === id || Boolean(old && isIn(old, you));
  const watches = !plays && useSideStore.getState().watching === 'room';
  if (!plays && !watches) return;
  expected = { after: id, until, plays, watches };
  useAgainStore.setState({ on: plays, asked: undefined, ended: undefined });
  if (plays) useMiniGameStore.setState({ last: undefined });
  setTimeout(() => {
    if (expected?.until !== until) return;
    expected = undefined;
    if (!plan) useAgainStore.setState({ on: false });
  }, EXPECTED);
  react();
}
function react() {
  if (!expected) return;
  const { match, offer, you, leader, answer } = useRoomStore.getState();
  if (offer && you !== leader && expected.plays)
    if (!offer.joined.includes(you!) && !offer.declined.includes(you!))
      answer(true);
  if (!match || match.id <= expected.after) return;
  // It has begun.
  if (expected.watches && !isIn(match, you))
    useSideStore.getState().watch('room');
  expected = undefined;
  useAgainStore.setState({ ...NOTHING });
}
wire.onNote((from: string, note: Note) => {
  const { match, leader, you, peers } = useRoomStore.getState();
  const again = useAgainStore.getState();
  if (note.k === 'next') {
    if (from === leader) expect(note.id);
  } else if (note.k === 'more') {
    if (note.id !== again.ended?.id || !isIn(again.ended, from)) return;
    if (again.more.includes(from)) return;
    useAgainStore.setState({ more: [...again.more, from] });
    count();
  } else if (note.k === 'teams') {
    if (from !== leader || note.id !== again.ended?.id) return;
    // Only those who have played, everybody once.
    const all = note.t.flat();
    const played = playersOf(again.ended);
    if (
      new Set(all).size === all.length &&
      all.every((p) => played.includes(p))
    )
      useAgainStore.setState({ teams: note.t });
  } else if (note.k === 'join') {
    if (match?.id !== note.id || !goesOn(match, leader) || isIn(match, from))
      return;
    if (again.comers.includes(from) || !isIn(match, you)) return;
    useAgainStore.setState({ comers: [...again.comers, from] });
    const name = peers.find((p) => p.id === from)?.name ?? 'A friend';
    useTaskStore.getState().notify(`${name} comes in at the next break.`);
  }
});
useRoomStore.subscribe((s, was) => {
  if (s.status === 'off') {
    if (was.status === 'off') return;
    giveUp();
    expected = carried = undefined;
    return useAgainStore.setState({ ...NOTHING });
  }
  if (s.match !== was.match || s.offer !== was.offer) {
    if (s.match && s.match.id !== was.match?.id && !expected)
      useAgainStore.setState({ ...NOTHING });
    step();
    react();
  }
  const { comers } = useAgainStore.getState();
  if (comers.length && s.peers !== was.peers) {
    const left = comers.filter((id) => s.peers.some((p) => p.id === id));
    if (left.length !== comers.length) useAgainStore.setState({ comers: left });
  }
});
