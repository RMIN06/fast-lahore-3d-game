import { useFightStore } from '../../fight/store';
import { MOST_NOTICES, useConductStore } from '../../state/conduct-store';
import { reasonSign } from './reason-sign';
import { NoticeMark, ReasonMark } from './signs';
import { useHudStore } from './store';
import { useHere } from './use-here';
import { useLateRise } from './use-late';

// Top right: the three DC notices of a visit, and beside each the sign of what it
// was for. An outline: somebody has noticed. Filled: the notice is written.
// Pulsing: they lose you again. The third one is WASTED.

// Why each notice came, for the signs beside them.
useConductStore.subscribe((s, was) => {
  if (s.letter && s.letter.id !== was.letter?.id)
    useHudStore.setState((h) => ({
      reasons: [...h.reasons, s.letter!.reason].slice(-MOST_NOTICES),
    }));
  if (s.notices === 0 && was.notices > 0) useHudStore.setState({ reasons: [] });
});

const WORDS = {
  seen: 'Somebody has noticed',
  hunted: 'They are after you',
  fading: 'They lose you',
} as const;

export function Notices() {
  const real = useConductStore((s) => s.notices);
  const wasted = useConductStore((s) => s.wasted);
  const reasons = useHudStore((s) => s.reasons);
  const hunt = useHudStore((s) => s.hunt);
  const recalled = useHudStore((s) => s.recalled);
  const fights = useFightStore((s) => s.on);
  // The mark is filled when the stamp hits the letter.
  const notices = useLateRise(real);

  // A fight is loud: the guard may come.
  const level = hunt?.level ?? (fights ? 'seen' : undefined);
  const danger = notices >= MOST_NOTICES - 1;
  const here =
    useHere(`${notices} ${level}`, {
      held: level !== undefined || danger,
      stay: 6000,
    }) && !wasted;
  const fresh = useHere(notices, { stay: 6000 });
  const why = hunt?.why ?? (level ? WORDS[level] : undefined);
  const said = [
    `DC notices: ${notices} of ${MOST_NOTICES}`,
    ...(why ? [why] : []),
  ].join('. ');
  return (
    <div
      className={`notices comes${here ? ' is-here' : ''}${danger ? ' is-danger' : ''}`}
      role="status"
      aria-label={said}
      aria-hidden={!here}
      data-testid="notices"
      data-notices={notices}
      data-hunt={level}
    >
      <ol className="notices__marks">
        {Array.from({ length: MOST_NOTICES }, (_, i) => {
          const given = i < notices;
          const seen = !given && i === notices && level !== undefined;
          const reason = given ? reasons[i] : undefined;
          return (
            <li
              key={i}
              className={
                given
                  ? 'is-given'
                  : seen
                    ? `is-seen is-${level}`
                    : 'is-none'
              }
            >
              {reason !== undefined && (
                <span className="notices__reason" title={reason}>
                  <ReasonMark sign={reasonSign(reason)} />
                </span>
              )}
              <NoticeMark state={given ? 'given' : seen ? 'seen' : 'none'} />
            </li>
          );
        })}
      </ol>
      <p className={`notices__why comes${why || recalled || fresh ? ' is-here' : ''}`}>
        {why ??
          (notices > 0
            ? (reasons[notices - 1] ?? `DC notice ${notices} of ${MOST_NOTICES}`)
            : 'No DC notice')}
      </p>
    </div>
  );
}
