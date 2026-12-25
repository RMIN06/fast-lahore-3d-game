import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { askShaders, shadersReady } from '../realism/prepare';
import { useAppStore } from '../state/app-store';
import { useInviteStore } from '../state/invite-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePhoneStore } from '../state/phone-store';
import { prefersStill } from '../ui/motion';
import { presetOf } from '../systems/presets';
import { STORY } from './data';
import { photo } from './photo';
import { chime } from './sounds';
import { circle, messages, today, useMysteryStore } from './store';
import { MysteryWorld } from './world';

/** Seconds of play before the unknown number writes, and before a new daily is offered. */
const MESSAGE_AFTER = 75,
  DAILY_AFTER = 50;

const openApp = () => {
  usePhoneStore.getState().openApp('mystery');
  useAppStore.getState().setOverlay('phone');
};

/** Loaded after the campus: the mystery's things in the world, and its clock. */
export default function MysteryScene() {
  const { gl, scene, camera } = useThree();
  const root = useRef<Group>(null);
  const live = useRef<MysteryWorld>();
  const played = useRef(0);
  const second = useRef(0);
  const offered = useRef(false);

  useEffect(() => {
    const world = new MysteryWorld(prefersStill(), async (o) => {
      await askShaders(
        gl,
        scene,
        camera,
        o,
        presetOf(useAppStore.getState().settings).post,
      );
      await shadersReady(gl);
    });
    live.current = world;
    root.current!.add(world.group);
    circle();
    messages();
    return () => {
      live.current = undefined;
      world.dispose();
    };
  }, [gl, scene, camera]);

  useFrame((_, delta) => {
    const world = live.current;
    if (!world) return;
    const dt = Math.min(delta, 0.25);
    const busy =
      useAppStore.getState().overlay !== null ||
      Boolean(useMiniGameStore.getState().active);
    world.update(dt, busy);
    const develop = photo.wanted;
    if (develop) {
      photo.wanted = undefined;
      chime('shutter');
      develop(world.photo(gl, scene));
    }
    if (busy) return;
    played.current += dt;
    second.current += dt;
    if (second.current < 1) return;
    const s = useMysteryStore.getState();
    s.tick(second.current);
    second.current = 0;
    if (!s.told && played.current > MESSAGE_AFTER) {
      const text = STORY.message.text;
      if (
        useInviteStore.getState().offer({
          id: 'mystery-message',
          title: `Message · ${STORY.message.from}`,
          text: `“${text}”`,
          accept: openApp,
        })
      ) {
        s.tell();
        messages();
        chime('buzz');
      }
    } else if (
      s.told &&
      !offered.current &&
      !s.hunt &&
      s.won.story &&
      !s.won[`daily:${today()}`] &&
      played.current > DAILY_AFTER
    )
      offered.current = useInviteStore.getState().offer({
        id: 'mystery-daily',
        title: "Today's mystery",
        text: 'Four new clues and a box are out there. Everybody gets the same ones today.',
        accept: openApp,
      });
  });

  return <group ref={root} />;
}
