import {
  circle,
  clear,
  glow,
  ink,
  line,
  mix,
  shade,
  shape,
  wash,
} from './paint';
import type { C } from './paint';
import { chance, loop } from './time';

// The ground behind everything: sky, meadow, room, table top. Each fills the
// whole stage, so it comes first in `draw`.

export type Hour = 'day' | 'evening' | 'night' | 'rain' | 'fog';
const SKY: Record<Hour, readonly [top: string, low: string]> = {
  day: ['#7cc4e8', '#e4f3ea'],
  evening: ['#5a5fae', '#ffbf86'],
  night: ['#111a45', '#35447f'],
  rain: ['#5d7290', '#b3c2cc'],
  fog: ['#bcc6c9', '#e2e4dc'],
};
/** Sky down to `horizon` with sun, moon, stars and clouds that drift with `t`. */
export function sky(c: C, hour: Hour = 'day', t = 0, horizon = 400): void {
  const [top, low] = SKY[hour];
  wash(c, 0, 0, 960, horizon + 2, top, low);
  if (hour === 'day' || hour === 'evening') {
    const x = hour === 'day' ? 800 : 720,
      y = hour === 'day' ? 84 : horizon - 74,
      color = hour === 'day' ? '#fff3b8' : '#ffd98f';
    glow(c, x, y, 190, color, 0.75);
    circle(c, x, y, 38, color);
  }
  if (hour === 'night') {
    for (let i = 0; i < 60; i += 1) {
      const y = chance(i + 100) * (horizon - 60);
      c.fillStyle = `rgba(255,250,224,${0.35 + 0.5 * Math.abs(Math.sin(t * 1.4 + i * 2.4))})`;
      const s = 1 + 1.6 * chance(i + 200);
      c.fillRect(chance(i) * 960, y, s, s);
    }
    glow(c, 800, 90, 150, '#dfe6ff', 0.45);
    circle(c, 800, 90, 32, '#f6f1da');
    circle(c, 787, 82, 28, mix(top, low, 0.22));
  }
  if (hour !== 'night' && hour !== 'fog')
    for (let i = 0; i < 4; i += 1) {
      const x = ((chance(i + 5) * 1200 + t * (5 + i * 2)) % 1200) - 120,
        y = 46 + chance(i + 11) * horizon * 0.34;
      cloud(
        c,
        x,
        y,
        34 + chance(i + 17) * 26,
        hour === 'rain' ? '#8c9bb0' : '#fffdf4',
        hour === 'evening' ? 0.5 : 0.85,
      );
    }
}
export function cloud(
  c: C,
  x: number,
  y: number,
  r: number,
  color = '#fffdf4',
  alpha = 0.9,
): void {
  c.fillStyle = clear(color, alpha);
  c.beginPath();
  for (const [a, b, s] of [
    [-1.3, 0.2, 0.6],
    [-0.5, -0.25, 0.85],
    [0.5, -0.1, 0.75],
    [1.3, 0.25, 0.5],
  ] as const) {
    c.moveTo(x + (a + s) * r, y + b * r);
    c.arc(x + a * r, y + b * r, s * r, 0, Math.PI * 2);
  }
  c.rect(x - 1.5 * r, y + r * 0.1, r * 3, r * 0.62);
  c.fill();
}
/** Ground from `horizon` to the lower edge, with soft patches. */
export function land(c: C, horizon = 400, color: string = ink.grass): void {
  wash(
    c,
    0,
    horizon,
    960,
    540 - horizon,
    shade(color, 0.1),
    shade(color, -0.16),
  );
  c.fillStyle = clear(shade(color, -0.2), 0.35);
  for (let i = 0; i < 16; i += 1) {
    const y = horizon + 14 + chance(i + 31) * (520 - horizon);
    c.beginPath();
    c.ellipse(
      chance(i) * 960,
      y,
      26 + (y - horizon) * 0.3,
      3 + (y - horizon) * 0.025,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
}
/** A row of low hills or bushes on the horizon. */
export function hills(
  c: C,
  horizon: number,
  color: string,
  seed = 0,
  high = 46,
): void {
  c.beginPath();
  c.moveTo(0, horizon + 2);
  for (let i = 0; i <= 12; i += 1) {
    const x = i * 80;
    c.quadraticCurveTo(
      x - 40,
      horizon - high * (0.45 + 0.75 * chance(i + seed)),
      x,
      horizon - high * 0.3 * chance(i + seed + 40),
    );
  }
  c.lineTo(960, horizon + 2);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
/** Rain in front of everything. `heavy` 0..1. */
export function rain(c: C, t: number, heavy = 0.7): void {
  c.beginPath();
  const n = Math.round(110 * heavy);
  for (let i = 0; i < n; i += 1) {
    const k = loop(t * (1.3 + chance(i) * 0.6) + chance(i + 40), 1),
      x = chance(i + 80) * 1060 - k * 70,
      y = k * 600 - 40;
    c.moveTo(x, y);
    c.lineTo(x - 5, y + 24);
  }
  c.strokeStyle = 'rgba(226,240,255,.55)';
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.stroke();
}
/** Mist over the picture, thicker below. */
export function mist(c: C, t: number, thick = 0.7): void {
  for (let i = 0; i < 9; i += 1) {
    const x = ((chance(i) * 1300 + t * (8 + 10 * chance(i + 9))) % 1300) - 170,
      y = 180 + chance(i + 20) * 330;
    c.fillStyle = `rgba(232,236,232,${0.24 * thick})`;
    c.beginPath();
    c.ellipse(x, y, 250, 46, 0, 0, Math.PI * 2);
    c.fill();
  }
}
/** A room: wall, skirting and tiled floor from `floor` px down. */
export function room(
  c: C,
  how: {
    wall?: string;
    tiles?: string;
    floor?: number;
    window?: boolean;
    board?: boolean;
  } = {},
): void {
  const { wall = '#f0e2c4', tiles = '#c9a27a', floor = 390 } = how;
  wash(c, 0, 0, 960, floor, shade(wall, 0.2), wall);
  wash(c, 0, floor, 960, 540 - floor, shade(tiles, -0.12), shade(tiles, 0.12));
  c.strokeStyle = clear(shade(tiles, -0.4), 0.35);
  c.lineWidth = 1.6;
  c.beginPath();
  for (let i = -12; i <= 12; i += 1) {
    c.moveTo(480 + i * 62, floor);
    c.lineTo(480 + i * 170, 540);
  }
  for (let i = 1; i < 6; i += 1) {
    const y = floor + (540 - floor) * (i / 5.6) ** 1.6;
    c.moveTo(0, y);
    c.lineTo(960, y);
  }
  c.stroke();
  c.fillStyle = shade(wall, -0.32);
  c.fillRect(0, floor - 13, 960, 13);
  c.fillStyle = shade(wall, -0.16);
  c.fillRect(0, floor - 13, 960, 4);
  if (how.window) {
    c.fillStyle = shade(wall, -0.3);
    c.fillRect(706, 62, 188, 174);
    wash(c, 716, 72, 168, 154, '#9fd6ec', '#e8f5e6');
    c.save();
    c.beginPath();
    c.rect(716, 72, 168, 154);
    c.clip();
    circle(c, 742, 236, 40, '#6fae6a');
    circle(c, 800, 246, 52, '#5c9c5b');
    c.restore();
    line(c, 800, 72, 800, 226, shade(wall, -0.3), 7);
    line(c, 716, 146, 884, 146, shade(wall, -0.3), 5);
    // Its light on the wall and the floor.
    shape(
      c,
      [
        [706, floor],
        [894, floor],
        [810, 540],
        [560, 540],
      ],
      'rgba(255,248,214,.2)',
    );
  }
  if (how.board) {
    c.fillStyle = '#8a5a3b';
    c.fillRect(216, 48, 392, 186);
    c.fillStyle = '#2f5a4c';
    c.fillRect(226, 58, 372, 166);
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.fillRect(226, 58, 372, 60);
    c.fillStyle = '#b9804f';
    c.fillRect(210, 232, 404, 9);
  }
}
/** The top of a table, close up: for boards, papers, hands. */
export function tableTop(c: C, color = '#b67c4b'): void {
  wash(c, 0, 0, 960, 540, shade(color, 0.12), shade(color, -0.12));
  c.lineWidth = 2;
  for (let i = 0; i < 26; i += 1) {
    const y = i * 22 + chance(i) * 12,
      x = chance(i + 50) * 500 - 100,
      w = 300 + chance(i + 90) * 620;
    c.strokeStyle = clear(shade(color, i % 2 ? -0.3 : 0.25), 0.3);
    c.beginPath();
    c.moveTo(x, y);
    c.bezierCurveTo(x + w * 0.3, y + 7, x + w * 0.7, y - 7, x + w, y + 2);
    c.stroke();
  }
}
/** Darkens everything but a soft round spot: "look here". */
export function spotlight(
  c: C,
  x: number,
  y: number,
  r: number,
  dark = 0.55,
): void {
  if (dark <= 0) return;
  const g = c.createRadialGradient(x, y, r * 0.72, x, y, r * 1.12);
  g.addColorStop(0, 'rgba(10,14,40,0)');
  g.addColorStop(1, `rgba(10,14,40,${dark})`);
  c.fillStyle = g;
  c.fillRect(-60, -60, 1080, 660);
}
