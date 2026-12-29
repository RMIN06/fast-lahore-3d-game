import { useEffect } from 'react';
import { useTaskStore } from '../state/task-store';
import { useSide } from './side';

/** Scripted conversation (GAMEPLAY_SPEC §2: 1–9 choose, Esc walks away: PlayerRig). */
export function DialogueBox() {
  const dialogue = useTaskStore((s) => s.dialogue);
  return dialogue ? <Conversation /> : null;
}

function Conversation() {
  const box = useSide<HTMLElement>('fade', 120);
  const dialogue = useTaskStore((s) => s.dialogue);
  const choose = useTaskStore((s) => s.choose);

  useEffect(() => {
    if (!dialogue) return;
    const key = (event: KeyboardEvent) => {
      const digit = /^Digit([1-9])$/.exec(event.code);
      if (digit) {
        event.preventDefault();
        choose(Number(digit[1]) - 1);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [dialogue, choose]);

  if (!dialogue) return null;
  const { speaker, text, options } = dialogue.runner.current;
  return (
    <section
      ref={box}
      className="dialogue"
      role="dialog"
      aria-label="Conversation"
      data-testid="dialogue"
      data-dialogue={dialogue.tree.id}
    >
      <strong className="dialogue__name" data-testid="dialogue-speaker">
        {speaker}
      </strong>
      {/* The key restarts the short reveal for each new line. */}
      <div className="dialogue__line" key={dialogue.step}>
        <p data-testid="dialogue-text">{text}</p>
        <ol>
          {options.map((o, i) => (
            <li key={`${dialogue.step}:${i}`}>
              <button
                data-testid={`dialogue-option-${i + 1}`}
                onClick={() => choose(i)}
              >
                <kbd>{i + 1}</kbd> <span>{o}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="panel__hint">1–9 to answer · Esc to walk away</p>
    </section>
  );
}
