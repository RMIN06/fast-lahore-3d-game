import { useEffect, useRef, useState } from 'react';
import { playSound } from '../../../../systems/audio-events';
import { prefersStill } from '../../../motion';
import { noise, tone, tune } from '../../sound';
import { GameFrame } from '../GameFrame';
import { fit, share, useFrames, useGameKeys, useKept, useManual } from '../kit';
import { useBest } from '../session-best';
import {
  BALLS,
  ballsLeft,
  bowl,
  BOUNCE,
  count,
  newMatch,
  nextOver,
  OVERS,
  overOf,
  RELEASE,
  resolve,
  ruleOf,
  ruleText,
  TEAMS,
  verdict,
  WICKETS,
} from './rules';
import type { Match, Outcome, Shot } from './rules';
import { draw, shotAt, street, SWING } from './scene';
import type { Hit, Scene } from './scene';

const HOW = [
  'Chase the target in three overs. Three wickets and you are all out.',
  'Along the ground: A / D or left / right. S or down blocks.',
  'In the air: W or up goes straight, Q and E over the houses. Risky, but six!',
  'Mouse: click where the ball should go. High is in the air, low is on the ground.',
  'Read it: the red tape leans to the side the ball will move. A lazy run-up is a slower ball.',
  'Leave the wide ones alone. Every over has its own house rule.',
];
const SHOTS: Record<string, Shot | undefined> = {
  KeyQ: 'loft-left',
  KeyE: 'loft-right',
};
/** Over, wicket and boundary on the little scoreboard. */
const chip = (b: string) =>
  b === 'W' ? 'is-out' : Number(b) >= 4 ? 'is-big' : undefined;

function settle(m: Match): void {
  if (
    m.state === 'on' &&
    m.over.length &&
    m.balls === (m.overs.length + 1) * BALLS
  )
    nextOver(m);
}

const nextBall = (match: Match): Scene => {
  const ball = bowl(match.number);
  const rule = ruleOf(match);
  return {
    phase: 'walk',
    t: 0,
    runUp: ball.slower ? 1.5 : 1.12,
    ball,
    shot: undefined,
    swing: undefined,
    hit: undefined,
    bowled: false,
    ring: match.number === 0,
    aim: undefined,
    aunty: rule.id === 'aunty' ? rule.side : undefined,
    double: rule.id === 'double' ? rule.side : undefined,
    shake: 0,
  };
};

/** The way the ball takes in the picture. */
function flight(o: Outcome): Hit | undefined {
  if (!o.hit) return undefined;
  const { side, air, power } = o.hit;
  const s = side === 'left' ? -1 : side === 'right' ? 1 : 0;
  const base = o.runs >= 4 || (o.out && /house/.test(o.text));
  const over = air && base && !/Four/.test(o.text);
  if (/behind|Edged/.test(o.text))
    return { side, air: o.out, far: -2, high: 0.5, x: 0.9, caught: false };
  const far = over ? 34 : base ? 26.6 : 3 + power * 17;
  return {
    side,
    air,
    far,
    high: air ? (over ? 9 : 3 + power * 3.5) : 0,
    x: over
      ? s * 13 + (s ? 0 : 1.5)
      : s * Math.min(3.9, 1 + far * 0.2) + (s ? 0 : 0.6),
    caught: o.out && air,
  };
}

export default function TapeBall() {
  const [match, keep] = useKept('tapeball', () => newMatch());
  // Put away right after the last ball of an over: turn that page first.
  useState(() => settle(match));
  const manual = useManual('tapeball');
  /** The page between overs and matches. */
  const [card, setCard] = useState<'over' | 'end' | undefined>(() =>
    match.state !== 'on' ? 'end' : match.over.length ? undefined : 'over',
  );
  const [paused, setPaused] = useState(() => match.over.length > 0);
  const [said, setSaid] = useState<{ id: number; o: Outcome }>();
  const [record, setRecord] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>();
  const live = useRef<Scene>();
  live.current ??= nextBall(match);
  const run = useRef({
    pressed: 0,
    outcome: undefined as Outcome | undefined,
    bounced: false,
    steps: 0,
    still: prefersStill(),
    aim: undefined as Shot | undefined,
    said: 0,
  });
  const waiting = manual.reading || paused || Boolean(card);

  const next = (m: Match) => {
    setSaid(undefined);
    live.current = nextBall(m);
    live.current.aim = run.current.aim;
    run.current.outcome = undefined;
    run.current.bounced = false;
  };
  const go = () => {
    if (card === 'end') {
      const won = match.state === 'won';
      const m = won ? newMatch(match.number + 1, match.total) : newMatch();
      keep(m);
      next(m);
      setRecord(false);
      setCard('over');
      return;
    }
    if (card === 'over') {
      setCard(undefined);
      next(match);
      return;
    }
    if (paused) {
      setPaused(false);
      // The ball that was in the air is bowled again; one that is over is not.
      if (live.current?.phase !== 'after') next(match);
    }
  };
  const play = (shot: Shot, time: number) => {
    const s = live.current!;
    if (waiting || s.phase !== 'flight' || s.swing !== undefined) return;
    // Keys pressed between two pictures count from when they were pressed.
    const late = Math.max(0, Math.min(0.05, (performance.now() - time) / 1000));
    s.shot = shot;
    s.swing = late;
    run.current.pressed = s.t - late;
    noise(900, { length: 0.12, gain: 0.06, to: 300 });
  };
  useGameKeys(({ way, code, repeat, shift, time }) => {
    if (manual.reading) return false;
    if (waiting && (code === 'Space' || code === 'Enter')) {
      if (!repeat) go();
      return true;
    }
    if (code === 'Space' && !repeat) {
      setPaused(true);
      return true;
    }
    const shot: Shot | undefined =
      SHOTS[code] ??
      (way === 'up'
        ? 'loft-straight'
        : way === 'down'
          ? 'block'
          : way && (`${shift ? 'loft' : 'ground'}-${way}` as Shot));
    if (!shot) return false;
    if (!repeat) play(shot, time);
    return true;
  });
  useEffect(() => {
    const away = () => setPaused(true);
    window.addEventListener('blur', away);
    return () => window.removeEventListener('blur', away);
  }, []);

  const finish = (s: Scene, o: Outcome) => {
    const r = run.current;
    r.outcome = o;
    s.phase = 'after';
    s.t = 0;
    s.hit = flight(o);
    s.bowled = /Bowled/.test(o.text);
    if (s.hit) {
      const strong = o.hit!.power;
      if (/Edged|behind/.test(o.text)) playSound('cricket-edge');
      else playSound('cricket-bat', { strength: 0.35 + 0.6 * strong });
      tone(130 + 90 * strong, { length: 0.09, gain: 0.12 });
      if (!r.still && o.runs >= 4) s.shake = 1;
    }
    if (s.bowled) playSound('cricket-stumps', { strength: 0.8 });
    if (o.out && s.hit?.caught) playSound('ball-catch', { delay: 1.2 });
    if (o.runs >= 4) {
      playSound('applause', { delay: 0.5, strength: 0.55 });
      tune([523, 659, 784, 1047].slice(0, o.runs >= 6 ? 4 : 3), 0.08, {
        at: 0.25,
        gain: 0.07,
      });
    } else if (o.out)
      tone(247, { at: s.hit ? 1.2 : 0.2, length: 0.5, to: 110, gain: 0.1 });
    // Counted at once, told when the ball has come down.
    const m = { ...match, over: [...match.over], overs: [...match.overs] };
    const over = count(m, o);
    const due = !s.hit
      ? 0.1
      : s.hit.caught || /Dropped/.test(o.text)
        ? 1.2
        : o.runs >= 4
          ? 0.55
          : 0.4;
    book.current = { m, o, over, due, told: false };
  };
  const tell = () => {
    const b = book.current;
    if (!b || b.told) return;
    b.told = true;
    run.current.said += 1;
    setSaid({ id: run.current.said, o: b.o });
    keep(b.m);
    const won = b.m.number + (b.m.state === 'won' ? 1 : 0);
    const best = useBest
      .getState()
      .report(
        'tapeball',
        b.m.total,
        `${b.m.total} runs${won ? `, ${won} won` : ''}`,
      );
    if (best) setRecord(true);
  };
  const book = useRef<{
    m: Match;
    o: Outcome;
    over: boolean;
    /** Seconds after the ball met the bat (or did not). */
    due: number;
    told: boolean;
  }>();
  // The phone goes away while the ball is in the air: it counts all the same.
  useEffect(
    () => () => {
      if (book.current && !book.current.told) keep(book.current.m);
    },
    [keep],
  );

  useFrames((_, dt) => {
    const s = live.current!,
      r = run.current;
    if (!waiting) {
      s.t += dt;
      if (s.swing !== undefined) s.swing += dt;
      s.shake = Math.max(0, s.shake - dt * 3);
      if (s.phase === 'walk' && s.t > 0.55) {
        s.phase = 'run';
        s.t = 0;
      } else if (s.phase === 'run') {
        const step = Math.floor((s.t / s.runUp) * 8);
        if (step !== r.steps) {
          r.steps = step;
          noise(240, { length: 0.04, gain: 0.05 + 0.008 * step });
        }
        if (s.t >= s.runUp) {
          s.phase = 'flight';
          s.t = 0;
          noise(1200, { length: 0.09, gain: 0.07, to: 500 });
        }
      } else if (s.phase === 'flight') {
        const { ball } = s;
        if (
          !r.bounced &&
          s.t / ball.time >= 1 - BOUNCE[ball.length] / RELEASE.z
        ) {
          r.bounced = true;
          playSound('ball-bounce', {
            ball: 'tape',
            surface: 'concrete',
            strength: 0.5,
          });
        }
        const error =
          s.swing === undefined ? undefined : r.pressed + SWING - ball.time;
        const meets = Math.max(ball.time, r.pressed + SWING);
        // A little late is still possible; after that the ball is through.
        if (error === undefined ? s.t >= ball.time + 0.13 : s.t >= meets)
          finish(
            s,
            resolve(ball, s.shot, error, ruleOf(match), match.balls % BALLS),
          );
      } else if (s.phase === 'after' && s.t > (book.current?.due ?? 0)) tell();
      if (s.phase === 'after' && s.t > (s.hit ? 2.2 : 1.35)) {
        const { m, over } = book.current ?? { m: match, over: false };
        book.current = undefined;
        if (m.state !== 'on') {
          setCard('end');
          if (m.state === 'won') {
            playSound('applause', { strength: 0.9 });
            tune([523, 659, 784, 1047, 1319], 0.1, { gain: 0.08 });
          }
        } else {
          if (over) {
            const page = { ...m, overs: [...m.overs] };
            nextOver(page);
            keep(page);
            setCard('over');
            next(page);
          } else next(m);
        }
        return;
      }
    }
    const c = canvas.current;
    if (!c) return;
    const view = fit(c);
    let b = back.current;
    if (!b || b.width !== c.width || b.height !== c.height) {
      b = back.current = document.createElement('canvas');
      b.width = c.width;
      b.height = c.height;
      const pen = b.getContext('2d')!;
      pen.scale(c.width / view.width, c.height / view.height);
      street({ pen, w: view.width, h: view.height });
    }
    draw({ pen: view.pen, w: view.width, h: view.height }, b, s);
  });

  const { state } = match;
  const over = overOf(match);
  const left = ballsLeft(match);
  const need = Math.max(0, match.target - match.runs);
  const lastOver = match.overs.at(-1);
  return (
    <GameFrame
      id="tapeball"
      manual={manual}
      score={`${match.runs}/${match.wickets}`}
      label={`v ${TEAMS[match.number % TEAMS.length]!}`}
      middle={
        <span className="tapeball__need">
          <b>{need}</b> from <b>{left}</b>
        </span>
      }
      how={HOW}
      keys={
        <>
          <kbd>A</kbd>
          <kbd>D</kbd> ground <kbd>Q</kbd>
          <kbd>W</kbd>
          <kbd>E</kbd> air <kbd>S</kbd> block
        </>
      }
      cover={
        card === 'over' ? (
          <>
            {lastOver !== undefined && (
              <p>
                End of the over: {lastOver} {lastOver === 1 ? 'run' : 'runs'}.
              </p>
            )}
            <h3>
              Over {over + 1} of {OVERS}
            </h3>
            <p>
              You need {need} from {left} balls. {WICKETS - match.wickets}{' '}
              {WICKETS - match.wickets === 1 ? 'wicket' : 'wickets'} left.
            </p>
            <p className="tapeball__rule">
              <strong>House rule</strong>
              {ruleText(ruleOf(match))}
            </p>
            <button className="primary" onClick={go}>
              Take guard <kbd>Space</kbd>
            </button>
          </>
        ) : card === 'end' ? (
          <>
            <h3>{state === 'won' ? 'You won!' : 'They won'}</h3>
            <p>
              {verdict(match)}. {match.runs}/{match.wickets}, target{' '}
              {match.target}.
            </p>
            <p>
              {record && 'New best: '}
              {match.total} runs in this street tour.
            </p>
            <button className="primary" onClick={go}>
              {state === 'won'
                ? `Next: ${TEAMS[(match.number + 1) % TEAMS.length]!}`
                : 'New tour'}{' '}
              <kbd>Space</kbd>
            </button>
          </>
        ) : paused ? (
          <>
            <h3>Paused</h3>
            <p>
              You need {need} from {left} balls.
            </p>
            <button className="primary" onClick={go}>
              Go on <kbd>Space</kbd>
            </button>
          </>
        ) : undefined
      }
    >
      <canvas
        ref={canvas}
        className="tapeball"
        data-testid="tapeball-board"
        data-balls={match.balls}
        data-runs={match.runs}
        data-state={card ?? (paused ? 'paused' : state)}
        aria-label={`Tape-ball. ${need} runs needed from ${left} balls.`}
        onPointerMove={(e) => {
          const { x, y } = share(e, e.currentTarget);
          run.current.aim = live.current!.aim = shotAt(x, y);
        }}
        onPointerLeave={() => {
          run.current.aim = live.current!.aim = undefined;
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const { x, y } = share(e, e.currentTarget);
          play(shotAt(x, y), e.timeStamp || performance.now());
        }}
      />
      <ol className="tapeball__over" aria-label="This over">
        {match.over.map((b, i) => (
          <li key={i} className={chip(b)}>
            {b}
          </li>
        ))}
      </ol>
      {said && !card && (
        <p
          key={said.id}
          className={`tapeball__call${said.o.out ? ' is-out' : said.o.runs >= 4 ? ' is-big' : ''}`}
          role="status"
        >
          {said.o.text}
          {said.o.note && <small>{said.o.note}</small>}
        </p>
      )}
    </GameFrame>
  );
}
