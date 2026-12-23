import type { Group } from 'three';
import type { World } from '../systems/physics';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameResult,
  Session,
} from './types';

// Starts and stops mini-game sessions and proves they clean up: physics
// bodies and colliders, DOM listeners and scene objects are counted before
// start and after exit (M11 acceptance: nothing leaks). DOM listeners added
// through ctx.listen are removed on exit; the e2e tests also count every
// listener on the page before start and after exit.

export interface LeakReport {
  bodies: number;
  colliders: number;
  objects: number;
  /** Listeners the runner removed for the session on exit. */
  listenersRemoved: number;
}

type Listener = {
  target: Window | Document | HTMLElement;
  type: string;
  fn: EventListener;
  capture: boolean;
};

export class MiniGameRunner {
  session?: Session;
  def?: MiniGameDef;
  mode?: string;
  lastLeaks?: LeakReport;
  lastResult?: MiniGameResult;
  private listeners: Listener[] = [];
  private baseline?: { bodies: number; colliders: number; objects: number };

  constructor(
    private readonly world: () => World | undefined,
    readonly scene: Group,
  ) {}

  get active() {
    return Boolean(this.session);
  }

  /** Context helpers bound to this run (listen is tracked). */
  listen: MiniGameContext['listen'] = (target, type, fn, options) => {
    const listener = fn as EventListener;
    target.addEventListener(type, listener, options);
    this.listeners.push({
      target,
      type,
      fn: listener,
      capture: options?.capture ?? false,
    });
  };

  start(
    def: MiniGameDef,
    mode: string,
    ctx: Omit<MiniGameContext, 'scene' | 'listen'>,
  ): Session {
    if (this.session) this.stop();
    const world = this.world();
    this.baseline = {
      bodies: world?.bodies.len() ?? 0,
      colliders: world?.colliders.len() ?? 0,
      objects: this.scene.children.length,
    };
    this.lastLeaks = undefined;
    this.lastResult = undefined;
    this.def = def;
    this.mode = mode;
    this.session = def.start(
      { ...ctx, scene: this.scene, listen: this.listen },
      mode,
    );
    return this.session;
  }

  /** End the session (finished or Esc) and report anything left behind. */
  stop(): LeakReport | undefined {
    const session = this.session;
    if (!session) return undefined;
    this.lastResult = session.result();
    session.dispose();
    const listenersRemoved = this.listeners.length;
    for (const l of this.listeners)
      l.target.removeEventListener(l.type, l.fn, l.capture);
    this.listeners = [];
    const world = this.world();
    const base = this.baseline!;
    this.lastLeaks = {
      bodies: (world?.bodies.len() ?? 0) - base.bodies,
      colliders: (world?.colliders.len() ?? 0) - base.colliders,
      objects: this.scene.children.length - base.objects,
      listenersRemoved,
    };
    this.session = undefined;
    return this.lastLeaks;
  }
}
