import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  ambienceMix,
  cuesBetween,
  footstepSurface,
  LAYERS,
} from '../systems/audio';
import type { AudioPlace } from '../systems/audio';
import { OwnSteps } from '../systems/footsteps';
import { pointInPolygon } from '../systems/campus-geometry';
import { onStairs, toLocal } from '../systems/interior';
import { DEFAULT_MIX } from '../systems/save';
import { holdMusic } from '../systems/music-control';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { useAppStore } from '../state/app-store';
import { audioEngine, useAudioStore } from '../state/audio-store';
import { gameClock } from '../state/clock-store';
import { skyMinutes } from '../state/pretend';
import { usePlayerStore } from '../state/player-store';
import { playerMove } from '../state/steps-store';
import { useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';

// M12: drives the synthesised audio from the game state: ambience by place
// and time, footsteps by surface (rules in src/systems/footsteps.ts), the class
// bell and the Jummah cue (when the Masjid-side gate opens, from campus data),
// and the listener position.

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
    own: new OwnSteps(),
    move: { ...playerMove, dt: 0, seated: false },
    clock: undefined as { day: number; minutes: number } | undefined,
    surface: 'paving' as ReturnType<typeof footstepSurface>,
  });
  const settings = useAppStore((s) => s.settings);
  const volumes = useMemo(() => {
    const { footsteps: steps, ...rest } = { ...DEFAULT_MIX, ...settings.audio };
    return { master: settings.volume, steps, ...rest };
  }, [settings]);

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
    audioEngine.setVolumes(volumes);
  }, [volumes]);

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
    audioEngine.setVolumes(volumes);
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

    // Footsteps: each on the moment a foot touches the ground.
    const { own, move } = s;
    Object.assign(move, playerMove);
    move.dt = delta;
    move.seated = Boolean(useTaskStore.getState().seated);
    const gait = own.update(move);
    if (gait) audioEngine.footstep(s.surface, gait);

    // Cues between the last clock reading and now (time jumps play nothing).
    const now = { day: gameClock.day, minutes: gameClock.minutes };
    if (s.clock)
      for (const cue of cuesBetween(loadedCampus.campus, s.clock, now)) {
        if (cue.cue === 'jummah') {
          // Heard alone; the phone's music comes back half a minute later.
          window.setTimeout(holdMusic('jummah'), 30_000);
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
