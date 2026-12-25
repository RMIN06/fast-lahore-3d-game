// A snippet as an editor shows it: pieces of a line with a colour each. Plain
// text work for the languages of the lab puzzle (C-like and Python).

export type Paint = 'word' | 'key' | 'number' | 'string' | 'note' | 'sign';
export interface Piece {
  text: string;
  paint: Paint;
}

const KEYS = new Set(
  'for while if else return int float double char string bool void def class import from in not and or print new public static let const var'.split(
    ' ',
  ),
);
const PIECES =
  /(\/\/.*$|#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(\s+)|([^\sA-Za-z_0-9"'])/g;

export const paintLine = (line: string): Piece[] =>
  [...line.matchAll(PIECES)].map(([text, note, string, number, word]) => ({
    text,
    paint: note
      ? 'note'
      : string
        ? 'string'
        : number
          ? 'number'
          : word
            ? KEYS.has(word)
              ? 'key'
              : 'word'
            : 'sign',
  }));

/**
 * The lines that the editor shows. A snippet on one line is laid out as people
 * write it: a block gets lines of its own.
 */
export function codeLines(code: string): string[] {
  if (code.includes('\n')) return code.split('\n');
  const block = /^(.*\{)\s*(.*?)\s*\}$/.exec(code);
  if (block) return [block[1]!, `    ${block[2]!}`, '}'];
  const loop = /^((?:for|while) \(.*?\)) ([^{].*)$/.exec(code);
  if (loop) return [loop[1]!, `    ${loop[2]!}`];
  return code.split(/(?<=;) +(?=[a-z])/);
}

export const fileName = (code: string, index: number) =>
  `task${index + 1}.${/^\s*def |:\s*$/m.test(code) ? 'py' : 'cpp'}`;
