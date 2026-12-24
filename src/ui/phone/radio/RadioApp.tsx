import { useState, useSyncExternalStore } from 'react';
import { radioData } from '../../../stories/radio/data';
import { BREAKS } from '../../../stories/radio/breaks';
import { radio } from '../../../stories/radio/player';
import { useAppStore } from '../../../state/app-store';
import { useMiniGameStore } from '../../../state/minigame-store';
import { stopDuff } from '../../../systems/duff-control';
import type { PhoneAppProps } from '../apps';
import './radio.css';

const data = radioData();

/** Campus radio: listen while walking, or go on air. */
export default function RadioApp({ close }: PhoneAppProps) {
  const playing = useSyncExternalStore(radio.subscribe, () => radio.playing);
  const [card, setCard] = useState(0);
  const [why, setWhy] = useState<string>();
  const news = data.cards[card % data.cards.length]!;
  return (
    <div className="radio">
      <p className="phone__lead">
        What the studio plays between two letters: sounds of the campus, and a
        duff. It goes on when you put the phone away.
      </p>
      <ul className="radio__list">
        {BREAKS.map((p) => {
          const on = playing === p.id;
          return (
            <li key={p.id} className={on ? 'on' : undefined}>
              <button
                data-testid={`radio-${p.id}`}
                aria-pressed={on}
                onClick={() => {
                  if (on) radio.stop();
                  else {
                    stopDuff(); // one at a time
                    radio.duck(1);
                    const plays = radio.play(p.id);
                    setWhy(
                      plays
                        ? undefined
                        : 'The radio is silent where people pray, and for a moment when Jummah begins.',
                    );
                    if (plays) setCard((n) => n + 1);
                  }
                }}
              >
                <i aria-hidden>{on ? '■' : '▶'}</i>
                <span>
                  <strong>{p.title}</strong>
                  <small>{data.breaks.find((x) => x.id === p.id)?.about}</small>
                </span>
                <small>{p.kind}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {playing && (
        <p className="radio__card" role="status">
          <small>Read out in between</small>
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
