import { driveEvents } from '../driving/events';
import { home, leave } from '../driving/api';
import { lookTo, shake, slowMotion } from '../fx/screen';
import { fxPlay, fxWant } from '../fx/sound';
import { useAppStore } from '../state/app-store';
import { useConductStore } from '../state/conduct-store';
import { accidentHandler, useHealthStore } from '../state/health-store';
import { gameInput, useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { wakeSpot } from '../systems/wake-spot';
import { loadedCampus } from '../world/campus';

// Health is at 0. The colours go, it gets dark, WASTED; then the player wakes up
// at the Medical Centre with full health. Nothing else changes: no notice, no
// progress, no save is touched here (that is the other WASTED, ConductHud.tsx,
// and it always wins).

/** Real milliseconds from the last hit on. */
export const DARK_MS = 800,
  SKIP_MS = 1000,
  WAKE_MS = 2500,
  OPENS_MS = 1000,
  LINE_MS = 3200,
  /** Whatever goes wrong: by now the game goes on. */
  LATEST_MS = 6000;
/** The host needs a picture or two to put a game away. */
const GAME_ENDS_MS = 160;

export type AccidentStep = 'falls' | 'dark' | 'opens' | 'line' | undefined;

/** The vehicle that did it, by its parking place. */
let struck: string | undefined;
/** Remembers which vehicle was hit last; the result stops it. */
export function watchVehicles(): () => void {
  const offs = [
    driveEvents.onCrash((c) => {
      if (c.driven) struck = c.vehicle;
    }),
    driveEvents.onBlast((b) => (struck = b.vehicle)),
  ];
  return () => {
    offs.forEach((off) => off());
    struck = undefined;
  };
}

export class AccidentScene {
  /** For the line afterwards. */
  line = '';
  private step: AccidentStep;
  private began = 0;
  private waking = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private unwatch: (() => void) | undefined;

  constructor(private readonly show: (step: AccidentStep) => void) {}

  start(): void {
    // The third notice came in the same moment: that scene, not this one.
    if (useConductStore.getState().wasted) return this.stop();
    this.unwatch = useConductStore.subscribe((s) => {
      if (s.wasted) this.stop();
    });
    this.began = performance.now();
    fxWant('accident');
    fxPlay('fx-accident-thud', { vital: true });
    slowMotion(0.3, DARK_MS / 1000);
    lookTo({ grey: 1 }, 0.6);
    shake(0.04, 0.4);
    gameInput.clear();
    this.to('falls');
    this.later(DARK_MS, () => {
      // Stops the game, the vehicles and the clock, and gives the mouse back.
      useAppStore.getState().setOverlay('accident');
      this.to('dark');
    });
    this.later(WAKE_MS, () => this.wake());
    this.later(LATEST_MS, () => {
      if (this.step === 'dark' || this.step === 'falls') this.open();
    });
  }

  /** E: not before one has seen what happened. */
  skip(): void {
    if (this.step === 'dark' && performance.now() - this.began >= SKIP_MS)
      this.wake();
  }

  /** The keys belong to the scene. */
  get busy(): boolean {
    return this.step === 'falls' || this.step === 'dark';
  }

  /** Over at once: the visit ends, or the third notice takes the screen. */
  stop(): void {
    this.end();
    if (this.step === 'falls' || this.step === 'dark') lookTo({ grey: 0 }, 0.2);
    if (useHealthStore.getState().down) useHealthStore.getState().wake();
    this.closeOverlay();
    this.to(undefined);
  }

  /** Behind the dark picture everything is put in its place. */
  private wake(): void {
    if (this.waking) return;
    this.waking = true;
    const { down } = useHealthStore.getState();
    const own = accidentHandler();
    const games = useMiniGameStore.getState();
    const game = games.active;
    // Out of the vehicle first: who is put elsewhere at the wheel falls out of it.
    leave(true);
    if (game && !own) games.exit();
    const broken = struck;
    struck = undefined;
    // Only the one that did it, and never `home()`: that would tidy the campus.
    if (broken && (down === 'crash' || down === 'fire' || down === 'blast'))
      home(broken);
    this.later(GAME_ENDS_MS, () => {
      if (own) {
        own();
        this.line = 'You are back on your feet.';
      } else {
        // No card "You left the game" after this.
        if (game) useMiniGameStore.setState({ last: undefined, menu: false });
        const { profile } = useAppStore.getState();
        const spot = wakeSpot(
          loadedCampus.campus,
          profile?.departmentId ?? loadedCampus.campus.departments[0]!.id,
        );
        usePlayerStore
          .getState()
          .requestTeleport({ position: spot.position, yaw: spot.yaw });
        this.line = `You woke up at ${spot.at}.`;
      }
      this.later(GAME_ENDS_MS, () => this.open());
    });
  }

  private open(): void {
    useHealthStore.getState().wake();
    gameInput.clear();
    this.closeOverlay();
    lookTo({ grey: 0 }, 0.8);
    fxPlay('fx-accident-breath', { vital: true });
    this.end();
    this.to('opens');
    this.later(OPENS_MS, () => this.to(this.line ? 'line' : undefined));
    this.later(OPENS_MS + LINE_MS, () => this.to(undefined));
  }

  private closeOverlay(): void {
    const { overlay, setOverlay } = useAppStore.getState();
    if (overlay === 'accident') setOverlay(null);
  }
  private end(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.unwatch?.();
    this.unwatch = undefined;
  }
  private to(step: AccidentStep): void {
    this.step = step;
    this.show(step);
  }
  private later(ms: number, f: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      f();
    }, ms);
    this.timers.add(timer);
  }
}
