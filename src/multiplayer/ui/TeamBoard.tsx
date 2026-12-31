import { useState } from 'react';
import { TEAM_NAME_LENGTH } from '../net/notes';
import type { Member, Offer } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { TEAM_NAMES } from './lobby-rules';
import { useNameOf } from './names';
import { led, moved, planOf } from './plan';
import type { Place } from './plan';
import type { Plan } from '../server/teams';

/** Who plays with whom. The leader changes it with the buttons, everybody sees it. */
export function TeamBoard({
  offer,
  leads,
  names,
  between,
}: {
  offer: Pick<Offer, 'joined' | 'most' | 'teams' | 'captains' | 'second'>;
  leads: boolean;
  names: readonly [string, string];
  /** Between two matches: there is no offer yet, and the names stay. */
  between?: (plan: Plan) => void;
}) {
  const nameOf = useNameOf();
  const plan = planOf(offer);
  const arrange = between ?? useRoomStore.getState().arrange;
  const { most, second } = offer;
  const few = offer.joined.length > most * 2;
  const called = (to: Place) => (to === 'spare' ? 'court 2' : names[to]);
  const row = (m: Member, at: Place) => {
    if ('bot' in m)
      return (
        <li key={`bot${m.bot}`}>
          <i>Computer</i>
        </li>
      );
    const name = nameOf(m.id);
    const captain = at !== 'spare' && offer.captains[at] === m.id;
    const places = ([0, 1, ...(few ? ['spare'] : [])] as Place[]).filter(
      (to) => to !== at,
    );
    return (
      <li key={m.id}>
        <b>{name}</b>
        {captain && <small>Captain</small>}
        {leads && (
          <span className="lobby__moves">
            {at !== 'spare' && !captain && (
              <button
                aria-label={`${name} is captain`}
                onClick={() => arrange(led(plan, m.id))}
              >
                Captain
              </button>
            )}
            {places.map((to) => (
              <button
                key={to}
                aria-label={`${name} to ${called(to)}`}
                onClick={() => arrange(moved(plan, m.id, to, most))}
              >
                {places.length > 1 ? `To ${called(to)}` : 'Move'}
              </button>
            ))}
          </span>
        )}
      </li>
    );
  };
  return (
    <div data-testid="team-board">
      <div className="lobby__teams">
        {([0, 1] as const).map((i) => (
          <div key={i} data-testid={`team-${'ab'[i]}`}>
            {leads && !between ? (
              <TeamName team={i} name={names[i]} />
            ) : (
              <h4>{names[i]}</h4>
            )}
            <ul>{offer.teams[i].map((m) => row(m, i))}</ul>
          </div>
        ))}
      </div>
      {second && (
        <div data-testid="team-second">
          <h4>Court 2, at the same time</h4>
          <div className="lobby__teams">
            {second.map((team, i) => (
              <ul key={i}>{team.map((m) => row(m, 'spare'))}</ul>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The leader writes the name of a team, or takes a short one. */
function TeamName({ team, name }: { team: 0 | 1; name: string }) {
  const { nameTeam } = useSideStore.getState();
  /** Only while it is written: an empty field or a space at the end is no name yet. */
  const [draft, setDraft] = useState<string>();
  return (
    <div className="lobby__name">
      <input
        aria-label={`Name of team ${'AB'[team]}`}
        value={draft ?? name}
        maxLength={TEAM_NAME_LENGTH}
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          nameTeam(team, e.target.value);
        }}
        onBlur={() => setDraft(undefined)}
      />
      <span>
        {TEAM_NAMES.map((n) => (
          <button
            key={n}
            aria-pressed={n === name}
            aria-label={`Team ${'AB'[team]} is ${n}`}
            onClick={() => nameTeam(team, n)}
          >
            {n}
          </button>
        ))}
      </span>
    </div>
  );
}
