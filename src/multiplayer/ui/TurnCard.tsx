import { useEffect, useState } from 'react';
import { keepsKey } from '../../ui/arrow-focus';
import { chooseNext, useTurnStore } from '../games/order';
import { useRoomStore } from '../store';

/** "YOUR TURN" is big for so long, then a small sign stays (ms). */
const BIG_MS = 2500;
/** A new word of the game about your team or your place (ms). */
const NOTE_MS = 6000;

/** True for a while from the moment that `what` is something new. */
function useFresh(what: unknown, ms: number): boolean {
  const [old, setOld] = useState<unknown>();
  useEffect(() => {
    if (!what) return setOld(undefined);
    const timer = window.setTimeout(() => setOld(what), ms);
    return () => window.clearTimeout(timer);
  }, [what, ms]);
  return Boolean(what) && what !== old;
}

/** Who plays now and who is next, for everybody; the captain chooses here. */
export function TurnCard() {
  const { sign, note, team, wanted } = useTurnStore();
  const peers = useRoomStore((s) => s.peers);
  const you = useRoomStore((s) => s.you);
  const chooses = Boolean(sign?.pick && sign.pick.size > 1);
  const begins = useFresh(sign?.you === 'now', BIG_MS);
  const news = useFresh(note, NOTE_MS);
  useEffect(() => {
    if (!chooses) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyB' || e.repeat || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      chooseNext();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [chooses]);
  const said = news && (
    <p className="friends-line" data-testid="friends-note">
      {note}
    </p>
  );
  if (!sign) return said || null;
  const nameOf = (i: number) => {
    const m = team[i];
    if (!m || 'bot' in m) return 'the computer';
    return m.id === you
      ? 'you'
      : (peers.find((p) => p.id === m.id)?.name ?? 'somebody');
  };
  const { pick } = sign;
  return (
    <>
      <section
        className="friends-turn"
        data-you={sign.you}
        data-big={begins}
        role="status"
        aria-label="Whose turn it is"
        data-testid="friends-turn"
      >
        {begins && <strong>YOUR TURN</strong>}
        <p>
          <b>Now</b> {sign.now}
        </p>
        {sign.next && !begins && (
          <p>
            <b>Next</b> {sign.next}
          </p>
        )}
        {pick && chooses && (
          <p className="friends-turn__captain">
            <b>Captain</b> <kbd>B</kbd> change who {pick.does}:{' '}
            <em>{nameOf(wanted ?? pick.who)}</em>
            {wanted !== undefined && ' (after this ball)'}
          </p>
        )}
      </section>
      {said}
    </>
  );
}
