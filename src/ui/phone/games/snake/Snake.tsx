import { useEffect, useRef, useState } from 'react';
import { prefersStill } from '../../../motion';
import { noise, tone, tune } from '../../sound';
import { GameFrame } from '../GameFrame';
import { fit, share, useFrames, useGameKeys, useKept, useManual } from '../kit';
import { useBest } from '../session-best';
import { CHAI_STEPS, COLS, newSnake, pace, ROWS, step, turn } from './rules';
import type { Cell, Way } from './rules';

interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const HOW = [
  'Turn with the arrow keys or W A S D. With the mouse: click where you want to go.',
  'Samosas give 1 point and make you longer. You get faster.',
  'Hot chai comes after every sixth samosa. Drink it fast for more points.',
  'Walls and your own tail end the game.',
];

export default function Snake() {
  const [snake, keep] = useKept('snake', () => newSnake());
  const manual = useManual('snake');
  const [paused, setPaused] = useState(snake.phase === 'on');
  const [, redraw] = useState(0);
  const [record, setRecord] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef({
    since: 0,
    crumbs: [] as Crumb[],
    bump: 0,
    still: prefersStill(),
  });
  const going = snake.phase === 'on' && !paused && !manual.reading;

  const again = () => {
    keep(newSnake());
    run.current.since = 0;
    setPaused(false);
    setRecord(false);
  };
  const steer = (way: Way) => {
    if (manual.reading || snake.phase === 'over') return;
    const turned = turn(snake, way);
    if (snake.phase === 'ready') {
      snake.phase = 'on';
      redraw((n) => n + 1);
    }
    if (paused) setPaused(false);
    if (turned) tone(300, { length: 0.05, gain: 0.03 });
  };
  useGameKeys(({ way, code, repeat }) => {
    if (manual.reading) return false;
    if (way) {
      if (!repeat) steer(way);
      return true;
    }
    if (code !== 'Space' && code !== 'Enter') return false;
    if (repeat) return true;
    if (snake.phase === 'over') again();
    else if (snake.phase === 'ready') steer(snake.way);
    else setPaused(!paused);
    return true;
  });
  // Another window on top: the snake waits.
  useEffect(() => {
    const away = () => setPaused(true);
    window.addEventListener('blur', away);
    return () => window.removeEventListener('blur', away);
  }, []);

  const splash = (at: Cell, color: string) => {
    if (run.current.still) return;
    for (let i = 0; i < 9; i += 1) {
      const a = Math.random() * Math.PI * 2,
        v = 2 + Math.random() * 4;
      run.current.crumbs.push({
        x: at[0] + 0.5,
        y: at[1] + 0.5,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1,
        color,
      });
    }
  };
  useFrames((now, dt) => {
    const r = run.current;
    if (going) {
      r.since += dt;
      const every = pace(snake.eaten);
      while (r.since >= every && snake.phase === 'on') {
        r.since -= every;
        const food = snake.food;
        const what = step(snake);
        if (what === 'ate') {
          splash(food, '#f2b45c');
          const n = snake.eaten % 5;
          tone(440 * Math.pow(1.122, n), { length: 0.09, gain: 0.09 });
          tone(880 * Math.pow(1.122, n), { at: 0.05, length: 0.1, gain: 0.06 });
          redraw((k) => k + 1);
        } else if (what === 'chai') {
          splash(snake.body[0]!, '#ffd9a0');
          tune([523, 659, 784], 0.06, { gain: 0.08 });
          redraw((k) => k + 1);
        } else if (what === 'over') {
          r.bump = 1;
          noise(220, { length: 0.25, gain: 0.35 });
          tone(196, { length: 0.4, to: 82, gain: 0.12 });
          setRecord(useBest.getState().report('snake', snake.score));
          redraw((k) => k + 1);
        }
      }
    }
    r.bump = Math.max(0, r.bump - dt * 3);
    for (const c of r.crumbs) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 9 * dt;
      c.life -= dt * 2.2;
    }
    if (r.crumbs.length) r.crumbs = r.crumbs.filter((c) => c.life > 0);
    if (canvas.current)
      draw(
        canvas.current,
        snake,
        r.still ? 1 : Math.min(1, r.since / pace(snake.eaten)),
        now / 1000,
        r.crumbs,
        r.still ? 0 : r.bump,
      );
  });

  return (
    <GameFrame
      id="snake"
      manual={manual}
      score={snake.score}
      middle={<small>Length {snake.body.length}</small>}
      how={HOW}
      keys={
        <>
          Arrows or WASD · <kbd>Space</kbd> pause
        </>
      }
      cover={
        snake.phase === 'over' ? (
          <>
            <h3>{record ? 'New best!' : 'Ouch!'}</h3>
            <p>
              {snake.score} {snake.score === 1 ? 'point' : 'points'},{' '}
              {snake.eaten} samosas, {snake.body.length} long.
            </p>
            <button className="primary" onClick={again}>
              Again <kbd>Space</kbd>
            </button>
          </>
        ) : paused && snake.phase === 'on' ? (
          <>
            <h3>Paused</h3>
            <button className="primary" onClick={() => setPaused(false)}>
              Go on <kbd>Space</kbd>
            </button>
          </>
        ) : snake.phase === 'ready' ? (
          <p className="phone-game__hint">Press an arrow to start</p>
        ) : undefined
      }
    >
      <canvas
        ref={canvas}
        style={{ aspectRatio: `${COLS} / ${ROWS}` }}
        data-testid="snake-board"
        data-phase={snake.phase}
        aria-label="Snake board"
        onPointerDown={(e) => {
          const { x, y } = share(e, e.currentTarget);
          const [hx, hy] = snake.body[0]!;
          const dx = x * COLS - hx - 0.5,
            dy = y * ROWS - hy - 0.5;
          // The bigger difference wins, unless the snake already runs along it.
          const flat = snake.way === 'left' || snake.way === 'right';
          steer(flat ? (dy > 0 ? 'down' : 'up') : dx > 0 ? 'right' : 'left');
        }}
      />
    </GameFrame>
  );
}

function draw(
  canvas: HTMLCanvasElement,
  s: ReturnType<typeof newSnake>,
  part: number,
  time: number,
  crumbs: readonly Crumb[],
  bump: number,
) {
  const { pen, width, height } = fit(canvas);
  const c = width / COLS;
  pen.fillStyle = '#7fae62';
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = '#87b76a';
  for (let y = 0; y < ROWS; y += 1)
    for (let x = y % 2; x < COLS; x += 2) pen.fillRect(x * c, y * c, c, c);
  pen.save();
  if (bump) pen.translate(Math.sin(bump * 40) * bump * 5, 0);

  // Food breathes a little, so the eye finds it.
  const breath = 1 + 0.06 * Math.sin(time * 5);
  samosa(pen, (s.food[0] + 0.5) * c, (s.food[1] + 0.55) * c, c * breath);
  if (s.chai) {
    const cold = s.chai.steps / CHAI_STEPS;
    const [x, y] = [(s.chai.at[0] + 0.5) * c, (s.chai.at[1] + 0.5) * c];
    pen.strokeStyle = '#fff';
    pen.lineWidth = c * 0.09;
    pen.beginPath();
    pen.arc(x, y, c * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cold);
    pen.stroke();
    chai(pen, x, y, c, time);
  }

  // The body slides from the last cells into the new ones.
  const at = (i: number): [number, number] => {
    const to = s.body[i]!,
      from = s.body[i + 1] ?? s.left;
    const t = s.phase === 'on' ? part : 1;
    return [
      (from[0] + (to[0] - from[0]) * t + 0.5) * c,
      (from[1] + (to[1] - from[1]) * t + 0.5) * c,
    ];
  };
  pen.lineJoin = pen.lineCap = 'round';
  const n = s.body.length;
  for (const [color, wide, down] of [
    ['#1e3a5a40', 0.78, 0.12],
    ['#23478f', 0.78, 0],
    ['#3f6fd0', 0.5, -0.04],
  ] as const) {
    pen.strokeStyle = color;
    pen.lineWidth = c * wide;
    pen.beginPath();
    const head = at(0);
    pen.moveTo(head[0], head[1] + down * c);
    // Corners stay on the cells; only both ends move.
    for (let i = 1; i < n; i += 1) {
      const cell = s.body[i]!;
      pen.lineTo((cell[0] + 0.5) * c, (cell[1] + 0.5 + down) * c);
    }
    const tail = at(n - 1);
    pen.lineTo(tail[0], tail[1] + down * c);
    pen.stroke();
  }
  // Head, eyes, and a tongue when food is near.
  const [hx, hy] = at(0);
  const turned = { right: 0, down: 1, left: 2, up: 3 }[s.way] * (Math.PI / 2);
  pen.translate(hx, hy);
  pen.rotate(turned);
  if (Math.hypot(s.food[0] - s.body[0]![0], s.food[1] - s.body[0]![1]) < 3.2) {
    pen.strokeStyle = '#d8344f';
    pen.lineWidth = c * 0.08;
    pen.beginPath();
    pen.moveTo(c * 0.4, 0);
    pen.lineTo(c * (0.68 + 0.08 * Math.sin(time * 22)), 0);
    pen.stroke();
  }
  pen.fillStyle = '#2c55a8';
  pen.beginPath();
  pen.ellipse(c * 0.05, 0, c * 0.5, c * 0.44, 0, 0, Math.PI * 2);
  pen.fill();
  for (const side of [-1, 1]) {
    pen.fillStyle = '#fff';
    pen.beginPath();
    pen.arc(c * 0.16, side * c * 0.22, c * 0.15, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = '#10182c';
    pen.beginPath();
    if (s.phase === 'over')
      pen.rect(c * 0.06, side * c * 0.22 - c * 0.02, c * 0.2, c * 0.04);
    else pen.arc(c * 0.21, side * c * 0.22, c * 0.08, 0, Math.PI * 2);
    pen.fill();
  }
  pen.restore();
  for (const k of crumbs) {
    pen.globalAlpha = k.life;
    pen.fillStyle = k.color;
    pen.fillRect(k.x * c - 2, k.y * c - 2, 4, 4);
  }
  pen.globalAlpha = 1;
}

function samosa(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
) {
  pen.fillStyle = '#1e3a1a40';
  pen.beginPath();
  pen.ellipse(x, y + c * 0.32, c * 0.4, c * 0.1, 0, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = '#e09a3c';
  pen.strokeStyle = '#9c5a17';
  pen.lineWidth = c * 0.06;
  pen.lineJoin = 'round';
  pen.beginPath();
  pen.moveTo(x, y - c * 0.42);
  pen.quadraticCurveTo(x + c * 0.3, y, x + c * 0.42, y + c * 0.3);
  pen.quadraticCurveTo(x, y + c * 0.42, x - c * 0.42, y + c * 0.3);
  pen.quadraticCurveTo(x - c * 0.3, y, x, y - c * 0.42);
  pen.fill();
  pen.stroke();
  pen.fillStyle = '#f7cd84';
  pen.beginPath();
  pen.ellipse(x - c * 0.08, y, c * 0.06, c * 0.16, 0.4, 0, Math.PI * 2);
  pen.fill();
}

function chai(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  time: number,
) {
  pen.strokeStyle = '#f3eee4';
  pen.lineWidth = c * 0.09;
  pen.beginPath();
  pen.arc(x + c * 0.26, y + c * 0.08, c * 0.13, 0, Math.PI * 2);
  pen.stroke();
  pen.fillStyle = '#f3eee4';
  pen.beginPath();
  pen.roundRect(x - c * 0.3, y - c * 0.14, c * 0.54, c * 0.46, c * 0.12);
  pen.fill();
  pen.fillStyle = '#b06a2c';
  pen.fillRect(x - c * 0.24, y - c * 0.12, c * 0.42, c * 0.09);
  pen.strokeStyle = '#ffffffb0';
  pen.lineWidth = c * 0.05;
  for (const side of [-0.12, 0.08]) {
    pen.beginPath();
    pen.moveTo(x + side * c, y - c * 0.2);
    pen.quadraticCurveTo(
      x + side * c + Math.sin(time * 4 + side * 9) * c * 0.12,
      y - c * 0.32,
      x + side * c,
      y - c * 0.44,
    );
    pen.stroke();
  }
}
