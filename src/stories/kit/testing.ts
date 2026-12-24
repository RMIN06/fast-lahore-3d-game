import { Group, PerspectiveCamera } from 'three';
import minigamesJson from '../../../data/minigames.json';
import type { MiniGameContext, Vec3 } from '../../minigames/types';
import { venueAround } from '../../minigames/venue';
import { yawTo } from '../../minigames/kit';
import { InputState } from '../../systems/input-map';
import { hash, rng } from '../../systems/npc';
import { loadedCampus } from '../../world/campus';
import { departmentSpawn } from '../../systems/campus-geometry';
import { taskData } from '../../state/task-store';
import type { StoryStart } from '../defs';
import { StorySession } from './stage';

// Plays a story in a test without a screen: a player who walks to every mark,
// talks to everybody and answers as told.

/** Chooses an answer: speaker, text, answers; gives its number (0 first). */
export type Answer = (
  speaker: string,
  text: string,
  options: string[],
) => number;

export interface Played {
  summary: string;
  score: Record<string, number>;
  /** Real seconds it took this player. */
  seconds: number;
  /** Everything that was said and shown. */
  texts: string[];
  /** Goals in their order. */
  goals: string[];
  /** Bodies left in the physics world, and objects left in the scene. */
  left: { bodies: number; objects: number };
}

export function testContext(seed: string) {
  let feet: Vec3 = [0, 0, 0],
    yaw = 0,
    bodies = 0;
  const { campus } = loadedCampus;
  const spawn = departmentSpawn(campus, 'cs').position;
  feet = [spawn[0], 0, spawn[1]];
  const chain: unknown = new Proxy(() => chain, {
    get: () => () => chain,
    apply: () => chain,
  });
  const world = {
    createRigidBody: () => {
      bodies += 1;
      return {};
    },
    createCollider: () => ({}),
    removeRigidBody: () => {
      bodies -= 1;
    },
  };
  const input = new InputState();
  input.setContext('minigame');
  const scene = new Group();
  const ctx: MiniGameContext = {
    R: { RigidBodyDesc: chain, ColliderDesc: chain } as never,
    world: world as never,
    scene,
    camera: new PerspectiveCamera(),
    input,
    player: {
      feet: () => [...feet] as Vec3,
      teleport: (p) => {
        feet = [...p];
      },
      yaw: () => yaw,
      pitch: () => 0,
      setYaw: (y) => {
        yaw = y;
      },
      action: () => undefined,
      collider: {} as never,
    },
    venue: venueAround(feet),
    random: rng(hash(seed)),
    listen: () => undefined,
    data: minigamesJson,
    focus: () => undefined,
    shelves: taskData()
      .fixtures.filter((f) => f.kind === 'shelf' && f.code)
      .map((f) => f.code!),
  };
  return { ctx, bodies: () => bodies };
}

const press = (input: InputState, code: string) => {
  input.down(code);
  input.up(code);
};

/** Runs a story to its end (or throws after `limit` game seconds). */
export function playThrough(
  start: StoryStart,
  mode: string,
  answer: Answer,
  seed = 'story',
  limit = 3600,
  /** Everything said so far, for players who listen. */
  texts: string[] = [],
): Played {
  const { ctx, bodies } = testContext(seed);
  const session = start(ctx, mode);
  if (!(session instanceof StorySession)) throw new Error('Not a story');
  const { stage } = session;
  const goals: string[] = [];
  let line = -1,
    reply = 0,
    seconds = 0;
  const dt = 0.1;
  const note = (t: string | undefined) => {
    if (t && texts.at(-1) !== t) texts.push(t);
  };
  try {
    while (!session.result()) {
      session.update(dt);
      seconds += dt;
      if (seconds > limit)
        throw new Error(
          `Still at "${stage.goal}" after ${limit} s: ${texts.slice(-3).join(' | ')}`,
        );
      const hud = stage.hud();
      if (hud.goal && goals.at(-1) !== hud.goal) goals.push(hud.goal);
      note(hud.toast?.text);
      if (hud.veil?.title) note(`${hud.veil.title}: ${hud.veil.text}`);
      for (const n of hud.notes?.lines ?? []) note(n.text);
      if (hud.talk) {
        const { id, speaker, text, options } = hud.talk;
        if (id !== line) {
          line = id;
          texts.push(`${speaker}: ${text}`, ...options);
          // One decision for each line, however long the key takes to count.
          reply = options.length ? answer(speaker, text, options) : 0;
        }
        press(ctx.input, `Digit${reply + 1}`);
        continue;
      }
      const e = hud.prompts.find(([key]) => key === 'E');
      if (hud.prompts.some(([key]) => key === '1')) press(ctx.input, 'Digit1');
      else if (e) press(ctx.input, 'KeyE');
      const feet = stage.feet;
      const calls = stage.cast.actors.filter((a) => a.calls && !a.hidden);
      const to = stage.aim ?? calls[0]?.position;
      if (to && !hud.prompts.length) {
        const d = Math.hypot(to[0] - feet[0], to[2] - feet[2]);
        // A brisk walk through everything: ways are the browser test's job.
        const step = Math.min(1, (3 * dt) / Math.max(d, 0.01));
        if (d > 0.6 || Math.abs(to[1] - feet[1]) > 0.5)
          ctx.player.teleport([
            feet[0] + (to[0] - feet[0]) * step,
            d < 3 ? to[1] : feet[1] + (to[1] - feet[1]) * step,
            feet[2] + (to[2] - feet[2]) * step,
          ]);
        ctx.player.setYaw(yawTo(feet, to));
      }
    }
    const { summary, score } = session.result()!;
    session.dispose();
    return {
      summary,
      score,
      seconds,
      texts,
      goals,
      left: { bodies: bodies(), objects: ctx.scene.children.length },
    };
  } finally {
    if (!session.result()) session.dispose();
  }
}

/** Texts with something unfinished in them: a missing word, a template mark. */
export const badTexts = (texts: readonly string[]) =>
  texts.filter(
    (t) => /undefined|NaN|null|\{\w+\}|\[object/.test(t) || !t.trim(),
  );
