import { COLORS, RING_CELLS, SAFE, turnCell } from './rules';
import type { Cell, Seat } from './rules';

// The printed sheet of the ludo board, drawn once on a canvas (own work): the
// board everybody in Pakistan grew up with, in four colours on white.

/** Printing inks, and the same colours for tokens and the score panel. */
export const INK: Record<(typeof COLORS)[number], string> = {
  red: '#d01f2b',
  green: '#12914a',
  yellow: '#f4bd0f',
  blue: '#1b57bd',
};
const DARK: typeof INK = {
  red: '#8e1019',
  green: '#0a5f30',
  yellow: '#b07f00',
  blue: '#0f3680',
};
const PAPER = '#fbf7ec',
  LINE = '#23201d';

/** Share of the board's width that is border, on each side. */
export const BORDER = 0.024;

export function drawPrint(size: number): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const edge = size * BORDER,
    cell = (size - edge * 2) / 15,
    line = size / 680;
  const at = (v: number) => edge + v * cell;

  c.fillStyle = '#1c2344';
  c.fillRect(0, 0, size, size);
  c.strokeStyle = '#d9b45a';
  c.lineWidth = line * 1.2;
  c.strokeRect(edge * 0.45, edge * 0.45, size - edge * 0.9, size - edge * 0.9);
  c.fillStyle = PAPER;
  c.fillRect(edge, edge, size - edge * 2, size - edge * 2);
  c.lineJoin = 'round';

  const path = (points: (readonly [number, number])[]) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  };
  const star = (
    x: number,
    y: number,
    r: number,
    inner: number,
    points: number,
    turn = -Math.PI / 2,
  ) =>
    path(
      Array.from({ length: points * 2 }, (_, i) => {
        const a = turn + (i * Math.PI) / points,
          d = i % 2 ? r * inner : r;
        return [x + Math.cos(a) * d, y + Math.sin(a) * d] as const;
      }),
    );
  const disc = (x: number, y: number, r: number) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  };
  const box = ([col, row]: Cell, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(at(col), at(row), cell, cell);
    c.strokeStyle = LINE;
    c.lineWidth = line;
    c.strokeRect(at(col), at(row), cell, cell);
  };

  // The ring, then each player's own column and start square.
  for (const cellAt of RING_CELLS) box(cellAt, PAPER);
  ([0, 1, 2, 3] as Seat[]).forEach((seat) => {
    const ink = INK[COLORS[seat]!];
    for (let k = 0; k < 5; k += 1) box(turnCell([7, 13 - k], seat), ink);
    box(RING_CELLS[seat * 13]!, ink);
  });

  // Safe squares: stars. On the start squares an arrow shows the way.
  SAFE.forEach((square) => {
    const [col, row] = RING_CELLS[square]!,
      x = at(col + 0.5),
      y = at(row + 0.5);
    if (square % 13) {
      star(x, y, cell * 0.4, 0.42, 5);
      c.fillStyle = '#e9e2cf';
      c.fill();
      c.strokeStyle = '#6b655b';
      c.lineWidth = line * 1.5;
      c.stroke();
    } else {
      const seat = square / 13;
      c.save();
      c.translate(x, y);
      c.rotate((seat * Math.PI) / 2);
      c.fillStyle = '#ffffffe8';
      path(
        [
          [0, -0.32],
          [0.27, 0.0],
          [0.1, 0.0],
          [0.1, 0.31],
          [-0.1, 0.31],
          [-0.1, 0.0],
          [-0.27, 0.0],
        ].map(([a, b]) => [a! * cell, b! * cell] as const),
      );
      c.fill();
      c.restore();
    }
  });

  // Yards: a coloured frame with tile stars, a white court and four seats.
  ([0, 1, 2, 3] as Seat[]).forEach((seat) => {
    const name = COLORS[seat]!;
    c.save();
    c.translate(size / 2, size / 2);
    c.rotate((seat * Math.PI) / 2);
    c.translate(-size / 2, -size / 2);
    const x = at(0),
      y = at(9),
      w = cell * 6;
    c.fillStyle = INK[name];
    c.fillRect(x, y, w, w);
    // Little eight-pointed stars, as on glazed tiles.
    c.fillStyle = DARK[name];
    c.globalAlpha = 0.5;
    for (let i = 0; i < 12; i += 1)
      for (let j = 0; j < 12; j += 1) {
        if (i > 0 && i < 11 && j > 0 && j < 11) continue;
        star(
          x + (i + 0.5) * (w / 12),
          y + (j + 0.5) * (w / 12),
          cell * 0.17,
          0.62,
          8,
        );
        c.fill();
      }
    c.globalAlpha = 1;
    const inset = cell * 0.95,
      court = w - inset * 2;
    c.beginPath();
    c.roundRect(x + inset, y + inset, court, court, cell * 0.5);
    c.fillStyle = PAPER;
    c.fill();
    c.strokeStyle = DARK[name];
    c.lineWidth = line * 2.4;
    c.stroke();
    for (const [i, j] of [
      [2, 11],
      [4, 11],
      [2, 13],
      [4, 13],
    ] as const) {
      disc(at(i), at(j), cell * 0.62);
      c.fillStyle = INK[name];
      c.fill();
      c.lineWidth = line * 1.6;
      c.strokeStyle = LINE;
      c.stroke();
      disc(at(i), at(j), cell * 0.43);
      c.fillStyle = PAPER;
      c.fill();
      c.stroke();
    }
    c.strokeStyle = LINE;
    c.lineWidth = line * 1.8;
    c.strokeRect(x, y, w, w);
    // Home: this side's triangle.
    path([
      [size / 2, size / 2],
      [at(6), at(9)],
      [at(9), at(9)],
    ]);
    c.fillStyle = INK[name];
    c.fill();
    c.strokeStyle = PAPER;
    c.lineWidth = line * 2.6;
    c.stroke();
    c.restore();
  });
  c.strokeStyle = LINE;
  c.lineWidth = line * 1.8;
  c.strokeRect(at(6), at(6), cell * 3, cell * 3);
  star(size / 2, size / 2, cell * 0.34, 0.55, 8, 0);
  c.fillStyle = PAPER;
  c.fill();
  c.strokeStyle = LINE;
  c.lineWidth = line;
  c.stroke();
  return canvas;
}
