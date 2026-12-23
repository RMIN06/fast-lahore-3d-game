import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as PointerIn } from 'react';
import { noise, tone, tune } from '../../sound';
import { GameFrame } from '../GameFrame';
import { share, useGameKeys, useKept, useManual } from '../kit';
import { useBest } from '../session-best';
import { covers, fits, lay, newWindow, SIZE, sizeOf, turned } from './rules';
import type { Cell, Piece } from './rules';

const HOW = [
  'Lay the three pieces into the window. A full row or column opens and scores.',
  'The turquoise piece is glazed: its mirror image is laid on the other side too.',
  'Mouse: pick a piece, turn it with the right button or the wheel, click to lay it.',
  'Keys: 1 2 3 pick, arrows or W A S D move, R turns, Space lays.',
];
/** Glaze, cobalt, brick, sun, plaster: front and edge. */
const TINTS = [
  ['#3cc4ca', '#127784'],
  ['#4663d2', '#22358c'],
  ['#c4573f', '#7a2c1d'],
  ['#f0ad4a', '#9c651a'],
  ['#e8dccb', '#a08e78'],
] as const;

/** One tile with an eight-pointed star. */
function TileAt({
  x,
  y,
  tint,
  ghost,
}: {
  x: number;
  y: number;
  tint: number;
  ghost?: 'own' | 'mirror' | 'bad';
}) {
  const [face, edge] = TINTS[tint]!;
  return (
    <g
      transform={`translate(${x} ${y})`}
      className={ghost ? `jaali__ghost is-${ghost}` : undefined}
    >
      <rect
        x={0.04}
        y={0.04}
        width={0.92}
        height={0.92}
        rx={0.12}
        fill={edge}
      />
      <rect
        x={0.04}
        y={0.04}
        width={0.92}
        height={0.84}
        rx={0.12}
        fill={face}
      />
      <g fill="#fff" opacity={0.3}>
        <rect x={0.29} y={0.25} width={0.42} height={0.42} />
        <rect
          x={0.29}
          y={0.25}
          width={0.42}
          height={0.42}
          transform="rotate(45 0.500 0.460)"
        />
      </g>
    </g>
  );
}

const clamp = (v: number, most: number) => Math.max(0, Math.min(most, v));

export default function Jaali() {
  const [w, keep] = useKept('jaali', () => newWindow());
  const manual = useManual('jaali');
  const [slot, setSlot] = useState(() => w.hand.findIndex(Boolean));
  /** The piece's middle, in cells. */
  const [at, setAt] = useState<Cell>([3, 3]);
  const [shown, setShown] = useState(true);
  const [light, setLight] = useState<{ id: number; cells: number[] }>();
  const [gain, setGain] = useState<{ id: number; text: string }>();
  const [record, setRecord] = useState(false);
  const board = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; far: boolean }>();
  const piece = w.hand[slot];

  const corner = (p: Piece, [x, y]: Cell): Cell => {
    const [pw, ph] = sizeOf(p.cells);
    return [
      clamp(x - Math.floor((pw - 1) / 2), SIZE - pw),
      clamp(y - Math.floor((ph - 1) / 2), SIZE - ph),
    ];
  };
  const pick = (i: number) => {
    if (!w.hand[i] || w.over) return;
    setSlot(i);
    tone(520, { length: 0.05, gain: 0.05 });
  };
  const rotate = () => {
    if (!piece || w.over || manual.reading) return;
    const hand = w.hand.map((p, i) =>
      i === slot && p ? { ...p, cells: turned(p.cells) } : p,
    );
    keep({ ...w, hand });
    noise(900, { length: 0.03, gain: 0.1 });
  };
  const put = (spot: Cell) => {
    if (!piece || w.over || manual.reading) return;
    const [x, y] = corner(piece, spot);
    const laid = lay(w, slot, x, y);
    if (!laid) {
      noise(170, { length: 0.07, gain: 0.16 });
      return;
    }
    keep(laid.window);
    noise(420, { length: 0.05, gain: 0.25 });
    tone(150, { length: 0.08, gain: 0.12 });
    if (laid.mirrored) noise(620, { at: 0.07, length: 0.05, gain: 0.2 });
    if (laid.opened.length) {
      const lines = laid.window.lines - w.lines;
      tune(
        [523, 587, 659, 784, 880, 1047].slice(
          Math.min(3, laid.window.streak - 1),
          Math.min(3, laid.window.streak - 1) + 1 + Math.min(3, lines + 1),
        ),
        0.07,
        { at: 0.08, gain: 0.09, length: 0.3 },
      );
      setLight({ id: laid.window.laid, cells: laid.opened });
      setGain({
        id: laid.window.laid,
        text:
          laid.window.streak > 1
            ? `+${laid.gained} · ${laid.window.streak} in a row`
            : `+${laid.gained}`,
      });
    } else setGain(undefined);
    if (!laid.window.hand[slot]) setSlot(laid.window.hand.findIndex(Boolean));
    const best = useBest.getState().report('jaali', laid.window.score);
    if (laid.window.over) {
      setRecord(best);
      tune([392, 330, 262], 0.16, { at: 0.35, gain: 0.09, length: 0.35 });
    }
  };
  const again = () => {
    const next = newWindow();
    keep(next);
    setSlot(0);
    setLight(undefined);
    setGain(undefined);
    setRecord(false);
  };

  useGameKeys(({ way, code, repeat }) => {
    if (manual.reading) return false;
    if (way && piece) {
      setShown(true);
      const [x, y] = corner(piece, at);
      const [pw, ph] = sizeOf(piece.cells);
      const nx = clamp(
          x + (way === 'left' ? -1 : way === 'right' ? 1 : 0),
          SIZE - pw,
        ),
        ny = clamp(y + (way === 'up' ? -1 : way === 'down' ? 1 : 0), SIZE - ph);
      setAt([nx + Math.floor((pw - 1) / 2), ny + Math.floor((ph - 1) / 2)]);
      return true;
    }
    const n = /^(?:Digit|Numpad)([123])$/.exec(code)?.[1];
    if (n) {
      pick(Number(n) - 1);
      setShown(true);
      return true;
    }
    if (repeat) return code === 'Space' || code === 'Enter' || code === 'KeyR';
    if (code === 'KeyR') {
      rotate();
      return true;
    }
    if (code !== 'Space' && code !== 'Enter') return false;
    if (w.over) again();
    else put(at);
    return true;
  });

  const spotOf = (e: { clientX: number; clientY: number }) => {
    const { x, y } = share(e, board.current!);
    const inside = x > -0.06 && y > -0.06 && x < 1.06 && y < 1.06;
    return {
      inside,
      cell: [
        // The frame round the window is part of the picture.
        clamp(Math.floor(x * 8.7 - 0.35), SIZE - 1),
        clamp(Math.floor(y * 8.7 - 0.35), SIZE - 1),
      ] as Cell,
    };
  };
  // A piece can also be dragged from the hand onto the window.
  const latest = useRef({ spotOf, put });
  latest.current = { spotOf, put };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!board.current) return;
      const d = drag.current;
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.far = true;
      const { inside, cell } = latest.current.spotOf(e);
      if (!inside) return;
      setShown(true);
      setAt((was) => (was[0] === cell[0] && was[1] === cell[1] ? was : cell));
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      drag.current = undefined;
      if (!d?.far || !board.current) return;
      const { inside, cell } = latest.current.spotOf(e);
      if (inside) latest.current.put(cell);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const [x, y] = piece ? corner(piece, at) : [0, 0];
  const good = Boolean(piece && fits(w.grid, piece.cells, x, y));
  const over = piece ? covers(w.grid, piece, x, y) : { own: [], mirror: [] };
  const spot = (i: number): Cell => [i % SIZE, Math.floor(i / SIZE)];

  return (
    <GameFrame
      id="jaali"
      manual={manual}
      score={w.score.toLocaleString('en')}
      middle={
        gain ? (
          <b key={gain.id} className="g2048__gain">
            {gain.text}
          </b>
        ) : (
          <small>{w.lines} opened</small>
        )
      }
      how={HOW}
      keys={
        <>
          <kbd>1</kbd>–<kbd>3</kbd> pick · <kbd>R</kbd> turn · <kbd>Space</kbd>{' '}
          lay
        </>
      }
      actions={<button onClick={again}>New</button>}
      cover={
        w.over ? (
          <>
            <h3>{record ? 'New best!' : 'No piece fits'}</h3>
            <p>
              {w.score.toLocaleString('en')} points, {w.lines} lines opened with{' '}
              {w.laid} pieces.
            </p>
            <button className="primary" onClick={again}>
              Again <kbd>Space</kbd>
            </button>
          </>
        ) : undefined
      }
    >
      <div
        className="jaali"
        onContextMenu={(e) => {
          e.preventDefault();
          rotate();
        }}
        onWheel={(e) => Math.abs(e.deltaY) > 20 && rotate()}
      >
        <svg
          ref={board}
          viewBox="-0.35 -0.35 8.7 8.7"
          data-testid="jaali-board"
          data-laid={w.laid}
          data-over={w.over}
          role="img"
          aria-label={`Lattice window, ${w.grid.filter(Boolean).length} of 64 tiles filled`}
          onPointerDown={(e: PointerIn) => {
            if (e.button !== 0) return;
            const { cell } = spotOf(e);
            setAt(cell);
            put(cell);
          }}
          onPointerLeave={() => setShown(false)}
        >
          <rect
            x={-0.35}
            y={-0.35}
            width={8.7}
            height={8.7}
            rx={0.4}
            fill="#7d3a2a"
          />
          <rect x={-0.1} y={-0.1} width={8.2} height={8.2} fill="#0d1338" />
          {w.grid.map((_, i) => {
            const [cx, cy] = spot(i);
            return (
              <g key={i} transform={`translate(${cx} ${cy})`} opacity={0.5}>
                <rect
                  x={0.05}
                  y={0.05}
                  width={0.9}
                  height={0.9}
                  rx={0.1}
                  fill={
                    (cx < 4 ? cx : 7 - cx) % 2 === cy % 2
                      ? '#1b2660'
                      : '#202d6e'
                  }
                />
              </g>
            );
          })}
          {/* The mirror line of the glazed piece. */}
          <path
            d="M4 0 V8"
            stroke="#3cc4ca"
            strokeWidth={0.05}
            strokeDasharray="0.16 0.16"
            opacity={piece?.glazed ? 0.9 : 0.25}
          />
          {w.grid.map((tint, i) => {
            if (!tint) return null;
            const [cx, cy] = spot(i);
            return <TileAt key={i} x={cx} y={cy} tint={tint - 1} />;
          })}
          {light?.cells.map((i) => {
            const [cx, cy] = spot(i);
            return (
              <rect
                key={`${light.id}:${i}`}
                className="jaali__light"
                x={cx}
                y={cy}
                width={1}
                height={1}
                style={{ '--wait': `${(cx + cy) * 18}ms` } as CSSProperties}
              />
            );
          })}
          {piece &&
            shown &&
            !w.over &&
            [...over.own, ...(good ? over.mirror : [])].map((i, n) => {
              const [cx, cy] = spot(i);
              return (
                <TileAt
                  key={`g${i}`}
                  x={cx}
                  y={cy}
                  tint={piece.tint}
                  ghost={!good ? 'bad' : n < over.own.length ? 'own' : 'mirror'}
                />
              );
            })}
        </svg>
        <div className="jaali__hand">
          {w.hand.map((p, i) => {
            const [pw, ph] = p ? sizeOf(p.cells) : [1, 1];
            return (
              <button
                key={i}
                data-sound=""
                aria-label={
                  p
                    ? `Piece ${i + 1}, ${p.cells.length} tiles${p.glazed ? ', glazed' : ''}`
                    : `Piece ${i + 1}, laid`
                }
                aria-pressed={i === slot && Boolean(p)}
                disabled={!p}
                className={p?.glazed ? 'is-glazed' : undefined}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  pick(i);
                  drag.current = { x: e.clientX, y: e.clientY, far: false };
                }}
              >
                <kbd>{i + 1}</kbd>
                {p && (
                  <svg
                    viewBox={`${(pw - 5) / 2} ${(ph - 5) / 2} 5 5`}
                    aria-hidden
                  >
                    {p.cells.map(([cx, cy]) => (
                      <TileAt key={`${cx}:${cy}`} x={cx} y={cy} tint={p.tint} />
                    ))}
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </GameFrame>
  );
}
