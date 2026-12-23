import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  ambienceMix,
  cuesBetween,
  footstepSurface,
  LAYERS,
  strideFor,
} from '../systems/audio';
import type { AudioPlace } from '../systems/audio';
import { pointInPolygon } from '../systems/campus-geometry';
import { onStairs, toLocal } from '../systems/interior';
import { DEFAULT_MIX } from '../systems/save';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { useAppStore } from '../state/app-store';
import { audioEngine, useAudioStore } from '../state/audio-store';
import { gameClock } from '../state/clock-store';
import { skyMinutes } from '../state/pretend';
import { physicsRef } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';

// M12: drives the synthesised audio from the game state: ambience by place
// and time, footsteps by surface, the class bell and the Jummah cue (when
// the Masjid-side gate opens, from campus data), and the listener position.

/** Which outdoor area kind wins where areas overlap (paths over lawns…). */
const AREA_PRIORITY = [
  'path',
  'road',
  'plaza',
  'court',
  'ground',
  'cafe',
  'shop',
  'masjid',
  'prayer',
  'parking',
  'lawn',
];
const MIX_EVERY = 0.25;

function audioPlace(): AudioPlace {
  const { campus } = loadedCampus;
  const where = useWorldStore.getState().location;
  const [x, y, z] = usePlayerStore.getState().position;
  if (where.buildingId) {
    const layout = interiorLayouts(campus).find(
      (l) => l.buildingId === where.buildingId,
    );
    const room = layout?.floors
      .flatMap((f) => f.rooms)
      .find((r) => r.spaceId === where.spaceId);
    const [u, v] = layout ? toLocal(layout.frame, [x, z]) : [0, 0];
    return {
      indoors: true,
      roomKind: room?.kind,
      spaceId: where.spaceId,
      onStairs: Boolean(layout && onStairs(layout, u, v, y)),
    };
  }
  const here = campus.areas.filter(
    (a) => a.polygon && pointInPolygon([x, z], a.polygon),
  );
  here.sort((a, b) => rank(a.kind) - rank(b.kind));
  const top = here[0];
  return { indoors: false, areaKind: top?.kind, areaSurface: top?.surface };
}

const rank = (kind: string) => {
  const i = AREA_PRIORITY.indexOf(kind);
  return i < 0 ? AREA_PRIORITY.length : i;
};

export function AudioDriver() {
  const { camera } = useThree();
  const state = useRef({
    mix: 0,
    walked: 0,
    last: undefined as [number, number, number] | undefined,
    clock: undefined as { day: number; minutes: number } | undefined,
    surface: 'paving' as ReturnType<typeof footstepSurface>,
  });
  const settings = useAppStore((s) => s.settings);

  // Browsers only allow audio after a user gesture.
  useEffect(() => {
    const start = () => {
      if (!audioEngine.start())
        useAudioStore.setState({ state: 'unsupported' });
    };
    // The click on Start or Continue already was one. Opening the sound card
    // takes a tenth of a second: better behind the loading screen.
    if (navigator.userActivation?.hasBeenActive) start();
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, []);

  useEffect(() => {
    const mix = settings.audio ?? DEFAULT_MIX;
    audioEngine.setVolumes({ master: settings.volume, ...mix });
  }, [settings]);

  // Silence (but keep) the context while the game screen is gone.
  useEffect(
    () => () =>
      audioEngine.setMix(
        Object.fromEntries(LAYERS.map((l) => [l, 0])) as never,
        false,
      ),
    [],
  );

  useFrame((_, delta) => {
    const s = state.current;
    if (!audioEngine.ctx) return;
    const mix = settings.audio ?? DEFAULT_MIX;
    audioEngine.setVolumes({ master: settings.volume, ...mix });
    const yaw = usePlayerStore.getState().yaw;
    audioEngine.setListener(
      [camera.position.x, camera.position.y, camera.position.z],
      yaw,
    );
    audioEngine.tick(audioEngine.ctx.currentTime);

    s.mix += delta;
    if (s.mix >= MIX_EVERY) {
      s.mix = 0;
      const place = audioPlace();
      const target = ambienceMix(place, gameClock.day, skyMinutes());
      audioEngine.setMix(target, place.indoors);
      s.surface = footstepSurface(place);
      const audible = LAYERS.filter((l) => target[l] > 0.05)
        .sort((a, b) => target[b] - target[a])
        .map((l) => `${l} ${target[l].toFixed(2)}`)
        .join(', ');
      useAudioStore.setState({
        state: audioEngine.running
          ? 'running'
          : audioEngine.ctx.state === 'suspended'
            ? 'suspended'
            : 'off',
        mix: audible,
        surface: s.surface,
        footsteps: audioEngine.stats.footsteps,
        lastCue: audioEngine.stats.lastCue,
      });
    }

    // Footsteps: one per stride walked on the ground (not while seated).
    const player = physicsRef.current?.player;
    if (player) {
      const feet = player.feet();
      const prev = s.last ?? feet;
      const d = Math.hypot(feet[0] - prev[0], feet[2] - prev[2]);
      s.last = feet;
      const speed = d / Math.max(delta, 1e-3);
      if (
        d < 2 &&
        usePlayerStore.getState().grounded &&
        !useTaskStore.getState().seated
      ) {
        s.walked += d;
        if (s.walked >= strideFor(speed)) {
          s.walked = 0;
          audioEngine.footstep(s.surface, speed > 3 ? 0.8 : 0.5);
        }
      }
    }

    // Cues between the last clock reading and now (time jumps play nothing).
    const now = { day: gameClock.day, minutes: gameClock.minutes };
    if (s.clock)
      for (const cue of cuesBetween(loadedCampus.campus, s.clock, now)) {
        if (cue.cue === 'jummah') {
          const gate = loadedCampus.campus.gates.find(
            (g) => g.id === cue.gateId,
          );
          audioEngine.oneShot(
            'jummah',
            gate?.position
              ? [gate.position[0], 4, gate.position[1]]
              : undefined,
          );
          useTaskStore
            .getState()
            .notify('Jummah: the Masjid-side gate is open');
        } else audioEngine.oneShot('bell');
      }
    s.clock = now;
  });

  return null;
}
