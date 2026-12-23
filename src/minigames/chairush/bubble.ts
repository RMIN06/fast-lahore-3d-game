import { FONT } from '../free/tag';
import { TEA_COLOR } from './stall';
import type { Customer, Food } from './rules';

// The card over a customer: what they want, what they have, how long they wait.

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** A food as a small picture, about 80 px wide, around (x, y). */
export function drawFood(
  c: CanvasRenderingContext2D,
  food: Food,
  x: number,
  y: number,
) {
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = '#2a1c14';
  if (food === 'samosa') {
    c.beginPath();
    c.moveTo(0, -30);
    c.quadraticCurveTo(26, -2, 36, 25);
    c.quadraticCurveTo(0, 34, -36, 25);
    c.quadraticCurveTo(-26, -2, 0, -30);
    c.fillStyle = '#d28b38';
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -28);
    c.quadraticCurveTo(4, 4, -6, 28);
    c.stroke();
  } else if (food === 'paratha') {
    c.beginPath();
    c.ellipse(0, 4, 38, 27, 0, 0, 7);
    c.fillStyle = '#e2b46c';
    c.fill();
    c.stroke();
    c.fillStyle = '#8f501f';
    for (const [a, b, r] of [
      [-18, -4, 5],
      [6, -8, 4],
      [20, 6, 5],
      [-4, 12, 5],
      [-22, 12, 3],
      [10, 20, 3],
    ] as const) {
      c.beginPath();
      c.arc(a, b, r, 0, 7);
      c.fill();
    }
  } else if (food === 'drink') {
    c.beginPath();
    c.moveTo(-6, -38);
    c.lineTo(6, -38);
    c.lineTo(6, -24);
    c.quadraticCurveTo(15, -16, 15, -4);
    c.lineTo(15, 32);
    c.lineTo(-15, 32);
    c.lineTo(-15, -4);
    c.quadraticCurveTo(-15, -16, -6, -24);
    c.closePath();
    c.fillStyle = '#b3201b';
    c.fill();
    c.stroke();
    c.fillStyle = '#f6f0e0';
    c.fillRect(-14, 2, 28, 15);
  } else {
    // A glass of tea; the saucer shows which.
    c.beginPath();
    c.ellipse(0, 30, 34, 7, 0, 0, 7);
    c.fillStyle = { chai: '#f2efe6', karak: '#c33a26', pheeki: '#3f8f5a' }[
      food
    ];
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-23, -28);
    c.lineTo(23, -28);
    c.lineTo(17, 27);
    c.lineTo(-17, 27);
    c.closePath();
    c.fillStyle = '#eef4f4';
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-21, -14);
    c.lineTo(21, -14);
    c.lineTo(16, 25);
    c.lineTo(-16, 25);
    c.closePath();
    c.fillStyle = hex(TEA_COLOR[food]);
    c.fill();
  }
  c.restore();
}

const WORD: Record<Food, string> = {
  chai: 'chai',
  karak: 'KARAK',
  pheeki: 'no sugar',
  samosa: 'samosa',
  paratha: 'paratha',
  drink: 'cold',
};

export const BUBBLE = { w: 320, h: 196 } as const;

/** Text of everything that is drawn, so the canvas is painted only on change. */
export const bubbleKey = (c: Customer, lit: boolean) =>
  [
    c.state,
    c.order.join(),
    c.given.join(),
    c.back,
    c.due,
    Math.ceil((c.patience / c.most) * 40),
    lit,
  ].join('|');

export function drawBubble(
  g: CanvasRenderingContext2D,
  c: Customer,
  lit: boolean,
) {
  const { w, h } = BUBBLE;
  const share = Math.max(0, c.patience / c.most);
  g.beginPath();
  g.roundRect(4, 4, w - 8, h - 26, 22);
  g.moveTo(w / 2 - 14, h - 22.5);
  g.lineTo(w / 2, h - 4);
  g.lineTo(w / 2 + 14, h - 22.5);
  g.fillStyle = lit ? '#fff1cf' : '#fdfbf5';
  g.fill();
  g.lineWidth = lit ? 6 : 3;
  g.strokeStyle = share < 0.3 ? '#c8321f' : lit ? '#e0962a' : '#2a3f9e';
  g.stroke();
  // The key that serves this place.
  g.beginPath();
  g.arc(32, 32, 20, 0, 7);
  g.fillStyle = '#0c1130';
  g.fill();
  g.fillStyle = '#ffc978';
  g.font = `700 27px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(c.place + 1), 32, 34);
  // Patience.
  g.beginPath();
  g.roundRect(62, 24, w - 84, 16, 8);
  g.fillStyle = '#d9d5c9';
  g.fill();
  if (share > 0.02) {
    g.beginPath();
    g.roundRect(62, 24, (w - 84) * share, 16, 8);
    g.fillStyle = share < 0.3 ? '#d3341f' : share < 0.6 ? '#e8a127' : '#3d9950';
    g.fill();
  }
  if (c.state === 'paying') {
    g.fillStyle = '#1c1a19';
    g.font = `600 30px ${FONT}`;
    g.fillText(`paid ${c.paid}, change`, w / 2, 74);
    g.font = `800 62px ${FONT}`;
    g.fillStyle = '#a03038';
    g.fillText(`${c.back} / ${c.due}`, w / 2, 130);
    return;
  }
  const n = c.order.length,
    step = Math.min(98, 290 / n);
  c.order.forEach((food, i) => {
    const x = w / 2 + (i - (n - 1) / 2) * step;
    g.globalAlpha = c.given[i] ? 0.3 : 1;
    drawFood(g, food, x, 92);
    g.fillStyle = '#1c1a19';
    g.font = `700 21px ${FONT}`;
    g.fillText(WORD[food], x, 150);
    g.globalAlpha = 1;
    if (c.given[i]) {
      g.beginPath();
      g.moveTo(x - 24, 92);
      g.lineTo(x - 6, 112);
      g.lineTo(x + 27, 70);
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.strokeStyle = '#2f8f46';
      g.stroke();
    }
  });
}

/** Round gauge: how far something is, when it is ready, when it burns. */
export function drawGauge(
  g: CanvasRenderingContext2D,
  size: number,
  now: number,
  ready: number,
  burnt: number,
  word: string,
) {
  const m = size / 2,
    r = m - 10,
    top = -Math.PI / 2;
  g.beginPath();
  g.arc(m, m, m - 3, 0, 7);
  g.fillStyle = '#0c1130e6';
  g.fill();
  const done = now >= ready;
  const share = done
    ? Math.min(1, (now - ready) / (burnt - ready))
    : Math.min(1, now / ready);
  g.lineWidth = 10;
  g.beginPath();
  g.arc(m, m, r, 0, 7);
  g.strokeStyle = done ? '#3d9950' : '#ffffff2e';
  g.stroke();
  if (share > 0) {
    g.beginPath();
    g.arc(m, m, r, top, top + share * Math.PI * 2);
    g.strokeStyle = done ? '#d3341f' : '#ffc978';
    g.stroke();
  }
  g.fillStyle = '#f3eee4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let s = 26;
  do g.font = `700 ${s}px ${FONT}`;
  while (g.measureText(word).width > r * 2 - 12 && (s -= 1) > 10);
  g.fillText(word, m, m + 2);
}
