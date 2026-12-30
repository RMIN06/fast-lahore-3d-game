import { useEffect } from 'react';
import { tell } from '../../ui/hud/store';
import { isIn } from '../games/court';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { useVoiceStore } from '../voice/store';
import { whereabouts, useLastRoom } from './company';
import { Arrivals, newsOf } from './news';
import type { NewsState } from './news';
import { gameWords } from './words';

function look(): NewsState {
  const { you, leader, peers, match } = useRoomStore.getState();
  const { solos } = useSideStore.getState();
  return {
    you,
    leader,
    peers,
    match,
    mine: Boolean(match && isIn(match, you)),
    solos: Object.fromEntries(
      Object.entries(solos).map(([id, s]) => [id, s.match.game]),
    ),
  };
}
const titleOf = (game: string) => gameWords(game, '')?.title;

/** What friends do goes into the news of the game, as long as you are in a room. */
export function useNews(inside: boolean) {
  useEffect(() => {
    if (!inside) return;
    let was = look();
    const check = () => {
      const is = look();
      const { status, code } = useRoomStore.getState();
      if (status !== 'in' && status !== 'lost') return;
      if (code) useLastRoom.setState({ code });
      for (const line of newsOf(was, is, titleOf)) tell(line, 'friend');
      was = is;
    };
    check();
    const stops = [
      useRoomStore.subscribe(check),
      useSideStore.subscribe((s, old) => {
        if (s.solos !== old.solos) check();
      }),
    ];
    const arrivals = new Arrivals();
    const timer = window.setInterval(() => {
      const { peers } = useRoomStore.getState();
      const { muted } = useVoiceStore.getState();
      arrivals.forget(new Set(peers.map((p) => p.id)));
      for (const { id, place } of whereabouts()) {
        const name = peers.find((p) => p.id === id)?.name;
        if (!place || !name) continue;
        const line = arrivals.look(id, name, place, performance.now());
        if (line && !muted[id]) tell(line, 'place');
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      for (const stop of stops) stop();
    };
  }, [inside]);
}
