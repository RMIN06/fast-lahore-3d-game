import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../../state/app-store';
import {
  boxById,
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
  HELP_COSTS,
  isTold,
  minutesLeft,
  nextHelp,
  PIECES,
} from '../../../mystery/hunt';
import type { Progress } from '../../../mystery/hunt';
import { BadgeMark, Paper, Pips } from '../../../mystery/parts';
import type { Case } from '../../../mystery/schema';
import { leadToFact } from '../../../mystery/lead';
import { whereIsAt } from '../../../mystery/spots';
import {
  firstTab,
  targetNow,
  THINGS,
  today,
  TRIES,
  useMysteryStore,
} from '../../../mystery/store';
import { thumbnails } from '../../../mystery/thumbs';
import { ItemView } from '../../../mystery/Viewer';
import { minutes, titleOf } from '../../../mystery/words';
import '../../../mystery/mystery.css';

const TABS = ['Hunt', 'Shelf', 'Cases', 'Cat'] as const;
type Tab = (typeof TABS)[number];
const TAB_WORDS: Record<Tab, string> = {
  Hunt: 'Photo',
  Shelf: 'Hidden',
  Cases: 'Cases',
  Cat: 'Cat',
};

const pocket = () => useAppStore.getState().setOverlay(null);

function HowTo() {
  return (
    <details className="mystery-how">
      <summary>How it works</summary>
      <ul>
        <li>
          You hold one torn piece. It shows a place on the campus, blurred.
          Every half minute it gets clearer.
        </li>
        <li>
          Near the place your heart beats and something glows. Hold <kbd>E</kbd>{' '}
          and move it all aside: there is the next piece.
        </li>
        <li>
          Four pieces and tape make the whole photo. On its back is the place of
          a brass box. The four numbers on the pieces open it.
        </li>
        <li>
          <kbd>H</kbd> makes the picture clear at once. It only costs{' '}
          {HELP_COSTS} points.
        </li>
        <li>
          Four friends on the campus can be asked, too. One of them is always
          wrong.
        </li>
      </ul>
    </details>
  );
}

const ask = (id: string) => () => useMysteryStore.getState().ask(id);

/** A photo that is on, or waits in the pocket. */
function Running({ hunt, on }: { hunt: Progress; on: boolean }) {
  const { help, leave } = useMysteryStore.getState();
  const target = targetNow(hunt)!;
  const next = nextHelp(hunt);
  const letters = target.hunt.steps
    .slice(0, hunt.step)
    .flatMap((s) => (s.letter ? [s.letter] : []));
  return (
    <section
      className="mystery-card mystery-card--first"
      data-testid="mystery-running"
    >
      <h3 className="mystery-title">{titleOf(hunt.id)}</h3>
      <Pips digits={target.hunt.steps.map((s) => s.digit)} step={hunt.step} />
      <p className="phone__lead">
        {target.box
          ? 'The photo is whole. The box is at the place on its back.'
          : `You have ${hunt.step + 1} of ${PIECES} pieces. The front one shows where the next one is.`}
      </p>
      {isTold(hunt) && (
        <p className="bubble">
          {(clueById.get(target.id) ?? boxById.get(target.id))!.easy}
        </p>
      )}
      {on && next && (
        <button onClick={help} data-testid="mystery-hint">
          {next === 'clear' ? 'Clear picture now' : 'Tell me the place'} (−
          {HELP_COSTS} points)
        </button>
      )}
      <div className="phone__modes">
        <button
          className="primary"
          onClick={on ? pocket : ask(hunt.id)}
          data-testid="mystery-go-on-hunt"
        >
          {on ? 'Go and look' : 'Go on'}
        </button>
        {on && (
          <button
            className="leave"
            onClick={leave}
            data-testid="mystery-give-up"
          >
            Leave
          </button>
        )}
      </div>
      {letters.length > 0 && (
        <details className="mystery-how">
          <summary>What is written on the pieces</summary>
          {letters.map((text) => (
            <Paper key={text} text={text} />
          ))}
        </details>
      )}
    </section>
  );
}

function HuntTab() {
  const hunt = useMysteryStore((s) => s.hunt);
  const resting = useMysteryStore((s) => s.resting);
  const won = useMysteryStore((s) => s.won);
  const items = useMysteryStore((s) => s.items.length);
  const { lanterns } = useMysteryStore.getState();
  const [letter, setLetter] = useState<'story' | 'final'>();
  const name = useAppStore((s) => s.profile?.displayName ?? 'You');
  const now = hunt ?? resting;
  const day = today(),
    dayId = `daily:${day}`,
    daily = won[dayId];
  const left = minutesLeft(Date.now());
  const days = Object.keys(won).filter((id) => id.startsWith('daily:')).length;
  const all = items === ITEMS.length;
  return (
    <>
      {now && <Running hunt={now} on={Boolean(hunt)} />}
      {!hunt && !won.story && now?.id !== 'story' && (
        <section className="mystery-card mystery-card--first">
          {STORY.intro.map((line) => (
            <p className="bubble" key={line}>
              {line}
            </p>
          ))}
          <button
            className="primary"
            onClick={ask('story')}
            data-testid="mystery-start-story"
          >
            Give me the first piece
          </button>
        </section>
      )}
      {!hunt && all && now?.id !== 'final' && (
        <section className="mystery-card">
          <h3 className="mystery-title">{STORY.final.title}</h3>
          {won.final ? (
            <>
              <p className="phone__lead">
                <BadgeMark badge={won.final.badge} /> in{' '}
                {minutes(won.final.seconds)} minutes
              </p>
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
            </>
          ) : (
            <>
              <p className="bubble">{STORY.final.message}</p>
              <button
                className="primary"
                onClick={ask('final')}
                data-testid="mystery-start-final"
              >
                I am coming
              </button>
            </>
          )}
        </section>
      )}
      {!hunt && now?.id !== dayId && (
        <section className="mystery-card">
          <h3 className="mystery-title">Today&apos;s photo</h3>
          <p className="phone__lead">
            {dayName(day)}. The same four pieces for everybody, today only.
          </p>
          {daily ? (
            <p className="phone__lead" data-testid="mystery-daily-done">
              <BadgeMark badge={daily.badge} /> Done in {minutes(daily.seconds)}{' '}
              minutes. The next one comes in{' '}
              {left > 90 ? `${Math.round(left / 60)} hours` : `${left} minutes`}
              .
            </p>
          ) : (
            <button
              className={won.story ? 'primary' : undefined}
              onClick={ask(dayId)}
              data-testid="mystery-start-daily"
            >
              Take today&apos;s photo
            </button>
          )}
          {days > 0 && (
            <small>
              {days} daily {days === 1 ? 'photo' : 'photos'} so far
            </small>
          )}
        </section>
      )}
      {!hunt && won.story && now?.id !== 'story' && (
        <section className="mystery-card">
          <h3 className="mystery-title">{STORY.hunt.title}</h3>
          <p className="phone__lead">
            <BadgeMark badge={won.story.badge} /> in{' '}
            {minutes(won.story.seconds)} minutes
          </p>
          <div className="phone__modes">
            <button onClick={() => setLetter('story')}>Look at the key</button>
            <button onClick={ask('story')}>Play it again</button>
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

const ALL_IDS = ITEMS.map((i) => i.id);

function ShelfTab() {
  const items = useMysteryStore((s) => s.items);
  const seeking = useMysteryStore((s) => s.seeking);
  const thing = useMysteryStore((s) => s.thing);
  const { seek, start, leave } = useMysteryStore.getState();
  const [chosen, setChosen] = useState<string>();
  const pictures = useMemo(() => thumbnails(ALL_IDS), []);
  const item = chosen ? itemById.get(chosen) : undefined;
  const have = item && items.includes(item.id);
  const all = items.length === ITEMS.length;
  return (
    <>
      <p className="phone__lead">
        <b data-testid="shelf-count">{items.length}</b> of {ITEMS.length} hidden
        things.
        {all
          ? ' All of them!'
          : ' Every 5 bring points, all of them a bomb. Tap a shadow.'}
      </p>
      {!all &&
        (seeking ? (
          <button
            className="leave"
            onClick={leave}
            data-testid="mystery-leave-things"
          >
            Stop looking
          </button>
        ) : (
          <button
            className="primary"
            onClick={ask(THINGS)}
            data-testid="mystery-start-things"
          >
            Look for hidden things
          </button>
        ))}
      {item && (
        <section className="mystery-card" data-testid="shelf-item">
          <h3 className="mystery-title">
            {have ? item.name : 'Only a shadow'}
          </h3>
          {have ? (
            <>
              <ItemView id={item.id} />
              <p>{item.story}</p>
            </>
          ) : (
            <>
              <p className="bubble">{item.whisper}</p>
              <button
                onClick={() => {
                  start(THINGS);
                  seek(item.id);
                  pocket();
                }}
                data-testid="shelf-seek"
              >
                {thing === item.id ? 'Go and look' : 'Look for this one'}
              </button>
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
                aria-label={found ? i.name : 'A shadow'}
                data-found={found}
                data-chosen={i.id === chosen}
                onClick={() => setChosen(i.id === chosen ? undefined : i.id)}
              >
                {pictures.get(i.id) ? (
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
            {!done && !notes.includes(f.id) && (
              <button onClick={() => leadToFact(f)} data-testid={`way-${f.id}`}>
                Show the way
              </button>
            )}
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
  const [tab, setTab] = useState<Tab>(firstTab);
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
            {TAB_WORDS[t]}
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
