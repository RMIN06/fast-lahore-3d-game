import { useEffect, useState } from 'react';
import { useAppStore } from '../state/app-store';
import { audioEngine } from '../state/audio-store';
import { gameClock, useClockStore } from '../state/clock-store';
import { useFaithStore } from '../state/faith-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePhoneStore } from '../state/phone-store';
import { PRAYER_NAME, prayerBegan, togetherAt } from '../systems/prayer-times';
import { formatTime } from '../systems/time';
import './faith-notes.css';

// What the prayer and Quran apps do while the phone is away: the reminder the
// player asked for, and the Quran one key from the quiet spot.

const NOTE_MS = 12_000;

export function FaithNotes() {
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const overlay = useAppStore((s) => s.overlay);
  const quiet = useFaithStore((s) => s.quiet) && !overlay && !playing;

  // The large page goes with the phone.
  useEffect(() => {
    if (overlay !== 'phone') useFaithStore.setState({ large: false });
  }, [overlay]);

  useEffect(() => {
    if (!quiet) return;
    document.body.classList.add('at-quiet-spot');
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyQ' || e.repeat) return;
      useAppStore.getState().setOverlay('phone');
      usePhoneStore.getState().openApp('quran');
      useFaithStore.setState({ large: true });
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.classList.remove('at-quiet-spot');
      window.removeEventListener('keydown', key);
    };
  }, [quiet]);

  return (
    <>
      {quiet && (
        <p className="quiet-hint" data-testid="quiet-hint">
          <kbd>Q</kbd> Read the Quran
        </p>
      )}
      <Reminder />
    </>
  );
}

/** One line when a prayer begins, only for players who switched it on. */
function Reminder() {
  const remind = useFaithStore((s) => s.remind);
  const [note, setNote] = useState<string>();
  useEffect(() => {
    if (!remind) return;
    let last = { day: gameClock.day, minutes: gameClock.minutes };
    return useClockStore.subscribe(() => {
      const now = { day: gameClock.day, minutes: gameClock.minutes };
      const prayer =
        now.day === last.day && prayerBegan(last.minutes, now.minutes);
      last = now;
      if (!prayer) return;
      const together = togetherAt(prayer, now.day === 4);
      setNote(
        `The time of ${PRAYER_NAME[prayer]} has begun, ${formatTime(now.minutes)}.` +
          (together ? ` Together on campus from ${formatTime(together)}.` : ''),
      );
      if (useFaithStore.getState().tone)
        audioEngine.play('notice', { bus: 'ui' });
    });
  }, [remind]);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(undefined), NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [note]);
  if (!remind || !note) return null;
  return (
    <p className="prayer-note" role="status" data-testid="prayer-note">
      {note}
    </p>
  );
}
