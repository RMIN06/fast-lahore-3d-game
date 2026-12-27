import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { MiniGameId } from '../minigames/schema';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useTutorialStore } from '../tutorials/store';
import { themeOf, themeStyle } from './game-themes';
import { CapRow } from './Keycaps';
import { parseHelp, rowsOf } from './keys-parse';
import type { KeyLine, KeyRow } from './keys-parse';
import { watchKeys } from './keys-press';
import './keys-bar.css';

// The controls of a small game: keycaps on a sign at the edge of the picture,
// made of what the game is made of (game-themes.ts). A real press lights its
// cap; what one knows becomes small, and after a while only the caps stay.

/** Opens and folds the bar. Every letter has a meaning in some game; the key with the question mark has none. */
const TOGGLE = 'Slash';
const FOLDS_AFTER = 14_000;
const NEWS_FOR = 6_000;
const LEAVES_IN = 220;
const KNOWN = 3;

/** How often each key of each game was used in this visit. */
const uses = new Map<string, number>();

interface Props {
  id: MiniGameId;
  /** What works now. Without it, `help` is taken apart. */
  keys?: readonly KeyLine[] | undefined;
  /** The same as a sentence, for screen readers. */
  help: string;
}

const textOf = (keys: readonly KeyLine[] | undefined) =>
  keys?.map((k) => k.join('\t')).join('\n');

/**
 * Out of the panels, which are zoomed. React listens to everything on the element a
 * portal goes to, and never stops; on the root of the page it does so already.
 */
const place = () => document.getElementById('root') ?? document.body;

/** The HUD comes ten times a second with new arrays that say the same. */
export const KeysBar = memo(
  function KeysBar({ id, keys, help }: Props) {
    const waits = useMiniGameStore((s) => Boolean(s.card) || s.menu);
    const covered = useAppStore((s) => s.overlay !== null);
    const film = useTutorialStore((s) => s.open !== undefined);
    const rows = useMemo(
      () => rowsOf(keys ?? parseHelp(help)),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the words count, not the array
      [textOf(keys), help],
    );
    return (
      <>
        <p className="gone">{help}</p>
        {rows.length > 0 &&
          !waits &&
          !covered &&
          !film &&
          createPortal(<Bar key={id} id={id} rows={rows} />, place())}
      </>
    );
  },
  (a, b) =>
    a.id === b.id && a.help === b.help && textOf(a.keys) === textOf(b.keys),
);

function Bar({ id, rows }: { id: MiniGameId; rows: KeyRow[] }) {
  const theme = themeOf(id);
  const root = useRef<HTMLElement>(null);
  const [slim, setSlim] = useState(false);
  const [, setLearned] = useState(0);
  // What was there before stays a moment to go away nicely; what is new shines.
  const [last, setLast] = useState(rows);
  const [leaving, setLeaving] = useState<{ row: KeyRow; at: number }[]>([]);
  const [fresh, setFresh] = useState<readonly string[]>([]);
  if (last !== rows) {
    const now = new Set(rows.map((r) => r.id)),
      then = new Map(last.map((r) => [r.id, r.does]));
    setLast(rows);
    setLeaving(
      last.flatMap((row, at) => (now.has(row.id) ? [] : [{ row, at }])),
    );
    setFresh(rows.filter((r) => then.get(r.id) !== r.does).map((r) => r.id));
  }

  useEffect(() => {
    if (!leaving.length) return;
    const timer = window.setTimeout(() => setLeaving([]), LEAVES_IN);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    if (!fresh.length) return;
    const timer = window.setTimeout(() => setFresh([]), NEWS_FOR);
    return () => window.clearTimeout(timer);
  }, [fresh]);
  useEffect(() => {
    if (slim) return;
    const timer = window.setTimeout(() => setSlim(true), FOLDS_AFTER);
    return () => window.clearTimeout(timer);
  }, [slim]);

  useEffect(
    () =>
      watchKeys(root.current!, {
        id,
        onUse: (line) => {
          const name = line.dataset.line!;
          const n = (uses.get(name) ?? 0) + 1;
          uses.set(name, n);
          if (n === KNOWN) setLearned((v) => v + 1);
        },
        onKey: (code, e) => {
          if (code !== TOGGLE || e.ctrlKey || e.metaKey || e.altKey) return;
          if (
            e.target instanceof HTMLElement &&
            e.target.matches('input, textarea')
          )
            return;
          // Firefox would search the page.
          e.preventDefault();
          setSlim((s) => !s);
        },
      }),
    [id],
  );

  const shown = rows.map((row) => ({ row, goes: false }));
  for (const { row, at } of leaving) shown.splice(at, 0, { row, goes: true });
  return (
    <aside
      ref={root}
      className={`keys-bar is-${theme.look} at-${theme.at}${slim ? ' is-slim' : ''}`}
      style={themeStyle(theme)}
      data-testid="keys-bar"
      aria-hidden
    >
      <div className="keys-bar__sign">
        <ul>
          {shown.map(({ row: r, goes }, i) => {
            const name = `${id}|${r.id}|${r.does}`;
            // Not two of them in one line.
            const colon = r.does.includes(':') ? '' : ':';
            return (
              <li
                // The same element while it leaves, so that its caps stay lit.
                key={r.id}
                className={[
                  goes && 'is-leaving',
                  !goes && fresh.includes(r.id) && 'is-fresh',
                  (uses.get(name) ?? 0) >= KNOWN && 'is-known',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ '--i': i } as CSSProperties}
                {...(goes ? {} : { 'data-line': name })}
                {...(r.hold ? { 'data-hold': '' } : {})}
                {...(r.caps.some((c) => c.join === '+')
                  ? { 'data-pair': '1' }
                  : {})}
              >
                <div>
                  <span className="keys-bar__words">
                    <span key={r.does}>
                      {r.hold && <em>hold{colon} </em>}
                      {r.release && <em>let go{colon} </em>}
                      {r.does}
                    </span>
                  </span>
                  <CapRow row={r} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="keys-bar__more">
        <span>{slim ? 'keys' : 'fold'}</span>
        <kbd className="cap" data-codes={TOGGLE}>
          ?
        </kbd>
      </p>
    </aside>
  );
}
