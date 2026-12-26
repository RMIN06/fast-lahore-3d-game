import { lazy, Suspense, useEffect, useRef } from 'react';
import type { StoryHud } from '../../minigames/types';
import { useMiniGameStore } from '../../state/minigame-store';
import './story.css';

const AirPanel = lazy(() => import('../radio/AirPanel'));
const LivePanel = lazy(() => import('./LivePanel'));

/** Goal, conversation, notebook and scene cards of a story. */
export default function StoryPanel({
  title,
  story,
}: {
  title: string;
  story: StoryHud;
}) {
  const { talk, veil, toast, way, prompts, meters, notes, table } = story;
  if (story.air)
    return (
      <Suspense fallback={null}>
        <AirPanel title={title} air={story.air} />
      </Suspense>
    );
  if (story.live)
    return (
      <div
        className="story"
        data-testid="minigame-hud"
        data-story={title}
        data-goal={story.goal}
      >
        <Suspense>
          <LivePanel live={story.live} />
        </Suspense>
      </div>
    );
  return (
    <div
      className="story"
      data-testid="minigame-hud"
      data-story={title}
      data-goal={story.goal}
    >
      <aside className="story__card" aria-label="Your goal">
        <p className="story__kicker">
          <span>{title}</span>
          {story.kicker && <span>{story.kicker}</span>}
        </p>
        {story.goal && (
          <p className="story__goal" data-testid="mg-score">
            {way && (
              <svg
                viewBox="0 0 24 24"
                className="story__arrow"
                style={{ transform: `rotate(${way.turn}rad)` }}
                aria-hidden
              >
                <path d="M12 3l6.5 16L12 15.4 5.5 19z" />
              </svg>
            )}
            <span>{story.goal}</span>
            {way && <small>{way.metres} m</small>}
          </p>
        )}
        {meters && (
          <dl className="story__meters">
            {meters.map((m) => (
              <div key={m.label}>
                <dt>{m.label}</dt>
                <dd>
                  <i>
                    <b style={{ width: `${Math.round(m.value * 100)}%` }} />
                  </i>
                  <span>{m.word}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {notes && (
          <div className="story__notes">
            <h3>{notes.title}</h3>
            <ul>
              {notes.lines.map((l) => (
                <li
                  key={l.text}
                  data-task={l.done === undefined ? undefined : true}
                  className={l.done ? 'done' : undefined}
                >
                  {l.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="story__help" data-testid="mg-status">
          Esc leaves the story
        </p>
      </aside>
      {table && <Notebook table={table} />}
      {prompts.length > 0 && (
        <p className="story__prompts" data-testid="story-prompts">
          {prompts.map(([key, does]) => (
            <span key={key + does}>
              <kbd>{key}</kbd> {does}
            </span>
          ))}
        </p>
      )}
      {toast && (
        <p className="story__toast" role="status" key={toast.id}>
          {toast.text}
        </p>
      )}
      {talk && <Talk key={talk.id} talk={talk} />}
      {veil && (
        <div
          className="story__veil"
          data-open={veil.open}
          data-flash={veil.flash}
          data-testid="story-veil"
          role="status"
        >
          <h2>{veil.title}</h2>
          <p>{veil.text}</p>
        </div>
      )}
    </div>
  );
}

function Notebook({ table }: { table: NonNullable<StoryHud['table']> }) {
  return (
    <section className="story__book" aria-label={table.title}>
      <h3>{table.title}</h3>
      <table>
        <thead>
          <tr>
            {table.head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={`${table.head[i]}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Talk({ talk }: { talk: NonNullable<StoryHud['talk']> }) {
  const choose = useMiniGameStore((s) => s.choose);
  const frame = useRef<HTMLDivElement>(null);
  const { picture } = talk;
  useEffect(() => {
    const box = frame.current;
    if (!box || !picture) return;
    box.append(picture);
    return () => picture.remove();
  }, [picture]);
  return (
    <section
      className={`dialogue story__talk${picture ? ' story__talk--wide' : ''}`}
      role="dialog"
      aria-label="Conversation"
      data-testid="story-talk"
    >
      <strong className="dialogue__name" data-testid="story-speaker">
        {talk.speaker}
      </strong>
      {talk.about && <span className="story__about">{talk.about}</span>}
      <div className="dialogue__line story__line">
        {picture && <div className="story__screen" ref={frame} />}
        <div>
          <p data-testid="story-text">{talk.text}</p>
          {talk.options.length > 0 ? (
            <ol className={talk.mono ? 'story__mono' : undefined}>
              {talk.options.map((o, i) => (
                <li key={o}>
                  <button
                    data-testid={`story-option-${i + 1}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      choose(i);
                    }}
                  >
                    <kbd>{i + 1}</kbd>{' '}
                    <span
                      className={
                        talk.struck?.includes(i) ? 'story__struck' : undefined
                      }
                    >
                      {o}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <button
              className="story__next"
              data-testid="story-next"
              onClick={(e) => {
                e.currentTarget.blur();
                choose(0);
              }}
            >
              <kbd>E</kbd> <span>Go on</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
