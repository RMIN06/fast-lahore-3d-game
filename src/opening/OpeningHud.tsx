import { useEffect, useRef } from 'react';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore, venueHere } from '../state/minigame-store';
import { useNpcStore, walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';
import { leaveOpening } from './leave';
import { filmNext } from './next';
import { Show } from './show';
import { PROXY, useOpeningStore } from './store';
import './opening.css';

// The opening over the picture: the roll call while the campus loads, then what is drawn
// over the film (src/opening/film.ts). Esc or Space ends it.

/** Starts the film when the campus stands, and ends the opening on every way out. */
function useFilm() {
  const world = useSceneStore((s) => s.worldReady);
  const ground = usePlayerStore((s) => s.ready);
  useEffect(() => {
    if (!world || !ground) return;
    let tries = 0;
    const since = performance.now();
    const timer = window.setInterval(() => {
      const games = useMiniGameStore.getState(),
        opening = useOpeningStore.getState();
      // The film has ended it, and this page goes in a moment.
      if (!opening.on) return;
      // It could not be downloaded.
      if (games.active && games.hud?.score.startsWith('This game could not'))
        return games.exit();
      const { venue } = venueHere('bombfblock');
      const next = filmNext({
        busy: Boolean(games.active || games.request),
        began: opening.stage === 'film',
        tries,
        mapComes: useNpcStore.getState().status === 'loading',
        place: Boolean(walkMap.query && venue),
        waited: performance.now() - since,
      });
      if (next === 'end') {
        // Nobody asked for a game, so nobody hears that one did not come.
        if (opening.stage === 'roll')
          useMiniGameStore.setState({ last: undefined });
        opening.end();
      } else if (next === 'ask' && venue) {
        tries += 1;
        // The runner of the small games lends the film its place in the scene.
        useMiniGameStore.setState({
          request: { id: 'bombfblock', mode: PROXY, venue },
          last: undefined,
        });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [world, ground]);
}

const OPENS_MS = 700;
/** The film ends in black, and the campus comes out of it. */
function openEyes() {
  if (document.hidden) return;
  const black = document.createElement('i');
  black.className = 'opening-goes';
  document.body.append(black);
  black.animate([{}, { opacity: 0 }], {
    duration: OPENS_MS,
    easing: 'ease-in',
  }).onfinish = () => black.remove();
}

export function OpeningHud() {
  useFilm();
  const body = useAppStore((s) => s.profile?.avatar.body) ?? 'male';
  const stage = useOpeningStore((s) => s.stage);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Canvases of their own for each run: one that was given to a worker does not come back.
    const make = () => {
      const c = document.createElement('canvas');
      page.current!.prepend(c);
      return c;
    };
    const over = make(),
      under = make();
    const show = new Show(under, over, body);
    return () => {
      show.stop();
      over.remove();
      under.remove();
    };
  }, [body]);
  useEffect(() => {
    // Before anything else hears it: one press ends the film and opens no menu.
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' && e.code !== 'Space') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) leaveOpening();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      openEyes();
    };
  }, []);
  return (
    <div
      ref={page}
      className="opening"
      data-testid="opening"
      data-stage={stage}
    >
      <p className="opening-skip" data-testid="opening-skip">
        <kbd>Esc</kbd> skip
      </p>
    </div>
  );
}
