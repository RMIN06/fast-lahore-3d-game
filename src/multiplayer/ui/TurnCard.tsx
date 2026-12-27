import { useEffect } from 'react';
import { keepsKey } from '../../ui/arrow-focus';
import { chooseNext, useTurnStore } from '../games/order';
import { useRoomStore } from '../store';

/** Who plays now and who is next, for everybody; the captain chooses here. */
export function TurnCard() {
  const { sign, note, team, wanted } = useTurnStore();
  const peers = useRoomStore((s) => s.peers);
  const you = useRoomStore((s) => s.you);
  const chooses = Boolean(sign?.pick && sign.pick.size > 1);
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
  if (!sign)
    return note ? (
      <p className="friends-turn" data-testid="friends-note">
        {note}
      </p>
    ) : null;
  const nameOf = (i: number) => {
    const m = team[i];
    if (!m || 'bot' in m) return 'the computer';
    return m.id === you
      ? 'you'
      : (peers.find((p) => p.id === m.id)?.name ?? 'somebody');
  };
  const { pick } = sign;
  return (
    <section
      className="friends-turn"
      data-you={sign.you}
      role="status"
      aria-label="Whose turn it is"
      data-testid="friends-turn"
    >
      {sign.you && (
        <strong>{sign.you === 'now' ? 'YOUR TURN' : 'YOU ARE NEXT'}</strong>
      )}
      <p>
        <b>Now</b> {sign.now}
      </p>
      {sign.next && (
        <p>
          <b>Next</b> {sign.next}
        </p>
      )}
      {note && <p data-testid="friends-note">{note}</p>}
      {pick && chooses && (
        <p className="friends-turn__captain">
          <b>Captain</b> <kbd>B</kbd> change who {pick.does}:{' '}
          <em>{nameOf(wanted ?? pick.who)}</em>
          {wanted !== undefined && ' (after this ball)'}
        </p>
      )}
    </section>
  );
}
