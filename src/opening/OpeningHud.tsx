import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { clearFx, heartbeat } from '../fx/screen';
import { fxPlay, fxWant } from '../fx/sound';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore, venueHere } from '../state/minigame-store';
import { useNpcStore, walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';
import { playSound } from '../systems/audio-events';
import { prefersStill } from '../ui/motion';
import { useSide } from '../ui/side';
import { chatOf, filmNext, friendOf, LAST_NIGHT, VOW, WAITING } from './script';
import { useOpeningStore } from './store';
import './opening.css';

// The opening over the picture: a phone in the dark on which messages come in, a call
// that rings while the campus loads, black bars, words below. The film is
// src/opening/game.ts.

/**
 * When each message hits, and when all is said (ms). The browser moves them on its own
 * (opening.css), so they keep their time while the campus loads and the page stands still.
 */
const HITS_MS = [500, 1450, 2950, 3950],
  SAID_MS = 5700,
  /** So far ahead the sounds are ordered: longer than the page ever stands still. */
  AHEAD_MS = 2500,
  /** Under the name of whoever calls, the words change. */
  WAIT_MS = 2600;

const useBody = () =>
  useAppStore((s) => s.profile?.avatar.body) ?? ('male' as const);

/** What comes in on the phone, one after the other; the last one makes it shake. */
function Messages() {
  const body = useBody(),
    chat = useMemo(() => [...chatOf(body), VOW], [body]);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let heard = 0;
    const timer = window.setInterval(() => {
      // The clock of the pictures: the first one can come late.
      const since = list.current?.querySelector('p')?.getAnimations()[0]
        ?.startTime as number | null | undefined;
      if (since == null) return;
      const now = performance.now() - since;
      if (now > SAID_MS) return useOpeningStore.setState({ read: true });
      while (heard < chat.length && HITS_MS[heard]! - now < AHEAD_MS) {
        const wait = HITS_MS[heard]! - now,
          last = heard === chat.length - 1,
          delay = Math.max(0, wait) / 1000;
        // Too late is silent; not computed yet is asked again.
        if (wait > -200) {
          const there = fxPlay('fx-societyweek-dum', {
            gain: last ? 1.5 : 0.9 + 0.1 * heard,
            rate: last ? 0.42 : 0.6,
            delay,
          });
          if (!there) return;
          if (!chat[heard]!.mine) fxPlay('phone-buzz', { delay });
        }
        heard += 1;
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [chat]);
  const friend = friendOf(body);
  return (
    <>
      <i className="opening-glow" aria-hidden />
      <Handset
        style={{ '--vow': `${HITS_MS.at(-1)}ms` } as CSSProperties}
        shakes
      >
        <header className="opening-chat">
          <b aria-hidden>{friend[0]}</b>
          <strong>{friend}</strong>
          <span>online</span>
        </header>
        <ol className="opening-hits" ref={list}>
          {chat.map((m, i) => (
            <li
              key={m.ur}
              className={`${m.mine ? 'is-mine' : ''}${m === VOW ? ' is-vow' : ''}`}
              style={
                {
                  '--at': `${HITS_MS[i]}ms`,
                  '--types': `${(HITS_MS[i - 1] ?? 0) + 380}ms`,
                } as CSSProperties
              }
            >
              {!m.mine && i > 0 && (
                <i className="opening-types" aria-hidden>
                  <i />
                  <i />
                  <i />
                </i>
              )}
              <p>
                <span lang="ur-Latn">{m.ur}</span>
                <small>{m.en}</small>
              </p>
            </li>
          ))}
        </ol>
      </Handset>
    </>
  );
}

/** The phone itself, held close to the face: its lower end is out of the picture. */
function Handset({
  style,
  shakes = false,
  children,
}: {
  style?: CSSProperties;
  shakes?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`opening-set${shakes ? ' is-chat' : ''}`} style={style}>
      <div className="opening-set__body">
        <p className="opening-set__bar">
          <span>23:47</span>
          <svg viewBox="0 0 46 16" aria-hidden>
            <path d="M2 14 v-4 M7 14 v-7 M12 14 v-10 M17 14 v-13" />
            <rect x="26" y="3" width="15" height="10" rx="2.500" />
            <path d="M44 6.500 v3" />
            <path className="is-low" d="M28.500 5.500 h3 v5 h-3 Z" />
          </svg>
        </p>
        {children}
      </div>
    </div>
  );
}

/** The friend calls until the campus stands; the ring closes with the loading. */
function Call() {
  const friend = friendOf(useBody());
  const world = useSceneStore((s) => s.worldReady);
  const people = useNpcStore((s) => s.status) !== 'loading';
  const ground = usePlayerStore((s) => s.ready);
  const [n, setN] = useState(0);
  useEffect(() => {
    playSound('phone-buzz');
    const timer = window.setInterval(() => {
      playSound('phone-buzz');
      setN((i) => i + 1);
    }, WAIT_MS);
    return () => window.clearInterval(timer);
  }, []);
  const m = WAITING[n % WAITING.length]!;
  const share = (1 + [world, ground, people].filter(Boolean).length) / 4;
  return (
    <Handset>
      <div className="opening-call" data-testid="opening-call">
        <div className="opening-call__ring">
          <i />
          <i />
          <i />
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle cx="50" cy="50" r="47" pathLength="1" />
            <circle
              cx="50"
              cy="50"
              r="47"
              pathLength="1"
              style={{ strokeDashoffset: 1 - share }}
            />
          </svg>
          <b>{friend[0]}</b>
        </div>
        <h2>{friend} is calling</h2>
        <p key={n}>
          <span lang="ur-Latn">{m.ur}</span>
          <small>{m.en}</small>
        </p>
        <footer>Loading the campus</footer>
      </div>
    </Handset>
  );
}

/** The phone in the dark. It hides the loading, and the campus is drawn behind it. */
function Phone() {
  // One puts it away, and there is the campus.
  const phone = useSide<HTMLElement>('down', 520);
  const read = useOpeningStore((s) => s.read);
  useEffect(() => {
    fxWant('heart', 'societyweek');
    heartbeat(88, 0.7);
    // Esc: the rest of the messages at once. What follows is never skipped with it.
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') useOpeningStore.setState({ read: true });
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      heartbeat(0);
      if (!useOpeningStore.getState().on) clearFx();
    };
  }, []);
  return (
    <section ref={phone} className="opening-phone" data-testid="opening-phone">
      {read ? <Call /> : <Messages />}
    </section>
  );
}

/** Starts the film when the campus stands, and ends the opening on every way out. */
function useFilm() {
  const world = useSceneStore((s) => s.worldReady);
  const ground = usePlayerStore((s) => s.ready);
  useEffect(() => {
    if (!world || !ground) return;
    let tries = 0;
    const since = performance.now();
    const timer = window.setInterval(() => {
      const games = useMiniGameStore.getState(),
        opening = useOpeningStore.getState();
      // The film has ended it, and this page goes in a moment.
      if (!opening.on) return;
      // It could not be downloaded.
      if (games.active && games.hud?.score.startsWith('This game could not'))
        return games.exit();
      const { venue } = venueHere('bombfblock');
      const next = filmNext({
        busy: Boolean(games.active || games.request),
        began: opening.stage !== 'load',
        tries,
        mapComes: useNpcStore.getState().status === 'loading',
        place: Boolean(walkMap.query && venue),
        waited: performance.now() - since,
      });
      if (next === 'end') {
        // Nobody asked for a game, so nobody hears that one did not come.
        if (opening.stage === 'load')
          useMiniGameStore.setState({ last: undefined });
        opening.end();
      } else if (next === 'ask' && venue) {
        tries += 1;
        useMiniGameStore.setState({
          request: { id: 'bombfblock', mode: LAST_NIGHT, venue },
          last: undefined,
        });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [world, ground]);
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

/** Space does nothing, and Esc only goes on to the next part. */
function Next() {
  const stage = useOpeningStore((s) => s.stage);
  const sure = useOpeningStore((s) => s.sure);
  const read = useOpeningStore((s) => s.read);
  if (stage === 'load' && read) return null;
  const text =
    stage === 'load'
      ? 'skip the messages'
      : sure
        ? 'again to skip this part'
        : 'twice to skip this part';
  return (
    <p
      className={`opening-next${sure ? ' is-sure' : ''}`}
      data-testid="opening-next"
    >
      <kbd>Esc</kbd> {text}
    </p>
  );
}

const OPENS_MS = 900;
/** The film is over and play has begun: its bars open like a curtain. */
function openBars() {
  if (prefersStill() || document.hidden) return;
  for (const low of [false, true]) {
    const bar = document.createElement('i');
    bar.className = `opening-goes${low ? ' is-low' : ''}`;
    document.body.append(bar);
    bar.animate([{}, { transform: `translateY(${low ? 100 : -100}%)` }], {
      duration: OPENS_MS,
      easing: 'cubic-bezier(0.7, 0, 0.2, 1)',
    }).onfinish = () => bar.remove();
  }
}

export function OpeningHud() {
  useFilm();
  const stage = useOpeningStore((s) => s.stage);
  const title = useOpeningStore((s) => s.title);
  const filmed = useRef(false);
  filmed.current ||= stage !== 'load';
  useEffect(() => {
    const page = document.documentElement;
    page.classList.add('has-opening');
    return () => {
      page.classList.remove('has-opening');
      if (filmed.current) openBars();
    };
  }, []);
  return (
    <div
      className={`opening${stage === 'load' ? '' : ' has-bars'}`}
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
      <Words />
      <Next />
    </div>
  );
}
