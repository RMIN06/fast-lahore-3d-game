import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { SharedGameHost } from './games/SharedGameHost';
import { company } from '../group-photo/store';
import { shareClock } from './scene/clock';
import { Friends } from './scene/friends';
import { hiddenFriends } from './scene/hidden';
import { mapFriends } from '../ui/menus/map-friends';
import { useRoomStore } from './store';
import { useVoiceStore } from './voice/store';

declare global {
  interface Window {
    /** Development only, for tests: the friends as they are drawn. */
    __friends?: () => ReturnType<Friends['seen']>;
  }
}

const speaking = (id: string) => useVoiceStore.getState().speaking[id] ?? false;

/** The friends on the campus, for as long as you are in a room. */
export default function MultiplayerScene() {
  // A line that is being made again keeps everybody in their place.
  const together = useRoomStore(
    (s) => s.status === 'in' || s.status === 'lost',
  );
  return together ? (
    <>
      <Together />
      <SharedGameHost />
    </>
  ) : null;
}

function Together() {
  const scene = useThree((s) => s.scene);
  const friends = useRef<Friends>();
  useEffect(() => {
    const ownClock = shareClock();
    const made = new Friends(scene, speaking);
    friends.current = made;
    if (import.meta.env.DEV) window.__friends = () => made.seen();
    // Friends stand on both maps too.
    mapFriends.read = () => made.places();
    // Who stands near comes into the row of the group photo.
    let posing: readonly string[] = [];
    company.near = (at) => made.guests(at);
    company.hide = (ids) => {
      for (const id of posing) hiddenFriends.delete(id);
      for (const id of ids) hiddenFriends.add(id);
      posing = ids;
    };
    return () => {
      friends.current = undefined;
      mapFriends.read = undefined;
      company.hide?.([]);
      company.near = company.hide = undefined;
      if (import.meta.env.DEV) delete window.__friends;
      made.dispose();
      ownClock();
    };
  }, [scene]);
  useFrame(({ camera }, delta) =>
    friends.current?.update(Math.min(delta, 0.1), camera),
  );
  return null;
}
