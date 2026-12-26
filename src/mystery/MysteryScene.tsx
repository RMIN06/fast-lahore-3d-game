import { useEffect, useRef } from 'react';
import type { Group, PerspectiveCamera } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { askShaders, shadersReady } from '../realism/prepare';
import { useAppStore } from '../state/app-store';
import { useInviteStore } from '../state/invite-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePhoneStore } from '../state/phone-store';
import { prefersStill } from '../ui/motion';
import { presetOf } from '../systems/presets';
import { STORY } from './data';
import { photo, stage } from './photo';
import { chime } from './sounds';
import { circle, messages, THINGS, today, useMysteryStore } from './store';
import { MysteryWorld } from './world';

/** Seconds of play before the unknown number writes, and before a photo is offered. */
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
    stage.current = { gl, scene };
    root.current!.add(world.group);
    circle();
    messages();
    // Esc during a hunt opens the small menu of the hunt; the game's own menu
    // is one key further.
    const off = useAppStore.subscribe((now, before) => {
      if (now.overlay !== 'pause' || before.overlay !== null) return;
      const { hunt, seeking, show } = useMysteryStore.getState();
      if (
        (hunt || seeking) &&
        !useMiniGameStore.getState().active &&
        now.screen === 'game'
      )
        show({ kind: 'esc' });
    });
    // Nobody is called to another game while a photo is out or both hands are full.
    const { hush } = useInviteStore.getState();
    const quiet = () => {
      const { hunt, doing } = useMysteryStore.getState();
      hush(Boolean(hunt) || doing !== 'walk');
    };
    quiet();
    const loud = useMysteryStore.subscribe(quiet);
    return () => {
      off();
      loud();
      hush(false);
      live.current = undefined;
      delete stage.current;
      world.dispose();
    };
  }, [gl, scene, camera]);

  useFrame((_, delta) => {
    const world = live.current;
    if (!world) return;
    const dt = Math.min(delta, 0.25);
    const playing = Boolean(useMiniGameStore.getState().active);
    const busy = useAppStore.getState().overlay !== null;
    if (playing) {
      world.rest();
      return;
    }
    world.update(dt, busy, camera as PerspectiveCamera, gl, scene);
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
    // The picture gets clearer while one walks, not while one searches.
    if (!world.play.scene) s.tick(second.current);
    second.current = 0;
    if (s.hunt || s.seeking) return;
    const { offer } = useInviteStore.getState();
    if (!s.told && played.current > MESSAGE_AFTER) {
      if (
        offer({
          id: 'mystery-message',
          title: `Message · ${STORY.message.from}`,
          text: `“${STORY.message.text}”`,
          accept: openApp,
        })
      ) {
        s.tell();
        messages();
        chime('buzz');
      }
    } else if (s.told && !offered.current && played.current > DAILY_AFTER) {
      const day = `daily:${today()}`;
      if (s.resting) {
        const { id, step } = s.resting;
        offered.current = offer({
          id: 'mystery-resting',
          title: 'The torn photo',
          text: `You still have ${Math.min(4, step + 1)} of the 4 pieces in your pocket.`,
          accept: () => useMysteryStore.getState().ask(id),
        });
      } else if (s.won.story && !s.won[day])
        offered.current = offer({
          id: 'mystery-daily',
          title: "Today's torn photo",
          text: 'Four new pieces and a box are out there. Everybody gets the same ones today.',
          accept: () => useMysteryStore.getState().ask(day),
        });
      else if (s.items.length > 0 && s.items.length < 20)
        offered.current = offer({
          id: 'mystery-things',
          title: 'Hidden things',
          text: `${s.items.length} of 20 are on your shelf. The others still glitter somewhere.`,
          accept: () => useMysteryStore.getState().ask(THINGS),
        });
    }
  });

  return <group ref={root} />;
}
