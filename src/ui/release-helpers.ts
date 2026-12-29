import { INPUT_MAP, TURN_KEYS } from '../systems/input-map';
import type { InputAction, InputContext } from '../systems/input-map';

// M14 helpers for the release screens: the controls table (from the one
// input map) and the WebGL check.

const ACTION_LABEL: Partial<Record<InputAction, string>> = {
  sprint: 'Sprint (hold)',
  jump: 'Jump',
  punch: 'Punch (men only)',
  kick: 'Kick (men only)',
  dodge: 'Jump aside',
  toggleCamera: 'First / third person',
  interact: 'Use, sit, talk, open doors',
  light: 'Phone light',
  phone: 'Phone (map, timetable, messages, tasks, games)',
  map: 'Campus map',
  timePanel: 'Time panel',
  pause: 'Pause menu · leave a mini-game',
  primary: 'Kick, swing, shoot (hold for power)',
  secondary: 'Pass',
  handbrake: 'Handbrake (hold)',
  horn: 'Horn',
  headlights: 'Headlights',
  reset: 'Stuck: back on free ground',
  showAll: 'Show clock, place, task and bars (hold)',
};
/** The same key does something else at the wheel. */
const AT_THE_WHEEL: Partial<Record<InputAction, string>> = {
  moveForward: 'Gas',
  moveBack: 'Brake, then reverse',
  moveLeft: 'Steer left',
  moveRight: 'Steer right',
  toggleCamera: 'View from inside or from behind',
  interact: 'Get out (E beside a vehicle gets in)',
  pause: 'Pause menu',
};
/** These mean nothing while one drives across the campus. */
const NOT_AT_THE_WHEEL: InputAction[] = ['sprint', 'primary', 'secondary'];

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

/** The keys of a row one by one: "W A S D or arrows" is two ways, "M" is one. */
export const keyWays = (keys: string): string[][] =>
  keys
    .split(/ or | \/ /)
    .map((way) => (/ mouse$/.test(way) ? [way] : way.split(' ')));

/** Does this physical key belong to that row? */
export const isKeyOf = (keys: string, code: string): boolean =>
  keyWays(keys)
    .flat()
    .some(
      (k) =>
        k === (ARROWS[code] ?? KEY_LABEL(code)) ||
        (k === 'arrows' && code in ARROWS),
    );

/** Bindings per context, grouped by action, from INPUT_MAP. */
export function controlsTable(context: InputContext, arrowsTurn = false) {
  const drive = context === 'drive';
  const byAction = new Map<InputAction, string[]>();
  for (const [code, action] of Object.entries(INPUT_MAP[context])) {
    if (action.startsWith('choice')) continue;
    if (drive ? NOT_AT_THE_WHEEL.includes(action) : MOVES.includes(action))
      continue;
    const keys = byAction.get(action) ?? [];
    const label = ARROWS[code] ?? KEY_LABEL(code);
    if (!keys.includes(label)) keys.push(label);
    byAction.set(action, keys);
  }
  const rows = [...byAction].map(([action, keys]) => ({
    action: (drive && AT_THE_WHEEL[action]) || (ACTION_LABEL[action] ?? action),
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

/** The key of an action during play, from INPUT_MAP. */
const keyOf = (action: InputAction) =>
  KEY_LABEL(
    Object.entries(INPUT_MAP.explore).find(([, a]) => a === action)![0],
  );

/** Shown one after the other while the campus loads. */
export const TIPS: readonly string[] = [
  `${keyOf('interact')} opens doors, sits down and talks to people.`,
  `Your phone (${keyOf('phone')}) holds the map, the timetable, your tasks and games.`,
  `Hold ${keyOf('sprint')} to run when a class is about to begin.`,
  `${keyOf('toggleCamera')} switches between your own eyes and a view from behind.`,
  `Lost? ${keyOf('map')} opens the campus map.`,
  'Walk close to somebody and they notice you.',
  `${keyOf('pause')} opens the menu. The game is saved by itself every minute.`,
  'Is the picture not smooth? Choose a lower graphics level in the settings.',
];

/** Share of the loading bar: mostly downloads, the rest is getting ready. */
export const loadingShare = (
  arrived: number,
  world: boolean,
  ground: boolean,
): number => 0.85 * arrived + (world ? 0.1 : 0) + (ground ? 0.05 : 0);

/** True when the browser can create a WebGL context. */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

/** The first pictures of a new place come in jerks: they stay behind the loading screen. */
const SMOOTH_FRAMES = 4,
  /** A slow computer never gets much faster than this. */
  SMOOTH_MS = 90,
  /** The rooms and people close by join within this time. */
  AT_LEAST_MS = 450,
  AT_MOST_MS = 2500,
  /** A stop this long is work that belongs behind the loading screen: it is not counted ... */
  STOP_MS = 400,
  /** ... up to here, for a computer on which every frame takes that long. */
  STOPS_AT_MOST_MS = 12_000;

/**
 * Tells frame by frame whether the picture has come to rest, `from` this moment on.
 * @example const calm = settling(performance.now()); // calm(now) in every frame
 */
export function settling(from: number): (now: number) => boolean {
  let last = from,
    smooth = 0,
    stops = 0;
  return (now) => {
    const took = now - last;
    last = now;
    smooth = took < SMOOTH_MS ? smooth + 1 : 0;
    if (took > STOP_MS) stops = Math.min(STOPS_AT_MOST_MS, stops + took);
    const waited = now - from;
    return smooth >= SMOOTH_FRAMES
      ? waited > AT_LEAST_MS
      : waited - stops > AT_MOST_MS;
  };
}
