import { SIGN, TEXT, paragraph } from '../kit/props';
import type { ProjectId } from './data';
import { look, PARTS } from './demos';

// What stands on the monitor of a table: four tiles, one for each part.

const TILE = ['#17324f', '#223a2f', '#40304f', '#4a3423'];

export function drawDemo(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  project: ProjectId,
  title: string,
  broken: ReadonlySet<string>,
  t: number,
): void {
  g.fillStyle = '#0a1226';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f3eee4';
  g.font = `700 ${h * 0.075}px ${SIGN}`;
  g.textBaseline = 'middle';
  g.fillText(title, w * 0.03, h * 0.065);
  g.textAlign = 'right';
  g.font = `500 ${h * 0.042}px ${TEXT}`;
  g.fillStyle = '#8fa0c8';
  g.fillText('live', w * 0.97, h * 0.068);
  g.beginPath();
  g.arc(w * 0.905, h * 0.068, h * 0.012, 0, 7);
  g.fillStyle = Math.floor(t * 1.5) % 2 ? '#ff6b5e' : '#7a3a38';
  g.fill();
  g.textAlign = 'left';
  const top = h * 0.13,
    gap = w * 0.02;
  const tw = (w - gap * 3) / 2,
    th = (h - top - gap * 2) / 2;
  PARTS[project].forEach((part, i) => {
    const x = gap + (i % 2) * (tw + gap),
      y = top + Math.floor(i / 2) * (th + gap);
    const v = look(project, part.id, broken.has(part.id), t);
    g.fillStyle = TILE[i]!;
    g.beginPath();
    g.roundRect(x, y, tw, th, 10);
    g.fill();
    g.fillStyle = '#c3cce6';
    g.font = `600 ${h * 0.05}px ${SIGN}`;
    g.fillText(part.title, x + tw * 0.06, y + th * 0.16);
    g.fillStyle = '#ffffff';
    g.font = `700 ${h * 0.115}px ${SIGN}`;
    g.fillText(v.big, x + tw * 0.06, y + th * 0.47, tw * 0.88);
    g.fillStyle = '#c3cce6';
    g.font = `400 ${h * 0.042}px ${TEXT}`;
    paragraph(g, v.small, x + tw * 0.06, y + th * 0.75, tw * 0.88, h * 0.052);
  });
}

/** The poster behind a table. */
export function drawPoster(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  line: string,
  points: readonly string[],
  color: string,
): void {
  g.fillStyle = '#f5f1e6';
  g.fillRect(0, 0, w, h);
  g.fillStyle = color;
  g.fillRect(0, 0, w, h * 0.3);
  g.fillStyle = '#ffffff';
  g.textBaseline = 'alphabetic';
  g.font = `700 ${h * 0.105}px ${SIGN}`;
  g.fillText(title, w * 0.07, h * 0.19, w * 0.86);
  g.fillStyle = '#20264a';
  g.font = `600 ${h * 0.047}px ${TEXT}`;
  const y = paragraph(g, line, w * 0.07, h * 0.39, w * 0.86, h * 0.06);
  // A row of rising blocks: every poster has a graph.
  points.forEach((p, i) => {
    const top = y + h * 0.03 + i * h * 0.095;
    g.fillStyle = color;
    g.beginPath();
    g.arc(w * 0.1, top - h * 0.014, h * 0.016, 0, 7);
    g.fill();
    g.fillStyle = '#3a4068';
    g.font = `500 ${h * 0.04}px ${TEXT}`;
    g.fillText(p, w * 0.16, top, w * 0.78);
  });
  for (let i = 0; i < 7; i += 1) {
    const bar = h * (0.03 + 0.012 * i + 0.02 * ((i * 5) % 3));
    g.fillStyle = i === 6 ? color : '#c9c4b4';
    g.fillRect(w * (0.07 + i * 0.09), h * 0.95 - bar, w * 0.06, bar);
  }
}
