import { useEffect } from 'react';
import { useDriveStore } from '../driving/store';
import { playerTalkedTo } from '../state/acts-store';
import { useAppStore } from '../state/app-store';
import { playFirstGame } from '../state/first-game';
import { useFirstStepsStore } from '../state/first-steps-store';
import { useInviteStore } from '../state/invite-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { playerBody } from '../state/salam-store';
import { useSceneStore } from '../state/scene-store';
import { firstGame, HINTS } from '../systems/first-steps';
import { ANSWER } from '../systems/greetings';
import { metresText } from '../systems/guide';
import { keepsKey } from './arrow-focus';
import './first-steps.css';

/** The last hint goes by itself, and so does an invitation nobody answers (ms). */
const PHONE_MS = 20_000,
  INVITATION_MS = 60_000,
  REST_MS = 3000;

/** The goal of a new student, the invitation, and the keys for just this moment. */
export function FirstSteps() {
  const step = useFirstStepsStore((s) => s.step);
  const guide = useFirstStepsStore((s) => s.guide);
  const near = useFirstStepsStore((s) => s.near);
  const going = useFirstStepsStore((s) => s.going);
  // The first words must not pass behind the loading screen. On a slow line the people
  // come some seconds later: walking and looking can be learned before.
  const standing = usePlayerStore((s) => s.ready);
  const world = useSceneStore((s) => s.worldReady);
  const menu = useAppStore((s) => s.overlay !== null);
  // The last hint may stand below the result of the first game.
  const game = useMiniGameStore((s) =>
    Boolean(s.active || (s.last && step !== 'phone')),
  );
  const driving = useDriveStore((s) => s.on);
  const shown =
    step !== 'done' &&
    standing &&
    world &&
    !menu &&
    !game &&
    !driving &&
    !going;

  // However short the phone was open: they have found it.
  const phone = useAppStore((s) => s.overlay === 'phone');
  useEffect(() => {
    if (phone) useFirstStepsStore.getState().see({ phone: true });
  }, [phone]);

  // Nobody else asks for anything meanwhile, also while the campus still loads.
  const learning = step !== 'done';
  useEffect(() => {
    if (!learning) return;
    const quiet = () => useInviteStore.getState().rest(REST_MS);
    quiet();
    const timer = window.setInterval(quiet, REST_MS / 3);
    return () => window.clearInterval(timer);
  }, [learning]);

  // Before the walk hears them: near the student E says salam, not "Open the door".
  useEffect(() => {
    if (!shown || step === 'phone') return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || keepsKey(e)) return;
      const { see } = useFirstStepsStore.getState();
      if (e.code === 'KeyE' && near && guide) {
        playerTalkedTo(guide.id);
        see({ talked: true });
        useFirstStepsStore.setState({ near: false });
      } else if (e.code === 'KeyY' && step === 'play') playFirstGame();
      else if (e.code === 'KeyX' && (guide || step === 'play'))
        see({ played: true });
      else return;
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [shown, step, near, guide]);

  useEffect(() => {
    if (!shown || (step !== 'phone' && step !== 'play')) return;
    const { see } = useFirstStepsStore.getState();
    const timer = window.setTimeout(
      () => see(step === 'play' ? { played: true } : { phone: true }),
      step === 'play' ? INVITATION_MS : PHONE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [shown, step]);

  if (!shown) return null;
  // Nobody was there to walk to: the keys for walking stay beside the invitation.
  const keys = step !== 'play' ? step : guide ? undefined : 'walk';
  return (
    <>
      {step === 'play' ? (
        <Invitation name={guide?.name} />
      ) : step !== 'phone' && guide ? (
        <Goal name={guide.name} />
      ) : null}
      {near && guide && (
        <p className="interact-prompt" data-testid="first-prompt">
          <kbd>E</kbd>
          <strong>Say salam</strong>
          <span>{guide.name}</span>
        </p>
      )}
      {keys && (
        <p
          className="controls-hint"
          data-testid="first-hint"
          data-step={keys}
          key={keys}
        >
          {HINTS[keys].map(([keys, does]) => (
            <span key={keys}>
              {keys.split(' ').map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}{' '}
              {does}
            </span>
          ))}
        </p>
      )}
    </>
  );
}

/** Whom to meet, how far, and which way. */
function Goal({ name }: { name: string }) {
  const metres = useFirstStepsStore((s) => s.metres);
  const turn = useFirstStepsStore((s) => s.turn);
  return (
    <section className="first-goal" role="status" data-testid="first-goal">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path
          d="M12 3 L18.500 19 L12 15.500 L5.500 19 Z"
          style={{ transform: `rotate(${(-turn * 180) / Math.PI}deg)` }}
        />
      </svg>
      <div>
        <small>Your first goal</small>
        <strong>Say salam to {name}</strong>
      </div>
      <span className="first-goal__far">
        {metres > 0 ? metresText(metres) : ''}
      </span>
      <small className="first-goal__skip">
        <kbd>X</kbd> skip
      </small>
    </section>
  );
}

function Invitation({ name }: { name: string | undefined }) {
  return (
    <section className="first-goal" role="status" data-testid="first-invite">
      <div>
        <small>
          {name ? `${name}: “${ANSWER}!”` : 'Nobody is close by right now.'}
        </small>
        <strong>{firstGame(playerBody() === 'female').ask}</strong>
      </div>
      <span className="first-goal__keys">
        <kbd>Y</kbd> play
      </span>
      <small className="first-goal__skip">
        <kbd>X</kbd> not now
      </small>
    </section>
  );
}
