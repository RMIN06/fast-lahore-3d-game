import { useEffect } from 'react';
import { cardOf } from '../minigames/cards';
import { MINIGAMES } from '../minigames/registry';
import type { MiniGameId } from '../minigames/schema';
import type {
  GameCard as Card,
  MiniGameHud,
  SetupHud,
} from '../minigames/types';
import { useMiniGameStore } from '../state/minigame-store';
import { TutorialButton } from '../tutorials/TutorialButton';
import { DailyLine } from './DailyGoal';
import { throughRows } from './ground-rows';
import type { GroundRow } from './ground-rows';
import { Keys } from './StartCard';
import { useSide } from './side';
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
  return card ? <KeysBoard id={id} keys={card.keys} /> : null;
}

/** Also beside the start screen with friends (src/multiplayer/ui/Lobby.tsx). */
export function KeysBoard({
  id,
  keys,
}: {
  id: MiniGameId;
  keys: Card['keys'];
}) {
  return (
    <aside className="ground__keys" data-testid="ground-keys">
      <h3>How you play</h3>
      {keys.length > 0 && <Keys keys={keys} />}
      <TutorialButton id={id} />
    </aside>
  );
}

/** What can be set, one row for each question. */
export function Rows({
  rows,
  choose,
}: {
  rows: readonly GroundRow[];
  choose: (row: string, option: number) => void;
}) {
  return rows.map((r) => (
    <div key={r.id} className="ground__row">
      <span id={`ground-${r.id}`}>{r.label}</span>
      <div
        role="radiogroup"
        aria-labelledby={`ground-${r.id}`}
        aria-disabled={r.locked}
      >
        {r.options.map((o, i) => (
          <button
            key={o}
            role="radio"
            aria-checked={i === r.at}
            tabIndex={i === r.at ? 0 : -1}
            data-testid={`set-${r.id}-${i}`}
            onClick={() => !r.locked && choose(r.id, i)}
          >
            <span>{o}</span>
          </button>
        ))}
      </div>
    </div>
  ));
}

function Setup({ setup, help }: { setup: SetupHud; help: string }) {
  const act = useMiniGameStore((s) => s.act);
  const game = useMiniGameStore((s) => s.active?.id);
  const box = useSide<HTMLElement>();
  const { rows } = setup;

  // Arrows go through the rows and their values, Enter begins.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') act('go');
      else if (
        !throughRows(box.current!, e.code, rows, (id, to) => act(`${id}:${to}`))
      )
        return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [act, rows, box]);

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
        <DailyLine game={game} />
        <div className="ground__rows">
          <Rows rows={rows} choose={(id, to) => act(`${id}:${to}`)} />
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
  const side = useSide<HTMLElement>(low ? 'left' : 'side');
  return (
    <section
      ref={side}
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
