import { useEffect, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { useCameraStore } from '../../state/camera-store';
import { useChatStore } from '../../state/chat-store';
import { gameClock } from '../../state/clock-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { useMusicStore } from '../../state/music-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { useWeatherStore, weatherNow } from '../../state/weather-store';
import { useWorldStore } from '../../state/world-store';
import { onSound } from '../../systems/audio-events';
import { CLASSMATES } from '../../systems/class-chat';
import type { Moment } from '../../systems/class-chat';
import { duckMusic, holdMusic } from '../../systems/music-control';
import { PRAYERS, prayerTimes } from '../../systems/prayer-times';
import { placeName } from '../../world/places';
import { isPrayerPlace } from '../../world/quiet-places';
import { CameraView } from './CameraView';

// What the phone does while it is in the pocket: the class group writes, the
// music follows the place, and the camera when it is held up.

function moment(): Moment {
  const { timetable } = useTaskStore.getState();
  const { day, minutes } = gameClock;
  const today = timetable.filter((c) => c.day === day);
  const next = today
    .filter((c) => c.to > minutes)
    .sort((a, b) => a.from - b.from)[0];
  const weather = weatherNow();
  const { location } = useWorldStore.getState();
  const [x, , z] = usePlayerStore.getState().position;
  return {
    day,
    minutes,
    next: next && {
      course: next.course,
      room: next.room,
      starts: next.from - minutes,
      lab: next.lab,
    },
    classesToday: today.length,
    rain: weather.rain > 0.1,
    fog: weather.sight < 400,
    heat: useWeatherStore.getState().report?.temperature,
    place: location.buildingId
      ? (location.roomName ?? 'the corridor')
      : placeName(x, z),
  };
}
const praying = () => {
  const [x, , z] = usePlayerStore.getState().position;
  return isPrayerPlace(useWorldStore.getState().location.spaceId, x, z);
};

/** Minutes the music stays soft after the time of a prayer has begun. */
const PRAYER_MINUTES = 15;
/** When the prayers of today begin (minutes after midnight). */
const prayersToday = () => {
  const times = prayerTimes();
  return PRAYERS.map((p) => times[p]);
};

function useChatDriver() {
  useEffect(() => {
    const timer = window.setInterval(() => {
      const { overlay } = useAppStore.getState();
      // Not in a game, a talk, a menu, or where people pray.
      if (
        document.hidden ||
        (overlay && overlay !== 'phone') ||
        useMiniGameStore.getState().active ||
        useCameraStore.getState().up ||
        praying()
      )
        return;
      useChatStore.getState().look(moment());
    }, 4000);
    return () => {
      window.clearInterval(timer);
      useChatStore.getState().reset();
    };
  }, []);
}

function useMusicManners() {
  const talking = useAppStore((s) => s.overlay === 'dialogue');
  const on = useMusicStore((s) => s.on);
  useEffect(() => (talking ? duckMusic('dialogue') : undefined), [talking]);
  useEffect(() => {
    if (!on) return;
    let release: (() => void) | undefined, louder: (() => void) | undefined;
    const times = prayersToday();
    const look = () => {
      const now = gameClock.minutes;
      const begun = times.some((t) => now >= t && now < t + PRAYER_MINUTES);
      if (begun) louder ??= duckMusic('prayer time');
      else if (louder) {
        louder();
        louder = undefined;
      }
      const here = praying();
      if (here && !release) release = holdMusic('prayer');
      else if (!here && release) {
        release();
        release = undefined;
      }
    };
    look();
    const timer = window.setInterval(look, 700);
    return () => {
      window.clearInterval(timer);
      release?.();
      louder?.();
    };
  }, [on]);
  // The Jummah cue is heard alone; music comes back half a minute later.
  useEffect(() => {
    let release: (() => void) | undefined, timer: number | undefined;
    const off = onSound((id) => {
      if (id !== 'jummah') return;
      window.clearTimeout(timer);
      release ??= holdMusic('jummah');
      timer = window.setTimeout(() => {
        release?.();
        release = undefined;
      }, 30_000);
    });
    return () => {
      off();
      window.clearTimeout(timer);
      release?.();
    };
  }, []);
  // Back at the title it is over.
  useEffect(() => () => useMusicStore.getState().stop(), []);
}

const BUZZ_MS = 5200;
/** The last line of the class group for a few seconds, small and in a corner. */
function Buzz() {
  const last = useChatStore((s) => s.log.at(-1));
  const muted = useChatStore((s) => s.muted || s.open);
  const busy = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const camera = useCameraStore((s) => s.up);
  const [seen, setSeen] = useState(last?.id);
  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(() => setSeen(last.id), BUZZ_MS);
    return () => window.clearTimeout(timer);
  }, [last]);
  if (!last?.from || last.id === seen || muted || busy || playing || camera)
    return null;
  const who = CLASSMATES[last.from];
  return (
    <aside className="buzz" role="status" data-testid="chat-buzz">
      <i style={{ backgroundColor: who.color }} aria-hidden>
        {who.name[0]}
      </i>
      <p>
        <strong>{who.name}</strong> {last.text}
      </p>
    </aside>
  );
}

export function PhoneExtras() {
  useChatDriver();
  useMusicManners();
  return (
    <>
      <Buzz />
      <CameraView />
    </>
  );
}
