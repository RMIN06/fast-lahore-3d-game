import { useEffect, useRef, useState } from 'react';
import { clearSave, useAppStore } from '../state/app-store';
import { useOpeningStore } from '../opening/store';
import { SettingsPanel } from './SettingsPanel';
import { ControlsPanel, CreditsPanel } from './ReleaseScreens';
import { loadedCampus } from '../world/campus';
import { DAYS, formatTime } from '../systems/time';
import { frontWindow } from './title/arcade';
import { Arches } from './title/Arches';
import { fetchAhead } from './title/scenes';
import type { SceneId } from './title/scenes';
import { useSheet } from './title/stage';
import { rememberArch, useFarewell } from './title/travel';
import { Evening } from './title/Evening';
import { Word } from './title/Word';
import { wishForFriends } from './title/with-friends';
import { accountItems } from '../account/items';
import { GuestRules } from '../account/GuestRules';
import { accountsOpen, guestOf, useAccountStore } from '../account/store';

type Panel = 'settings' | 'controls' | 'credits' | 'rules';

export interface Item {
  id: string;
  label: string;
  scene: SceneId;
  small?: boolean;
  head: string;
  text: string;
  go: () => void;
}

/** More small lines than this would reach into the text below them. */
const ONE_ROW = 5;

/** Title (PRD §5): Continue restores the local save; New game goes to registration. */
export function TitleScreen() {
  const setScreen = useAppStore((s) => s.setScreen);
  const continueGame = useAppStore((s) => s.continueGame);
  const peekSave = useAppStore((s) => s.peekSave);
  const message = useAppStore((s) => s.saveMessage);
  const clock = useAppStore((s) => s.settings.clock);
  const [panel, setPanel] = useState<Panel>();
  const [chosen, setChosen] = useState<string>();
  const [sure, setSure] = useState(false);
  const account = useAccountStore();
  const guest = guestOf(account.roll);
  const [, refresh] = useState(0);
  const page = useSheet<HTMLDivElement>();
  const close = () => setPanel(undefined);
  const save = peekSave();
  const saved = save?.ok ? save.save : undefined;
  const who = saved && (saved.profile.displayName || saved.profile.rollNumber);

  useEffect(fetchAhead, []);
  useEffect(() => {
    if (!panel) return;
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setPanel(undefined);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [panel]);

  // The next page opens out of the arch that is in front now.
  const leave = (go: () => void) => {
    rememberArch(frontWindow());
    go();
  };
  useFarewell(page, 'going--under', 900);

  const items: Item[] = [
    {
      id: 'new',
      label: 'New game',
      scene: 'arrive',
      head: 'A new student',
      text: saved
        ? 'New game replaces your saved game.'
        : 'Show your card at the gate and walk in.',
      go: () => {
        wishForFriends(false);
        leave(() => setScreen('register'));
      },
    },
    {
      id: 'friends',
      label: 'Play with friends',
      scene: 'meet',
      head: guest ? 'Join a room' : 'Open a room',
      text: guest
        ? 'Join the room of a friend with the code. You walk the same campus and play every match together.'
        : 'Send your friends the code. You walk the same campus and play every match together.',
      go: () => {
        wishForFriends(true);
        leave(() => (saved ? continueGame() : setScreen('register')));
      },
    },
    {
      id: 'settings',
      label: 'Settings',
      scene: 'six',
      small: true,
      head: 'Settings',
      text: 'Picture, sound and clock.',
      go: () => setPanel('settings'),
    },
    {
      id: 'controls',
      label: 'Controls',
      scene: 'kick',
      small: true,
      head: 'Controls',
      text: 'Every key on one page.',
      go: () => setPanel('controls'),
    },
    {
      id: 'credits',
      label: 'Credits',
      scene: 'read',
      small: true,
      head: 'Credits',
      text: 'Who made what, and every licence.',
      go: () => setPanel('credits'),
    },
  ];
  if (saved) {
    const department =
      loadedCampus.campus.departments.find(
        (d) => d.id === saved.profile.departmentId,
      )?.name ?? saved.profile.departmentId;
    const when =
      clock === 'fast'
        ? `${DAYS[saved.time.day]} ${formatTime(saved.time.minutes)}`
        : 'Lahore time';
    items.unshift({
      id: 'continue',
      label: 'Continue',
      scene: 'late',
      head: 'Go on where you stopped',
      text: `${who} · ${department} · ${when}`,
      go: () => {
        wishForFriends(false);
        leave(continueGame);
      },
    });
    items.push({
      id: 'intro',
      label: 'Watch the intro',
      scene: 'late',
      small: true,
      head: 'Who is missing in class?',
      text: 'The film of the first visit, with you in it. Then you go on where you stopped.',
      go: () => {
        wishForFriends(false);
        leave(() => {
          if (continueGame()) useOpeningStore.getState().begin();
        });
      },
    });
    // With an account it would only come back from there.
    if (!account.roll)
      items.push({
        id: 'delete',
        label: sure ? 'Yes, delete it' : 'Delete save',
        scene: 'guard',
        small: true,
        head: sure ? 'Are you sure?' : `Delete ${who}?`,
        text: sure
          ? 'Press it once more. This cannot be undone.'
          : 'Your saved game will be gone. You are asked once more.',
        go: () => {
          if (!sure) return setSure(true);
          clearSave();
          setSure(false);
          setChosen('new');
          refresh((n) => n + 1);
        },
      });
  }
  const { only, more, locked } = accountItems(
    account,
    sure,
    setSure,
    !!saved,
    () => setPanel('rules'),
  );
  if (only) items.splice(0, items.length, ...only);
  // Every way into the game waits for the login.
  else if (locked)
    items.splice(
      0,
      items.length,
      ...more,
      ...items.filter((i) => i.small && i.id !== 'intro'),
    );
  else items.push(...more);
  const at = Math.max(
    0,
    items.findIndex((item) => item.id === chosen),
  );
  const now = items[at]!;
  const choose = (id: string) => {
    if (id === now.id) return;
    setSure(false);
    setChosen(id);
  };

  return (
    <div
      className={`screen start title-screen ${panel ? 'title-screen--reads' : ''}`}
      ref={page}
    >
      <Evening at={at} />
      <div className="sheet sheet--right">
        <Arches items={items} chosen={at} />
      </div>
      <div className="words title-words">
        <h1 className="logo" aria-label="FAST Lahore Campus">
          <Word text="Fast Lahore" align="xMinYMid" />
        </h1>
        <nav
          className={`title-list ${items.filter((i) => i.small).length > ONE_ROW ? 'title-list--two' : ''}`}
          aria-label="Main menu"
        >
          {/* Always there, so that a page without a saved game can say so. */}
          {!saved && (
            <button hidden disabled data-testid="continue">
              Continue
            </button>
          )}
          {items.map(({ id, label, small, go }) => (
            <MenuLine
              key={id}
              label={label}
              small={small ?? false}
              on={id === now.id}
              primary={id === items[0]!.id}
              testId={id === 'continue' ? 'continue' : `menu-${id}`}
              onChoose={() => choose(id)}
              onGo={go}
            />
          ))}
        </nav>
        <div className="title-tell" key={now.id + String(sure)}>
          <h2>{now.head}</h2>
          <p data-testid={now.id === 'continue' ? 'save-summary' : undefined}>
            {now.text}
          </p>
          {save && !save.ok && (
            <p className="title-tell__bad" role="alert">
              Saved game could not be loaded: {save.error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          {account.note && <p role="status">{account.note}</p>}
          <p className="start__touch">
            You need a keyboard and a mouse: please open it on a computer.
          </p>
        </div>
        <p className="title-legal">
          Fan-made, not an official FAST NUCES product.{' '}
          {accountsOpen
            ? `Your progress is saved under your ${guest ? 'ID' : 'roll number'}.`
            : 'Your details stay in this browser.'}{' '}
          {accountsOpen && (
            <>
              <a href="/privacy.html" target="_blank" rel="noreferrer">
                Privacy
              </a>
              .{' '}
            </>
          )}
          Map data © OpenStreetMap contributors; outlines traced from Esri World
          Imagery.
        </p>
        <p className="start__keys" aria-hidden>
          <kbd>↑</kbd>
          <kbd>↓</kbd> choose <kbd>Enter</kbd> go
        </p>
      </div>
      {panel === 'settings' && <SettingsPanel onClose={close} />}
      {panel === 'controls' && <ControlsPanel onClose={close} />}
      {panel === 'credits' && <CreditsPanel onClose={close} />}
      {panel === 'rules' && <GuestRules onClose={close} />}
    </div>
  );
}

function MenuLine({
  label,
  small,
  on,
  primary,
  testId,
  onChoose,
  onGo,
}: {
  label: string;
  small: boolean;
  on: boolean;
  primary: boolean;
  testId: string;
  onChoose: () => void;
  onGo: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      className={`title-line ${small ? 'title-line--small' : ''} ${on ? 'is-on' : ''} ${primary ? 'primary' : ''}`}
      data-testid={testId}
      aria-label={label}
      onFocus={onChoose}
      // The mouse and the keys choose the same way; there is only ever one.
      onPointerMove={() => ref.current?.focus({ preventScroll: true })}
      onClick={onGo}
    >
      {label}
    </button>
  );
}
