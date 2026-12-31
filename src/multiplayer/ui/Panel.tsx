import { accountsOpen, guestName } from '../../account/store';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useTaskStore } from '../../state/task-store';
import { keepsKey } from '../../ui/arrow-focus';
import type { MiniGameId } from '../../minigames/schema';
import { SHARED_GAMES, titleOf } from '../games';
import { isIn } from '../games/court';
import { lobbyUrl, useFriendsStore } from '../open';
import {
  CODE_LENGTH,
  codeSchema,
  GROUP_SIZES,
  NAME_LENGTH,
  REFUSALS,
} from '../protocol';
import type { GroupSize } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { useVoiceStore } from '../voice/store';
import { colourOf } from './colours';
import { goTo, useLastRoom, useWhereabouts } from './company';
import { useFreeMouse } from './mouse';
import { useLeaderName } from './names';
import { useWatchable } from './watching';
import { offerToAll, openLobby } from './start';
import { gameWords, inviteLink, me, nameAtFirst, nameProblem } from './words';

const close = () => useFriendsStore.getState().close();

/** Keys that the game may still have while the panel is open. */
const PASS =
  /^(Arrow|Tab$|Enter$|NumpadEnter$|Shift|Control|Alt|Meta|Key[PMTZ]$)/;

/** Play with friends (O): a room, who is in it, voices and games. */
export function Panel() {
  const inside = useRoomStore((s) => s.status === 'in' || s.status === 'lost');
  const plate = useRef<HTMLElement>(null);
  useFreeMouse();
  // Enter is the next step at once: make, join, or copy the link.
  useEffect(() => {
    const first = plate.current?.querySelector<HTMLElement>('[data-first]');
    (first ?? plate.current)?.focus();
  }, [inside]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = keepsKey(e);
      if (e.code === 'Escape' || (e.code === 'KeyO' && !typing)) {
        e.preventDefault();
        if (!e.repeat) close();
      } else if (!typing && PASS.test(e.code)) return;
      // Nobody walks, answers or jumps from what is typed here.
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return (
    <section
      ref={plate}
      tabIndex={-1}
      className="panel friends"
      role="dialog"
      aria-label="Play with friends"
      data-testid="friends-panel"
    >
      <h2>Play with friends</h2>
      {inside ? <Room /> : <Door />}
      {lobbyUrl && (
        <button
          data-testid="friends-online"
          onClick={() => useFriendsStore.setState({ view: 'online' })}
        >
          Who is online
        </button>
      )}
      <button onClick={close}>Close</button>
    </section>
  );
}

/** The link goes to the clipboard as soon as the room is there. */
let copyNext = false;

/** No room yet: one press makes one, or joins the one of a friend. */
function Door() {
  const joining = useRoomStore((s) => s.status === 'joining');
  const problem = useRoomStore((s) => s.problem);
  const { create, join, leave } = useRoomStore.getState();
  const [name, setName] = useState(nameAtFirst);
  const guest = Boolean(guestName());
  const [asked] = useState(() => useFriendsStore.getState().invited);
  // Thrown out by a bad line: the way back is one press.
  const [back] = useState(() =>
    problem && problem !== REFUSALS.removed && problem !== REFUSALS['no-room']
      ? useLastRoom.getState().code
      : undefined,
  );
  const [code, setCode] = useState(asked ?? back ?? '');
  const [size, setSize] = useState<GroupSize>(5);
  const [wrong, setWrong] = useState<string>();
  const [named] = useState(() => !nameProblem(name));
  // The link has done its work.
  useEffect(() => useFriendsStore.setState({ invited: undefined }), []);

  const go = (enter: (name: string) => void) => {
    const why = nameProblem(name);
    setWrong(why);
    if (why) return;
    me.name = name;
    enter(name.trim());
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go((as) => {
      copyNext = false;
      if (codeSchema.safeParse(code).success) join(code, as);
      else setWrong(`A code has ${CODE_LENGTH} letters. Look at it again.`);
    });
  };
  const said = wrong ?? problem;
  const comes = Boolean(asked ?? back);
  const first = (on: boolean) => (on ? { 'data-first': true } : {});

  const joinPart = (
    <form
      key="join"
      className={comes ? 'friends__big' : 'friends__part'}
      onSubmit={submit}
    >
      <h3>
        {asked
          ? 'A friend waits for you'
          : back
            ? 'Back to your friends'
            : 'You have a code?'}
      </h3>
      <div className="friends__line">
        <input
          aria-label="Room code"
          placeholder="CODE"
          value={code}
          maxLength={CODE_LENGTH}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button
          className={comes ? 'primary' : undefined}
          {...first(comes && named)}
        >
          Join
        </button>
      </div>
    </form>
  );
  const makePart = (
    <div key="make" className={comes ? 'friends__part' : 'friends__big'}>
      <div className="friends__line">
        <button
          className={comes ? undefined : 'primary'}
          {...first(!comes && named)}
          onClick={() =>
            go((as) => {
              copyNext = true;
              create(size, as);
            })
          }
        >
          Make a room
        </button>
        <fieldset>
          <legend className="gone">Size of the group</legend>
          {GROUP_SIZES.map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="group-size"
                checked={size === n}
                onChange={() => setSize(n)}
              />
              Up to {n}
            </label>
          ))}
        </fieldset>
      </div>
      <p className="panel__hint">
        The invite link is copied for you. Paste it to your friends.
      </p>
    </div>
  );
  return (
    <>
      {said && !joining && (
        <p role="alert" className="friends__problem">
          {said}
        </p>
      )}
      <label className="friends__name">
        Your name in the room
        <input
          value={name}
          maxLength={NAME_LENGTH}
          autoComplete="off"
          readOnly={guest}
          {...first(!named)}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {joining ? (
        <div className="friends__big">
          <p role="status">Opening the room…</p>
          <button onClick={leave}>Cancel</button>
        </div>
      ) : guest ? (
        <>
          {joinPart}
          <p className="panel__hint">
            Guests join the room of a friend. Only students can make one.
          </p>
        </>
      ) : comes ? (
        [joinPart, makePart]
      ) : (
        [makePart, joinPart]
      )}
      <p className="panel__hint">
        Friends see this name, how you look and where you walk. They hear you
        only when you turn your microphone on.
      </p>
    </>
  );
}

const SURE_MS = 4000;

/** Asks once more before it does something to somebody. */
function Twice(p: { label: string; name: string; act: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = window.setTimeout(() => setSure(false), SURE_MS);
    return () => window.clearTimeout(timer);
  }, [sure]);
  return (
    <button
      aria-label={`${sure ? 'Really: ' : ''}${p.label}, ${p.name}`}
      onClick={() => {
        setSure(!sure);
        if (sure) p.act();
      }}
    >
      {sure ? 'Sure?' : p.label}
    </button>
  );
}

function Room() {
  const { code, size, status, you, leader, peers, problem } = useRoomStore();
  const speaking = useVoiceStore((s) => s.speaking);
  const talking = useVoiceStore((s) => s.talking);
  const muted = useVoiceStore((s) => s.muted);
  const { mute } = useVoiceStore.getState();
  const { remove, lead, leave, report } = useRoomStore.getState();
  // Whom you have reported here already.
  const [told, setTold] = useState<string[]>([]);
  const leads = leader === you;
  const watchable = useWatchable();
  const at = useWhereabouts();
  const [stuck, setStuck] = useState<string>();
  const plays = useSideStore((s) => Boolean(s.solo));
  const busy = useRoomStore((s) => Boolean(s.match && isIn(s.match, s.you)));
  const watch = (whom: string, name: string) =>
    plays || busy || !watchable.some((w) => w.whom === whom) ? null : (
      <button
        aria-label={`Watch ${name}`}
        onClick={() => {
          useSideStore.getState().watch(whom);
          close();
        }}
      >
        Watch
      </button>
    );
  return (
    <>
      <Code code={code ?? ''} />
      {status === 'lost' && (
        <p role="status" className="friends__lost">
          Connection lost, trying again… Your place is kept for a moment.
        </p>
      )}
      {problem && (
        <p role="alert" className="friends__problem">
          {problem}
        </p>
      )}
      <h3>
        In the room: {peers.length + 1} of {size}
      </h3>
      <ul className="friends__people">
        <li>
          <i style={{ background: colourOf(you ?? '') }} aria-hidden />
          <p>
            <b>{me.name?.trim() || 'You'}</b>
            <small>
              {['you', leads && 'leader', talking && 'speaking']
                .filter(Boolean)
                .join(' · ')}
            </small>
          </p>
        </li>
        {peers.map((p) => (
          <li key={p.id} data-testid="friend">
            <i style={{ background: colourOf(p.id) }} aria-hidden />
            <p>
              <b>{p.name}</b>
              <small>
                {[
                  p.id === leader && 'leader',
                  p.away && 'away',
                  speaking[p.id] && !muted[p.id] && 'speaking',
                  !p.away && at.get(p.id)?.doing,
                  !p.away && at.get(p.id)?.place,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </p>
            {watch(p.id, p.name)}
            {!p.away && (
              <button
                aria-label={`Go to ${p.name}`}
                onClick={() => {
                  const why = goTo(p.id);
                  setStuck(why);
                  if (!why) close();
                }}
              >
                Go there
              </button>
            )}
            <button
              aria-pressed={Boolean(muted[p.id])}
              aria-label={`Mute ${p.name}`}
              onClick={() => mute(p.id, !muted[p.id])}
            >
              {muted[p.id] ? 'Muted' : 'Mute'}
            </button>
            {accountsOpen &&
              !guestName() &&
              /^Guest-\d/.test(p.name) &&
              (told.includes(p.id) ? (
                <small role="status">Reported</small>
              ) : (
                <Twice
                  label="Report"
                  name={p.name}
                  act={() => {
                    report(p.id);
                    setTold([...told, p.id]);
                  }}
                />
              ))}
            {leads && (
              <>
                <Twice
                  label="Make leader"
                  name={p.name}
                  act={() => lead(p.id)}
                />
                <Twice label="Remove" name={p.name} act={() => remove(p.id)} />
              </>
            )}
          </li>
        ))}
      </ul>
      {stuck && (
        <p role="alert" className="friends__problem">
          {stuck}
        </p>
      )}
      {peers.length === 0 && (
        <p>Nobody else is here yet. Send the link to your friends.</p>
      )}
      <Now leads={leads} watch={watch('room', 'the game')} />
      <div className="friends__part friends__line">
        <Microphone />
        <button className="leave" onClick={leave}>
          Leave the room
        </button>
      </div>
      <Together leads={leads} />
      <details className="friends__part">
        <summary>
          More <small>voice and keys</small>
        </summary>
        <VoiceMode />
        <p className="panel__hint">
          <kbd>I</kbd> write to your friends · <kbd>C</kbd> quick calls ·{' '}
          <kbd>Z</kbd> talk
        </p>
      </details>
    </>
  );
}

function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState<boolean>();
  const link = inviteLink(code, window.location.href);
  const copy = (asked: boolean) =>
    void Promise.resolve(navigator.clipboard?.writeText(link)).then(
      () => setCopied(Boolean(navigator.clipboard)),
      // Not asked for by a press: then the button is still there.
      () => asked && setCopied(false),
    );
  // Whoever made the room has the link at once.
  useEffect(() => {
    if (!code || !copyNext) return;
    copyNext = false;
    copy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for every new room
  }, [code]);
  return (
    <>
      <div className="friends__line friends__ticket">
        <p className="friends__code">
          Code <b data-testid="room-code">{code}</b>
        </p>
        <button className="primary" data-first onClick={() => copy(true)}>
          Copy invite link
        </button>
      </div>
      <p role="status" className="panel__hint">
        {copied === true && 'Copied. Paste it to your friends.'}
        {copied === false && 'The browser did not copy it. Copy it from here:'}
      </p>
      {copied === false && (
        <input
          aria-label="Invite link"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}

function Microphone() {
  const mic = useVoiceStore((s) => s.mic);
  const { turnOn, turnOff } = useVoiceStore.getState();
  return (
    <>
      {mic === 'blocked' && (
        <p role="alert" className="friends__problem">
          The browser does not give the microphone to the game. Allow it at the
          address bar, then try again.
        </p>
      )}
      {mic === 'missing' && (
        <p role="alert" className="friends__problem">
          Talking does not work here. Is a microphone connected? If it is, try a
          new Chrome or Edge.
        </p>
      )}
      {mic === 'on' ? (
        <button onClick={() => turnOff()}>Turn microphone off</button>
      ) : (
        <button disabled={mic === 'asking'} onClick={() => turnOn()}>
          {mic === 'asking'
            ? 'The browser is asking you…'
            : 'Turn microphone on'}
        </button>
      )}
    </>
  );
}

function VoiceMode() {
  const mode = useVoiceStore((s) => s.mode);
  const { setMode } = useVoiceStore.getState();
  return (
    <>
      <h3>When your friends hear you</h3>
      <fieldset>
        <legend className="gone">When your friends hear you</legend>
        <label>
          <input
            type="radio"
            name="voice-mode"
            checked={mode === 'hold'}
            onChange={() => setMode('hold')}
          />
          Hold Z to talk
        </label>
        <label>
          <input
            type="radio"
            name="voice-mode"
            checked={mode === 'open'}
            onChange={() => setMode('open')}
          />
          Always open
        </label>
      </fieldset>
    </>
  );
}

/** What all do at the moment: a game that is on, or one that is offered. */
function Now({ leads, watch }: { leads: boolean; watch: ReactNode }) {
  const match = useRoomStore((s) => s.match);
  const offer = useRoomStore((s) => s.offer);
  const now = match ?? offer;
  const words = now && gameWords(now.game, now.mode);
  if (!words) return null;
  return (
    <div className="friends__part friends__line" data-testid="friends-now">
      <b>
        {words.title} {match ? 'is on' : 'is about to start'}
      </b>
      {match ? (
        <>
          {watch}
          {leads && (
            <Twice
              label="End the game"
              name="for everybody"
              act={() => useRoomStore.getState().endMatch()}
            />
          )}
        </>
      ) : (
        <button className="primary" onClick={() => openLobby(words.id)}>
          Open the start screen
        </button>
      )}
    </div>
  );
}

/** So many stand there at first: the grounds and the tables. */
const FIRST_GAMES = 10;

/** Every game that friends can play together, one press each, from anywhere. */
function Together({ leads }: { leads: boolean }) {
  const busy = useRoomStore((s) => Boolean(s.match ?? s.offer));
  const lost = useRoomStore((s) => s.status === 'lost');
  const friends = useRoomStore((s) => s.peers.some((p) => !p.away));
  const leader = useLeaderName();
  const [all, setAll] = useState(false);
  if (busy) return null;
  const ask = (game: MiniGameId) => {
    useRoomStore.getState().wish(game);
    close();
    useTaskStore.getState().notify(`${leader} knows what you want.`);
  };
  return (
    <div className="friends__part">
      <h3>{leads ? 'Invite all to a game' : 'Ask for a game'}</h3>
      {!friends ? (
        <p>You choose the games here as soon as a friend is in the room.</p>
      ) : (
        <ul className="friends__games">
          {SHARED_GAMES.slice(0, all ? undefined : FIRST_GAMES).map((g) => (
            <li key={g.id} data-testid={`shared-${g.id}`}>
              <button
                disabled={lost}
                aria-label={`${titleOf(g.id)}: ${leads ? 'Start with friends' : `ask ${leader}`}`}
                onClick={() =>
                  leads ? offerToAll(g.id, g.modes[0]!) : ask(g.id)
                }
              >
                {titleOf(g.id)}
              </button>
            </li>
          ))}
          {!all && (
            <li>
              <button className="friends__all" onClick={() => setAll(true)}>
                All {SHARED_GAMES.length} games
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
