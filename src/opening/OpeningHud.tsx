import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore, venueHere } from '../state/minigame-store';
import { useNpcStore, walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';
import { playSound } from '../systems/audio-events';
import { chatOf, friendOf, LAST_NIGHT, MORE } from './script';
import type { Message } from './script';
import { useOpeningStore } from './store';
import './opening.css';

// The opening over the picture: messages on black while the campus loads, black bars,
// words below, one key at the moment it is needed. The film is src/opening/game.ts.

/** One message after the other, slowly enough to read both languages. */
const FIRST_MS = 700,
  EACH_MS = 1700;
/** Without a way for the guard there is no last night: the first day begins at once. */
const PATIENCE_MS = 25_000;

const useBody = () =>
  useAppStore((s) => s.profile?.avatar.body) ?? ('male' as const);

function Bubble({ m }: { m: Message }) {
  return (
    <li className={m.mine ? 'is-mine' : ''}>
      <span lang="ur-Latn">{m.ur}</span>
      <small>{m.en}</small>
    </li>
  );
}

/** The phone in the dark. It hides the loading, and the campus is drawn behind it. */
function Phone() {
  const body = useBody(),
    chat = useMemo(() => [...chatOf(body), ...MORE], [body]),
    needed = chat.length - MORE.length,
    friend = friendOf(body);
  const [n, setN] = useState(0);
  const world = useSceneStore((s) => s.worldReady);
  const people = useNpcStore((s) => s.status) !== 'loading';
  const ground = usePlayerStore((s) => s.ready);
  useEffect(() => {
    if (n >= chat.length) return;
    const timer = window.setTimeout(
      () => {
        if (n === needed) useOpeningStore.setState({ read: true });
        if (chat[n] && !chat[n].mine) playSound('phone-buzz');
        setN(n + 1);
      },
      n > needed ? 2 * EACH_MS : n ? EACH_MS : FIRST_MS,
    );
    return () => window.clearTimeout(timer);
  }, [n, chat, needed]);
  const share = [world, ground, people].filter(Boolean).length / 3;
  return (
    <section className="opening-phone" data-testid="opening-phone">
      <h2>
        {friend} <time>23:46</time>
      </h2>
      <ol aria-live="polite">
        {chat.slice(0, n).map((m) => (
          <Bubble key={m.ur} m={m} />
        ))}
        {n < chat.length && (
          <li className="is-typing" aria-hidden>
            <i />
            <i />
            <i />
          </li>
        )}
      </ol>
      {n > needed && (
        <p style={{ '--share': share } as CSSProperties}>
          <span />
          Loading the campus
        </p>
      )}
    </section>
  );
}

/** Starts the film when the campus stands, and ends the opening on every way out. */
function useFilm() {
  const world = useSceneStore((s) => s.worldReady);
  const ground = usePlayerStore((s) => s.ready);
  const people = useNpcStore((s) => s.status) !== 'loading';
  useEffect(() => {
    if (!world || !ground) return;
    const end = () => useOpeningStore.getState().end();
    let ran = false;
    const since = performance.now();
    const timer = window.setInterval(() => {
      const games = useMiniGameStore.getState();
      if (games.active) {
        ran = true;
        // It could not be downloaded.
        if (games.hud?.score.startsWith('This game could not')) games.exit();
        return;
      }
      if (ran) return end();
      if (games.request) return;
      const { venue } = venueHere('bombfblock');
      if (walkMap.query && venue)
        useMiniGameStore.setState({
          request: { id: 'bombfblock', mode: LAST_NIGHT, venue },
          last: undefined,
        });
      else if (performance.now() - since > PATIENCE_MS) end();
    }, 100);
    return () => window.clearInterval(timer);
  }, [world, ground, people]);
}

function Words() {
  const line = useOpeningStore((s) => s.line);
  if (!line) return null;
  return (
    <p className="opening-line" key={line.key} data-testid="opening-line">
      <b>{line.who}</b>
      <span lang="ur-Latn">{line.ur}</span>
      <small>{line.en}</small>
    </p>
  );
}

function Goal() {
  const goal = useOpeningStore((s) => s.goal);
  const clock = useOpeningStore((s) => s.clock);
  if (!goal) return null;
  return (
    <div className="opening-goal" data-testid="opening-goal">
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        style={{ transform: `rotate(${-goal.turn}rad)` }}
      >
        <path d="M12 3 19 20 12 16 5 20Z" />
      </svg>
      <span>{goal.text}</span>
      <b>{goal.metres} m</b>
      {clock && <time>{clock}</time>}
    </div>
  );
}

function KeysNow() {
  const keys = useOpeningStore((s) => s.keys);
  const [free, setFree] = useState(false);
  useEffect(() => {
    const look = () => setFree(!document.pointerLockElement);
    look();
    document.addEventListener('pointerlockchange', look);
    return () => document.removeEventListener('pointerlockchange', look);
  }, []);
  if (!keys.length) return null;
  return (
    <ul className="opening-keys" data-testid="opening-keys">
      {keys.map(([key, does]) => (
        <li key={key + does}>
          <kbd>{key === 'Mouse' && free ? 'Click' : key}</kbd> {does}
        </li>
      ))}
    </ul>
  );
}

export function OpeningHud() {
  useFilm();
  const { stage, bars, title, message, skip } = useOpeningStore();
  useEffect(() => {
    const page = document.documentElement;
    page.classList.add('has-opening');
    return () => page.classList.remove('has-opening');
  }, []);
  return (
    <div
      className={`opening${bars ? ' has-bars' : ''}`}
      data-testid="opening"
      data-stage={stage}
    >
      {stage === 'load' && <Phone />}
      <i className="opening__bar" />
      <i className="opening__bar is-low" />
      {title && (
        <h1
          className={`opening-title is-${title.kind}`}
          key={title.big}
          data-testid="opening-title"
        >
          {title.big}
          {title.small && <small>{title.small}</small>}
        </h1>
      )}
      <Goal />
      <KeysNow />
      <Words />
      {message && (
        <aside className="opening-message" data-testid="opening-message">
          <b>Unknown number</b>
          <span lang="ur-Latn">{message.ur}</span>
          <small>{message.en}</small>
        </aside>
      )}
      {bars && stage !== 'load' && (
        <p
          className={`opening-skip${skip ? ' is-held' : ''}`}
          style={{ '--held': skip } as CSSProperties}
        >
          <kbd>Space</kbd> hold to skip
        </p>
      )}
    </div>
  );
}
