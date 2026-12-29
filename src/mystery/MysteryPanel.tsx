import { useCallback, useEffect, useState } from 'react';
import { StartArch } from '../ui/cards/CardArch';
import '../ui/cards/cards.css';
import { useAppStore } from '../state/app-store';
import { BadgeMark, Keys, Paper, Sign } from './parts';
import { CASES, CAT, ITEMS, STORY } from './data';
import { deal, HELP_COSTS, PIECES } from './hunt';
import type { Badge } from './hunt';
import { helperLine } from './helpers';
import { takePhoto } from './photo';
import { targetNow, THINGS, today, useMysteryStore } from './store';
import type { View } from './store';
import { titleOf } from './words';
import '../ui/start-card.css';
import './mystery.css';

const close = () => useMysteryStore.getState().close();

/** Calls `act` for a pressed key while the panel is open. */
function useKeys(act: (code: string) => boolean | void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat && !e.code.startsWith('Arrow')) return;
      if (!act(e.code)) return;
      // Only for the panel: the same key must not start something behind it.
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [act]);
}
const isGo = (code: string) =>
  code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
const digitOf = (code: string) => {
  const m = /^(?:Digit|Numpad)(\d)$/.exec(code);
  return m ? Number(m[1]) : undefined;
};

function GoOn({ children = 'Go on' }: { children?: string }) {
  useKeys(
    useCallback((code) => {
      if (!isGo(code)) return false;
      close();
      return true;
    }, []),
  );
  return (
    <button className="primary" onClick={close} data-testid="mystery-go-on">
      {children}
    </button>
  );
}

/** Before a photo or the search for hidden things. No clock runs yet. */
const KEYS_PHOTO: [string, string][] = [
  ['J', 'hold the photo up to your eyes'],
  ['E', 'hold it: search with both hands'],
  ['H', `clear picture at once (−${HELP_COSTS} points)`],
  ['M', 'map'],
];
const KEYS_THINGS: [string, string][] = [
  ['E', 'pick up what glitters'],
  ['M', 'map: the circles are the places'],
  ['P', 'phone: your shelf, with shadows of the rest'],
];

function Card({ id }: { id: string }) {
  const resting = useMysteryStore((s) => s.resting);
  const items = useMysteryStore((s) => s.items.length);
  const things = id === THINGS;
  const goesOn = resting?.id === id;
  const begin = useCallback(() => {
    useMysteryStore.getState().start(id);
    close();
  }, [id]);
  useKeys(
    useCallback(
      (code) => {
        if (code !== 'KeyE' && !isGo(code)) return false;
        begin();
        return true;
      },
      [begin],
    ),
  );
  const title = things ? 'Hidden things' : titleOf(id);
  return (
    <>
      <StartArch picture="/games/cards/mystery.webp" />
      <Sign title={title} testId="mystery-card">
        <p>
          {things
            ? `${ITEMS.length} small things glitter somewhere on the campus. Find them all.${items ? ` You have ${items}.` : ''}`
            : goesOn
              ? `Find the places on the torn photo, then open the brass box. You have ${Math.min(PIECES, resting.step + 1)} of the ${PIECES} pieces already.`
              : 'Find the four places on a torn photo, then open the brass box.'}
        </p>
        <Keys keys={things ? KEYS_THINGS : KEYS_PHOTO} />
        <div className="menu start-card__go">
          <button className="primary" data-testid="card-start" onClick={begin}>
            {goesOn ? 'Go on' : 'Start'} <kbd>E</kbd>
          </button>
          <button
            className="start-card__leave"
            data-testid="card-leave"
            onClick={close}
          >
            Leave <kbd>Esc</kbd>
          </button>
        </div>
      </Sign>
    </>
  );
}

/** Esc: go on, once more, or out. Nothing found is ever lost. */
function EscMenu() {
  const hunt = useMysteryStore((s) => s.hunt);
  const title = hunt ? titleOf(hunt.id) : 'Hidden things';
  const again = useCallback(() => {
    const now = useMysteryStore.getState().hunt;
    if (now) useMysteryStore.getState().start(now.id, true);
    close();
  }, []);
  const out = useCallback(() => {
    useMysteryStore.getState().leave();
    close();
  }, []);
  const game = () => useAppStore.getState().setOverlay('pause');
  useKeys(
    useCallback(
      (code) => {
        const n = digitOf(code);
        if (n === 1 || isGo(code)) close();
        else if (n === 2 && hunt) again();
        else if (n === 3) out();
        else if (n === 4) game();
        else return false;
        return true;
      },
      [again, hunt, out],
    ),
  );
  return (
    <Sign title={title} label={`${title}: paused`} testId="mystery-esc" small>
      <p>Nothing you found is lost.</p>
      <div className="menu start-card__choices">
        <button
          className="primary"
          data-testid="mystery-esc-on"
          onClick={close}
        >
          <kbd>1</kbd> Go on
        </button>
        {hunt && (
          <button data-testid="mystery-esc-again" onClick={again}>
            <kbd>2</kbd> Start again
          </button>
        )}
        <button data-testid="mystery-esc-leave" className="leave" onClick={out}>
          <kbd>3</kbd> Leave
        </button>
        <button data-testid="mystery-esc-game" onClick={game}>
          <kbd>4</kbd> Settings and more
        </button>
      </div>
    </Sign>
  );
}

const BADGE_WORDS: Record<Badge, string> = {
  gold: 'Gold: without H',
  silver: 'Silver: with a little H',
  bronze: 'Bronze: found is found',
};

function Prize({ view }: { view: Extract<View, { kind: 'prize' }> }) {
  const name = useAppStore((s) => s.profile?.displayName ?? 'You');
  const { final } = view;
  useEffect(() => {
    if (final) useMysteryStore.getState().lanterns();
  }, [final]);
  return (
    <section
      className="panel mystery-panel mystery-panel--wide"
      role="dialog"
      aria-label={view.title}
      data-testid="mystery-prize"
    >
      <h2>{view.title}</h2>
      <Paper text={view.text.replace('{name}', name)} />
      <p className="mystery-badge">
        <BadgeMark badge={view.badge} /> {BADGE_WORDS[view.badge]}
        {view.points > 0 && (
          <b data-testid="mystery-points">+{view.points} points</b>
        )}
      </p>
      <GoOn>{final ? 'Look at the sky' : 'Go on'}</GoOn>
    </section>
  );
}

/** A conversation at the bottom of the screen, like the tasks have it. */
function Talk({
  name,
  text,
  options,
  testid,
}: {
  name: string;
  text: string;
  options: { label: string; done?: boolean; act: () => void }[];
  testid: string;
}) {
  useKeys(
    useCallback(
      (code) => {
        const n = digitOf(code);
        const option = n ? options[n - 1] : undefined;
        if (!option) return false;
        option.act();
        return true;
      },
      [options],
    ),
  );
  return (
    <section
      className="dialogue"
      role="dialog"
      aria-label="Conversation"
      data-testid={testid}
    >
      <strong className="dialogue__name">{name}</strong>
      <div className="dialogue__line" key={text}>
        <p data-testid="mystery-says">{text}</p>
        <ol>
          {options.map((o, i) => (
            <li key={o.label}>
              <button onClick={o.act}>
                <kbd>{i + 1}</kbd> <span>{o.label}</span>
                {o.done && (
                  <small className="mystery-noted">in your notes</small>
                )}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="panel__hint">
        1–{options.length} to answer · Esc to walk away
      </p>
    </section>
  );
}

function Helper({ id }: { id: string }) {
  const hunt = useMysteryStore((s) => s.hunt);
  const [asked, setAsked] = useState(false);
  const helper = STORY.helpers.find((h) => h.id === id);
  const target = targetNow(hunt);
  if (!helper || !hunt || !target) return null;
  return (
    <Talk
      testid="mystery-helper"
      name={helper.name}
      text={
        asked
          ? helperLine(helper, target.hunt, target.id, hunt.step)
          : helper.hello
      }
      options={
        asked
          ? [{ label: 'Thanks!', act: close }]
          : [
              {
                label: 'I look for something hidden. Do you know where?',
                act: () => setAsked(true),
              },
              { label: 'Nothing. Bye!', act: close },
            ]
      }
    />
  );
}

function Suspect({ id }: { id: string }) {
  const caseId = useMysteryStore((s) => s.caseId);
  const cases = useMysteryStore((s) => s.cases);
  const [said, setSaid] = useState<string>();
  const c = CASES.find((x) => x.id === caseId);
  const who = c?.suspects.find((p) => p.id === id);
  if (!c || !who) return null;
  const notes = cases[c.id]?.notes ?? [];
  return (
    <Talk
      testid="mystery-suspect"
      name={who.name}
      text={who.says.find((q) => q.id === said)?.text ?? who.hello}
      options={[
        ...who.says.map((q) => ({
          label: q.ask,
          done: notes.includes(q.id),
          act: () => {
            setSaid(q.id);
            useMysteryStore.getState().note(q.id);
          },
        })),
        { label: 'That is all. Thank you.', act: close },
      ]}
    />
  );
}

function Fact({ id }: { id: string }) {
  const caseId = useMysteryStore((s) => s.caseId);
  const fact = CASES.find((x) => x.id === caseId)?.facts.find(
    (f) => f.id === id,
  );
  useEffect(() => useMysteryStore.getState().note(id), [id]);
  if (!fact) return null;
  return (
    <section
      className="panel mystery-panel"
      role="dialog"
      aria-label={fact.title}
      data-testid="mystery-fact"
    >
      <h2>{fact.title}</h2>
      <Paper text={fact.text} />
      <p className="panel__hint">It is in your notebook now.</p>
      <GoOn />
    </section>
  );
}

function Cat() {
  const place = deal(CAT.places, 1, today(), 'cat').cards[0]!;
  const page = useMysteryStore((s) => s.diary.find((p) => p.day === today()));
  const [busy, setBusy] = useState(false);
  const snap = useCallback(() => {
    setBusy(true);
    void takePhoto().then((picture) => {
      setBusy(false);
      if (picture) useMysteryStore.getState().meetCat(place.id, picture);
    });
  }, [place]);
  return (
    <section
      className="panel mystery-panel"
      role="dialog"
      aria-label={CAT.name}
      data-testid="mystery-cat"
    >
      <h2>{CAT.name} purrs</h2>
      <Paper text={`Dear diary,\n${place.diary}`} />
      {page?.photo && (
        <img
          className="mystery-photo"
          src={page.photo}
          alt={`${CAT.name} today`}
          data-testid="cat-photo"
        />
      )}
      <button className="primary" disabled={busy} onClick={snap}>
        {page?.photo ? 'Another photo' : 'Take a photo'}
      </button>
      <GoOn>{`Bye, ${CAT.name}`}</GoOn>
    </section>
  );
}

/** Whatever the mystery shows in front of the world right now. */
export default function MysteryPanel() {
  const view = useMysteryStore((s) => s.view);
  if (!view) return null;
  switch (view.kind) {
    case 'card':
      return <Card id={view.id} />;
    case 'esc':
      return <EscMenu />;
    case 'prize':
      return <Prize view={view} />;
    case 'helper':
      return <Helper id={view.id} />;
    case 'suspect':
      return <Suspect id={view.id} />;
    case 'fact':
      return <Fact id={view.id} />;
    case 'cat':
      return <Cat />;
  }
}
