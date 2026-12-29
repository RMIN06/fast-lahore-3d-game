// Single control table (GAMEPLAY_SPEC §2), layered by context. Inputs never
// conflict within a layer; the same key may mean different things in different layers.

export type InputContext =
  'explore' | 'dialogue' | 'minigame' | 'menu' | 'drive';

export type InputAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'turnLeft'
  | 'turnRight'
  | 'sprint'
  | 'jump'
  | 'toggleCamera'
  | 'interact'
  | 'tackle'
  | 'pass'
  | 'shoot'
  | 'swap'
  | 'light'
  | 'phone'
  | 'map'
  | 'timePanel'
  | 'pause'
  | 'primary'
  | 'secondary'
  | 'handbrake'
  | 'horn'
  | 'headlights'
  | 'reset'
  | 'punch'
  | 'kick'
  | 'dodge'
  | 'showAll'
  | `choice${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

/** Key codes use KeyboardEvent.code; mouse buttons use Mouse0 (left) / Mouse2 (right). */
const movement: Record<string, InputAction> = {
  KeyW: 'moveForward',
  KeyS: 'moveBack',
  KeyA: 'moveLeft',
  KeyD: 'moveRight',
  ArrowUp: 'moveForward',
  ArrowDown: 'moveBack',
  ArrowLeft: 'moveLeft',
  ArrowRight: 'moveRight',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
};
const choices = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => [
    `Digit${i + 1}`,
    `choice${i + 1}` as InputAction,
  ]),
) as Record<string, InputAction>;

export const INPUT_MAP: Record<InputContext, Record<string, InputAction>> = {
  explore: {
    ...movement,
    Space: 'jump',
    KeyV: 'toggleCamera',
    KeyE: 'interact',
    KeyF: 'light',
    KeyP: 'phone',
    KeyM: 'map',
    KeyT: 'timePanel',
    // Read by src/fight/keys.ts; the mouse is a fist only while a fight goes on.
    KeyR: 'punch',
    KeyC: 'kick',
    KeyZ: 'dodge',
    // Held: everything of the HUD is there again (src/ui/Hud.tsx).
    Tab: 'showAll',
    Escape: 'pause',
  },
  dialogue: { ...choices, Escape: 'pause' },
  minigame: {
    ...movement,
    ...choices,
    Space: 'jump',
    KeyE: 'interact',
    KeyF: 'tackle',
    // Futsal from the side line: the right hand plays, the left one runs.
    KeyJ: 'pass',
    KeyK: 'shoot',
    KeyL: 'swap',
    Mouse0: 'primary',
    Mouse2: 'secondary',
    Escape: 'pause',
  },
  // At the wheel; W A S D and the arrows are gas, brake and steering. Also in
  // a small game that lets the player drive, so its own keys stay.
  drive: {
    ...movement,
    ...choices,
    Space: 'handbrake',
    KeyC: 'toggleCamera',
    KeyV: 'toggleCamera',
    KeyE: 'interact',
    KeyH: 'horn',
    KeyF: 'headlights',
    KeyR: 'reset',
    KeyP: 'phone',
    KeyM: 'map',
    KeyT: 'timePanel',
    Tab: 'showAll',
    Mouse0: 'primary',
    Mouse2: 'secondary',
    Escape: 'pause',
  },
  // T, P and M also close the overlay they opened.
  menu: {
    ...choices,
    KeyT: 'timePanel',
    KeyP: 'phone',
    KeyM: 'map',
    Escape: 'pause',
  },
};

/** With the setting "Arrow keys turn", these replace the side steps. */
export const TURN_KEYS: Record<string, InputAction> = {
  ArrowLeft: 'turnLeft',
  ArrowRight: 'turnRight',
};

/** Map a physical input to an action in the active context, or undefined. */
export function resolveInput(
  context: InputContext,
  code: string,
  arrowsTurn = false,
): InputAction | undefined {
  if (arrowsTurn && (context === 'explore' || context === 'minigame')) {
    const turn = TURN_KEYS[code];
    if (turn) return turn;
  }
  return INPUT_MAP[context][code];
}

/** Where the player looks (three.js: yaw grows to the left, pitch up). */
export interface Look {
  yaw: number;
  pitch: number;
}

/** One press, told to the game in the frame after it or later (`keep`). */
export interface Press extends Look {
  /**
   * Seconds of game time between the press and the end of this frame. A game
   * that goes from t to t + dt judges the press at t + dt - ago.
   */
  ago: number;
}

/** Letting go; `yaw` and `pitch` are the view at that moment. */
export interface Release extends Press {
  /** How long it was held (s), also when that was shorter than a frame. */
  held: number;
}

/** A press or a release on the clock of `InputState.time`. */
interface Mark extends Look {
  /** Time stamp of the event (ms), if it had one. */
  at: number | undefined;
  when: number;
  /** The first frame that can see it. */
  frame: number;
}

/** Longest step of game time in one frame (s), the same as for the games. */
export const MAX_FRAME = 0.25;

/**
 * Held-action state; events are fed in, gameplay reads it once per frame.
 *
 * Events keep the moment and the view they happened at. `frame()` puts them on
 * the clock of the game, so a slow laptop gives the same shot as a fast one.
 */
export class InputState {
  // Physical keys held, so two keys sharing an action (both Shifts) behave.
  private keys = new Set<string>();
  private pressed = new Map<InputAction, Mark>();
  /** Presses that are still held. */
  private started = new Map<InputAction, Mark>();
  private ended = new Map<InputAction, { mark: Mark; start: Mark }>();
  /** Events since the last frame. */
  private fresh: Mark[] = [];
  private frames = 0;
  private last: number | undefined;
  private view: Look = { yaw: 0, pitch: 0 };
  context: InputContext = 'explore';
  /** Left and Right arrow turn instead of stepping sideways. */
  arrowsTurn = false;
  /** Game time (s) at the end of this frame; it only grows. */
  time = 0;

  /** `at` is the event's `timeStamp` (ms), `look` the view at that moment. */
  down(code: string, at?: number, look?: Look): InputAction | undefined {
    const action = resolveInput(this.context, code, this.arrowsTurn);
    if (!action) return undefined;
    if (!this.keys.has(code) && !this.isHeld(action)) {
      const mark = this.mark(at, look);
      this.started.set(action, mark);
      // Two clicks within one frame: the first one is the one that was meant.
      if (!this.isNew(this.pressed.get(action))) this.pressed.set(action, mark);
    }
    this.keys.add(code);
    return action;
  }

  up(code: string, at?: number, look?: Look): void {
    if (!this.keys.delete(code)) return;
    const action = resolveInput(this.context, code, this.arrowsTurn);
    if (!action || this.isHeld(action)) return;
    const start = this.started.get(action);
    if (!start) return;
    this.started.delete(action);
    if (!this.isNew(this.ended.get(action)?.mark))
      this.ended.set(action, { mark: this.mark(at, look), start });
  }

  private mark(at: number | undefined, look: Look = this.view): Mark {
    const mark: Mark = {
      at,
      when: this.time,
      frame: this.frames + 1,
      yaw: look.yaw,
      pitch: look.pitch,
    };
    this.fresh.push(mark);
    return mark;
  }

  /** Came after the last frame and waits for the next one. */
  private isNew(mark: Mark | undefined): boolean {
    return mark !== undefined && mark.frame > this.frames;
  }

  /**
   * Starts a frame, before anything reads the input. `now` is on the clock of
   * the time stamps (ms, `performance.now()`), `dt` the seconds the game goes
   * on in this frame, `look` the view for events that bring none.
   */
  frame(now: number, dt?: number, look?: Look): void {
    const before = this.last ?? now - (dt ?? 0) * 1000;
    const real = Math.max(0, now - before) / 1000;
    const step = dt ?? Math.min(MAX_FRAME, real);
    const from = this.time;
    this.time += step;
    this.last = now;
    this.frames += 1;
    if (look) {
      this.view.yaw = look.yaw;
      this.view.pitch = look.pitch;
    }
    for (const mark of this.fresh) {
      if (mark.at === undefined || mark.at >= now) mark.when = this.time;
      else if (mark.at >= before)
        // The game goes slower than the clock when a frame takes too long.
        mark.when = from + ((mark.at - before) / 1000 / real) * step;
      // Pressed before the last frame, but the browser told us only now.
      else mark.when = from - Math.min(MAX_FRAME, (before - mark.at) / 1000);
    }
    this.fresh.length = 0;
  }

  isHeld(action: InputAction): boolean {
    for (const code of this.keys)
      if (resolveInput(this.context, code, this.arrowsTurn) === action)
        return true;
    return false;
  }

  /** True once per key press (edge-triggered), e.g. camera toggle or jump. */
  consume(action: InputAction): boolean {
    return this.pressed.delete(action);
  }

  /** Still worth something: from this frame, or at most `keep` seconds old. */
  private counts(mark: Mark, keep: number): boolean {
    return mark.frame >= this.frames || this.time - mark.when <= keep;
  }

  /**
   * The press with its moment and view, once per press. Older than this frame
   * and more than `keep` seconds ago: it is dropped. To let an early press
   * wait, ask with `keep` only when the game could use it.
   */
  take(action: InputAction, keep = 0): Press | undefined {
    const mark = this.pressed.get(action);
    if (!mark) return undefined;
    this.pressed.delete(action);
    if (!this.counts(mark, keep)) return undefined;
    return { ago: this.time - mark.when, yaw: mark.yaw, pitch: mark.pitch };
  }

  /** The same for letting go, with the time it was held. */
  released(action: InputAction, keep = 0): Release | undefined {
    const end = this.ended.get(action);
    if (!end) return undefined;
    this.ended.delete(action);
    const { mark, start } = end;
    if (!this.counts(mark, keep)) return undefined;
    return {
      ago: this.time - mark.when,
      held: Math.max(0, mark.when - start.when),
      yaw: mark.yaw,
      pitch: mark.pitch,
    };
  }

  /** Seconds the action has been held until now, 0 when it is not. */
  heldFor(action: InputAction): number {
    const start = this.started.get(action);
    return start && this.isHeld(action) ? this.time - start.when : 0;
  }

  /** Movement axes in the player's local frame: forward (+1) / right (+1). */
  axes(): { forward: number; right: number } {
    const f =
      Number(this.isHeld('moveForward')) - Number(this.isHeld('moveBack'));
    const r =
      Number(this.isHeld('moveRight')) - Number(this.isHeld('moveLeft'));
    return { forward: f, right: r };
  }

  /** Turning with the keys: +1 left, -1 right (yaw grows to the left). */
  turn(): number {
    return Number(this.isHeld('turnLeft')) - Number(this.isHeld('turnRight'));
  }

  setContext(context: InputContext): void {
    this.context = context;
    this.clear();
  }

  clear(): void {
    this.keys.clear();
    this.pressed.clear();
    this.started.clear();
    this.ended.clear();
    this.fresh.length = 0;
  }
}
