import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Mesh, Object3D, PerspectiveCamera } from 'three';
import { rainNow, splash, stepRain, waterAt } from '../fx/water';
import { driver } from '../driving/hook';
import { Lightning } from '../realism/lightning';
import { GroundMirror, mirrorSize } from '../realism/mirror';
import { Rain } from '../realism/rain';
import { RainSound } from '../realism/rain-sound';
import { curtainOpen } from '../state/curtain';
import { film } from '../state/film';
import { useAppStore } from '../state/app-store';
import { npcFeet } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { flash, followWeather, weatherLook } from '../state/weather-store';
import { useWorldStore } from '../state/world-store';
import { presetOf } from '../systems/presets';
import { drawnGroundAt } from '../world/footing';
import { WetFeet } from './wet-feet';

const LOOSE = /^(npc|actor|person):|^(player-body|minigame|task-markers|rain)$/;
/**
 * Not a roof: people, and what places its copies with a shader of its own
 * (grass, birds, far trees), which the picture from above cannot follow.
 */
const noRoof = (o: Object3D) => {
  if (LOOSE.test(o.name)) return true;
  const mesh = o as Mesh & { isInstancedMesh?: boolean };
  return (
    !mesh.isInstancedMesh &&
    mesh.isMesh &&
    'isInstancedBufferGeometry' in mesh.geometry
  );
};
const nothing = () => false;

/** Falling rain, wet ground with its mirror, thunder, and the news about the real weather in Lahore. */
export function Weather() {
  const { gl, scene, camera } = useThree();
  const own = useMemo(() => {
    const rain = new Rain(),
      bolt = new Lightning();
    return {
      rain,
      bolt,
      mirror: new GroundMirror(),
      sound: new RainSound(),
      feet: new WetFeet(),
      trees: undefined as readonly (readonly number[])[] | undefined,
    };
  }, []);
  useEffect(() => followWeather(), []);
  useEffect(
    () => () => {
      own.rain.dispose();
      own.bolt.dispose();
      own.mirror.dispose();
      own.sound.stop();
    },
    [own],
  );

  useFrame((_, delta) => {
    if (!curtainOpen()) return;
    const dt = Math.min(delta, 0.1),
      eye = camera as PerspectiveCamera,
      quality = presetOf(useAppStore.getState().settings),
      inside = Boolean(useWorldStore.getState().location.buildingId);
    stepRain(dt);
    const now = rainNow();
    own.rain.update(
      gl,
      scene,
      eye,
      dt,
      now,
      // The weakest computers get half of the drops.
      quality.npcCap < 30 ? 0.5 : 1,
      inside,
      noRoof,
    );
    const { flashAt, flashFar } = weatherLook;
    own.bolt.update(camera, flashAt, flashFar, inside ? 0 : flash());
    own.trees ??= scene.getObjectByName('plants')?.userData.crowns as
      number[][] | undefined;
    own.sound.update(dt, camera.position, now, {
      inside,
      edges: own.rain.edges,
      trees: own.trees ?? [],
      flashAt,
      flashFar,
    });
    const player = usePlayerStore.getState(),
      wet = now.wet > 0.05;
    if (!wet || inside) return own.mirror.off();
    own.feet.update(
      dt,
      player.position,
      npcFeet,
      waterAt,
      splash,
      driver.seat?.walks === false,
    );
    const [x, , z] = player.position;
    own.mirror.update(gl, scene, eye, {
      ...mirrorSize(quality),
      level: Math.max(0, drawnGroundAt(x, z)),
      film: film.on,
      skip: nothing,
    });
  });

  return (
    <>
      <primitive object={own.rain.group} />
      <primitive object={own.rain.splashes.group} />
      <primitive object={own.bolt.mesh} />
    </>
  );
}
