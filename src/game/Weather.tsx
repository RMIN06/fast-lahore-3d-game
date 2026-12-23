import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Mesh, Object3D } from 'three';
import { Rain } from '../realism/rain';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { followWeather, weatherLook } from '../state/weather-store';
import { presetOf } from '../systems/presets';

const LOOSE = /^(npc|actor|person):|^(player-body|minigame|task-markers)$/;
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

/** Falling rain, and the news about the real weather in Lahore. */
export function Weather() {
  const { gl, scene, camera } = useThree();
  const rain = useMemo(() => new Rain(), []);
  useEffect(() => followWeather(), []);
  useEffect(() => () => rain.dispose(), [rain]);

  useFrame((_, delta) => {
    if (!useSceneStore.getState().worldReady) return;
    const { npcCap } = presetOf(useAppStore.getState().settings);
    rain.update(
      gl,
      scene,
      camera.position,
      Math.min(delta, 0.1),
      weatherLook,
      // The weakest computers get half of the drops.
      npcCap < 30 ? 0.5 : 1,
      noRoof,
    );
  });

  return <primitive object={rain.group} />;
}
