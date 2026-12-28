import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { MiniGameId } from '../../minigames/schema';
import { useAppStore } from '../../state/app-store';
import { useTutorialStore } from '../../tutorials/store';
import { keepsKey } from '../../ui/arrow-focus';
import { throughRows } from '../../ui/ground-rows';
import { KeysBoard, Rows } from '../../ui/GroundMenu';
import { SHARED_GAMES, titleOf } from '../games';
import { useFriendsStore } from '../open';
import type { Offer } from '../protocol';
import { firstSettings, useSideStore } from '../side';
import { useRoomStore } from '../store';
import {
  advice,
  DOING,
  doingOf,
  goOf,
  hurry,
  MODE,
  rowsFor,
  waitsFor,
} from './lobby-rules';
import type { Go, Row } from './lobby-rules';
import { useFreeMouse } from './mouse';
import { useLeaderName, useNameOf } from './names';
import { offerToAll } from './start';
import { Talk } from './Talk';
import { TeamBoard } from './TeamBoard';
import { howTo, me, modeLabel } from './words';
import '../../ui/ground-menu.css';

// The start screen of a game with friends: the blue one of the game for one,
// with the others beside it. The offer of the room server is what it shows.

const close = () => useFriendsStore.setState({ lobby: false });
const sharedOf = (id: string) => SHARED_GAMES.find((g) => g.id === id)!;

/** Keys that go on to the game or to the talk: C for the phrases, Z to speak. */
const PASS = /^(Key[CZ]|Tab|Shift|Control|Alt|Meta)/;

interface ScreenProps {
  id: MiniGameId;
  mode: string;
  lead: ReactNode;
  rows: readonly Row[];
  choose: (row: string, option: number) => void;
  go: Go;
  act: () => void;
  /** The button beside the big one, with its key N. */
  no: { label: string; act: () => void };
  /** Esc. */
  leave: () => void;
  help: string;
  children?: ReactNode;
}

/** The screen itself, for a game with friends and for your own that they watch. */
function Screen(p: ScreenProps) {
  const { rows, choose } = p;
  const box = useRef<HTMLElement>(null);
  /** The small buttons were reached with Tab, not with the mouse. */
  const tabbed = useRef(false);
  const film = useTutorialStore((s) => Boolean(s.open));
  useFreeMouse();
  // After the tutorial Enter is the big button again, not the film once more.
  useEffect(() => {
    if (!film) return;
    const screen = box.current;
    return () => {
      tabbed.current = false;
      requestAnimationFrame(() =>
        screen
          ?.querySelector<HTMLElement>('.ground__go')
          ?.focus({ preventScroll: true }),
      );
    };
  }, [film]);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const { view, typing } = useFriendsStore.getState();
      // What lies over it has keys of its own.
      if (typing || view === 'phrases' || useAppStore.getState().overlay)
        return;
      if (e.ctrlKey || e.altKey || e.metaKey) return e.stopPropagation();
      const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
      const on = document.activeElement;
      if (keepsKey(e)) {
        // The name of a team.
        if (enter || e.code === 'Escape') (on as HTMLElement).blur();
        return e.stopPropagation();
      }
      if (e.code === 'Tab') tabbed.current = true;
      if (PASS.test(e.code)) return;
      e.stopPropagation();
      // A button that was chosen with Tab does its own work.
      const own =
        tabbed.current &&
        on instanceof HTMLButtonElement &&
        box.current!.contains(on) &&
        !on.matches('[role=radio], .ground__go');
      if (e.code === 'Space' || (enter && own)) return;
      if (e.repeat && !e.code.startsWith('Arrow')) return;
      if (enter || e.code === 'KeyY') p.act();
      else if (e.code === 'KeyN') p.no.act();
      else if (e.code === 'Escape') p.leave();
      else if (!throughRows(box.current!, e.code, rows, choose)) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  });
  const title = titleOf(p.id);
  const view = rows.find((r) => r.id === 'view')?.at;
  const part = (mine: boolean) => rows.filter((r) => r.mine === mine);
  const own = part(true);
  return (
    <section
      ref={box}
      onPointerDown={() => (tabbed.current = false)}
      className="ground lobby"
      aria-label={`Start ${title}`}
      data-testid="friends-lobby"
    >
      <div className="ground__side" data-testid={`${p.id}-lobby`}>
        <h2>{title}</h2>
        <p className="ground__lead">{p.lead}</p>
        <div className="ground__rows">
          <Rows rows={part(false)} choose={choose} />
          {own.length > 0 && <h3>Only for you</h3>}
          <Rows rows={own} choose={choose} />
        </div>
        <p className="lobby__note" role="status" data-testid="lobby-note">
          {p.go.note}
        </p>
        <div className="lobby__do">
          <button
            className="ground__go"
            data-testid="lobby-go"
            // Not `disabled`: the first button gets the focus (first-focus.ts),
            // and Enter on the next one calls the game off.
            aria-disabled={!p.go.does}
            onClick={p.act}
          >
            <span>{p.go.label}</span>
          </button>
          <button className="lobby__no" onClick={p.no.act}>
            <span>{p.no.label}</span> <kbd>N</kbd>
          </button>
        </div>
        <p className="ground__help">{p.help}</p>
      </div>
      <div className="lobby__beside">
        {p.children}
        <KeysBoard id={p.id} keys={howTo(p.id, p.mode, view)?.keys ?? []} />
        <Talk />
      </div>
    </section>
  );
}

/** Milliseconds until the server starts the game by itself. */
function useLeft(offer: Offer): number {
  const [left, setLeft] = useState(offer.left);
  useEffect(() => {
    const end = performance.now() + offer.left;
    const look = () => setLeft(Math.max(0, end - performance.now()));
    look();
    const timer = window.setInterval(look, 500);
    return () => window.clearInterval(timer);
  }, [offer]);
  return left;
}

/** The start screen of the game that the leader offers. */
export function Lobby({ offer, id }: { offer: Offer; id: MiniGameId }) {
  const you = useRoomStore((s) => s.you)!;
  const leaderId = useRoomStore((s) => s.leader);
  const peers = useRoomStore((s) => s.peers);
  const films = useSideStore((s) => s.films);
  const own = useSideStore((s) => s.own);
  const settings = useSideStore((s) =>
    s.settings?.id === offer.id ? s.settings.s : undefined,
  );
  const leader = useLeaderName();
  const nameOf = useNameOf();
  const left = useLeft(offer);
  const { answer, begin } = useRoomStore.getState();
  const { choose, chooseOwn } = useSideStore.getState();
  const leads = leaderId === you;
  const game = sharedOf(id);
  const waits = waitsFor(offer, peers, films).map((p) => p.name);
  const go = goOf({ leads, leader, offer, you, waits });
  const rows = rowsFor({
    game,
    mode: offer.mode,
    modeLabel: (m) => modeLabel(id, m),
    settings,
    own,
    leads,
  });
  const set = (row: string, option: number) => {
    if (row === MODE) offerToAll(id, game.modes[option]!);
    else if (rows.find((r) => r.id === row)?.mine) chooseOwn(id, row, option);
    else choose(row, option);
  };
  const people = [
    leaderId!,
    ...[you, ...peers.map((p) => p.id)].filter((p) => p !== leaderId),
  ].filter((p) => p === you || !peers.find((o) => o.id === p)?.away);
  const tip = leads ? advice(id, rows, people.length) : '';
  const names = settings?.names ?? (['Team A', 'Team B'] as const);
  return (
    <Screen
      id={id}
      mode={offer.mode}
      lead={
        <>
          {leads
            ? 'You set the game, your friends see it.'
            : `${leader} sets the game.`}{' '}
          {rows.every((r) => r.mine) && `${modeLabel(id, offer.mode)}.`}
          {tip && <em>{tip}</em>}
        </>
      }
      rows={rows}
      choose={set}
      go={{ ...go, note: [go.note, hurry(left)].filter(Boolean).join(' ') }}
      act={() => {
        if (go.does === 'begin') begin();
        else if (go.does === 'ready') answer(true);
      }}
      no={{
        label: leads ? 'Call it off' : 'Not now',
        act: () => {
          answer(false);
          close();
        },
      }}
      leave={close}
      help="Arrow keys choose, Enter is the big button. Esc: walk about while the others get ready."
    >
      <aside className="lobby__people" data-testid="lobby-people">
        <h3>Who plays</h3>
        <ul className="lobby__who">
          {people.map((p) => {
            const does = doingOf(p, offer, films);
            return (
              <li key={p} data-does={does} data-testid="lobby-friend">
                <b>{nameOf(p)}</b> {DOING[does]}
              </li>
            );
          })}
        </ul>
        {offer.sides === 'two' && (
          <TeamBoard offer={offer} leads={leads} names={names} />
        )}
      </aside>
    </Screen>
  );
}

/** The same screen before a game against the computer that friends may watch. */
export function SoloScreen({
  id,
  mode: first,
}: {
  id: MiniGameId;
  mode: string;
}) {
  const game = sharedOf(id);
  const own = useSideStore((s) => s.own);
  const [settings, setSettings] = useState(() => firstSettings(id));
  const [mode, setMode] = useState(
    game.modes.includes(first) ? first : game.modes[0]!,
  );
  const rows = rowsFor({
    game,
    mode,
    modeLabel: (m) => modeLabel(id, m),
    settings,
    own,
    leads: true,
  });
  const leave = () => useFriendsStore.getState().close();
  return (
    <Screen
      id={id}
      mode={mode}
      lead="You against the computer. Your friends can watch you."
      rows={rows}
      choose={(row, option) => {
        if (row === MODE) setMode(game.modes[option]!);
        else if (rows.find((r) => r.id === row)?.mine)
          useSideStore.getState().chooseOwn(id, row, option);
        else setSettings((s) => ({ ...s, rows: { ...s.rows, [row]: option } }));
      }}
      go={{ label: 'Start', does: 'begin', note: '' }}
      act={() => {
        leave();
        const name = me.name?.trim().slice(0, 12).trim() || 'You';
        useSideStore.getState().playSolo(id, mode, {
          ...settings,
          names: [name, 'Computer'],
        });
      }}
      no={{ label: 'Not now', act: leave }}
      leave={leave}
      help="Arrow keys choose, Enter starts"
    />
  );
}
