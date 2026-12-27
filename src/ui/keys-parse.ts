// What a game writes about its controls, taken apart for the drawn keys
// (KeysBar.tsx): "Hold E" is one keycap that is held, "W or click" a keycap or
// the left mouse button, "WASD" four keycaps in their usual shape.

/** One line of the bar: ["Hold E", "put the box down"]. */
export type KeyLine = readonly [key: string, does: string];

export type MousePart = 'left' | 'right' | 'wheel' | 'move' | 'drag' | 'turn';
export type Cap = (
  | { kind: 'key'; label: string }
  | { kind: 'mouse'; part: MousePart }
  /** Four keys as they lie on the keyboard: up, left, down, right. */
  | { kind: 'cross'; labels: readonly [string, string, string, string] }
) & {
  /** Codes that press it: KeyboardEvent.code, Mouse0, Mouse2, Wheel, Move. */
  codes: readonly string[];
};

export interface Caps {
  /** Beside each other; `join` says how it goes with the one before. */
  caps: { cap: Cap; join?: '+' | '/' | '–' }[];
  hold: boolean;
  /** The moment of letting go counts. */
  release: boolean;
}

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const NAMED: Record<string, { label: string; codes: string[] }> = {
  shift: { label: 'Shift', codes: ['ShiftLeft', 'ShiftRight'] },
  space: { label: 'Space', codes: ['Space'] },
  enter: { label: 'Enter', codes: ['Enter', 'NumpadEnter'] },
  esc: { label: 'Esc', codes: ['Escape'] },
  escape: { label: 'Esc', codes: ['Escape'] },
  tab: { label: 'Tab', codes: ['Tab'] },
  ctrl: { label: 'Ctrl', codes: ['ControlLeft', 'ControlRight'] },
  '↑': { label: '↑', codes: ['ArrowUp'] },
  '↓': { label: '↓', codes: ['ArrowDown'] },
  '←': { label: '←', codes: ['ArrowLeft'] },
  '→': { label: '→', codes: ['ArrowRight'] },
};
const WASD: Cap = {
  kind: 'cross',
  labels: ['W', 'A', 'S', 'D'],
  codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD'],
};
const ARROWS: Cap = {
  kind: 'cross',
  labels: ['↑', '←', '↓', '→'],
  codes: ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'],
};
/** The code that lights each of the four. */
export const crossCode = (cap: Cap, i: number) => cap.codes[i]!;

const mouse = (part: MousePart, ...codes: string[]): Cap => ({
  kind: 'mouse',
  part,
  codes,
});
const codeOf = (c: string) => (/\d/.test(c) ? `Digit${c}` : `Key${c}`);
const key = (c: string, codes = [codeOf(c)]): Cap => ({
  kind: 'key',
  label: c,
  codes,
});

/** All keys from one to the other: 1–4, or Z … M along the keyboard. */
function between(a: string, b: string): string[] {
  if (/\d/.test(a))
    return Array.from({ length: Math.max(0, +b - +a + 1) }, (_, i) =>
      codeOf(String(+a + i)),
    );
  const row = ROWS.find((r) => r.includes(a) && r.includes(b));
  return row
    ? [...row.slice(row.indexOf(a), row.indexOf(b) + 1)].map(codeOf)
    : [codeOf(a), codeOf(b)];
}

type Found =
  | { caps: Cap[]; range?: boolean; hold?: boolean }
  | { word: 'hold' | 'release' | '+' | '/' | '' };

const B = '(?![\\p{L}\\d])';
/** In this order; every one starts where the last one ended. */
type Make = (m: RegExpExecArray) => Found | undefined;
const SOURCES: [string, Make][] = [
  [`let(?:ting)? go(?: of)?${B}`, () => ({ word: 'release' })],
  [`(?:hold|holding|keep)${B}`, () => ({ word: 'hold' })],
  [
    `right(?:[ -](?:mouse))?[ -]drag${B}`,
    () => ({ caps: [mouse('turn', 'Mouse2')] }),
  ],
  [
    `right[ -](?:mouse(?: button)?|click|button)${B}`,
    () => ({ caps: [mouse('right', 'Mouse2')] }),
  ],
  [
    `(?:(?:left[ -])?(?:mouse button|click)|left[ -](?:mouse|button))${B}`,
    () => ({ caps: [mouse('left', 'Mouse0')] }),
  ],
  [
    `(?:mouse )?(?:wheel|scroll)${B}`,
    () => ({ caps: [mouse('wheel', 'Wheel')] }),
  ],
  [`drag${B}`, () => ({ caps: [mouse('drag', 'Mouse0')] })],
  [`(?:mouse|point)${B}`, () => ({ caps: [mouse('move', 'Move')] })],
  [`(?:WASD|W[ /]*A[ /]*S[ /]*D)${B}`, () => ({ caps: [WASD] })],
  [`(?:↑ *↓ *← *→|← *→ *↑ *↓)`, () => ({ caps: [ARROWS] })],
  [`arrow(?: keys?|s)${B}`, () => ({ caps: [ARROWS] })],
  [
    `(?:press )?a number(?: key)?${B}`,
    () => ({
      caps: [key('1', between('1', '9')), key('9', between('1', '9'))],
      range: true,
    }),
  ],
  [
    `(\\d|[A-Z]) *(?:–|-|…|to(?= )) *(\\d|[A-Z])${B}`,
    (m) => {
      const [a, b] = [m[1]!, m[2]!];
      if (/\d/.test(a) !== /\d/.test(b)) return undefined;
      const codes = between(a, b);
      return { caps: [key(a, codes), key(b, codes)], range: true };
    },
  ],
  [
    `(?:shift|space|enter|escape|esc|tab|ctrl)${B}|[↑↓←→]`,
    (m) => {
      const { label, codes } = NAMED[m[0].toLowerCase()]!;
      return { caps: [key(label, codes)] };
    },
  ],
  [`(?:[A-Z]|\\d)${B}`, (m) => ({ caps: [key(m[0])] })],
  [`(?:\\+|with${B})`, () => ({ word: '+' })],
  [`(?:/|or${B})`, () => ({ word: '/' })],
  [
    `(?:[(),]|and${B}|the${B}|press${B}|keys?${B}|button${B})`,
    () => ({ word: '' }),
  ],
];
const TOKENS = SOURCES.map(([source, make]): [RegExp, Make] => [
  // Letters are keys only when they are capitals; all other words in any case.
  new RegExp(`(?:${source})`, /\[A-Z\]|WASD/.test(source) ? 'uy' : 'iuy'),
  make,
]);

interface Read extends Caps {
  /** Where the words begin that are no keys any more. */
  end: number;
  /** "drag", "click", "point": the words after it may need the verb. */
  verb: string;
}

/** Reads keys from the start of a text, as far as there are any. */
function read(text: string): Read {
  const out: Read = { caps: [], hold: false, release: false, end: 0, verb: '' };
  let at = 0,
    join: '+' | '/' | undefined;
  scan: while (at < text.length) {
    if (/\s/.test(text[at]!)) {
      at += 1;
      continue;
    }
    for (const [find, make] of TOKENS) {
      find.lastIndex = at;
      const m = find.exec(text);
      const found = m && make(m);
      if (!m || !found) continue;
      if ('word' in found) {
        const { word } = found;
        // "Hold Space, let go to throw": letting go is what the words are about.
        if (word === 'release' && (out.caps.length || out.hold)) break scan;
        if (word === 'hold') {
          if (out.caps.length && !/^[^\p{L}]*$/u.test(text.slice(at + 4)))
            break scan;
          out.hold = true;
        } else if (word === 'release') out.release = true;
        else if (word) join = word;
        at += m[0].length;
        if (word === 'hold' || word === 'release') out.end = at;
        // "Space (hold)"
        if (m[0] === ')') out.end = at;
        continue scan;
      }
      found.caps.forEach((cap, i) => {
        const how = found.range && i ? '–' : join;
        out.caps.push({
          cap,
          ...(out.caps.length && how ? { join: how } : {}),
        });
      });
      join = undefined;
      at += m[0].length;
      out.end = at;
      out.verb = m[0].toLowerCase();
      if (text[at] === ')') out.end = at += 1;
      continue scan;
    }
    break;
  }
  // Holding without a key: the left mouse button.
  if (out.hold)
    for (const c of out.caps)
      if (c.cap.kind === 'mouse' && c.cap.part === 'move')
        c.cap = mouse('left', 'Mouse0');
  return out;
}

/** The caps of a key as a game names it: "Hold E", "W A S D", "Right click". */
export function capsOf(name: string): Caps {
  const { caps, hold, release, end } = read(name.trim());
  const rest = name.trim().slice(end).trim();
  if (rest && !/^[^\p{L}\d]*$/u.test(rest))
    // Something else than a key ("Red button"): its words on a cap.
    return {
      caps: [{ cap: { kind: 'key', label: name.trim(), codes: [] } }],
      hold: false,
      release: false,
    };
  if (!caps.length && hold)
    return { caps: [{ cap: mouse('left', 'Mouse0') }], hold, release };
  return { caps, hold, release };
}

export interface KeyRow extends Caps {
  /** Stays the same while the words of a key change. */
  id: string;
  does: string;
}

/**
 * "Let go" has no key of its own: it is the key that was held in the line
 * before, or the left mouse button.
 */
export function rowsOf(keys: readonly KeyLine[]): KeyRow[] {
  let held: Caps['caps'] | undefined;
  const seen = new Set<string>();
  return keys.map(([name, does]) => {
    const caps = capsOf(name);
    // "hold: look round" and "hold to throw" are drawn like "Hold Space".
    const asHold = /^hold(?:: | to )/i.exec(does);
    if (asHold) caps.hold = true;
    if (caps.hold) held = caps.caps;
    if (caps.release && !caps.caps.length)
      caps.caps = held ?? [{ cap: mouse('left', 'Mouse0') }];
    // The same key twice in one bar: its words tell them apart.
    const id = seen.has(name) ? `${name}|${does}` : name;
    seen.add(id);
    return { id, does: asHold ? does.slice(asHold[0].length) : does, ...caps };
  });
}

const LONGEST = 46;
/** Short enough for the bar: cut where a sentence takes a breath. */
function brief(words: string): string {
  let out = words
    .replace(/^[\s:,;–-]+/, '')
    .replace(/^to (?=\p{L})/u, '')
    .replace(/[\s.,;:]+$/, '');
  for (const cut of [/\. .*$/, /, .*$/, / (?:while|when|until) .*$/])
    if (out.length > LONGEST) out = out.replace(cut, '');
  return out;
}

/** "E picks a box up" says what the key does; the bar says what one does. */
const VERBS =
  /^(pick|run|take|turn|zoom|flick|help|start|push|hold|throw|put|jump|hit|swing|pull|open)(?:e?s)(?!\p{L})/u;
const asOrder = (does: string, name: string) =>
  /^esc$/i.test(name) && does.startsWith('leaves')
    ? does.replace('leaves', 'leave')
    : does.replace(VERBS, '$1');

/** One clause: its keys, and what they do. */
function clause(text: string): KeyLine | undefined {
  // "Tea: Q milk", "Keys: arrows and Enter", "Or: arrows push": the part before is a heading.
  const headed = /^\p{Lu}?\p{Ll}+: (.*)$/u.exec(text);
  if (headed && !read(text).end) text = headed[1]!;
  const found = read(text);
  let name = text.slice(0, found.end).trim();
  let rest = text.slice(found.end);
  if (!found.caps.length && !found.hold && !found.release) {
    // "aim with the mouse or A and D"
    const later = /^(.*?) with (?:the )?(.*)$/i.exec(text);
    const keys = later && read(later[2]!);
    if (!later || !keys?.caps.length || brief(later[2]!.slice(keys.end)))
      return undefined;
    return [later[2]!.trim(), brief(later[1]!)];
  }
  // "A friend is waiting" is no key, and "let go in between" says nothing alone.
  const pair = /^\s*:/.test(rest);
  if (/^[AI]$/.test(name) && !pair) return undefined;
  if (found.release && !found.caps.length && !pair && !/^ to /.test(rest))
    return undefined;
  // "Drag a piece", "Click things": without the verb the words are lost.
  if (!pair && /^(?:click|drag|point)$/.test(found.verb) && !found.hold)
    rest = ` ${found.verb}${rest}`;
  // "Press a number" and the like.
  name = name.replace(/^press /i, '');
  const does = asOrder(brief(rest), name);
  if (does && does !== found.verb) return [name, does];
  return found.caps.length > 1 &&
    found.caps.every((c) => c.cap.kind !== 'mouse')
    ? [name, 'the same with keys']
    : undefined;
}

/**
 * The help sentence of a game as lines for the bar. Sentences without a key
 * ("follow the arrows to the next ring") stay out of it.
 */
export function parseHelp(help: string): KeyLine[] {
  const lines: KeyLine[] = [];
  for (const part of help.split(/ · |; |\. (?=\p{L}|\d|[↑↓←→])|\.$/u)) {
    // "A D striker, ← → aim, Enter flicks": a comma before the next key.
    const pieces: string[] = [];
    for (const piece of part.split(/, (?!let go)/)) {
      const last = pieces.at(-1);
      const next = read(piece);
      const before = last === undefined ? undefined : read(last);
      const starts =
        next.caps.length > 0 && brief(piece.slice(next.end)) !== '';
      const full =
        before && (!before.end || brief(last!.slice(before.end)) !== '');
      if (last !== undefined && !(starts && full))
        pieces[pieces.length - 1] = `${last}, ${piece}`;
      else pieces.push(piece);
    }
    for (const piece of pieces) {
      let text = piece.trim();
      // "F: tackle, with Shift: slide"
      const also = /^with (.*)$/i.exec(text);
      const base = lines.at(-1);
      if (also && base) text = `${base[0]} + ${also[1]}`;
      const line = clause(text);
      if (line) lines.push(line);
    }
  }
  return lines;
}
