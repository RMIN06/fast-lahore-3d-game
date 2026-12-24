import { gameClock, heldTime, useClockStore } from '../../state/clock-store';
import { heldWeather, weatherLook } from '../../state/weather-store';
import { lahoreTime } from '../../systems/time';
import type { Weather } from '../../systems/weather';

// The hour and weather a story wants. The game clock runs at the real pace from
// that hour on, whichever clock the player uses; `release` puts the player's own
// clock, day and weather back as if nothing had happened.

const DAY_MS = 86_400_000;

/** A moment near `now` when clocks in Lahore show this weekday and minute. */
export function momentOf(now: number, day: number, minutes: number): number {
  const here = lahoreTime(now);
  let days = (day - here.day + 7) % 7;
  if (days > 3) days -= 7;
  return now + days * DAY_MS + (minutes - here.minutes) * 60_000;
}

export class StoryTime {
  private before?: {
    now: () => number;
    live: boolean;
    day: number;
    minutes: number;
    speed: typeof gameClock.speed;
    paused: boolean;
    look: typeof weatherLook;
  };
  private from = 0;
  private passed = 0;

  get held() {
    return this.before !== undefined;
  }

  /** Go to a weekday (0 Monday) and minute of the day, and stay near it. */
  hold(day: number, minutes: number, weather?: Weather): void {
    if (!this.before) {
      this.before = {
        now: gameClock.now,
        live: gameClock.live,
        day: gameClock.day,
        minutes: gameClock.minutes,
        speed: gameClock.speed,
        paused: gameClock.paused,
        look: { ...weatherLook },
      };
      // A save written now keeps the player's own hour.
      const { day, minutes, live } = gameClock;
      heldTime.current = { day, minutes, live };
    }
    this.from = momentOf(this.before.now(), day, minutes);
    this.passed = 0;
    gameClock.now = () => this.from + this.passed * 1000;
    gameClock.setLive(true);
    gameClock.paused = false;
    if (weather) {
      heldWeather.current = weather;
      const { cloud, dark, sight, rain, thunder, wind, mist } = weather;
      const wet = rain > 0 ? 1 : 0;
      Object.assign(weatherLook, {
        cloud,
        dark,
        sight,
        rain,
        thunder,
        wind,
        mist,
      });
      weatherLook.wet = wet;
    }
    useClockStore.getState().publish();
  }

  tick(dt: number): void {
    this.passed += dt;
  }

  release(): void {
    const b = this.before;
    if (!b) return;
    // The player may have chosen the other clock during the story.
    const live = heldTime.current?.live ?? b.live;
    this.before = undefined;
    heldTime.current = undefined;
    heldWeather.current = undefined;
    gameClock.now = b.now;
    gameClock.setLive(live);
    if (!live) {
      gameClock.setDay(b.day);
      gameClock.setTime(b.minutes);
    }
    // Lahore time always runs, at its own pace.
    gameClock.setSpeed(live ? 1 : b.speed);
    gameClock.paused = b.paused && !live;
    Object.assign(weatherLook, b.look);
    useClockStore.getState().publish();
  }
}
