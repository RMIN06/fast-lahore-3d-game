import { INPUT_MAP, TURN_KEYS } from '../systems/input-map';
import type { InputAction, InputContext } from '../systems/input-map';

// M14 helpers for the release screens: the controls table (from the one
// input map) and the WebGL check.

const ACTION_LABEL: Partial<Record<InputAction, string>> = {
  sprint: 'Sprint (hold)',
  jump: 'Jump',
  toggleCamera: 'First / third person',
  interact: 'Use, sit, talk, open doors',
  light: 'Phone light',
  phone: 'Phone (map, timetable, messages, tasks, games)',
  map: 'Campus map',
  timePanel: 'Time panel',
  pause: 'Pause menu · leave a mini-game',
  primary: 'Kick, swing, shoot (hold for power)',
  secondary: 'Pass',
};

const KEY_LABEL = (code: string) =>
  code
    .replace(/^Key/, '')
    .replace(/^Digit/, '')
    .replace('ShiftLeft', 'Shift')
    .replace('ShiftRight', 'Shift')
    .replace('Mouse0', 'Left mouse')
    .replace('Mouse2', 'Right mouse')
    .replace('Escape', 'Esc');

const MOVES: InputAction[] = [
  'moveForward',
  'moveLeft',
  'moveBack',
  'moveRight',
];
const ARROWS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowLeft: '←',
  ArrowDown: '↓',
  ArrowRight: '→',
};

/** One row for all four directions: "W A S D or arrows". */
function moveRow(context: InputContext, arrowsTurn: boolean) {
  const codes = MOVES.flatMap((move) =>
    Object.entries(INPUT_MAP[context])
      .filter(([, action]) => action === move)
      .map(([code]) => code),
  );
  const letters = codes.filter((c) => !ARROWS[c]).map(KEY_LABEL);
  const arrows = codes.filter(
    (c) => ARROWS[c] && !(arrowsTurn && TURN_KEYS[c]),
  );
  const named =
    arrows.length === 4 ? 'arrows' : arrows.map((c) => ARROWS[c]).join(' ');
  return [letters.join(' '), named].filter(Boolean).join(' or ');
}

/** Bindings per context, grouped by action, from INPUT_MAP. */
export function controlsTable(context: InputContext, arrowsTurn = false) {
  const byAction = new Map<InputAction, string[]>();
  for (const [code, action] of Object.entries(INPUT_MAP[context])) {
    if (action.startsWith('choice') || MOVES.includes(action)) continue;
    const keys = byAction.get(action) ?? [];
    const label = KEY_LABEL(code);
    if (!keys.includes(label)) keys.push(label);
    byAction.set(action, keys);
  }
  const rows = [...byAction].map(([action, keys]) => ({
    action: ACTION_LABEL[action] ?? action,
    keys: keys.join(' / '),
  }));
  const turnKeys = Object.keys(TURN_KEYS)
    .map((c) => ARROWS[c])
    .join(' ');
  // Only games with free movement turn; the others keep all four arrows.
  if (context === 'explore')
    return [
      { action: 'Walk', keys: moveRow(context, arrowsTurn) },
      ...(arrowsTurn ? [{ action: 'Turn', keys: turnKeys }] : []),
      ...rows,
    ];
  if (context === 'minigame')
    return [
      { action: 'Walk, aim or dive', keys: moveRow(context, false) },
      ...(arrowsTurn
        ? [{ action: 'Turn, in games where you walk freely', keys: turnKeys }]
        : []),
      ...rows,
    ];
  return rows;
}

/** True when the browser can create a WebGL context. */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}
