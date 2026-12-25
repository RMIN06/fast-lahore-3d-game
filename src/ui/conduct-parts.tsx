import { MOST_NOTICES } from '../state/conduct-store';
import './conduct-parts.css';

/** Three glazed tiles in a piece of wall; those that are gone leave the mortar. */
export function Tiles({
  gone,
  falls = false,
  big = false,
}: {
  gone: number;
  /** The last one that went is falling just now. */
  falls?: boolean;
  big?: boolean;
}) {
  return (
    <span className={`tiles${big ? ' tiles--big' : ''}`} aria-hidden>
      {Array.from({ length: MOST_NOTICES }, (_, i) => {
        // They break off from the right.
        const n = MOST_NOTICES - 1 - i;
        const off = n < gone;
        return (
          <i key={i} className={off ? 'is-off' : undefined}>
            {off && falls && n === gone - 1 && (
              <>
                <b />
                <b />
                <b />
              </>
            )}
          </i>
        );
      })}
    </span>
  );
}

/** The bomb of the game: a box with a red light. Nothing about a real one. */
export function Bomb({ empty = false }: { empty?: boolean }) {
  return (
    <svg
      className={`bomb${empty ? ' is-empty' : ''}`}
      viewBox="0 0 40 40"
      aria-hidden
    >
      <path className="bomb__wire" d="M20 11 C20 4 30 3 31 9" />
      <rect className="bomb__box" x="5" y="11" width="30" height="24" rx="4" />
      <path className="bomb__band" d="M5 20 h30 v5 h-30 Z" />
      <circle className="bomb__light" cx="31.500" cy="8.500" r="3.600" />
    </svg>
  );
}
