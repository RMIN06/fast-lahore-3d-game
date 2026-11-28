import { INPUT_MAP } from '../systems/input-map';
import type { InputAction, InputContext } from '../systems/input-map';

// M14 helpers for the release screens: the controls table (from the one
// input map) and the WebGL check.

const ACTION_LABEL: Partial<Record<InputAction, string>> = {
  moveForward: 'Move forward',
  moveBack: 'Move back',
  moveLeft: 'Move left',
  moveRight: 'Move right',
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

/** Bindings per context, grouped by action, from INPUT_MAP. */
export function controlsTable(context: InputContext) {
  const byAction = new Map<InputAction, string[]>();
  for (const [code, action] of Object.entries(INPUT_MAP[context])) {
    if (action.startsWith('choice')) continue;
    const keys = byAction.get(action) ?? [];
    const label = KEY_LABEL(code);
    if (!keys.includes(label)) keys.push(label);
    byAction.set(action, keys);
  }
  return [...byAction].map(([action, keys]) => ({
    action: ACTION_LABEL[action] ?? action,
    keys: keys.join(' / '),
  }));
}

/** True when the browser can create a WebGL context. */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
