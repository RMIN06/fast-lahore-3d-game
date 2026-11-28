import { useMiniGameStore } from '../state/minigame-store';

/** Mini-game HUD (score, clock, controls, charge) and the result card. */
export function MiniGameHud() {
  const active = useMiniGameStore((s) => s.active);
  const hud = useMiniGameStore((s) => s.hud);
  const last = useMiniGameStore((s) => s.last);
  const choose = useMiniGameStore((s) => s.choose);
  if (active)
    return (
      <section
        className="minigame-hud"
        aria-label="Mini-game"
        data-testid="minigame-hud"
      >
        <h2>{active.title}</h2>
        <strong data-testid="mg-score">{hud?.score ?? ''}</strong>
        <p data-testid="mg-status">{hud?.status ?? 'Starting…'}</p>
        {hud?.charge !== undefined && (
          <div className="minigame-hud__meter" aria-label="Power">
            <span style={{ width: `${Math.round(hud.charge * 100)}%` }} />
          </div>
        )}
        {hud?.question && (
          <div className="minigame-hud__question">
            <pre data-testid="mg-question">{hud.question.text}</pre>
            <ol>
              {hud.question.options.map((o, i) => (
                <li key={`${hud.question!.text}:${i}`}>
                  <button
                    data-testid={`mg-option-${i + 1}`}
                    onClick={() => choose(i)}
                  >
                    <kbd>{i + 1}</kbd> {o}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="panel__hint">{hud?.help}</p>
      </section>
    );
  if (!last) return null;
  return (
    <section
      className="minigame-hud minigame-hud--result"
      role="status"
      data-testid="mg-result"
    >
      <h2>{last.title}</h2>
      <strong>{last.finished ? last.summary : 'You left the game.'}</strong>
      <p className="panel__hint">
        Scores are for this session only: nothing is kept.
      </p>
      <button onClick={() => useMiniGameStore.setState({ last: undefined })}>
        Close
      </button>
    </section>
  );
}
