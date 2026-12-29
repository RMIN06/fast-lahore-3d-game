import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useAppStore } from '../../state/app-store';
import { useGuideStore } from '../../state/guide-store';
import type { MiniGameId } from '../../minigames/schema';
import { keepsKey } from '../../ui/arrow-focus';
import type { SharedGame } from '../contract';
import { SHARED_GAMES, titleOf } from '../games';
import { isIn } from '../games/court';
import { lobbyUrl, useFriendsStore } from '../open';
import { CODE_LENGTH, codeSchema, GROUP_SIZES, NAME_LENGTH } from '../protocol';
import type { GroupSize } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { useVoiceStore } from '../voice/store';
import { useFreeMouse } from './mouse';
import { useVenue } from './venue';
import { useWatchable } from './watching';
import { offerToAll, openLobby } from './start';
import { firstName, gameWords, inviteLink, me, nameProblem } from './words';

const close = () => useFriendsStore.getState().close();

/** Keys that the game may still have while the panel is open. */
const PASS =
  /^(Arrow|Tab$|Enter$|NumpadEnter$|Shift|Control|Alt|Meta|Key[PMTZ]$)/;

/** Play with friends (O): a room, who is in it, voices and games. */
export function Panel() {
  const inside = useRoomStore((s) => s.status === 'in' || s.status === 'lost');
  const plate = useRef<HTMLElement>(null);
  useFreeMouse();
  useEffect(() => plate.current?.focus(), [inside]);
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

/** No room yet: make one or join one. */
function Door() {
  const joining = useRoomStore((s) => s.status === 'joining');
  const problem = useRoomStore((s) => s.problem);
  const { create, join, leave } = useRoomStore.getState();
  const [name, setName] = useState(
    () => me.name ?? firstName(useAppStore.getState().profile?.displayName),
  );
  const [code, setCode] = useState(
    () => useFriendsStore.getState().invited ?? '',
  );
  const [size, setSize] = useState<GroupSize>(5);
  const [wrong, setWrong] = useState<string>();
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
      if (codeSchema.safeParse(code).success) join(code, as);
      else setWrong(`A code has ${CODE_LENGTH} letters. Look at it again.`);
    });
  };
  const said = wrong ?? problem;
  return (
    <>
      <label>
        Your name in the room
        <input
          value={name}
          maxLength={NAME_LENGTH}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <p className="panel__hint">
        Friends see this name, how you look and where you walk. They hear you
        only when you turn your microphone on.
      </p>
      {said && !joining && (
        <p role="alert" className="friends__problem">
          {said}
        </p>
      )}
      {joining ? (
        <>
          <p role="status">Opening the room…</p>
          <button onClick={leave}>Cancel</button>
        </>
      ) : (
        <>
          <form className="friends__part" onSubmit={submit}>
            <h3>Join a room</h3>
            <div className="friends__line">
              <input
                aria-label="Room code"
                placeholder="Code"
                value={code}
                maxLength={CODE_LENGTH}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button className="primary">Join</button>
            </div>
          </form>
          <div className="friends__part">
            <h3>Make a room</h3>
            <div className="friends__line">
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
              <button
                className="primary"
                onClick={() => go((as) => create(size, as))}
              >
                Make a room
              </button>
            </div>
          </div>
        </>
      )}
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
  const { remove, lead, leave } = useRoomStore.getState();
  const leads = leader === you;
  const watchable = useWatchable();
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
      {status === 'lost' && <p role="status">Connection lost, trying again…</p>}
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
          <b>{me.name?.trim() || 'You'}</b>
          <small>
            {['you', leads && 'leader', talking && 'speaking']
              .filter(Boolean)
              .join(' · ')}
          </small>
        </li>
        {peers.map((p) => (
          <li key={p.id} data-testid="friend">
            <b>{p.name}</b>
            <small>
              {[
                p.id === leader && 'leader',
                p.away && 'away',
                watchable.some((w) => w.whom === p.id) && 'plays alone',
                speaking[p.id] && !muted[p.id] && 'speaking',
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            {watch(p.id, p.name)}
            <button
              aria-pressed={Boolean(muted[p.id])}
              aria-label={`Mute ${p.name}`}
              onClick={() => mute(p.id, !muted[p.id])}
            >
              {muted[p.id] ? 'Muted' : 'Mute'}
            </button>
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
      <details className="friends__part">
        <summary>
          More <small>games, voice, keys</small>
        </summary>
        <Together leads={leads} />
        <VoiceMode />
        <p className="panel__hint">
          <kbd>I</kbd> write to your friends · <kbd>C</kbd> ready phrases ·{' '}
          <kbd>Z</kbd> talk
        </p>
      </details>
    </>
  );
}

function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState<boolean>();
  const link = inviteLink(code, window.location.href);
  return (
    <>
      <div className="friends__line">
        <p className="friends__code">
          Code <b data-testid="room-code">{code}</b>
        </p>
        <button
          className="primary"
          onClick={() =>
            void Promise.resolve(navigator.clipboard?.writeText(link)).then(
              () => setCopied(Boolean(navigator.clipboard)),
              () => setCopied(false),
            )
          }
        >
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

function Together({ leads }: { leads: boolean }) {
  const busy = useRoomStore((s) => Boolean(s.match ?? s.offer));
  const lost = useRoomStore((s) => s.status === 'lost');
  const friends = useRoomStore((s) => s.peers.some((p) => !p.away));
  return (
    <>
      <h3>Play together</h3>
      {busy ? (
        <p>The next game can start after this one.</p>
      ) : !leads ? (
        <p>
          The leader starts the games. Then you can join from the line at the
          left edge.
        </p>
      ) : !friends ? (
        <p>You choose the games here as soon as a friend is in the room.</p>
      ) : (
        <ul className="friends__games">
          {SHARED_GAMES.map((g) => (
            <Game key={g.id} game={g} off={lost} />
          ))}
        </ul>
      )}
    </>
  );
}

function Game({ game, off }: { game: SharedGame; off: boolean }) {
  const { here, place } = useVenue(game.id);
  const [stuck, setStuck] = useState(false);
  const title = titleOf(game.id);
  const go = (how: (id: MiniGameId) => boolean) => {
    if (how(game.id)) close();
    else setStuck(true);
  };
  const { showWay } = useGuideStore.getState();
  return (
    <li data-testid={`shared-${game.id}`}>
      <b>{title}</b>
      <small>{place}</small>
      <div className="friends__line">
        <button
          className="primary"
          disabled={off}
          onClick={() => offerToAll(game.id, game.modes[0]!)}
        >
          Start with friends
        </button>
        {!here && <button onClick={() => go(showWay)}>Show the way</button>}
      </div>
      {stuck && (
        <p role="alert">There is no free place to stand there right now.</p>
      )}
    </li>
  );
}
