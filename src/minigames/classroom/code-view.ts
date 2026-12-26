// A snippet as an editor shows it: pieces of a line with a colour each. Plain
// text work.

export type Paint = 'word' | 'key' | 'number' | 'string' | 'note' | 'sign';
export interface Piece {
  text: string;
  paint: Paint;
}

const KEYS = new Set(
  'for while if elif else return int float double char string bool void def class import from in not and or True False None print new public static let const var'.split(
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
