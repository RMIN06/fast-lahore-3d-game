import { useCallback, useEffect, useState } from 'react';
import { useAppStore } from '../state/app-store';
import { BoxView, ItemView } from './Viewer';
import { BadgeMark, Paper } from './parts';
import { CASES, CAT, clueById, itemById, ITEMS, STORY } from './data';
import { deal } from './hunt';
import type { Badge } from './hunt';
import { helperLine } from './helpers';
import { takePhoto } from './photo';
import { chime } from './sounds';
import { countOf } from './spots';
import { huntById, targetNow, today, useMysteryStore } from './store';
import type { View } from './store';
import './mystery.css';

const close = () => useMysteryStore.getState().close();

/** Calls `act` for a pressed key while the panel is open. */
function useKeys(act: (code: string) => boolean | void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat && !e.code.startsWith('Arrow')) return;
      if (act(e.code)) e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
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

function Found({ view }: { view: Extract<View, { kind: 'found' }> }) {
  return (
    <section
      className="panel mystery-panel"
      role="dialog"
      aria-label="A clue"
      data-testid="mystery-found"
    >
      <h2>You found it</h2>
      <Paper text={view.text} />
      <p className="mystery-digit">
        <b data-testid="mystery-digit">{view.digit}</b>
        <span>
          {view.last
            ? 'The last number. Now find the box.'
            : 'Keep this number for the lock. Your phone has the next riddle.'}
        </span>
      </p>
      <GoOn />
    </section>
  );
}

function Count() {
  const hunt = useMysteryStore((s) => s.hunt);
  const [wrong, setWrong] = useState<number>();
  const target = targetNow(hunt);
  const clue = target && !target.box ? clueById.get(target.id) : undefined;
  const answer = clue && countOf(clue);
  const say = useCallback(
    (n: number) => {
      if (n === answer) useMysteryStore.getState().solve();
      else {
        chime('wrong');
        setWrong(n);
      }
    },
    [answer],
  );
  useKeys(
    useCallback(
      (code) => {
        const n = digitOf(code);
        if (!n) return false;
        say(n);
        return true;
      },
      [say],
    ),
  );
  if (!clue) return null;
  return (
    <section
      className="panel mystery-panel"
      role="dialog"
      aria-label="A question"
      data-testid="mystery-count"
    >
      <h2>A small card</h2>
      <Paper text={clue.ask!} />
      <div className="mystery-numbers">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} onClick={() => say(n)}>
            {n}
          </button>
        ))}
      </div>
      <p className="panel__hint" role="status">
        {wrong
          ? `${wrong}? No. Go and count again, nobody is looking.`
          : 'Close this, count, and come back. Or press the number now.'}
      </p>
      <button onClick={close}>Close</button>
    </section>
  );
}

const insideOf = (id: string) =>
  id === 'story' ? 'key' : id === 'final' ? 'letter' : 'medal';
/** From the click of the lock to the words (ms). */
const OPENING_MS = 3600;

function Box() {
  const [hunt] = useState(() => {
    const running = useMysteryStore.getState().hunt;
    return running && huntById(running.id);
  });
  const [digits, setDigits] = useState([0, 0, 0, 0]);
  const [chosen, setChosen] = useState(0);
  const [open, setOpen] = useState(false);
  const [shake, setShake] = useState(0);

  const turn = useCallback(
    (wheel: number, by: number) => {
      if (open) return;
      chime('wheel');
      setChosen(wheel);
      setDigits((d) => d.map((n, i) => (i === wheel ? (n + by + 10) % 10 : n)));
    },
    [open],
  );
  const attempt = useCallback(() => {
    if (open) return;
    if (useMysteryStore.getState().tryCode(digits.join(''))) {
      chime('open');
      setOpen(true);
    } else {
      chime('locked');
      setShake((n) => n + 1);
    }
  }, [digits, open]);
  useKeys(
    useCallback(
      (code) => {
        const n = digitOf(code);
        if (n !== undefined && !open) {
          chime('wheel');
          setDigits((d) => d.map((x, i) => (i === chosen ? n : x)));
          setChosen((c) => Math.min(3, c + 1));
        } else if (code === 'ArrowLeft' || code === 'KeyA')
          setChosen((c) => Math.max(0, c - 1));
        else if (code === 'ArrowRight' || code === 'KeyD')
          setChosen((c) => Math.min(3, c + 1));
        else if (code === 'ArrowUp' || code === 'KeyW') turn(chosen, 1);
        else if (code === 'ArrowDown' || code === 'KeyS') turn(chosen, -1);
        else if (isGo(code)) attempt();
        else return false;
        return true;
      },
      [attempt, chosen, open, turn],
    ),
  );
  useEffect(() => {
    if (!open || !hunt) return;
    const timer = window.setTimeout(() => {
      const { won, show } = useMysteryStore.getState();
      const fixed =
        hunt.id === 'story'
          ? STORY.hunt.prize
          : hunt.id === 'final'
            ? STORY.final.prize
            : undefined;
      show({
        kind: 'prize',
        title: fixed?.title ?? "Today's medal",
        text:
          fixed?.text ??
          'A small medal with today’s date and one line: “Somebody looked properly today.”\n\nTomorrow there are four new clues.',
        badge: won[hunt.id]?.badge ?? 'bronze',
        final: hunt.id === 'final',
      });
    }, OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [open, hunt]);
  if (!hunt) return null;
  return (
    <section
      className="panel mystery-panel mystery-panel--box"
      role="dialog"
      aria-label="The brass box"
      data-testid="mystery-box"
      data-open={open}
    >
      <h2>{open ? 'Click.' : 'A brass box'}</h2>
      <BoxView
        digits={digits}
        chosen={chosen}
        open={open}
        shake={shake}
        inside={insideOf(hunt.id)}
      />
      {!open && (
        <>
          <div className="mystery-wheels">
            {digits.map((n, i) => (
              <div key={i} data-chosen={i === chosen}>
                <button
                  aria-label={`Wheel ${i + 1} up`}
                  onClick={() => turn(i, 1)}
                >
                  ▲
                </button>
                <b data-testid={`wheel-${i + 1}`}>{n}</b>
                <button
                  aria-label={`Wheel ${i + 1} down`}
                  onClick={() => turn(i, -1)}
                >
                  ▼
                </button>
              </div>
            ))}
          </div>
          <p className="mystery-yours" role="status">
            {shake > 0
              ? 'It does not move. The numbers go in the order in which you found them: '
              : 'Your numbers: '}
            <b>{hunt.steps.map((s) => s.digit).join(' · ')}</b>
          </p>
          <button
            className="primary"
            onClick={attempt}
            data-testid="mystery-try"
          >
            Try the lock
          </button>
          <p className="panel__hint">
            ← → choose a wheel · ↑ ↓ turn it, or type · Enter tries · Esc leaves
          </p>
        </>
      )}
    </section>
  );
}

const BADGE_WORDS: Record<Badge, string> = {
  gold: 'Gold: without a single hint',
  silver: 'Silver: with a little help',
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

function Item({ id }: { id: string }) {
  const count = useMysteryStore((s) => s.items.length);
  const item = itemById.get(id);
  if (!item) return null;
  return (
    <section
      className="panel mystery-panel"
      role="dialog"
      aria-label={item.name}
      data-testid="mystery-item"
    >
      <h2>{item.name}</h2>
      <ItemView id={id} />
      <p className="mystery-story">{item.story}</p>
      <p className="mystery-count">
        <b>{count}</b> of {ITEMS.length} on your shelf
        {count === ITEMS.length && '. Your phone buzzes: a message.'}
      </p>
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
    case 'found':
      return <Found view={view} />;
    case 'count':
      return <Count />;
    case 'box':
      return <Box />;
    case 'prize':
      return <Prize view={view} />;
    case 'helper':
      return <Helper id={view.id} />;
    case 'suspect':
      return <Suspect id={view.id} />;
    case 'fact':
      return <Fact id={view.id} />;
    case 'item':
      return <Item id={view.id} />;
    case 'cat':
      return <Cat />;
  }
}
