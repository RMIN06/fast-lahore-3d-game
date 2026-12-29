import { useEffect } from 'react';
import { useDriveStore } from '../../driving/store';
import { inviteOf, offerFor } from '../../minigames/world/offers';
import { useAppStore } from '../../state/app-store';
import { useInviteStore } from '../../state/invite-store';
import { friendsFirst, useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { skyMinutes } from '../../state/pretend';
import { isWet, weatherLook } from '../../state/weather-store';
import { useWorldStore } from '../../state/world-store';
import { skyAt } from '../../systems/sky';
import { sunTimes } from '../../systems/time';
import { placeName } from '../../world/places';
import { againFor } from './again';

/** Nobody is asked before they have looked around, nor two things in a row (ms). */
const FIRST_MS = 45_000,
  EVERY_MS = 5000,
  BETWEEN_MS = 100_000;

/** Offers a game around the campus when the weather, the hour or the place fits. */
export function WorldOffers() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { active, last, start } = useMiniGameStore.getState();
      const again = againFor(
        {
          code: e.code,
          repeat: e.repeat,
          onControl:
            e.target instanceof HTMLElement &&
            e.target.matches('button, input, select, textarea, a'),
        },
        {
          playing: Boolean(active),
          covered: useAppStore.getState().overlay !== null,
          friends: Boolean(friendsFirst.current),
          last,
        },
      );
      if (!again) return;
      e.preventDefault();
      start(again.id, again.mode);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    let next = Date.now() + FIRST_MS;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const { active, last, request } = useMiniGameStore.getState();
      if (active || last || request) next = Math.max(next, now + BETWEEN_MS);
      if (
        now < next ||
        useAppStore.getState().overlay ||
        useTaskStore.getState().seated ||
        useDriveStore.getState().on ||
        useInviteStore.getState().invite
      )
        return;
      const [x, , z] = usePlayerStore.getState().position;
      const minutes = skyMinutes();
      const moment = {
        place: placeName(x, z),
        indoors: Boolean(useWorldStore.getState().location.buildingId),
        raining: isWet(),
        sight: weatherLook.sight,
        dark: skyAt(minutes).lamps,
        toSunset: sunTimes().set - minutes,
      };
      for (const o of offerFor(moment)) {
        const start = () =>
          void useMiniGameStore.getState().start(o.id, o.mode);
        if (!useInviteStore.getState().offer(inviteOf(o, start))) continue;
        next = now + BETWEEN_MS;
        return;
      }
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
