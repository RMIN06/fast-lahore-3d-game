import { useEffect } from 'react';
import { useFriendsStore } from '../open';
import { PHRASE_IDS, PHRASES } from '../protocol';
import type { PhraseId } from '../protocol';
import { useRoomStore } from '../store';
import { useFreeMouse } from './mouse';
import { PHRASE_KEYS, phraseOf } from './words';

function say(phrase: PhraseId) {
  useRoomStore.getState().say(phrase);
  useFriendsStore.getState().close();
}

/** The ready phrases: a key or a click says one. Walking goes on meanwhile. */
export function Phrases() {
  useFreeMouse();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const phrase = phraseOf(e.code);
      const away = e.code === 'Escape' || e.code === 'KeyC';
      if (!phrase && !away) return;
      // Digits answer other things too, and Esc would open the menu.
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (phrase) say(phrase);
      else useFriendsStore.getState().close();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return (
    <section
      className="friends-card friends-phrases"
      aria-label="Say something"
      data-testid="friends-phrases"
    >
      <h2>Say</h2>
      <ol>
        {PHRASE_IDS.map((id, i) => (
          <li key={id}>
            <button onClick={() => say(id)}>
              <kbd>{PHRASE_KEYS[i]}</kbd> {PHRASES[id]}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
