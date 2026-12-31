import { guestName } from '../../account/store';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useAppStore } from '../../state/app-store';
import { keepsKey } from '../../ui/arrow-focus';
import { useMiniGameStore } from '../../state/minigame-store';
import { mayOpen, useFriendsStore } from '../open';
import { NAME_LENGTH } from '../protocol';
import { useRoomStore } from '../store';
import { useFreeMouse } from '../ui/mouse';
import { gameWords, me, nameAtFirst, nameProblem } from '../ui/words';
import { SHARED_GAMES, titleOf } from '../games';
import { ANY_GAME, LINE_LENGTH } from './protocol';
import { startLobby, useLobbyStore, wordOf } from './store';
import '../ui/friends.css';
import './lobby.css';

// Everybody who is online: a small screen and the card of an invitation. Only in
// a game that was built with VITE_LOBBY_URL (../open.ts, docs/LOBBY.md).

/** Stays as long as the player is on the campus. */
export default function Lobby() {
  useEffect(startLobby, []);
  const there = useLobbyStore((s) => s.count !== undefined);
  const open = useLobbyStore((s) => s.open);
  const view = useFriendsStore((s) => s.view);
  const start = useFriendsStore((s) => s.lobby);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const overlay = useAppStore((s) => s.overlay !== null);
  const busy =
    overlay || playing || start || view === 'panel' || view === 'solo';
  const { show } = useLobbyStore.getState();
  // Asked for by the button in the panel of the room.
  useEffect(() => {
    if (view !== 'online') return;
    useFriendsStore.getState().close();
    show(true);
  }, [view, show]);
  // The phone, a menu, a game or the room takes the screen.
  useEffect(() => {
    if (busy) show(false);
  }, [busy, show]);
  return (
    <>
      {there && !open && !busy && <Door />}
      {open && <Screen />}
      {!overlay && !playing && <InvitationCard />}
    </>
  );
}

function Door() {
  const now = useLobbyStore((s) => s.count?.now ?? 0);
  const unread = useLobbyStore((s) => s.unread);
  return (
    <button
      type="button"
      className="guide-card lobby-door"
      data-testid="lobby-door"
      onClick={() => {
        if (mayOpen()) useLobbyStore.getState().show(true);
      }}
    >
      <i aria-hidden />
      <strong>Online {now}</strong>
      {unread > 0 && <small>{unread} new</small>}
    </button>
  );
}

function Screen() {
  const you = useLobbyStore((s) => s.you);
  const count = useLobbyStore((s) => s.count);
  const problem = useLobbyStore((s) => s.problem);
  const { show } = useLobbyStore.getState();
  const plate = useRef<HTMLElement>(null);
  useFreeMouse();
  useEffect(() => plate.current?.focus(), [you]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) show(false);
      } else if (!keepsKey(e) && /^(Tab|Enter|NumpadEnter|Space)$/.test(e.code))
        return;
      // Nobody walks or jumps from what is typed here.
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [show]);
  return (
    <section
      ref={plate}
      tabIndex={-1}
      className="panel friends online"
      role="dialog"
      aria-label="Who is online"
      data-testid="lobby"
    >
      <h2>Who is online</h2>
      <p className="online__count" data-testid="lobby-count">
        {count
          ? `${count.now} in the game now, ${count.today} today`
          : 'The line is gone. It comes back by itself.'}
      </p>
      {problem && (
        <p role="alert" className="friends__problem">
          {problem}
        </p>
      )}
      {you ? <Inside /> : <Entry />}
      <button onClick={() => show(false)}>Close</button>
    </section>
  );
}

/** The name and the rules come before the first word. */
function Entry() {
  const [name, setName] = useState(nameAtFirst);
  const [wrong, setWrong] = useState<string>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = nameProblem(name);
    setWrong(why);
    if (why) return;
    me.name = name.trim();
    useLobbyStore.getState().enter(name.trim());
  };
  return (
    <form onSubmit={submit}>
      <label>
        Your name for everybody
        <input
          value={name}
          maxLength={NAME_LENGTH}
          autoComplete="off"
          data-testid="lobby-name"
          readOnly={Boolean(guestName())}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {wrong && (
        <p role="alert" className="friends__problem">
          {wrong}
        </p>
      )}
      <ul className="online__rules">
        <li>Strangers read here. An invented name is best.</li>
        <li>Be kind: no insults, nothing against faith, family or origin.</li>
        <li>No links, telephone numbers, addresses or roll numbers.</li>
        <li>Mute whom you do not want to read. Report what is bad.</li>
        <li>Nothing is stored. Three reports make somebody silent.</li>
      </ul>
      <button className="primary">I agree, let me in</button>
    </form>
  );
}

function Inside() {
  return (
    <>
      <Looking />
      <People />
      <Chat />
      <button className="leave" onClick={() => useLobbyStore.getState().quit()}>
        Leave the list
      </button>
    </>
  );
}

/** "I look for players": strangers find each other for a game. */
function Looking() {
  const mine = useLobbyStore(
    (s) => s.people.find((p) => p.id === s.you)?.looks,
  );
  const [game, setGame] = useState<string>(mine ?? ANY_GAME);
  const { look } = useLobbyStore.getState();
  return (
    <div className="online__looking" data-on={mine !== undefined}>
      {mine ? (
        <p role="status">
          <b>You look for players: {wordOf(mine)}</b>
          <small>Everybody in the list sees it.</small>
        </p>
      ) : (
        <label>
          <span className="gone">Look for players for</span>
          <select
            value={game}
            data-testid="lobby-game"
            onChange={(e) => setGame(e.target.value)}
          >
            <option value={ANY_GAME}>Any game</option>
            {SHARED_GAMES.map((g) => (
              <option key={g.id} value={g.id}>
                {titleOf(g.id)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        className={mine ? undefined : 'primary'}
        data-testid="lobby-look"
        onClick={() => look(mine ? undefined : game)}
      >
        {mine ? 'Stop looking' : 'Look for players'}
      </button>
    </div>
  );
}

function Chat() {
  const you = useLobbyStore((s) => s.you);
  const all = useLobbyStore((s) => s.lines);
  const muted = useLobbyStore((s) => s.muted);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const lines = all.filter((l) => !muted[l.from]);
  const last = lines.at(-1)?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    useLobbyStore.getState().say(text.trim());
    setText('');
  };
  const { mute, report } = useLobbyStore.getState();
  return (
    <>
      <div
        ref={list}
        className="online__chat"
        role="log"
        aria-label="Open chat"
        data-testid="lobby-chat"
      >
        {lines.length === 0 && <p>Nobody has written yet. Say salam.</p>}
        {lines.map((l) => (
          <p key={l.id}>
            <b>{l.from === you ? 'You' : l.name}:</b>{' '}
            <span dir="auto">{l.text}</span>
            {l.from !== you && (
              <span className="online__acts">
                <button
                  aria-label={`Mute ${l.name}`}
                  onClick={() => mute(l.from, true)}
                >
                  Mute
                </button>
                <button
                  aria-label={`Report this line of ${l.name}`}
                  onClick={() => report(l.id)}
                >
                  Report
                </button>
              </span>
            )}
          </p>
        ))}
      </div>
      <form className="friends__line online__say" onSubmit={submit}>
        <input
          aria-label="Write to everybody"
          placeholder="Write to everybody"
          value={text}
          maxLength={LINE_LENGTH}
          autoComplete="off"
          data-testid="lobby-say"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="primary">Send</button>
      </form>
    </>
  );
}

function People() {
  const you = useLobbyStore((s) => s.you);
  const people = useLobbyStore((s) => s.people);
  const muted = useLobbyStore((s) => s.muted);
  const asked = useLobbyStore((s) => s.asked);
  // A guest can only bring somebody into a room that is there.
  const joining = useRoomStore(
    (s) => s.status === 'joining' || (!s.code && Boolean(guestName())),
  );
  const { mute, invite } = useLobbyStore.getState();
  const others = people
    .filter((p) => p.id !== you)
    .sort((a, b) => Number(Boolean(b.looks)) - Number(Boolean(a.looks)));
  return (
    <>
      <h3>In the list: {people.length}</h3>
      {others.length === 0 && (
        <p>Nobody else has written a name yet. Leave this open a while.</p>
      )}
      <ul className="friends__people online__people">
        {others.map((p) => (
          <li key={p.id} data-testid="lobby-person" data-looks={p.looks}>
            <p>
              <b>{p.name}</b>
              {p.looks && <small>Looks for players: {wordOf(p.looks)}</small>}
            </p>
            <button
              className={p.looks ? 'primary' : undefined}
              disabled={Boolean(asked[p.id]) || joining}
              aria-label={`Invite ${p.name} to play`}
              onClick={() => void invite(p.id, p.looks)}
            >
              {asked[p.id] ? 'Asked' : p.looks ? 'Play together' : 'Invite'}
            </button>
            <button
              aria-pressed={Boolean(muted[p.id])}
              aria-label={`Mute ${p.name}`}
              onClick={() => mute(p.id, !muted[p.id])}
            >
              {muted[p.id] ? 'Muted' : 'Mute'}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function InvitationCard() {
  const invitation = useLobbyStore((s) => s.invitation);
  const inRoom = useRoomStore((s) => Boolean(s.code));
  const { answer } = useLobbyStore.getState();
  // Before the other signs that take Y and N.
  useEffect(() => {
    if (!invitation) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || keepsKey(e) || !/^Key[YN]$/.test(e.code)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void answer(e.code === 'KeyY');
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [invitation, answer]);
  if (!invitation) return null;
  return (
    <div
      className="online-card"
      role="alertdialog"
      aria-label="Invitation"
      data-testid="lobby-invitation"
    >
      <p>
        <b>{invitation.from.name}</b> invites you to play
        {invitation.game && gameWords(invitation.game, '')
          ? ` ${wordOf(invitation.game)}`
          : ''}
        .{inRoom && ' You would leave your room.'}
      </p>
      <button className="primary" onClick={() => void answer(true)}>
        <kbd>Y</kbd> Join
      </button>
      <button onClick={() => void answer(false)}>
        <kbd>N</kbd> Not now
      </button>
    </div>
  );
}
