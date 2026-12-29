import { useEffect, useRef } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import type { ClassroomHud, Card } from '../minigames/classroom/hud';
import type { MiniGameId } from '../minigames/schema';
import { useMiniGameStore } from '../state/minigame-store';
import { Keycaps } from './Keycaps';
import { KeysBar } from './KeysBar';
import type { KeyLine } from './keys-parse';
import './class-hud.css';

// Screen of the classroom games: a report card, chalk-dust captions and one
// meter that matters. Loaded with the first classroom game.

const share = (v: number) =>
  ({ '--share': Math.min(1, Math.max(0, v)).toFixed(3) }) as CSSProperties;

const NO_KEYS: readonly KeyLine[] = [];

export default function ClassHud({
  id,
  title,
  score,
  status,
  hud,
  keys,
  help,
}: {
  id: MiniGameId;
  title: string;
  score: string;
  status: string;
  hud: ClassroomHud;
  keys: readonly KeyLine[] | undefined;
  help: string;
}) {
  const choose = useMiniGameStore((s) => s.choose);
  const { clock, card, question, beat, toast } = hud;
  return (
    <section
      className={`class-hud${hud.compact ? ' is-compact' : ''}${hud.reads ? ' is-read' : ''}`}
      aria-label={title}
      data-testid="minigame-hud"
      data-state={hud.state}
    >
      <p className="gone" data-testid="mg-score">
        {score}
      </p>
      <p className="gone" data-testid="mg-status">
        {status}
      </p>
      <div
        className="class-hud__watched"
        style={{ opacity: hud.watched ?? 0 }}
        aria-hidden
      />

      {(hud.chips.length > 0 || clock) && (
        <div className="class-hud__slip">
          <h2>{title}</h2>
          {clock && (
            <div
              className={`class-hud__clock${clock.left < 10 ? ' is-late' : ''}`}
              style={share(clock.left / clock.total)}
            >
              <b>{Math.ceil(clock.left)}</b>
              <span>{clock.label}</span>
              <i aria-hidden />
            </div>
          )}
          <dl>
            {hud.chips.map((c) => (
              <div key={c.label} className={c.hot ? 'is-hot' : undefined}>
                <dt>{c.label}</dt>
                <dd>{c.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {hud.meters.length > 0 && (
        <div className="class-hud__meters">
          {hud.meters.map((m) => (
            <div
              key={m.id}
              className={`class-meter is-${m.tone}${m.tone === 'danger' && m.value > 0.6 ? ' is-high' : ''}${m.tone === 'danger' && m.value < 0.02 ? ' is-idle' : ''}`}
              style={share(m.value)}
              role="meter"
              aria-label={m.label}
              aria-valuenow={Math.round(m.value * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              data-testid={`mg-meter-${m.id}`}
            >
              <span>{m.label}</span>
              <i aria-hidden />
            </div>
          ))}
        </div>
      )}

      {hud.eye !== undefined && <Eye open={hud.eye} />}

      {(['top', 'left', 'right'] as const).map((side) => (
        <ul key={side} className={`class-hud__talk is-${side}`} role="status">
          {hud.captions
            .filter((c) => c.side === side)
            .map((c) => (
              <li key={c.id} className={`is-${c.tone}`}>
                <b>{c.who}</b>
                <span>{c.text}</span>
              </li>
            ))}
        </ul>
      ))}

      {toast && (
        <p
          key={toast.id}
          className={`class-hud__toast ${toast.good ? 'is-good' : 'is-bad'}`}
          role="status"
        >
          {toast.text}
        </p>
      )}

      {beat && (
        <div className="class-beat" data-testid="mg-beat">
          <i
            className="class-beat__zone"
            style={{
              left: `${beat.from * 100}%`,
              width: `${(beat.to - beat.from) * 100}%`,
            }}
            aria-hidden
          />
          <Mark at={beat.at} rate={beat.rate} />
          <span>{beat.word}</span>
        </div>
      )}

      {question && (
        <div
          className={`class-question${question.slim ? ' is-slim' : ''}`}
          style={share(question.left)}
        >
          <i aria-hidden />
          <pre data-testid="mg-question">{question.text}</pre>
          <ol>
            {question.options.map((o, i) => (
              <li key={`${question.text}:${i}`}>
                <button
                  data-testid={`mg-option-${i + 1}`}
                  disabled={question.struck?.includes(i)}
                  className={
                    question.right === i
                      ? 'is-right'
                      : question.picked === i
                        ? 'is-picked'
                        : undefined
                  }
                  onClick={() => choose(i)}
                >
                  <kbd>{i + 1}</kbd>
                  {question.fog === undefined ? (
                    o
                  ) : (
                    <Foggy text={o} fog={question.fog} />
                  )}
                </button>
              </li>
            ))}
          </ol>
          {question.note && <p>{question.note}</p>}
        </div>
      )}

      {hud.aim && <i className="class-hud__aim" aria-hidden />}

      <KeysBar
        id={id}
        keys={
          card
            ? NO_KEYS
            : (keys ?? hud.keys.map((k): KeyLine => [k.key, k.label]))
        }
        help={help}
      />

      {card && <ReportCard card={card} />}
    </section>
  );
}

/** Half the height of the open lids, for each of its steps. */
const LIDS = [0, 2.6, 5, 7.6, 10.4] as const;
/** Shut: nobody has seen anything. No word, no number: it says how much, never when. */
function Eye({ open }: { open: number }) {
  const step = open < 0.03 ? 0 : Math.min(4, Math.ceil(open * 4));
  const h = LIDS[step]!;
  const lid = (way: 1 | -1) => `Q17 ${17 + way * h * 1.9} 31 17`;
  return (
    <div
      className="class-eye"
      role="meter"
      aria-label="Noticed"
      aria-valuenow={Math.round(open * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      data-testid="mg-meter-suspicion"
      data-step={step}
    >
      <svg viewBox="0 0 34 34" aria-hidden>
        {step === 0 ? (
          <path
            className="class-eye__lash"
            d="M4 15Q17 24 30 15M9 19l-2 4M17 20.500v4M25 19l2 4"
          />
        ) : (
          <>
            <clipPath id="class-eye">
              <path d={`M3 17${lid(-1)}Q17 ${17 + h * 1.9} 3 17Z`} />
            </clipPath>
            <g clipPath="url(#class-eye)">
              <path className="class-eye__white" d="M0 0h34v34H0z" />
              <circle className="class-eye__iris" cx="17" cy="17" r="7" />
              <circle cx="17" cy="17" r="3.200" />
            </g>
            <path
              className="class-eye__lash"
              d={`M3 17${lid(-1)}M3 17${lid(1)}`}
            />
          </>
        )}
      </svg>
    </div>
  );
}

/** Words that the heart beats away; the same ones stay readable longest. */
function Foggy({ text, fog }: { text: string; fog: number }) {
  return (
    <span className="class-fog">
      {text.split(' ').map((word, i) => (
        <i
          key={i}
          className={
            ((i * 0.618 + text.length * 0.37) % 1) * 0.92 < fog
              ? 'is-gone'
              : undefined
          }
        >
          {word}{' '}
        </i>
      ))}
    </span>
  );
}

/** The numbers come ten times a second; between them the marker glides on. */
function Mark({ at, rate }: { at: number; rate: number }) {
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    const move = (now: number) => {
      const x = at + rate * Math.min(0.15, Math.max(0, now - start) / 1000);
      const { style } = mark.current!;
      style.left = `${Math.min(1, Math.max(0, x)) * 100}%`;
      style.opacity = x < 0 ? '0.25' : '1';
      frame = requestAnimationFrame(move);
    };
    move(start);
    return () => cancelAnimationFrame(frame);
  }, [at, rate]);
  return <i ref={mark} className="class-beat__mark" aria-hidden />;
}

function ReportCard({ card }: { card: Card }) {
  const act = useMiniGameStore((s) => s.act);
  const press = (e: MouseEvent<HTMLButtonElement>, id: string) => {
    // Space must go to the game again, not to this button.
    e.currentTarget.blur();
    act(id);
  };
  return (
    <div className="class-card" role="dialog" aria-label={card.title}>
      <p className="class-card__kicker">{card.kicker}</p>
      <h2>{card.title}</h2>
      {card.stars !== undefined && (
        <p
          className="class-card__stars"
          aria-label={`${card.stars} of 3 stars`}
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={i < card.stars! ? 'is-on' : undefined}
              style={{ animationDelay: `${0.15 + i * 0.18}s` }}
              aria-hidden
            >
              ★
            </span>
          ))}
        </p>
      )}
      {card.lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      {card.best && (
        <p
          className={`class-card__best${card.best.isNew ? ' is-new' : ''}`}
          data-testid="mg-card-best"
        >
          {card.best.isNew ? 'New best!' : 'Your best so far:'}{' '}
          {card.best.text}
        </p>
      )}
      {card.stats && (
        <dl>
          {card.stats.map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.keys && (
        <ul className="class-card__keys">
          {card.keys.map((k) => (
            <li key={k.key}>
              <span>
                <Keycaps name={k.key} />
              </span>
              {k.label}
            </li>
          ))}
        </ul>
      )}
      <div className="class-card__actions">
        {card.actions.map((a, i) => (
          <button
            key={a.id}
            className={i ? undefined : 'is-first'}
            data-testid={`mg-act-${a.id}`}
            onClick={(e) => press(e, a.id)}
          >
            {a.label} <kbd>{a.key}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}
