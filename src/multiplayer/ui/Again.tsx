import { useEffect, useState } from 'react';
import { useMiniGameStore } from '../../state/minigame-store';
import { keepsKey } from '../../ui/arrow-focus';
import {
  comeIn,
  mayComeIn,
  mayRearrange,
  mayRepeat,
  onceMore,
  playersOf,
  rearrange,
  stillHere,
  useAgainStore,
} from '../again';
import type { Teams } from '../again';
import { placesOf } from '../games';
import type { Match } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { listed } from './lobby-rules';
import { useFreeMouse } from './mouse';
import { useNameOf } from './names';
import { TeamBoard } from './TeamBoard';

// One line and one key each: come into the match that you watch, or play once
// more with the same teams. What happens then is in again.ts.

function useKey(code: string, act: (() => void) | undefined) {
  useEffect(() => {
    if (!act) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== code || e.repeat || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
}

/** `keys`: nothing else on the screen needs them. */
export function AgainLine({ keys }: { keys: boolean }) {
  const { on, asked, ended, more, teams } = useAgainStore();
  const nameOf = useNameOf();
  const names = useSideStore((s) => s.settings?.s.names) ?? TEAMS;
  const [moving, setMoving] = useState(false);
  const watching = useSideStore((s) => s.watching === 'room');
  const match = useRoomStore((s) => s.match);
  const you = useRoomStore((s) => s.you);
  // Who is here counts, too.
  useRoomStore((s) => s.peers);
  const last = useMiniGameStore((s) => s.last);

  const comes = watching && match && mayComeIn();
  const waits = comes && asked === match.id;
  const here =
    !on && last?.finished && mayRepeat(ended) ? stillHere(ended) : [];
  // One more match needs somebody to play with.
  const repeats = here.length > 1;
  const said = Boolean(you && more.includes(you));
  useKey('KeyE', keys && comes && !waits ? comeIn : undefined);
  useKey('KeyR', keys && repeats && !said ? onceMore : undefined);
  const moves = repeats && !said && mayRearrange(ended);
  useKey('KeyT', keys && moves ? () => setMoving(!moving) : undefined);
  useEffect(() => {
    if (!moves) setMoving(false);
  }, [moves]);

  if (on)
    return (
      <p className="friends-line" role="status" data-testid="friends-next">
        The next match begins…
      </p>
    );
  if (waits)
    return (
      <p className="friends-line" role="status" data-testid="friends-comein">
        You come in at the next break
      </p>
    );
  if (comes)
    return (
      <div
        className="friends-line friends-line--do"
        data-testid="friends-comein"
      >
        <button onClick={comeIn}>
          <kbd>E</kbd> Play with them
        </button>
      </div>
    );
  if (!repeats) return null;
  const ready = here.filter((id) => more.includes(id)).length;
  return (
    <div
      className="friends-line friends-line--do friends-more"
      role="status"
      data-testid="friends-more"
    >
      <span>
        {ready} of {here.length} want one more
      </span>
      {!said && (
        <button onClick={onceMore}>
          <kbd>R</kbd>{' '}
          {ended?.sides === 'each'
            ? 'All of us again'
            : teams
              ? 'Play with the new teams'
              : 'Same teams again'}
        </button>
      )}
      {moves && (
        <button aria-expanded={moving} onClick={() => setMoving(!moving)}>
          <kbd>T</kbd> {moving ? 'Teams are right' : 'Change teams'}
        </button>
      )}
      {moving && moves ? (
        <Moving match={ended} here={here} teams={teams} names={names} />
      ) : (
        teams?.map((t, i) => (
          <small key={i}>
            {names[i]}: {listed(t.map(nameOf)) || 'Computer'}
          </small>
        ))
      )}
    </div>
  );
}

const TEAMS = ['Team A', 'Team B'] as const;

/** The leader moves people between two matches. */
function Moving({
  match,
  here,
  teams,
  names,
}: {
  match: Match;
  here: readonly string[];
  teams: Teams | undefined;
  names: readonly [string, string];
}) {
  useFreeMouse();
  const old = (i: 0 | 1) => {
    const ids = playersOf({ ...match, teams: [match.teams[i], []] });
    const first = match.captains[i];
    return first && ids.includes(first)
      ? [first, ...ids.filter((id) => id !== first)]
      : ids;
  };
  const now = (teams ?? [old(0), old(1)]).map((t) =>
    t.filter((id) => here.includes(id)),
  ) as Teams;
  return (
    <TeamBoard
      leads
      names={names}
      offer={{
        joined: [...here],
        most: placesOf(match.game),
        teams: [now[0].map((id) => ({ id })), now[1].map((id) => ({ id }))],
        captains: [now[0][0] ?? null, now[1][0] ?? null],
      }}
      between={({ teams: [a, b], captains }) => {
        const led = (team: string[], first: string | null) =>
          first && team.includes(first)
            ? [first, ...team.filter((id) => id !== first)]
            : team;
        rearrange([led(a, captains[0]), led(b, captains[1])]);
      }}
    />
  );
}
