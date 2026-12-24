import { useFaithStore } from '../../../state/faith-store';
import { Calm } from '../quran/parts';

/** A plain counter: no goals, no records. */
export default function TasbeehApp() {
  const count = useFaithStore((s) => s.tasbeeh);
  const keep = useFaithStore((s) => s.keep);
  return (
    <Calm testId="tasbeeh-app">
      <button
        className="tasbeeh"
        data-testid="tasbeeh-count"
        aria-label={`Count, now ${count}`}
        autoFocus
        onClick={() => keep({ tasbeeh: count + 1 })}
      >
        {count}
      </button>
      <p className="tasbeeh__hint">Click, or press Space or Enter.</p>
      <div className="faith__row faith__row--middle">
        <button
          disabled={!count}
          onClick={() => keep({ tasbeeh: Math.max(0, count - 1) })}
        >
          One back
        </button>
        <button disabled={!count} onClick={() => keep({ tasbeeh: 0 })}>
          Start again
        </button>
      </div>
    </Calm>
  );
}
