import { useEffect, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { TURN_KEYS } from '../../systems/input-map';
import type { InputAction, InputContext } from '../../systems/input-map';
import { controlsTable, isKeyOf, keyWays } from '../release-helpers';
import { KEYBOARD, KEYBOARD_SIZE, keysOf, kindOf } from './keyboard';
import type { KeyKind } from './keyboard';
import { MenuPage } from './MenuPage';
import { useMenuStore } from './store';
import './controls.css';

// Every key, built from the one input map, so it never drifts from the real
// bindings: the list at the left, and the keyboard itself. A key that is pressed
// lights up there and in the list.

const PARTS = [
  { id: 'explore', title: 'On campus', caption: 'On campus' },
  { id: 'drive', title: 'Driving', caption: 'In a car or on a motorbike' },
  { id: 'minigame', title: 'Games', caption: 'In a mini-game' },
  { id: 'menus', title: 'Menus, talk', caption: 'In menus and talk' },
] as const satisfies readonly {
  id: InputContext | 'menus';
  title: string;
  caption: string;
}[];
const TABLES = PARTS.slice(0, 3) as readonly {
  id: 'explore' | 'drive' | 'minigame';
  caption: string;
}[];

/** Said in words: what no single binding says. */
const MORE: readonly [string, string][] = [
  ['arrows', 'Go from button to button'],
  ['Enter', 'Press it'],
  ['← →', 'Change a slider or a choice'],
  ['Esc', 'One step back'],
  ['1–9', 'Answer in talks, quizzes and menus'],
  ['G', 'Answer a salam'],
  ['O', 'Play with friends'],
  ['C', 'In a room: say a ready phrase'],
  ['Z', 'In a room: hold it to talk'],
  ['Mouse', 'Look around; click the view to capture it'],
  ['Wheel', 'Zoom: behind yourself, at the wheel and in the games'],
];

const KINDS: Record<KeyKind, string> = {
  move: 'Move',
  act: 'Do something',
  open: 'Open and show',
};

function Keyboard({
  actions,
  down,
}: {
  actions: Record<string, InputAction>;
  down: string | undefined;
}) {
  const [w, h] = KEYBOARD_SIZE;
  return (
    <div className="keyboard glass">
      <svg viewBox={`-0.1 -0.1 ${w + 0.2} ${h + 0.2}`} aria-hidden>
        {KEYBOARD.map((k) => {
          const action = actions[k.code];
          return (
            <g
              key={k.code}
              transform={`translate(${k.x} ${k.y})`}
              className={`key${action ? ` is-${kindOf(action)}` : ''}${down === k.code ? ' is-down' : ''}`}
            >
              <rect
                x="0.050"
                y="0.050"
                width={k.w - 0.1}
                height="0.900"
                rx="0.160"
              />
              <text
                x={k.w / 2}
                y="0.540"
                fontSize={k.label.length > 1 ? 0.34 : 0.46}
              >
                {k.label}
              </text>
            </g>
          );
        })}
      </svg>
      <ul>
        {(Object.keys(KINDS) as KeyKind[]).map((k) => (
          <li key={k} className={`is-${k}`}>
            {KINDS[k]}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ControlsPanel({ onClose }: { onClose: () => void }) {
  const arrowsTurn = useAppStore((s) => s.settings.arrowKeysTurn ?? false);
  const [part, setPart] = useState(() => useMenuStore.getState().keys);
  const [down, setDown] = useState<string>();
  const pick = (id: string) => {
    setPart(id);
    useMenuStore.setState({ keys: id });
    document.getElementById(`keys-${id}`)?.scrollIntoView({ block: 'start' });
  };
  const context = part === 'menus' ? 'explore' : (part as InputContext);
  const actions = {
    ...keysOf(context),
    ...(arrowsTurn && context === 'explore' ? TURN_KEYS : {}),
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => setDown(e.code);
    const up = () => setDown(undefined);
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', up);
    };
  }, []);
  const does =
    down &&
    controlsTable(context, arrowsTurn).find((r) => isKeyOf(r.keys, down))
      ?.action;
  return (
    <MenuPage
      title="Controls"
      className="controls"
      back={onClose}
      parts={PARTS}
      part={part}
      pick={pick}
      foot={
        <p className="page__say" role="status">
          {does || 'Press any key to see what it does.'}
        </p>
      }
      aside={<Keyboard actions={actions} down={down} />}
    >
      <div className="page__list">
        {TABLES.map(({ id, caption }) => (
          <table key={id} id={`keys-${id}`} className="controls-table">
            <caption>{caption}</caption>
            <tbody>
              {controlsTable(id, arrowsTurn).map((row) => (
                <tr
                  key={row.action}
                  className={
                    id === context && down && isKeyOf(row.keys, down)
                      ? 'is-down'
                      : undefined
                  }
                >
                  <th scope="row">
                    <Caps keys={row.keys} />
                  </th>
                  <td>{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
        <table id="keys-menus" className="controls-table">
          <caption>In menus and talk</caption>
          <tbody>
            {MORE.map(([keys, does]) => (
              <tr key={keys}>
                <th scope="row">
                  <Caps keys={keys} />
                </th>
                <td>{does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MenuPage>
  );
}

/** "W A S D or arrows": every key a cap. */
function Caps({ keys }: { keys: string }) {
  return keyWays(keys).map((way, i) => (
    <span key={way.join()} className="keys-way">
      {i > 0 && <i>or</i>}
      {way.map((k) => (
        <kbd key={k}>{k}</kbd>
      ))}
    </span>
  ));
}
