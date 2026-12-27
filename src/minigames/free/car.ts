import * as driving from '../../driving/api';
import type { Circle } from '../../driving/parts';
import { accidentIn, guard } from '../../state/health-store';
import { useTaskStore } from '../../state/task-store';

// Cars in a small game. The walk leaves E to the game while one runs, so the
// game passes it on: `take` gets into the vehicle one looks at. Everything is
// given back by `dispose`, on every way out of the game.

export interface CarOptions {
  /** Runners of the game: vehicles brake for them. */
  people?: () => Iterable<Circle>;
  /** Puts the player on their feet after an accident; health comes back by itself. */
  accident?: () => void;
  /** Nobody is hurt while this is true (films). */
  safe?: () => boolean;
}

export interface GameCar {
  /** Once a picture: may one drive now, and does E mean a vehicle? */
  update(open: boolean, key?: boolean): void;
  /** At the wheel, or on the way in or out. */
  readonly riding: boolean;
  /** Where the last vehicle of this game was left, or is now (x, z). */
  readonly last: readonly [number, number] | undefined;
  /** What E would get into now: "drive" or "ride"; undefined: nothing. */
  offer(): 'drive' | 'ride' | undefined;
  /** E: gets into the vehicle one looks at. */
  take(): boolean;
  /** The last vehicle no longer matters. */
  forget(): void;
  /** Out at once, and the vehicles used here stand at their places again. */
  tidy(): void;
  dispose(): void;
}

/** `drive:yard:12` is the vehicle of the parking place `yard:12`. */
const MARK = 'drive:';

export function carFor(options: CarOptions = {}): GameCar {
  /** Parking places whose vehicle was taken in this game. */
  const used = new Set<string>();
  const spot: [number, number] = [0, 0];
  let has = false,
    open = false,
    riding = false;
  const undo: (() => void)[] = [];
  if (options.people) undo.push(driving.alsoPeople(options.people));
  if (options.accident) undo.push(accidentIn(options.accident));
  if (options.safe) undo.push(guard(options.safe));

  const near = () => {
    if (!open || riding) return undefined;
    const { focus } = useTaskStore.getState();
    return focus?.use && focus.id.startsWith(MARK) ? focus : undefined;
  };
  const see = () => {
    const now = driving.current();
    riding = now !== undefined;
    if (!now) return;
    has = true;
    if (now.home) used.add(now.home);
    spot[0] = now.position[0];
    spot[1] = now.position[2];
  };
  const car: GameCar = {
    update(on, key = true) {
      see();
      open = on && key;
      driving.letDrive(on, { key });
      if (on || !riding) return;
      driving.leave(true);
      riding = false;
    },
    get riding() {
      return riding;
    },
    get last() {
      return has ? spot : undefined;
    },
    offer() {
      const f = near();
      return f && (f.verb === 'Ride' ? 'ride' : 'drive');
    },
    take() {
      const f = near();
      if (!f) return false;
      const before = driving.current();
      f.use!();
      see();
      if (before || !riding) return false;
      used.add(f.id.slice(MARK.length));
      return true;
    },
    forget() {
      has = false;
    },
    tidy() {
      driving.leave(true);
      riding = has = false;
      used.forEach((id) => driving.home(id));
      used.clear();
    },
    dispose() {
      car.tidy();
      open = false;
      driving.letDrive(false);
      undo.splice(0).forEach((f) => f());
    },
  };
  return car;
}
