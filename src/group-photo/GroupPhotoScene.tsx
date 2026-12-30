import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useAppStore } from '../state/app-store';
import { gameClock } from '../state/clock-store';
import { curtainOpen } from '../state/curtain';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { pretend } from '../state/pretend';
import { isWet } from '../state/weather-store';
import { presetOf } from '../systems/presets';
import { takePicture } from '../game/take-picture';
import { prefersStill } from '../ui/motion';
import { photoLandmark, seekPhotoPlace } from './place';
import { photoTime } from './times';
import type { GroupPhotoWorld } from './world';

declare global {
  interface Window {
    /** Development only, for tests: the friends while they are there. */
    __groupPhoto?: GroupPhotoWorld;
  }
}

/** They are there when the player comes this near to the fountain, and gone again beyond `AWAY` (m). */
const NEAR = 48,
  AWAY = 62,
  /** Nobody disappears in front of the player. */
  SEEN = 26;

/**
 * The friends who want a group photo. Until the player is near at the right
 * hour this is one small question a second; the people are fetched then.
 */
export default function GroupPhotoScene() {
  const root = useRef<Group>(null);
  const live = useRef<GroupPhotoWorld>();
  const asked = useRef(false);
  const second = useRef(0);
  const { camera, gl, scene } = useThree();

  useEffect(() => {
    const off = addAfterEffect(() => {
      const world = live.current;
      if (!world?.wanted) return;
      world.wanted = false;
      takePicture(gl.domElement, camera as PerspectiveCamera, false);
    });
    return () => {
      off();
      asked.current = false;
      live.current?.dispose(camera);
      live.current = undefined;
    };
  }, [camera, gl]);

  const look = () => {
    const [x, , z] = usePlayerStore.getState().position;
    const [fx, fz] = photoLandmark();
    const far = Math.hypot(x - fx, z - fz);
    const world = live.current;
    const open =
      curtainOpen() &&
      !pretend.empty &&
      !isWet() &&
      !useMiniGameStore.getState().active;
    const time = photoTime(gameClock.day, gameClock.minutes);
    if (world) {
      if (!world.idle && open) return;
      const gone = far > AWAY || pretend.empty || !curtainOpen();
      if (gone || ((!time || !open) && world.far > SEEN)) {
        world.dispose(camera);
        live.current = undefined;
      } else if (!open) world.flow.leave();
      return;
    }
    if (!open || !time || far > NEAR || asked.current) return;
    asked.current = true;
    void import('./world')
      .then(async ({ GroupPhotoWorld: World }) => {
        const place = await seekPhotoPlace();
        if (!asked.current || !place || !root.current || live.current) return;
        // Nobody appears out of nothing beside the player.
        const { settings } = useAppStore.getState();
        const made = new World(
          place,
          presetOf(settings).npcCap < 25,
          prefersStill(),
        );
        live.current = made;
        if (import.meta.env.DEV) window.__groupPhoto = made;
        root.current.add(made.cast.group);
      })
      .catch(() => undefined) // offline: another time
      .finally(() => (asked.current = false));
  };

  useFrame((_, delta) => {
    second.current += delta;
    if (second.current > 1) {
      second.current = 0;
      look();
    }
    const world = live.current;
    if (!world) return;
    world.update(Math.min(delta, 0.1), camera);
    world.finishFrame(camera, scene.getObjectByName('player-body'));
  });
  return <group ref={root} name="group-photo" />;
}
