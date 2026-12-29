import { INPUT_MAP } from '../../systems/input-map';
import type { InputAction, InputContext } from '../../systems/input-map';

// The keyboard as a drawing: where every key lies, and which ones mean something.

export interface Key {
  code: string;
  label: string;
  x: number;
  y: number;
  w: number;
}
const row = (y: number, x: number, codes: [string, string, number?][]) => {
  let at = x;
  return codes.map(([code, label, w = 1]): Key => {
    const key = { code, label, x: at, y, w };
    at += w;
    return key;
  });
};
const letters = (text: string): [string, string][] =>
  [...text].map((c) => [`Key${c}`, c]);
const digits: [string, string][] = [...'1234567890'].map((c) => [
  `Digit${c}`,
  c,
]);

/** In units of one key; 14.4 wide with the arrows, 5 high. */
export const KEYBOARD: readonly Key[] = [
  ...row(0, 0, [['Escape', 'Esc', 1.3], ...digits]),
  ...row(1, 0, [['Tab', 'Tab', 1.6], ...letters('QWERTYUIOP')]),
  ...row(2, 0, [['CapsLock', '', 1.9], ...letters('ASDFGHJKL')]),
  ...row(2, 10.9, [['Enter', 'Enter', 1.7]]),
  ...row(3, 0, [['ShiftLeft', 'Shift', 2.4], ...letters('ZXCVBNM')]),
  ...row(3, 9.4, [['ShiftRight', 'Shift', 1.7]]),
  ...row(4, 2.4, [['Space', 'Space', 6.4]]),
  ...row(3, 12, [['ArrowUp', '↑']]),
  ...row(4, 11, [
    ['ArrowLeft', '←'],
    ['ArrowDown', '↓'],
    ['ArrowRight', '→'],
  ]),
];
export const KEYBOARD_SIZE = [14, 5] as const;

/** Three kinds, each with a colour and a place in the legend. */
export type KeyKind = 'move' | 'act' | 'open';
const MOVE = /^(move|turn|sprint|jump|dodge|handbrake)/;
const OPEN = /^(phone|map|timePanel|pause|toggleCamera|light|headlights)$/;
export const kindOf = (action: InputAction): KeyKind =>
  MOVE.test(action) ? 'move' : OPEN.test(action) ? 'open' : 'act';

export const keysOf = (context: InputContext): Record<string, InputAction> =>
  INPUT_MAP[context];
