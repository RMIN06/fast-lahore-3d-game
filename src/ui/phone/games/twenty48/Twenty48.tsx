import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { noise, tone, tune } from '../../sound';
import { GameFrame } from '../GameFrame';
import { share, useGameKeys, useKept, useManual } from '../kit';
import type { Way } from '../kit';
import { useBest } from '../session-best';
import { newBoard, SIZE, slide } from './rules';
import type { Board } from './rules';

const HOW = [
  'Slide all tiles with the arrow keys or W A S D, or drag the mouse over the board.',
  'Two equal numbers that meet become one, worth double.',
  'Make 2048. When nothing can move any more, it is over.',
  'U takes back your last move.',
];
/** Tile colours from marble over glaze and cobalt to the evening sun. */
const LOOK: Record<number, [string, string]> = {
  2: ['#f3eee4', '#1b2147'],
  4: ['#dfeee9', '#1b2147'],
  8: ['#a5e2dc', '#0b2b3a'],
  16: ['#5fcfd2', '#04122c'],
  32: ['#27a4b4', '#fff'],
  64: ['#2f7fc4', '#fff'],
  128: ['#3b5fd0', '#fff'],
  256: ['#5140b4', '#fff'],
  512: ['#8d3fa8', '#fff'],
  1024: ['#c5476c', '#fff'],
  2048: ['#ffb84d', '#2a1400'],
};

interface Kept {
  board: Board;
  before: Board | undefined;
  goOn: boolean;
}
const fresh = (): Kept => ({
  board: newBoard(),
  before: undefined,
  goOn: false,
});

export default function Twenty48() {
  const [game, keep] = useKept('2048', fresh);
  const manual = useManual('2048');
  const { board, before, goOn } = game;
  const [record, setRecord] = useState(false);
  const [refused, setRefused] = useState(0);
  const drag = useRef<{ x: number; y: number }>();
  const won = board.won && !goOn;

  const move = (way: Way) => {
    if (manual.reading || board.over || won) return;
    const next = slide(board, way);
    if (!next) {
      setRefused((n) => n + 1);
      noise(160, { length: 0.05, gain: 0.12 });
      return;
    }
    keep({ ...game, board: next, before: board });
    noise(700, { length: 0.045, gain: 0.08 });
    if (next.gained) {
      const steps = Math.log2(next.gained);
      tone(196 * Math.pow(2, Math.min(24, steps * 2) / 12), {
        at: 0.05,
        length: 0.16,
        gain: 0.09,
      });
    }
    const best = useBest.getState().report('2048', next.score);
    if (next.over || (next.won && !board.won)) {
      setRecord(best);
      if (next.over) tone(220, { at: 0.15, length: 0.5, to: 98, gain: 0.1 });
      else tune([523, 659, 784, 1047], 0.11, { at: 0.1, gain: 0.1 });
    }
  };
  const undo = () => {
    if (!before) return;
    keep({ ...game, board: before, before: undefined });
    noise(500, { length: 0.05, gain: 0.08 });
  };
  const again = () => {
    keep(fresh());
    setRecord(false);
  };
  useGameKeys(({ way, code, repeat }) => {
    if (manual.reading) return false;
    if (way) {
      if (!repeat) move(way);
      return true;
    }
    if (code === 'KeyU') {
      if (!repeat) undo();
      return true;
    }
    if (code !== 'Space' && code !== 'Enter') return false;
    if (repeat) return true;
    if (board.over) again();
    else if (won) keep({ ...game, goOn: true });
    return true;
  });
  useEffect(() => {
    const up = () => (drag.current = undefined);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  return (
    <GameFrame
      id="2048"
      manual={manual}
      score={board.score.toLocaleString('en')}
      middle={
        board.gained ? (
          <b key={board.moves} className="g2048__gain">
            +{board.gained}
          </b>
        ) : undefined
      }
      how={HOW}
      keys={<>Arrows, WASD or drag</>}
      actions={
        <>
          <button disabled={!before} onClick={undo}>
            Undo <kbd>U</kbd>
          </button>
          <button onClick={again}>New</button>
        </>
      }
      cover={
        board.over ? (
          <>
            <h3>{record ? 'New best!' : 'No more moves'}</h3>
            <p>
              {board.score.toLocaleString('en')} points in {board.moves} moves.
            </p>
            <button className="primary" onClick={again}>
              Again <kbd>Space</kbd>
            </button>
          </>
        ) : won ? (
          <>
            <h3>2048!</h3>
            <p>Shabash! {board.moves} moves.</p>
            <button
              className="primary"
              onClick={() => keep({ ...game, goOn: true })}
            >
              Go on <kbd>Space</kbd>
            </button>
            <button onClick={again}>New game</button>
          </>
        ) : undefined
      }
    >
      <div
        className={`g2048${refused % 2 ? ' is-odd' : ''}${refused ? ' is-refused' : ''}`}
        data-testid="2048-board"
        data-moves={board.moves}
        aria-label={`2048 board, highest tile ${Math.max(...board.tiles.map((t) => t.value))}`}
        role="img"
        onPointerDown={(e) => (drag.current = share(e, e.currentTarget))}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const now = share(e, e.currentTarget);
          const dx = now.x - drag.current.x,
            dy = now.y - drag.current.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.12) return;
          drag.current = undefined;
          move(
            Math.abs(dx) > Math.abs(dy)
              ? dx > 0
                ? 'right'
                : 'left'
              : dy > 0
                ? 'down'
                : 'up',
          );
        }}
      >
        {Array.from({ length: SIZE * SIZE }, (_, i) => (
          <i
            key={i}
            style={
              { '--x': i % SIZE, '--y': Math.floor(i / SIZE) } as CSSProperties
            }
          />
        ))}
        {/* In the order of their ids, so that React moves and never remakes them. */}
        {[...board.tiles]
          .sort((a, b) => a.id - b.id)
          .map((t) => {
            const [back, ink] = LOOK[t.value] ?? ['#fff4d6', '#7a3b00'];
            const digits = String(t.value).length;
            return (
              <b
                key={t.id}
                className={`is-${t.state}${t.gone ? ' is-gone' : ''}`}
                style={
                  {
                    '--x': t.x,
                    '--y': t.y,
                    '--size': digits < 3 ? 1 : digits === 3 ? 0.8 : 0.64,
                    background: back,
                    color: ink,
                  } as CSSProperties
                }
              >
                <span>{t.value}</span>
              </b>
            );
          })}
      </div>
    </GameFrame>
  );
}
