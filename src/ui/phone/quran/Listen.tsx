import { useState } from 'react';
import { recitation } from '../../../state/recitation-player';
import { useFaithStore } from '../../../state/faith-store';
import { askAudio, askReciters } from '../../../systems/quran';
import type { Surah } from '../../../systems/quran';
import { useAnswer } from './use-answer';

// The player. It is only shown when RECITATION_ON (src/systems/recitation.ts).

/** Over a surah: who recites, and play. */
export function SurahPlayer({ surah }: { surah: Surah }) {
  const reciter = useFaithStore((s) => s.reciter);
  const keep = useFaithStore((s) => s.keep);
  const heard = useFaithStore((s) => s.heard);
  const [failed, setFailed] = useState(false);
  const { answer } = useAnswer('reciters', askReciters);
  const here = heard?.surah === surah.number;
  const play = async (who = reciter, ayah = 1) => {
    setFailed(false);
    try {
      recitation().start(surah.number, await askAudio(surah.number, who), ayah);
    } catch {
      setFailed(true);
    }
  };
  if (answer.state !== 'here') return null;
  return (
    <div className="quran-card" data-testid="surah-player">
      <div className="reader__bar">
        <select
          aria-label="Reciter"
          value={reciter}
          onChange={(e) => {
            const who = Number(e.target.value);
            keep({ reciter: who });
            if (here) void play(who, heard.ayah);
          }}
        >
          {answer.value.map((r) => (
            <option key={r.id} value={r.id}>
              {/* Some names already say the style. */}
              {r.name.includes(r.style) ? r.name : `${r.name}, ${r.style}`}
            </option>
          ))}
        </select>
        {!here && <button onClick={() => void play()}>Listen</button>}
      </div>
      {here && <Controls />}
      {(failed || (here && heard.failed)) && (
        <p role="alert">The recording could not be played. Please try again.</p>
      )}
    </div>
  );
}

/** In the lists: what is being recited, wherever it was started. */
export function MiniPlayer({ surahs }: { surahs: Surah[] }) {
  const heard = useFaithStore((s) => s.heard);
  if (!heard) return null;
  return (
    <div className="quran-card" data-testid="mini-player">
      <small>Listening</small>
      <strong>{surahs[heard.surah - 1]?.name_english}</strong>
      <Controls />
    </div>
  );
}

function Controls() {
  const heard = useFaithStore((s) => s.heard);
  if (!heard) return null;
  return (
    <div className="faith__row">
      <button
        aria-label="Previous ayah"
        disabled={heard.ayah === 1}
        onClick={() => recitation().go(heard.ayah - 1)}
      >
        ‹
      </button>
      <button onClick={() => recitation().toggle()}>
        {heard.on ? 'Pause' : 'Go on'}
      </button>
      <button
        aria-label="Next ayah"
        onClick={() => recitation().go(heard.ayah + 1)}
      >
        ›
      </button>
      <button onClick={() => recitation().stop()}>Stop</button>
      <span>
        Ayah {heard.ayah}
        {heard.held && ', waiting'}
      </span>
    </div>
  );
}
