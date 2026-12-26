import type { CSSProperties } from 'react';
import type { AirHud } from '../../minigames/types';
import { useMiniGameStore } from '../../state/minigame-store';
import './air.css';

/** The words of the campus radio over the studio: who speaks, what to say. */
export default function AirPanel({
  title,
  air,
}: {
  title: string;
  air: AirHud;
}) {
  const { line, answers, calls, flash, cue } = air;
  const choose = useMiniGameStore((s) => s.choose);
  const pick = (i: number) => (e: { currentTarget: HTMLElement }) => {
    e.currentTarget.blur();
    choose(i);
  };
  return (
    <div
      className="air"
      data-testid="minigame-hud"
      data-story={title}
      data-state={air.state}
    >
      <p className="gone" data-testid="air-listeners">
        {air.listeners} listening
      </p>
      {flash && (
        <p
          key={`word${flash.id}`}
          className={`air__flash is-${flash.tone}`}
          role="status"
        >
          {flash.text}
        </p>
      )}
      {calls && (
        <ol className="air__calls" data-testid="air-calls">
          {calls.map((c, i) => (
            <li key={c.who}>
              <button data-testid={`air-call-${i + 1}`} onClick={pick(i)}>
                <kbd>{i + 1}</kbd>
                <span>
                  <strong>{c.who}</strong>
                  <small>{c.tag}</small>
                </span>
                <em>{c.tongue}</em>
              </button>
            </li>
          ))}
        </ol>
      )}
      {line && !calls && (
        <section className="air__talk" data-you={line.you}>
          <p key={`line${line.id}`} data-testid="air-line">
            <strong>{line.who}</strong>
            <span>{line.text.slice(0, line.said)}</span>
            <span className="air__rest" aria-hidden>
              {line.text.slice(line.said)}
            </span>
          </p>
          {answers && (
            <ol
              key={`answers${answers.id}`}
              style={{ '--left': answers.left } as CSSProperties}
            >
              {answers.options.map((o, i) => (
                <li key={o}>
                  <button
                    data-testid={`air-answer-${i + 1}`}
                    aria-pressed={answers.chosen === i}
                    data-off={answers.chosen >= 0 && answers.chosen !== i}
                    onClick={pick(i)}
                  >
                    <kbd>{i + 1}</kbd>
                    <span>{o}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      {cue && (
        <p className="air__cue" data-testid="air-cue">
          <kbd>{cue.key}</kbd> {cue.word}
        </p>
      )}
    </div>
  );
}
