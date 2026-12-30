import { useEffect } from 'react';
import { useMiniGameStore } from '../../state/minigame-store';
import { keepsKey } from '../../ui/arrow-focus';
import {
  comeIn,
  mayComeIn,
  mayRepeat,
  onceMore,
  stillHere,
  useAgainStore,
} from '../again';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';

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
  const { on, asked, ended, more } = useAgainStore();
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
          {ended?.sides === 'each' ? 'All of us again' : 'Same teams again'}
        </button>
      )}
    </div>
  );
}
