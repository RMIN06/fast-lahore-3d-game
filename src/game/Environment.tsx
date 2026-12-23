import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Color,
  FogExp2,
  Object3D,
  PMREMGenerator,
  Scene,
  Vector3,
} from 'three';
import type {
  DirectionalLight,
  HemisphereLight,
  WebGLRenderTarget,
} from 'three';
import { loadedCampus } from '../world/campus';
import { campusBounds } from '../systems/campus-geometry';
import { presetOf } from '../systems/presets';
import { skyAt } from '../systems/sky';
import type { SkyLook } from '../systems/sky';
import { gameClock, useClockStore } from '../state/clock-store';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { air, installHaze, makeSky } from '../realism/atmosphere';
import { sharedMaterial } from '../realism/world';

// Time of day: sky, sun or moon with shadows, haze, reflections and exposure,
// all driven by the game clock. Shaders read the shared `air` values.

installHaze();

const SHADOW_EXTENT = 55;
const LAMP_COLOR = new Color(1, 0.62, 0.28);
/** Game minutes between two refreshes of the reflection image. */
const REFLECTION_MINUTES = 12;

export function Environment() {
  const { gl, scene } = useThree();
  const graphics = useAppStore((s) => s.settings.graphics);
  const step = useSceneStore((s) => s.step);
  const center = useMemo(() => campusBounds(loadedCampus.campus).center, []);
  const sun = useRef<DirectionalLight>(null);
  const hemisphere = useRef<HemisphereLight>(null);
  const state = useRef({
    quarter: -1,
    publish: 0,
    frame: 0,
    /** How strong the sun's shadows are, 0..1. */
    shade: 0,
    reflected: -999,
    look: skyAt(gameClock.minutes) as SkyLook,
    ahead: new Vector3(),
  });
  const target = useMemo(() => new Object3D(), []);
  const fog = useMemo(() => new FogExp2('#ccc4b8', 0.004), []);
  const sky = useMemo(makeSky, []);

  useEffect(() => {
    scene.fog = fog;
    scene.add(target);
    // The sky is drawn last and leaves keep the alpha they find: start from an opaque picture.
    gl.setClearAlpha(1);
    return () => {
      scene.fog = null;
      scene.remove(target);
    };
  }, [gl, scene, fog, target]);

  // Reflections and soft sky light come from the same sky shader.
  const reflect = useMemo(() => {
    const generator = new PMREMGenerator(gl);
    const room = new Scene();
    room.add(makeSky());
    let image: WebGLRenderTarget | undefined;
    return {
      refresh() {
        const next = generator.fromScene(room, 0, 0.1, 1000);
        scene.environment = next.texture;
        image?.dispose();
        image = next;
      },
      dispose() {
        scene.environment = null;
        image?.dispose();
        generator.dispose();
      },
    };
  }, [gl, scene]);
  useEffect(() => () => reflect.dispose(), [reflect]);

  useEffect(() => {
    const light = sun.current;
    const size = presetOf(graphics).shadowMapSize;
    if (light && light.shadow.mapSize.x !== size) {
      light.shadow.mapSize.set(size, size);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    state.current.quarter = -1; // apply shadows on or off again
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, graphics, step]);

  useFrame(({ camera }, delta) => {
    const s = state.current;
    // The day waits behind the loading screen.
    if (useSceneStore.getState().worldReady)
      gameClock.advance(Math.min(delta, 0.25));
    s.publish += delta;
    if (s.publish >= 0.25) {
      s.publish = 0;
      useClockStore.getState().publish();
    }
    const quality = presetOf(graphics);
    const inside = Boolean(useWorldStore.getState().location.buildingId);

    // The sky only changes when game time moves by a quarter minute.
    const quarter = Math.floor(gameClock.minutes * 4) + (inside ? 0.5 : 0);
    if (quarter !== s.quarter) {
      s.quarter = quarter;
      const l = (s.look = skyAt(gameClock.minutes));
      air.uHorizon.value.setRGB(...l.horizon);
      air.uMiddle.value.setRGB(...l.middle);
      air.uZenith.value.setRGB(...l.zenith);
      air.uSunColor.value.setRGB(...l.light);
      air.uSunDir.value.set(...l.direction);
      air.uDay.value = l.day;
      air.uStars.value = l.stars;
      fog.color.setRGB(...l.horizon);
      fog.density = Math.max(l.haze, 1.9 / quality.viewDistance);
      gl.toneMappingExposure = l.exposure;
      scene.environmentIntensity = 0.75;
      const lamp = sharedMaterial('lamp', 4);
      lamp.emissive.copy(LAMP_COLOR);
      lamp.emissiveIntensity = 0.15 + 5 * l.lamps;
      const lit = sharedMaterial('glass_lit', 4);
      lit.emissive.setRGB(1, 0.72, 0.4);
      lit.emissiveIntensity = 1.1 * l.lamps;
      if (hemisphere.current) {
        // A little fill so shade never goes black; rooms bring their own light.
        hemisphere.current.color.setRGB(...l.middle);
        hemisphere.current.groundColor.setRGB(0.2, 0.17, 0.13);
        hemisphere.current.intensity = inside ? 1.2 : 0.35 + 0.25 * l.lamps;
      }
      if (sun.current) {
        sun.current.color.setRGB(...l.light);
        sun.current.intensity = l.strength;
        // Fade shadows, never switch castShadow: that rebuilds every shader and
        // freezes the game for seconds, each dusk and dawn.
        s.shade = quality.shadows
          ? Math.min(1, Math.max(0, (l.strength - 0.05) * 10))
          : 0;
        sun.current.shadow.intensity = s.shade;
      }
      const moved = Math.abs(gameClock.minutes - s.reflected);
      if (moved > REFLECTION_MINUTES) {
        s.reflected = gameClock.minutes;
        reflect.refresh();
      }
    }

    // Shadows cover the area in front of the camera, snapped to a grid so they
    // do not shimmer, and are redrawn only every few frames on weaker chips.
    const player = usePlayerStore.getState();
    const free = player.mode === 'free';
    camera
      .getWorldDirection(s.ahead)
      .setY(0)
      .normalize()
      .multiplyScalar(free ? 0 : 34);
    const x =
      Math.round(((free ? center[0] : player.position[0]) + s.ahead.x) / 4) * 4;
    const z =
      Math.round(((free ? center[1] : player.position[2]) + s.ahead.z) / 4) * 4;
    const jumped = target.position.x !== x || target.position.z !== z;
    if (jumped) {
      target.position.set(x, 0, z);
      target.updateMatrixWorld();
    }
    const [dx, dy, dz] = s.look.direction;
    sun.current?.position.set(x + dx * 160, dy * 160, z + dz * 160);
    s.frame += 1;
    // Indoors only people seen through the windows still move in the sun.
    if (
      s.shade > 0 &&
      (jumped || s.frame % (quality.shadowEvery * (inside ? 3 : 1)) === 0)
    )
      gl.shadowMap.needsUpdate = true;
  });

  return (
    <>
      <primitive object={sky} />
      <hemisphereLight ref={hemisphere} args={['#9fb4cc', '#332b21', 0.35]} />
      <directionalLight
        ref={sun}
        castShadow
        target={target}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={10}
        shadow-camera-far={340}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
      />
    </>
  );
}
