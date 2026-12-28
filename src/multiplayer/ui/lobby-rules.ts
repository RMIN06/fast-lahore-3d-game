import type { SharedGame } from '../contract';
import { isIn } from '../games/court';
import type { Member, Match, Offer, Peer } from '../protocol';
import type { Settings } from '../net/notes';

// The rules of the start screen with friends, of watching and of the small
// lines at the edge, without React.

type Films = Readonly<Record<string, boolean>>;
type NameOf = (id: string) => string;

/** "Ali, Sara and Omar" */
export const listed = (names: readonly string[]): string =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

// ------------------------------------------------------------ who does what

export type Doing = 'ready' | 'film' | 'choosing' | 'no';
export const DOING: Record<Doing, string> = {
  ready: 'Ready',
  film: 'Watching the tutorial',
  choosing: 'Choosing',
  no: 'Not playing',
};

export function doingOf(
  id: string,
  { joined, declined }: Pick<Offer, 'joined' | 'declined'>,
  films: Films,
): Doing {
  if (declined.includes(id)) return 'no';
  // Also somebody who said Ready before: the game would start under his film.
  if (films[id]) return 'film';
  return joined.includes(id) ? 'ready' : 'choosing';
}

/** The friends the game still waits for. Who has lost the line is not waited for. */
export const waitsFor = (
  offer: Pick<Offer, 'joined' | 'declined'>,
  peers: readonly Peer[],
  films: Films,
): Peer[] =>
  peers.filter(
    (p) => !p.away && /film|choosing/.test(doingOf(p.id, offer, films)),
  );

/** The big button, and the sentence under it. */
export interface Go {
  label: string;
  /** Missing: it cannot be pressed now. */
  does?: 'begin' | 'ready';
  note: string;
}
export function goOf(p: {
  leads: boolean;
  leader: string;
  offer: Pick<Offer, 'joined' | 'declined' | 'sides'>;
  you: string;
  waits: readonly string[];
}): Go {
  const { offer, waits } = p;
  const waiting = `Waiting for ${listed(waits)}`;
  if (p.leads) {
    // The first leader has left: whoever leads now has not said anything yet, or no.
    if (!offer.joined.includes(p.you))
      return {
        label: 'Ready',
        does: 'ready',
        note: 'You are the leader now. Say Ready, then you can start.',
      };
    if (offer.joined.length < 2)
      return {
        label: 'Start',
        note: waits.length ? waiting : 'Nobody else plays this time.',
      };
    return waits.length
      ? { label: 'Start now', does: 'begin', note: waiting }
      : { label: 'Start', does: 'begin', note: 'Everybody is ready.' };
  }
  if (!offer.joined.includes(p.you))
    return {
      label: 'Ready',
      does: 'ready',
      note: `${p.leader} sets the game. Say Ready when you know the keys.`,
    };
  return {
    label: 'You are ready',
    note: waits.length
      ? waiting
      : offer.sides === 'two'
        ? `${p.leader} starts the game.`
        : 'It begins.',
  };
}

/** The last seconds are told; before that nobody has to hurry. */
export const HURRY_MS = 30_000;
export const hurry = (left: number): string =>
  left > HURRY_MS
    ? ''
    : `It starts by itself in ${Math.ceil(Math.max(0, left) / 1000)} s.`;

/** What stands at the edge while the start screen is closed; nothing after a no. */
export function offerLine(p: {
  title: string;
  leads: boolean;
  leader: string;
  offer: Pick<Offer, 'joined' | 'declined'>;
  you: string;
  waits: readonly string[];
  /** A game is on: your own, or one that you only watch. */
  playing: boolean;
  watching: boolean;
}): { text: string; yes: string; no?: string } | undefined {
  const { offer, you, waits } = p;
  // The first leader has left, and the others wait for you: also after your no.
  if (p.leads && !offer.joined.includes(you))
    return {
      text: `${p.title}: you are the leader now`,
      yes:
        p.playing && !p.watching
          ? 'Start screen (your game ends)'
          : 'Start screen',
      ...(!p.playing && { no: 'Call it off' }),
    };
  if (offer.declined.includes(you)) return undefined;
  if (offer.joined.includes(you))
    return {
      text: `${p.title}: ${
        waits.length
          ? `waiting for ${listed(waits)}`
          : p.leads
            ? 'everybody is ready'
            : `${p.leader} starts it`
      }`,
      yes: 'Start screen',
    };
  return {
    text: `${p.leader} starts ${p.title}`,
    yes: p.playing && !p.watching ? 'Join (your game ends)' : 'Join',
    // In a game of your own the letters belong to it; only Y is free everywhere.
    ...(!p.playing && { no: 'Not now' }),
  };
}

// ------------------------------------------------------------------ the rows

export interface Row {
  id: string;
  label: string;
  options: readonly string[];
  at: number;
  /** Only the leader changes it. */
  locked: boolean;
  /** Everybody for himself. */
  mine: boolean;
}
/** The row that is not in `setup`: which way to play. Setup rows have small letters only. */
export const MODE = 'MODE';

export function rowsFor(p: {
  game: SharedGame;
  mode: string;
  modeLabel: (mode: string) => string;
  settings: Settings | undefined;
  own: Readonly<Record<string, number>>;
  leads: boolean;
}): Row[] {
  const { game, own, settings } = p;
  const ways: Row[] =
    game.modes.length > 1
      ? [
          {
            id: MODE,
            label: 'Game',
            options: game.modes.map(p.modeLabel),
            at: Math.max(0, game.modes.indexOf(p.mode)),
            locked: !p.leads,
            mine: false,
          },
        ]
      : [];
  const rows = (game.setup ?? []).map((r): Row => {
    const at = r.mine ? own[`${game.id} ${r.id}`] : settings?.rows[r.id];
    return {
      id: r.id,
      label: r.label,
      options: r.options,
      at: at !== undefined && r.options[at] ? at : r.first,
      locked: !r.mine && !p.leads,
      mine: Boolean(r.mine),
    };
  });
  return [
    ...ways,
    ...rows.filter((r) => !r.mine),
    ...rows.filter((r) => r.mine),
  ];
}

export const MANY = 8;
/** One line of advice for the leader, or nothing. */
export function advice(
  game: string,
  rows: readonly Row[],
  players: number,
): string {
  if (game !== 'cricket' || players < MANY) return '';
  const overs = rows.find((r) => r.id === 'overs');
  if (!overs) return `With ${players} players 5 overs are good.`;
  const five = overs.options.findIndex((o) => /^5\b/.test(o));
  return five < 0 || overs.at === five
    ? ''
    : `With ${players} players 5 overs are good: then everybody bats and bowls.`;
}

export const TEAM_NAMES = ['CS', 'EE', 'SE', 'DS', 'AI'] as const;

// ---------------------------------------------------------- the match begins

/** One short line at the start of a match of two teams. */
export function teamsLine(
  match: Match,
  you: string,
  names: readonly [string, string],
  nameOf: NameOf,
): string {
  if (match.sides !== 'two' || !isIn(match, you)) return '';
  const first = isIn({ ...match, second: undefined }, you);
  const teams = first ? match.teams : match.second!;
  const team = (members: readonly Member[]) => {
    const friends = members.flatMap((m) => ('id' in m ? [nameOf(m.id)] : []));
    const bots = members.length - friends.length;
    return listed([
      ...friends,
      ...(bots ? [bots > 1 ? `${bots} computers` : 'computer'] : []),
    ]);
  };
  return `${first ? '' : 'Court 2 · '}${names[0]}: ${team(teams[0])} · ${names[1]}: ${team(teams[1])}`;
}

// ------------------------------------------------------------------ watching

/** "cricket", but "Bomb F Block" and "FYP demo" keep their capitals. */
export const inside = (title: string): string =>
  /^[A-Z][a-z]+( [a-z]+)*$/.test(title)
    ? title[0]!.toLowerCase() + title.slice(1)
    : title;

/** Games that show nothing to somebody who is not in them. */
const UNSEEN: ReadonlySet<string> = new Set([
  'afterdark',
  'bombfblock',
  'fogfriend',
]);

/** Esc does one thing: what lies over the game closes first. */
export const escStops = (view: string | undefined, overlay: boolean) =>
  !view && !overlay;

export interface Watchable {
  /** For `watch`: a player, or 'room'. */
  whom: string;
  text: string;
}
/** What you could look at now: friends who play alone, and the match without you. */
export function toWatch(p: {
  you: string | undefined;
  match: Match | undefined;
  solos: Readonly<Record<string, { match: Match }>>;
  nameOf: NameOf;
  titleOf: (game: string) => string;
}): Watchable[] {
  const { match, you } = p;
  const game = (m: Match) => inside(p.titleOf(m.game));
  return [
    ...(match && !isIn(match, you) && !UNSEEN.has(match.game)
      ? [{ whom: 'room', text: `Watch the ${game(match)} game` }]
      : []),
    ...Object.entries(p.solos)
      .filter(([, s]) => !UNSEEN.has(s.match.game))
      .map(([id, s]) => ({
        whom: id,
        text: `Watch ${p.nameOf(id)}’s ${game(s.match)} game`,
      })),
  ];
}

export const viewersLine = (n: number): string =>
  n ? `${n} friend${n > 1 ? 's' : ''} watch${n > 1 ? '' : 'es'}` : '';
