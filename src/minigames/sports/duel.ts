import { Tv, jump } from './tv';

// The strip of a match between two sides: your colour and score at the left,
// theirs at the right, the clock or the target between them.

export interface Side {
  name: string;
  score: string | number;
  /** Small under the name: what they do now, or their last points. */
  note?: string;
  /** This side serves or has the ball. */
  on?: boolean;
}
export interface Duel {
  us: Side;
  them: Side;
  /** "1:24", "1st half". Red in the last seconds. */
  middle: readonly [big: string, small: string];
  last?: boolean;
  /** The last points or shots, oldest first: whose they were. */
  marks?: readonly ('us' | 'them' | 'miss')[];
  /** Shirt colours, when they are not those of cricket. */
  colors?: readonly [us: string, them: string];
}

export class DuelScreen extends Tv {
  constructor(name: string) {
    super(name);
    const board = this.parts.get('board');
    if (!board) return;
    board.classList.add('is-duel');
    const side = (id: 'us' | 'them') => {
      const score = () => this.add(`score-${id}`, 'strong', '', board);
      const title = () => {
        const e = this.add(`title-${id}`, 'div', `tv-title is-${id}`, board);
        this.add(`name-${id}`, 'b', '', e);
        this.add(`note-${id}`, 'span', '', e);
      };
      if (id === 'us') score();
      title();
      if (id === 'us') return;
      score();
    };
    side('us');
    this.add('marks', 'div', 'tv-marks', board);
    const need = this.add('middle', 'div', 'tv-need', board);
    this.add('middle-big', 'b', '', need);
    this.add('middle-small', 'span', '', need);
    this.add('gap', 'div', 'tv-marks', board);
    side('them');
  }

  duel(d: Duel | undefined) {
    if (!this.root) return;
    this.show('board', d !== undefined);
    if (!d) return;
    if (d.colors && this.is('colors', d.colors.join())) {
      this.root.style.setProperty('--kit', d.colors[0]);
      this.root.style.setProperty('--theirs', d.colors[1]);
    }
    for (const id of ['us', 'them'] as const) {
      const { name, score, note = '', on } = d[id];
      this.write(`name-${id}`, name);
      this.write(`note-${id}`, note);
      this.kind(`title-${id}`, `tv-title is-${id}`, on ? 'is-on' : '');
      if (this.is(`score-${id}`, String(score))) {
        const e = this.parts.get(`score-${id}`)!;
        e.textContent = String(score);
        jump(e, 'translateY(-0.5em)');
      }
    }
    this.write('middle-big', d.middle[0]);
    this.write('middle-small', d.middle[1]);
    this.kind('middle', 'tv-need', d.last ? 'is-last' : '');
    const marks = d.marks ?? [];
    if (this.is('marks', marks.join()))
      this.parts.get('marks')!.replaceChildren(
        ...marks.map((m) => {
          const e = document.createElement('i');
          e.className = `is-${m}`;
          return e;
        }),
      );
  }
}
