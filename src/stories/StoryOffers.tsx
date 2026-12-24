import { useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { gameClock, heldTime } from '../state/clock-store';
import { useInviteStore } from '../state/invite-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';
import { offerHere } from './offers';

/** Looks this often (ms); a story asks after so many looks at its place. */
const EVERY = 2000,
  STAY = 5;

/** Offers a story to somebody who stays at its place. Each asks once a visit. */
export function StoryOffers() {
  useEffect(() => {
    const asked = new Set<string>();
    let last = '',
      stayed = 0;
    const timer = window.setInterval(() => {
      const { overlay } = useAppStore.getState();
      const game = useMiniGameStore.getState();
      const task = useTaskStore.getState();
      if (
        overlay ||
        game.active ||
        game.request ||
        heldTime.current ||
        task.engine.active ||
        task.dialogue
      ) {
        stayed = 0;
        return;
      }
      const { position } = usePlayerStore.getState();
      const { spaceId, buildingId } = useWorldStore.getState().location;
      const { day, minutes } = gameClock;
      const offer = offerHere({ spaceId, buildingId, position, day, minutes });
      stayed = offer && offer.game === last ? stayed + 1 : 0;
      last = offer?.game ?? '';
      if (!offer || stayed < STAY || asked.has(offer.game)) return;
      if (
        useInviteStore.getState().offer({
          id: `story:${offer.game}`,
          title: offer.title,
          text: offer.text,
          accept: () =>
            useMiniGameStore.getState().start(offer.game, offer.mode),
        })
      )
        asked.add(offer.game);
    }, EVERY);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
