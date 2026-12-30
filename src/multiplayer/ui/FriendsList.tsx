import { useEffect, useState } from 'react';
import { useHudStore } from '../../ui/hud/store';
import { useRoomStore } from '../store';
import { useVoiceStore } from '../voice/store';
import { colourOf } from './colours';
import { useWhereabouts } from './company';

/** So long the list stays after somebody came, left or came back (ms). */
const NEWS_MS = 5000;
/** Who stood there last: a list that only comes back after a menu is no news. */
let told = '';
/** Until when it is news (ms of the clock): also for a list that is drawn anew. */
let until = 0;

/** Who is here: for a moment when it changes, and with the key that calls the HUD back. */
export function FriendsList() {
  const recalled = useHudStore((s) => s.recalled);
  const who = useRoomStore((s) =>
    s.peers.map((p) => `${p.id}${p.away ? '-' : '+'}`).join(),
  );
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (who !== told) {
      told = who;
      until = Date.now() + NEWS_MS;
    }
    const left = until - Date.now();
    if (!who || left <= 0) return setFresh(false);
    setFresh(true);
    const timer = window.setTimeout(() => setFresh(false), left);
    return () => window.clearTimeout(timer);
  }, [who]);
  return who && (recalled || fresh) ? <List keys={recalled} /> : null;
}

function List({ keys }: { keys: boolean }) {
  const peers = useRoomStore((s) => s.peers);
  const speaking = useVoiceStore((s) => s.speaking);
  const at = useWhereabouts();
  return (
    <section
      className="friends-list"
      aria-label="Your friends"
      data-testid="friends-list"
    >
      <ul>
        {peers.map((p) => {
          const w = at.get(p.id);
          return (
            <li key={p.id} data-away={p.away || undefined}>
              <i style={{ background: colourOf(p.id) }} aria-hidden />
              <b>{p.name}</b>
              <span>
                {speaking[p.id] ? 'speaks' : w?.doing}
                {w?.place && !p.away && ` · ${w.place}`}
              </span>
              {w?.metres !== undefined && !p.away && <em>{w.metres} m</em>}
            </li>
          );
        })}
      </ul>
      {keys && (
        <p>
          <kbd>I</kbd> write <kbd>C</kbd> call <kbd>O</kbd> games
        </p>
      )}
    </section>
  );
}
