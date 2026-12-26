import { useEffect, useRef } from 'react';
import { cardOf } from '../minigames/cards';
import { MINIGAMES } from '../minigames/registry';
import type { MiniGameHud, SetupHud } from '../minigames/types';
import { useMiniGameStore } from '../state/minigame-store';
import { TutorialButton } from '../tutorials/TutorialButton';
import { Keys } from './StartCard';
import './ground-menu.css';

// The menus of a match (cricket, futsal and the other sports). Before it: one screen with everything that
// can be set, your player beside it. The pause stands on the same side; the
// questions of the toss lie low, so that the captains stay in the picture.

export default function GroundMenu({ hud }: { hud: MiniGameHud }) {
  if (hud.setup) return <Setup setup={hud.setup} help={hud.help} />;
  return hud.question ? <Asked hud={hud} /> : null;
}

/** What the keys do in this game, beside the menu; and its film. */
function Controls() {
  const id = useMiniGameStore((s) => s.active?.id);
  const mode = useMiniGameStore((s) => s.active?.mode);
  const card = id && cardOf(MINIGAMES[id], mode ?? '');
  if (!card) return null;
  return (
    <aside className="ground__keys" data-testid="ground-keys">
      <h3>How you play</h3>
      <Keys keys={card.keys} />
      <TutorialButton id={id} />
    </aside>
  );
}

function Setup({ setup, help }: { setup: SetupHud; help: string }) {
  const act = useMiniGameStore((s) => s.act);
  const game = useMiniGameStore((s) => s.active?.id);
  const box = useRef<HTMLElement>(null);
  const { rows } = setup;

  // Arrows go through the rows and their values, Enter begins.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const list = [
        ...box.current!.querySelectorAll<HTMLElement>('[role=radiogroup]'),
      ];
      const row = list.findIndex((r) => r.contains(document.activeElement));
      const chosen = (r: number) =>
        list[r]?.querySelector<HTMLElement>('[aria-checked=true]');
      if (e.code === 'Enter' || e.code === 'NumpadEnter') act('go');
      else if (e.code === 'ArrowDown')
        chosen(Math.min(list.length - 1, row + 1))?.focus();
      else if (e.code === 'ArrowUp') chosen(Math.max(0, row - 1))?.focus();
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const r = Math.max(0, row);
        const { id, at, options } = rows[r]!;
        const to = at + (e.code === 'ArrowLeft' ? -1 : 1);
        if (!options[to]) return;
        act(`${id}:${to}`);
        list[r]!.querySelectorAll('button')[to]!.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [act, rows]);

  return (
    <section
      ref={box}
      className="ground"
      aria-label={setup.title}
      data-testid="minigame-hud"
    >
      <div className="ground__side" data-testid={`${game}-setup`}>
        <h2>{setup.title}</h2>
        <p className="ground__lead">{setup.lead}</p>
        <div className="ground__rows">
          {rows.map((r) => (
            <div key={r.id} className="ground__row">
              <span id={`ground-${r.id}`}>{r.label}</span>
              <div role="radiogroup" aria-labelledby={`ground-${r.id}`}>
                {r.options.map((o, i) => (
                  <button
                    key={o}
                    role="radio"
                    aria-checked={i === r.at}
                    tabIndex={i === r.at ? 0 : -1}
                    data-testid={`set-${r.id}-${i}`}
                    onClick={() => act(`${r.id}:${i}`)}
                  >
                    <span>{o}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button
          className="ground__go"
          data-testid="set-go"
          onClick={() => act('go')}
        >
          <span>{setup.go}</span>
        </button>
        <p className="ground__help">{help}</p>
      </div>
      <Controls />
      <aside className="ground__foes">
        <h3>{setup.foes.title}</h3>
        <ul>
          {setup.foes.names.map(([name, note]) => (
            <li key={name}>
              <b>{name}</b>
              <span>{note}</span>
            </li>
          ))}
        </ul>
      </aside>
    </section>
  );
}

function Asked({ hud }: { hud: MiniGameHud }) {
  const choose = useMiniGameStore((s) => s.choose);
  const { text, options, menu, low } = hud.question!;
  return (
    <section
      className={low ? 'ground ground--low' : 'ground'}
      aria-label={menu}
      data-testid="minigame-hud"
    >
      <div className="ground__side">
        <h2>{menu}</h2>
        <p className="ground__lead" data-testid="mg-question">
          {text}
        </p>
        <ol className="ground__list">
          {options.map((o, i) => (
            <li key={`${text}:${i}`}>
              <button
                data-testid={`mg-option-${i + 1}`}
                onClick={() => choose(i)}
              >
                <span>{o}</span>
                <kbd>{i + 1}</kbd>
              </button>
            </li>
          ))}
        </ol>
        {hud.help && <p className="ground__help">{hud.help}</p>}
      </div>
      {!low && <Controls />}
    </section>
  );
}
