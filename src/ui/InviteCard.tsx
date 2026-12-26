import { useEffect } from 'react';
import { useDriveStore } from '../driving/store';
import { useAppStore } from '../state/app-store';
import { INVITE_MS, resetInvites, useInviteStore } from '../state/invite-store';
import { useMiniGameStore } from '../state/minigame-store';

/** The offer of the moment. Hidden, and not accepted, in menus, games and at the wheel. */
export function InviteCard() {
  const invite = useInviteStore((s) => s.invite);
  const menu = useAppStore((s) => s.overlay !== null);
  const driving = useDriveStore((s) => s.on);
  const busy = menu || driving;
  const playing = useMiniGameStore((s) => Boolean(s.active));
  useEffect(() => {
    if (!invite) return;
    const { accept, dismiss } = useInviteStore.getState();
    const timer = window.setTimeout(dismiss, INVITE_MS);
    const key = (e: KeyboardEvent) => {
      if (e.code === 'KeyY' && !e.repeat && !busy && !playing) accept();
    };
    window.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', key);
    };
  }, [invite, busy, playing]);
  // An offer of this visit does not wait for the next one.
  useEffect(() => resetInvites, []);
  if (!invite || busy || playing) return null;
  return (
    <aside className="invite" role="status" data-testid="invite">
      <strong>{invite.title}</strong>
      <p>{invite.text}</p>
      <p>
        <kbd>Y</kbd> to start
      </p>
    </aside>
  );
}
