import { useState, useSyncExternalStore } from 'react';
import { radioData } from '../../../stories/radio/data';
import { PIECES, secondsOf } from '../../../stories/radio/pieces';
import { radio } from '../../../stories/radio/player';
import { useAppStore } from '../../../state/app-store';
import { useMiniGameStore } from '../../../state/minigame-store';
import { stopMusic } from '../../../systems/music-control';
import type { PhoneAppProps } from '../apps';
import './radio.css';

const data = radioData();
const length = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Campus radio: listen while walking, or go on air. */
export default function RadioApp({ close }: PhoneAppProps) {
  const playing = useSyncExternalStore(radio.subscribe, () => radio.playing);
  const [card, setCard] = useState(0);
  const [why, setWhy] = useState<string>();
  const news = data.cards[card % data.cards.length]!;
  return (
    <div className="radio">
      <p className="phone__lead">
        Five small pieces from the campus studio. They keep playing when you put
        the phone away.
      </p>
      <ul className="radio__list">
        {PIECES.map((p) => {
          const on = playing === p.id;
          return (
            <li key={p.id} className={on ? 'on' : undefined}>
              <button
                data-testid={`radio-${p.id}`}
                aria-pressed={on}
                onClick={() => {
                  if (on) radio.stop();
                  else {
                    stopMusic(); // one tune at a time
                    radio.duck(1);
                    radio.play(p.id);
                    setCard((n) => n + 1);
                  }
                }}
              >
                <i aria-hidden>{on ? '■' : '▶'}</i>
                <span>
                  <strong>{p.title}</strong>
                  <small>{data.pieces.find((x) => x.id === p.id)?.about}</small>
                </span>
                <small>{length(secondsOf(p))}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {playing && (
        <p className="radio__card" role="status">
          <small>Read out between the songs</small>
          {news.text}
        </p>
      )}
      <button
        className="primary"
        data-testid="radio-air"
        onClick={() => {
          radio.stop();
          const no = useMiniGameStore.getState().start('radio', 'show');
          setWhy(no);
          if (no) return;
          close();
          useAppStore.getState().setOverlay(null);
        }}
      >
        Go on air yourself
      </button>
      {why && <p className="panel__hint">{why}</p>}
    </div>
  );
}
