import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../../state/app-store';
import {
  CASES,
  CAT,
  clueById,
  itemById,
  ITEMS,
  STORY,
} from '../../../mystery/data';
import type { Verdict } from '../../../mystery/detective';
import {
  dayName,
  deal,
  HINT_AFTER,
  HINT_NAMES,
  hintsReady,
  minutesLeft,
} from '../../../mystery/hunt';
import type { Progress } from '../../../mystery/hunt';
import { hintPicture } from '../../../mystery/hint-pictures';
import { BadgeMark, Paper, Pips } from '../../../mystery/parts';
import type { Case } from '../../../mystery/schema';
import { whereIsAt } from '../../../mystery/spots';
import {
  targetNow,
  today,
  TRIES,
  useMysteryStore,
} from '../../../mystery/store';
import { thumbnails } from '../../../mystery/thumbs';
import { ItemView } from '../../../mystery/Viewer';
import { minutes, titleOf, WHEN_WORDS } from '../../../mystery/words';
import '../../../mystery/mystery.css';

const TABS = ['Hunt', 'Shelf', 'Cases', 'Cat'] as const;
type Tab = (typeof TABS)[number];

const pocket = () => useAppStore.getState().setOverlay(null);

function HowTo() {
  return (
    <details className="mystery-how">
      <summary>How it works</summary>
      <ul>
        <li>Read the riddle and go to the place it means.</li>
        <li>
          Your phone buzzes faster when you are near. Look for a small light.
        </li>
        <li>
          Press <kbd>E</kbd> at the thing. Some places want something else: look
          up, stand still, walk around it, knock.
        </li>
        <li>
          Every clue gives a number. Four numbers open the box, in that order.
        </li>
        <li>
          Stuck? <kbd>H</kbd> gives a hint after two, four and six minutes. Four
          friends on the campus can be asked, too. One of them is always wrong.
        </li>
        <li>No hints: gold. Up to three: silver. More: bronze.</li>
      </ul>
    </details>
  );
}

function Running({ hunt }: { hunt: Progress }) {
  const { hint, giveUp } = useMysteryStore.getState();
  const [sure, setSure] = useState(false);
  const target = targetNow(hunt)!;
  const clue = target.box ? undefined : clueById.get(target.id)!;
  const ready = hintsReady(hunt.seconds);
  return (
    <div data-testid="mystery-running">
      <h3 className="mystery-title">{titleOf(hunt.id)}</h3>
      <Pips digits={target.hunt.steps.map((s) => s.digit)} step={hunt.step} />
      <Paper
        text={
          target.box
            ? target.hunt.boxRiddle
            : target.hunt.steps[hunt.step]!.riddle
        }
      />
      {clue && hunt.hints >= 1 && <p className="bubble">{clue.easy}</p>}
      {hunt.hints >= 2 && (
        <img
          className="mystery-photo"
          src={hintPicture(target.id)}
          alt="A blurred picture of the place"
        />
      )}
      {(hunt.hints >= 3 || target.box) && (
        <p className="phone__lead">The circle on your map is the place.</p>
      )}
      {hunt.hints < 3 && (
        <button
          disabled={hunt.hints >= ready}
          onClick={hint}
          data-testid="mystery-hint"
        >
          {hunt.hints < ready
            ? `Hint: ${HINT_NAMES[hunt.hints]}`
            : `Next hint in ${minutes(HINT_AFTER[hunt.hints]! - hunt.seconds)}`}
        </button>
      )}
      {hunt.step > 0 && (
        <details className="mystery-how">
          <summary>What you found so far</summary>
          {target.hunt.steps.slice(0, hunt.step).map((s, i) => (
            <Paper
              key={s.clue}
              text={`${i + 1}. number: ${s.digit}\n${s.letter ?? clueById.get(s.clue)!.found}`}
            />
          ))}
        </details>
      )}
      <HowTo />
      <div className="phone__modes">
        <button className="primary" onClick={pocket}>
          Go and look
        </button>
        <button
          className="leave"
          onClick={() => (sure ? giveUp() : setSure(true))}
          data-testid="mystery-give-up"
        >
          {sure ? 'Really give up?' : 'Give up'}
        </button>
      </div>
    </div>
  );
}

function HuntTab() {
  const hunt = useMysteryStore((s) => s.hunt);
  const won = useMysteryStore((s) => s.won);
  const items = useMysteryStore((s) => s.items.length);
  const { start, lanterns } = useMysteryStore.getState();
  const [letter, setLetter] = useState<'story' | 'final'>();
  const name = useAppStore((s) => s.profile?.displayName ?? 'You');
  if (hunt) return <Running hunt={hunt} />;
  const begin = (id: string) => () => {
    start(id);
    pocket();
  };
  const day = today(),
    daily = won[`daily:${day}`];
  const left = minutesLeft(Date.now());
  const days = Object.keys(won).filter((id) => id.startsWith('daily:')).length;
  const all = items === ITEMS.length;
  return (
    <>
      {!won.story && (
        <section className="mystery-card mystery-card--first">
          {STORY.intro.map((line) => (
            <p className="bubble" key={line}>
              {line}
            </p>
          ))}
          <button
            className="primary"
            onClick={begin('story')}
            data-testid="mystery-start-story"
          >
            Send me the first riddle
          </button>
        </section>
      )}
      {all && (
        <section className="mystery-card">
          <h3 className="mystery-title">{STORY.final.title}</h3>
          {won.final ? (
            <p className="phone__lead">
              <BadgeMark badge={won.final.badge} /> in{' '}
              {minutes(won.final.seconds)} minutes
            </p>
          ) : (
            <p className="bubble">{STORY.final.message}</p>
          )}
          {won.final ? (
            <div className="phone__modes">
              <button onClick={() => setLetter('final')}>
                Read the letter
              </button>
              <button
                onClick={() => {
                  lanterns();
                  pocket();
                }}
              >
                Lanterns again
              </button>
            </div>
          ) : (
            <button
              className="primary"
              onClick={begin('final')}
              data-testid="mystery-start-final"
            >
              I am coming
            </button>
          )}
        </section>
      )}
      <section className="mystery-card">
        <h3 className="mystery-title">Today&apos;s mystery</h3>
        <p className="phone__lead">
          {dayName(day)}. The same four clues for everybody, today only.
        </p>
        {daily ? (
          <p className="phone__lead" data-testid="mystery-daily-done">
            <BadgeMark badge={daily.badge} /> Found in {minutes(daily.seconds)}{' '}
            minutes. The next one comes in{' '}
            {left > 90 ? `${Math.round(left / 60)} hours` : `${left} minutes`}.
          </p>
        ) : (
          <button
            className={won.story ? 'primary' : undefined}
            onClick={begin(`daily:${day}`)}
            data-testid="mystery-start-daily"
          >
            Start today&apos;s hunt
          </button>
        )}
        {days > 0 && (
          <small>
            {days} daily {days === 1 ? 'mystery' : 'mysteries'} solved so far
          </small>
        )}
      </section>
      {won.story && (
        <section className="mystery-card">
          <h3 className="mystery-title">{STORY.hunt.title}</h3>
          <p className="phone__lead">
            <BadgeMark badge={won.story.badge} /> in{' '}
            {minutes(won.story.seconds)} minutes
          </p>
          <div className="phone__modes">
            <button onClick={() => setLetter('story')}>Look at the key</button>
            <button onClick={begin('story')}>Play it again</button>
          </div>
        </section>
      )}
      {letter && (
        <Paper
          text={(letter === 'story'
            ? STORY.hunt
            : STORY.final
          ).prize.text.replace('{name}', name)}
        />
      )}
      <HowTo />
    </>
  );
}

function ShelfTab() {
  const items = useMysteryStore((s) => s.items);
  const [chosen, setChosen] = useState<string>();
  const pictures = useMemo(() => new Map(thumbnails(items)), [items]);
  const item = chosen ? itemById.get(chosen) : undefined;
  const have = item && items.includes(item.id);
  return (
    <>
      <p className="phone__lead">
        <b>{items.length}</b> of {ITEMS.length} small things of the first batch.
        {items.length === ITEMS.length
          ? ' All of them!'
          : ' Tap an empty place for a whisper.'}
      </p>
      {item && (
        <section className="mystery-card" data-testid="shelf-item">
          <h3 className="mystery-title">
            {have ? item.name : 'Not yet found'}
          </h3>
          {have ? (
            <>
              <ItemView id={item.id} />
              <p>{item.story}</p>
            </>
          ) : (
            <>
              <p className="bubble">{item.whisper}</p>
              {item.when !== 'any' && (
                <small>
                  You find it {WHEN_WORDS[item.when]}. If real Lahore does not
                  help, choose the fast day in the settings and the weather or
                  hour with T.
                </small>
              )}
            </>
          )}
        </section>
      )}
      <ul className="mystery-shelf">
        {ITEMS.map((i) => {
          const found = items.includes(i.id);
          return (
            <li key={i.id}>
              <button
                aria-label={found ? i.name : 'Empty place'}
                data-found={found}
                data-chosen={i.id === chosen}
                onClick={() => setChosen(i.id === chosen ? undefined : i.id)}
              >
                {found && pictures.get(i.id) ? (
                  <img src={pictures.get(i.id)} alt="" />
                ) : (
                  <span>{found ? '★' : '?'}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const VERDICTS: Record<Verdict, string> = {
  right: '',
  'no-clash':
    'These two notes can both be true. Find two that cannot, then accuse.',
  'wrong-person':
    'These two notes do not fit together, well seen. But it does not follow that this person took it.',
};

function CaseFile({ c, back }: { c: Case; back: () => void }) {
  const file = useMysteryStore((s) => s.cases[c.id]);
  const { accuse, openCase } = useMysteryStore.getState();
  const [who, setWho] = useState<string>();
  const [picked, setPicked] = useState<string[]>([]);
  const [verdict, setVerdict] = useState<Verdict>();
  const notes = file?.notes ?? [],
    done = file?.done;
  const sentences = [
    ...c.facts.map((f) => ({ id: f.id, by: f.title, text: f.text })),
    ...c.suspects.flatMap((p) =>
      p.says.map((q) => ({ id: q.id, by: p.name, text: q.text })),
    ),
  ];
  const culprit = c.suspects.find((p) => p.id === c.culprit)!;
  const accused = c.suspects.find((p) => p.id === who);
  const pick = (id: string) => {
    setVerdict(undefined);
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2),
    );
  };
  return (
    <div data-testid={`case-${c.id}`}>
      <h3 className="mystery-title">{c.title}</h3>
      <p className="phone__lead">{c.intro}</p>
      {done && (
        <section className="mystery-card" data-testid="case-done">
          <strong>
            {done === 'solved'
              ? `Solved. It was ${culprit.name}.`
              : `Nobody believed you any more, so ${culprit.name} came by alone.`}
          </strong>
          <p className="bubble">{culprit.accused}</p>
        </section>
      )}
      <h4 className="mystery-sub">Go and see</h4>
      <ul className="mystery-people">
        {c.facts.map((f) => (
          <li key={f.id} data-done={notes.includes(f.id)}>
            <b>{f.title}</b>
            <small>{whereIsAt(f.at)}</small>
          </li>
        ))}
        {c.suspects.map((p) => (
          <li key={p.id} data-done={p.says.every((q) => notes.includes(q.id))}>
            <b>{p.name}</b>
            <small>{p.area ?? whereIsAt(p.at)}</small>
          </li>
        ))}
      </ul>
      {!done && <small>They are the small circles on your map.</small>}
      <h4 className="mystery-sub">Your notebook</h4>
      {!notes.length && (
        <p className="phone__lead">
          Still empty. Talk to all five and write down what they say.
        </p>
      )}
      <ul className="mystery-notes">
        {sentences
          .filter((s) => notes.includes(s.id))
          .map((s) => (
            <li key={s.id}>
              <button
                aria-pressed={picked.includes(s.id)}
                disabled={Boolean(done)}
                onClick={() => pick(s.id)}
                data-testid={`note-${s.id}`}
              >
                <b>{s.by}</b> {s.text}
              </button>
            </li>
          ))}
      </ul>
      {!done && notes.length >= 2 && (
        <section className="mystery-card">
          <p className="phone__lead">
            Tap two notes that cannot both be true. Then say who took it.
          </p>
          <div className="mystery-suspects">
            {c.suspects.map((p) => (
              <button
                key={p.id}
                aria-pressed={who === p.id}
                onClick={() => {
                  setWho(p.id);
                  setVerdict(undefined);
                }}
                data-testid={`accuse-${p.id}`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!who || picked.length < 2}
            onClick={() => setVerdict(accuse(who!, [picked[0]!, picked[1]!]))}
            data-testid="accuse"
          >
            {accused ? `It was ${accused.name}` : 'Accuse'}
          </button>
          {verdict && verdict !== 'right' && (
            <p role="status" data-testid="verdict">
              {accused && <em>“{accused.accused}”</em>} {VERDICTS[verdict]}{' '}
              {TRIES - (file?.tries ?? 0)} more{' '}
              {TRIES - (file?.tries ?? 0) === 1 ? 'try' : 'tries'}.
            </p>
          )}
        </section>
      )}
      <div className="phone__modes">
        <button onClick={back}>All cases</button>
        {!done && (
          <button
            className="leave"
            onClick={() => {
              openCase(undefined);
              back();
            }}
          >
            Put it away
          </button>
        )}
      </div>
    </div>
  );
}

function CasesTab() {
  const caseId = useMysteryStore((s) => s.caseId);
  const cases = useMysteryStore((s) => s.cases);
  const { openCase } = useMysteryStore.getState();
  const [open, setOpen] = useState(caseId);
  const c = CASES.find((x) => x.id === open);
  if (c) return <CaseFile key={c.id} c={c} back={() => setOpen(undefined)} />;
  return (
    <>
      <p className="phone__lead">
        Who took the project? Question five people, write down what they say,
        and find the two sentences that do not fit together.
      </p>
      <ul className="task-list">
        {CASES.map((x) => {
          const file = cases[x.id];
          return (
            <li key={x.id}>
              <strong>{x.title}</strong>
              <small>
                {x.where}
                {file?.done
                  ? file.done === 'solved'
                    ? ' · solved'
                    : ' · closed'
                  : caseId === x.id
                    ? ' · open'
                    : ''}
              </small>
              <p>{x.intro}</p>
              <button
                className={file?.done ? undefined : 'primary'}
                onClick={() => {
                  if (!file?.done) openCase(x.id);
                  setOpen(x.id);
                }}
                data-testid={`open-case-${x.id}`}
              >
                {file?.done ? 'Read again' : file ? 'Go on' : 'Take the case'}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CatTab() {
  const diary = useMysteryStore((s) => s.diary);
  const day = today();
  const place = deal(CAT.places, 1, day, 'cat').cards[0]!;
  const met = diary.some((p) => p.day === day);
  return (
    <>
      <p className="phone__lead">
        {CAT.name} is a small ginger cat. Every day it lives somewhere else.
      </p>
      <p className="bubble" data-testid="cat-hint">
        {met
          ? `You met ${CAT.name} today. Tomorrow it moves on.`
          : `Somebody saw ${CAT.name} today near: ${place.area}.`}
      </p>
      <h4 className="mystery-sub">The diary of {CAT.name}</h4>
      {!diary.length && (
        <p className="phone__lead">
          Pages come when you meet. Pat first, photo after.
        </p>
      )}
      <ul className="mystery-diary">
        {[...diary].reverse().map((p) => {
          const at = CAT.places.find((x) => x.id === p.place);
          return (
            <li key={p.day}>
              <small>
                {dayName(p.day)} · {at?.area}
              </small>
              {p.photo && (
                <img className="mystery-photo" src={p.photo} alt="" />
              )}
              <Paper text={at?.diary ?? 'I was here.'} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The phone app: the hunts, the shelf, the cases and the cat's diary. */
export default function MysteryApp() {
  const unfinished = useMysteryStore((s) => Boolean(s.caseId && !s.hunt));
  const [tab, setTab] = useState<Tab>(unfinished ? 'Cases' : 'Hunt');
  // Opening the app is as good as reading the message.
  useEffect(() => {
    const { told, tell } = useMysteryStore.getState();
    if (!told) tell();
  }, []);
  return (
    <div className="mystery-app" data-testid="mystery-app">
      <div className="mystery-tabs" role="tablist" aria-label="Mystery">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={t === tab}
            onClick={() => setTab(t)}
            data-testid={`mystery-tab-${t.toLowerCase()}`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Hunt' && <HuntTab />}
      {tab === 'Shelf' && <ShelfTab />}
      {tab === 'Cases' && <CasesTab />}
      {tab === 'Cat' && <CatTab />}
    </div>
  );
}
