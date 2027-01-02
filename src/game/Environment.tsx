import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Object3D, PMREMGenerator, Scene, Vector3 } from 'three';
import type {
  DirectionalLight,
  HemisphereLight,
  WebGLRenderTarget,
} from 'three';
import { pools } from '../fx/water';
import { loadedCampus } from '../world/campus';
import { campusBounds } from '../systems/campus-geometry';
import { presetOf } from '../systems/presets';
import { shadowFrames } from '../systems/quality';
import { skyAt } from '../systems/sky';
import { FAIR, underWeather } from '../systems/weather';
import type { WeatherLook } from '../systems/weather';
import { curtainOpen } from '../state/curtain';
import { gameClock, useClockStore } from '../state/clock-store';
import { pretend, skyMinutes } from '../state/pretend';
import { dryHaze, rainLook, wetHaze } from '../state/rain-look';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import {
  advanceWeather,
  flash,
  weatherAtOnce,
  weatherLook,
  weatherNow,
} from '../state/weather-store';
import { useWorldStore } from '../state/world-store';
import { air, installHaze, makeSky } from '../realism/atmosphere';
import { breeze } from '../realism/people-cloth';
import { sharedMaterial } from '../realism/world';

// Time of day: sky, sun or moon with shadows, haze, reflections and exposure,
// all driven by the game clock. Shaders read the shared `air` values.

installHaze();

const SHADOW_EXTENT = 55;
/** Share of the wind that is left between the buildings, as high as a hem. */
const LOW_WIND = 0.4;
/** How far a wind of 1 m/s moves the clouds, in cloud widths per second. */
const DRIFT = 0.0011;
/**
 * Deep orange on purpose: the film curve pulls bright light towards white, so on screen
 * the bulb is a warm cream and only its halo is orange, as on the road at dusk.
 */
const LAMP_COLOR = new Color(1, 0.38, 0.06);
/** Game minutes between two refreshes of the reflection image. */
const REFLECTION_MINUTES = 12;

export function Environment() {
  const { gl, scene } = useThree();
  const settings = useAppStore((s) => s.settings);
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
    /** The weather changed after the last reflection image; sky updates since then. */
    stale: false,
    since: 0,
    /** The campus was drawn in the last frame. */
    open: false,
    /** Fill light without lightning. */
    fill: 0.35,
    look: underWeather(skyAt(skyMinutes()), FAIR) as WeatherLook,
    /** The weather this look was made for. */
    under: '',
    ahead: new Vector3(),
  });
  const target = useMemo(() => new Object3D(), []);
  const sky = useMemo(() => makeSky(), []);

  useEffect(() => {
    scene.fog = rainLook.ready ? wetHaze : dryHaze;
    scene.add(target);
    // The sky is drawn last and leaves keep the alpha they find: start from an opaque picture.
    gl.setClearAlpha(1);
    return () => {
      scene.fog = null;
      scene.remove(target);
    };
  }, [gl, scene, target]);

  // Reflections and soft sky light come from the same sky shader.
  const reflect = useMemo(() => {
    const generator = new PMREMGenerator(gl);
    const room = new Scene();
    // Single stars are too small for a picture that is only light.
    const light = makeSky(false);
    room.add(light);
    // three.js throws its shader for the empty background away after every picture and builds it anew
    // for the next: a stop of a tenth of a second, every few minutes of the day. Counted once more, it stays.
    let kept = false;
    light.onBeforeRender = () => {
      const shader = gl.info.programs?.find(
        (p) => p.name === 'PMREM.Background',
      );
      if (kept || !shader) return;
      kept = true;
      shader.usedTimes += 1;
    };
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
    const size = presetOf(settings).shadowMapSize;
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
  }, [gl, settings, step]);

  useFrame(({ camera }, delta) => {
    const s = state.current;
    // The day waits behind the loading screen. The first picture already has the real
    // weather, whenever the news came; from then on it changes slowly.
    const open = curtainOpen(),
      first = !s.open;
    s.open = open;
    if (open && !pretend.hold) gameClock.advance(Math.min(delta, 0.25));
    if (first) weatherAtOnce();
    advanceWeather(Math.min(delta, 0.25));
    const w = weatherLook;
    if (!rainLook.wanted)
      rainLook.wanted =
        weatherNow().rain > 0.01 ||
        w.wet > 0.01 ||
        pools.list.length > 0;
    // Behind the loading screen everything is still to be built: then with rain at once.
    if (rainLook.wanted && !open) rainLook.ready = true;
    if (rainLook.ready && scene.fog === dryHaze) scene.fog = wetHaze;
    air.uCloud.value.x -= w.wind[0] * DRIFT * Math.min(delta, 0.25);
    air.uCloud.value.y -= w.wind[1] * DRIFT * Math.min(delta, 0.25);
    // What stirs the clothes: less near the ground, nothing while one is indoors.
    breeze.x = w.wind[0] * LOW_WIND * air.uRain.value.w;
    breeze.z = w.wind[1] * LOW_WIND * air.uRain.value.w;
    s.publish += delta;
    if (s.publish >= 0.25) {
      s.publish = 0;
      useClockStore.getState().publish();
    }
    const quality = presetOf(settings);
    const inside = Boolean(useWorldStore.getState().location.buildingId);

    const lightning = flash();
    air.uWeather.value.w = lightning * (1 - 0.5 * s.look.day);
    if (hemisphere.current)
      hemisphere.current.intensity =
        s.fill + lightning * (inside ? 0.8 : 3.2) * (1 - 0.5 * s.look.day);

    // The sky only changes when game time moves by a quarter minute, or the weather does.
    const quarter = Math.floor(skyMinutes() * 4) + (inside ? 0.5 : 0);
    const under = `${w.cloud.toFixed(2)} ${w.dark.toFixed(2)} ${(200 / w.sight).toFixed(2)} ${w.wet.toFixed(2)} ${w.mist.toFixed(2)}`;
    if (quarter !== s.quarter || under !== s.under) {
      s.quarter = quarter;
      if (under !== s.under && s.under) {
        s.stale = true;
        if (first) s.reflected = -999; // the image of the sky must not lag behind either
      }
      s.under = under;
      const l = (s.look = underWeather(skyAt(skyMinutes()), w));
      air.uCloud.value.z = w.cloud > 0.97 ? 1.3 : w.cloud;
      air.uCloud.value.w = Math.max(w.dark, 0.35 * l.soft);
      air.uWeather.value.x = l.fog;
      // Fog stands higher than the everyday haze over the ground.
      air.uWeather.value.y = 0.11 - 0.08 * Math.min(1, l.fog / 0.003);
      // Rooms stay dry: the picture from above says where the roofs are (rain.ts).
      air.uWeather.value.z = w.wet;
      air.uHorizon.value.setRGB(...l.horizon);
      air.uMiddle.value.setRGB(...l.middle);
      air.uZenith.value.setRGB(...l.zenith);
      air.uSunColor.value.setRGB(...l.light).multiplyScalar(1 - 0.6 * l.soft);
      air.uSunDir.value.set(...l.direction);
      air.uDay.value = l.day;
      air.uStars.value = l.stars;
      sky.children[0]!.visible = l.stars > 0.01;
      air.uGlow.value.set(...l.sun, l.glow);
      dryHaze.color.setRGB(...l.horizon);
      dryHaze.density = Math.max(l.haze, 1.9 / quality.viewDistance);
      gl.toneMappingExposure = l.exposure;
      // A blue sky gives less light than a white one; walls and ground throw the rest into the shade.
      scene.environmentIntensity = 0.75 + (0.75 + 0.25 * l.soft) * l.day;
      const lamp = sharedMaterial('lamp', 4);
      lamp.emissive.copy(LAMP_COLOR);
      lamp.emissiveIntensity = 0.1 + 2.3 * l.lamps;
      const lit = sharedMaterial('glass_lit', 4);
      lit.emissive.setRGB(1, 0.6, 0.26);
      lit.emissiveIntensity = 1.35 * l.lamps;
      const late = sharedMaterial('glass', 4);
      late.emissive.copy(lit.emissive);
      late.emissiveIntensity = 1.1 * l.lamps;
      if (hemisphere.current) {
        // A little fill so shade never goes black; rooms bring their own light.
        // By day it is mostly light thrown back by walls and ground: hardly blue.
        const [r, g, b] = l.middle,
          grey = 0.21 * r + 0.72 * g + 0.07 * b,
          k = 0.6 * l.day;
        // At night it is the glow of the haze and the city. Rooms have their own light then.
        const [ar, ag, ab] = inside ? [0, 0, 0] : l.around;
        hemisphere.current.color.setRGB(
          r + (grey * 1.05 - r) * k + ar,
          g + (grey - g) * k + ag,
          b + (grey * 0.92 - b) * k + ab,
        );
        hemisphere.current.groundColor.setRGB(0.2, 0.17, 0.13);
        s.fill = inside
          ? 1.2
          : 0.35 +
            0.25 * l.lamps +
            (0.5 + 0.35 * l.soft) * l.day * (1 - l.lamps);
        hemisphere.current.intensity = s.fill;
      }
      if (sun.current) {
        sun.current.color.setRGB(...l.light);
        sun.current.intensity = l.strength;
        // Fade shadows, never switch castShadow: that rebuilds every shader and
        // freezes the game for seconds, each dusk and dawn.
        s.shade = quality.shadows
          ? Math.min(1, Math.max(0, (l.strength - 0.05) * 10))
          : 0;
        // Moonlight and hazy sunlight come from the bright sky around them as well: their shadows are never black.
        sun.current.shadow.intensity =
          s.shade *
          (0.7 + 0.2 * l.day * Math.min(1, Math.max(0, l.strength - 0.6)));
      }
      const moved = Math.abs(skyMinutes() - s.reflected);
      s.since += 1;
      if (moved > REFLECTION_MINUTES || (s.stale && s.since > 12)) {
        s.stale = false;
        s.since = 0;
        s.reflected = skyMinutes();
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
      (jumped ||
        s.frame % shadowFrames(quality.shadowEvery, s.look.strength, inside) ===
          0)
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
