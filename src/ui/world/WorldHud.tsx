import { useEffect, useRef, useState } from 'react';
import type { MiniGameId } from '../../minigames/schema';
import type { MiniGameHud, WorldHud as World } from '../../minigames/types';
import { TutorialButton } from '../../tutorials/TutorialButton';
import { themeOf, themeStyle } from '../game-themes';
import { Keycaps } from '../Keycaps';
import { KeysBar } from '../KeysBar';
import { watchKeys } from '../keys-press';
import { side } from './side';
import './world-hud.css';

// The screen of the games around the campus: score plate at the left, what
// happens in the middle, the keys at the right, and first of all how to play.

const turned = (angle: number) => ({ transform: `rotate(${angle}rad)` });

function Brief({
  id,
  title,
  brief,
}: {
  id: MiniGameId;
  title: string;
  brief: NonNullable<World['brief']>;
}) {
  const card = useRef<HTMLElement>(null);
  useEffect(() => watchKeys(card.current!, { id }), [id]);
  return (
    <section
      ref={card}
      className="world-brief"
      style={themeStyle(themeOf(id))}
      role="dialog"
      aria-label={`${title}: how to play`}
      data-testid="world-brief"
    >
      <h2>{title}</h2>
      <p className="world-brief__goal">{brief.goal}</p>
      <ol>
        {brief.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <dl>
        {brief.keys.map(([key, what]) => (
          <div key={key}>
            <dt>
              <Keycaps name={key} />
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      {brief.best && <p className="world-brief__best">{brief.best}</p>}
      <TutorialButton id={id} className="world-brief__film" />
      <p className="world-brief__go">
        <span>
          <Keycaps name="E or click" /> start
        </span>
        <span>
          <Keycaps name="Esc" /> leave the game
        </span>
      </p>
    </section>
  );
}

function Panel({
  panel,
  low,
}: {
  panel: NonNullable<World['panel']>;
  low?: boolean | undefined;
}) {
  return (
    <section
      className={`world-panel${low ? ' is-low' : ''}`}
      aria-label={panel.title}
      data-testid="world-panel"
    >
      <h3>{panel.title}</h3>
      <p>{panel.text}</p>
      {panel.needle && (
        <div className="world-panel__scale" aria-hidden>
          <i
            style={{
              left: `${panel.needle.from * 100}%`,
              width: `${(panel.needle.to - panel.needle.from) * 100}%`,
            }}
          />
          <b style={{ left: `${panel.needle.at * 100}%` }} />
        </div>
      )}
      {panel.options.length > 0 && (
        <ol>
          {panel.options.map((o, i) => (
            <li key={i} className={o.state ? `is-${o.state}` : undefined}>
              <kbd>{i + 1}</kbd>
              <span>{o.label}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="world-panel__foot">{panel.foot}</p>
    </section>
  );
}

function Photo({ photo }: { photo: NonNullable<World['photo']> }) {
  return (
    <>
      <figure className="world-photo">
        {photo.src && <img src={photo.src} alt="The picture to match" />}
        <figcaption>{photo.title}</figcaption>
      </figure>
      {photo.frame && (
        <div className="world-frame" aria-hidden>
          <span>{photo.zoom}</span>
        </div>
      )}
      {photo.shutter > 0 && (
        <div key={photo.shutter} className="world-shutter" aria-hidden />
      )}
    </>
  );
}

export default function WorldHud({
  id,
  title,
  hud,
  world,
}: {
  id: MiniGameId;
  title: string;
  hud: MiniGameHud;
  world: World;
}) {
  // A flash that is repeated starts its movement again.
  const { flash } = world;
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (flash) setSaid(flash.text);
  }, [flash]);
  return (
    <div
      className="world-hud"
      data-testid="minigame-hud"
      data-state={world.state}
    >
      {world.wet !== undefined && (
        <div
          className="world-wet"
          aria-hidden
          style={{ opacity: Math.min(1, world.wet * 1.1) }}
        />
      )}
      {world.photo && <Photo photo={world.photo} />}
      <section className="world-plate" aria-label={title}>
        <h2>{title}</h2>
        <strong data-testid="mg-score">{hud.score}</strong>
        <p data-testid="mg-status">{hud.status}</p>
        {world.meters?.map((m) => (
          <div
            key={m.label}
            className={`world-meter is-${m.tone}`}
            role="meter"
            aria-label={m.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(m.value * 100)}
          >
            <span>
              {m.label}
              {m.note && <em>{m.note}</em>}
            </span>
            <i>
              <b
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, m.value))})`,
                }}
              />
            </i>
          </div>
        ))}
        {world.marks && (
          <ul className="world-marks">
            {world.marks.map((m, i) => (
              <li
                key={i}
                className={`is-${m.state}`}
                aria-label={`${m.label}: ${m.state}`}
              >
                {m.label}
              </li>
            ))}
          </ul>
        )}
      </section>
      {world.arrow && !world.brief && (
        <div className="world-arrow">
          <svg
            viewBox="-20 -20 40 40"
            style={turned(world.arrow.angle)}
            aria-hidden
          >
            <path d="M0-15 11 11 0 5-11 11Z" />
          </svg>
          <span>{world.arrow.text}</span>
        </div>
      )}
      {flash && !world.brief && (
        <p
          key={flash.key}
          className={`world-flash is-${flash.tone}${world.low ? ' is-low' : ''}`}
        >
          {flash.text}
        </p>
      )}
      <p className="gone" role="status" aria-live="polite">
        {said}
      </p>
      {world.captions && world.captions.length > 0 && !world.brief && (
        <ul className="world-captions" data-testid="world-captions">
          {world.captions.map((c) => (
            <li key={c.key}>
              {c.who && <b>{c.who}: </b>}
              {c.text}
              {c.angle !== undefined && (
                <em>
                  <svg
                    viewBox="-20 -20 40 40"
                    style={turned(c.angle)}
                    aria-hidden
                  >
                    <path d="M0-15 11 11 0 5-11 11Z" />
                  </svg>
                  {side(c.angle)}
                </em>
              )}
            </li>
          ))}
        </ul>
      )}
      {world.panel && !world.brief && (
        <Panel panel={world.panel} low={world.low} />
      )}
      {world.brief ? (
        <Brief id={id} title={title} brief={world.brief} />
      ) : (
        <KeysBar id={id} keys={hud.keys} help={hud.help} />
      )}
    </div>
  );
}
