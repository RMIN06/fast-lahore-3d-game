import { Vector3 } from 'three';
import type { Camera, Object3D } from 'three';
import type { ActName } from '../../realism/acts';
import { npcCurtain } from '../../state/npc-store';
import { CharacterRig } from '../../world/character-mesh';
import { npcLook } from '../../world/npc-meshes';
import type { Body } from '../../systems/character';
import { hash } from '../../systems/npc';
import { playersHere } from './players';

// People who watch a small game: they follow the ball with their eyes, talk a
// little, and clap, cheer or hold their heads when something happens. The
// places come from data/details/sports.json (`watch`) and from benches that
// are really drawn there (src/minigames/sports/stands.ts). Invented people.

/** One place to watch from, in the world. */
export interface Place {
  x: number;
  /** The floor there. */
  y: number;
  z: number;
  /** three.js yaw, 0 looks along −Z. */
  yaw: number;
  /** Height of the seat above the floor; missing for somebody who stands. */
  seat?: number | undefined;
  /** People of one group know each other: they are all men or all women. */
  group: number;
}

/** For whom somebody is: the player's side, or the other one. */
export type Fan = 0 | 1;
export type Mood = 'cheer' | 'clap' | 'sad';

export interface Watcher {
  rig: CharacterRig;
  place: Place;
  fan: Fan;
  look: Vector3;
  /** 0..1, decides small differences between people. */
  habit: number;
  act: ActName | undefined;
  /** Seconds until the act begins, and until it is over. */
  wait: number;
  left: number;
  /** Time that has passed since the body was moved last (s). */
  owed: number;
  /** Seconds until the next small thing somebody does by themselves. */
  next: number;
}

const ACTS: Record<Mood, readonly [stand: ActName, sit: ActName]> = {
  cheer: ['crowd.cheer', 'crowd.sitCheer'],
  clap: ['crowd.applaud', 'crowd.sitApplaud'],
  sad: ['crowd.ohNo', 'crowd.sitOhNo'],
};
/** Length of the clips that play once (s), a little more than art/acts_crowd.py makes. */
const ONCE = 3.4;
/** Nobody of the campus crowd is drawn this close to a watcher (m). */
const ROOM = 1.1;
/** They come after this time even when a player is still missing (s). */
const PATIENCE = 12;
/** Bodies outside the picture move this seldom (s). */
const UNSEEN = 0.4;
const ahead = new Vector3(),
  from = new Vector3();
/** This share is for the player. */
const YOURS = 0.62;

/** What somebody does when a side has done something good; undefined: nothing. */
export function moodOf(
  fan: Fan,
  good: Fan,
  big: boolean,
  habit: number,
): Mood | undefined {
  if (fan === good) return big && habit < 0.6 ? 'cheer' : 'clap';
  if (big) return habit < 0.55 ? 'sad' : undefined;
  // Fair people clap for the others now and then.
  return habit > 0.8 ? 'clap' : undefined;
}

export class Watchers {
  readonly people: Watcher[] = [];
  protected readonly input = {
    state: 'idle' as 'idle' | 'sit' | 'walk',
    distance: 0,
    dt: 0,
    activity: 'none' as 'none' | 'talk' | 'phone',
    act: undefined as ActName | undefined,
    seat: undefined as number | undefined,
  };
  private readonly uncurtain: () => void;
  /** Brings the people, once the players of the game are there. */
  private invite: (() => void) | undefined;
  /** Seconds they have waited for that. */
  private waited = 0;

  constructor(
    root: Object3D,
    readonly places: readonly Place[],
    seed: string,
    {
      shadows = 4,
      close = false,
      body: all,
    }: {
      /** The first few cast a shadow; it costs a second draw call each. */
      shadows?: number;
      /** They stand right before the camera: the finest bodies. */
      close?: boolean;
      /** Only men or only women, where people stand close together. */
      body?: Body;
    } = {},
  ) {
    this.uncurtain = this.curtain();
    // Without a browser there is nobody to draw.
    if (typeof document === 'undefined') return;
    this.invite = () => {
      places.forEach((place, i) => {
        const id = `watch:${seed}:${i}`;
        const habit = (hash(id) % 1000) / 1000;
        const body: Body =
          all ?? (hash(`${seed}:${place.group}`) % 5 < 2 ? 'female' : 'male');
        const { body: shape, look } = npcLook({
          id,
          archetype: 'student',
          body,
          spawn: [0, 0, 0],
          spawnAt: 0,
          activities: [],
        });
        const rig = new CharacterRig(shape, look);
        rig.group.name = `watcher:${i}`;
        rig.group.position.set(place.x, place.y, place.z);
        rig.group.rotation.y = place.yaw;
        rig.castShadow = i < shadows;
        rig.minLevel = close ? 0 : 1;
        const eyes = (rig.lookAt = new Vector3(
          place.x - Math.sin(place.yaw) * 6,
          place.y + 1.2,
          place.z - Math.cos(place.yaw) * 6,
        ));
        root.add(rig.group);
        this.people.push({
          rig,
          place,
          fan: (hash(`${id}:fan`) % 1000) / 1000 < YOURS ? 0 : 1,
          look: eyes,
          habit,
          act: undefined,
          wait: 0,
          left: 0,
          owed: 0,
          next: 2 + habit * 14,
        });
      });
    };
  }

  private curtain() {
    const before = npcCurtain.current;
    const { places } = this;
    const mine = (at: readonly [number, number, number]) =>
      before?.(at) === true ||
      places.some(
        (p) =>
          Math.abs(at[1] - p.y) < 1.5 &&
          Math.hypot(at[0] - p.x, at[2] - p.z) < ROOM,
      );
    npcCurtain.current = mine;
    return () => {
      if (npcCurtain.current === mine) npcCurtain.current = before;
    };
  }

  /** Something good happened for one side; `big` is a goal, a wicket or a won game. */
  react(good: Fan, big = false): void {
    for (const w of this.people) {
      const mood = moodOf(w.fan, good, big, w.habit);
      if (mood) this.start(w, mood);
    }
  }
  /** Everybody claps: the end of a game. */
  applaud(): void {
    for (const w of this.people) this.start(w, 'clap', 1.6);
  }
  /** So close! Some hold their heads. */
  gasp(): void {
    for (const w of this.people)
      if (w.habit < 0.4 && !w.act) this.start(w, 'sad');
  }

  protected start(w: Watcher, mood: Mood, longer = 1): void {
    w.act = ACTS[mood][w.place.seat === undefined ? 0 : 1];
    w.wait = 0.08 + w.habit * 0.5;
    w.left = mood === 'clap' ? (2.4 + w.habit * 2.6) * longer : ONCE;
  }

  /** Every frame; `ball` is what everybody looks at. */
  update(
    dt: number,
    ball: { x: number; y: number; z: number },
    camera?: Camera,
  ): void {
    if (this.invite && (playersHere() || (this.waited += dt) > PATIENCE)) {
      this.invite();
      this.invite = undefined;
    }
    const { input } = this;
    const k = 1 - Math.exp(-7 * dt);
    if (camera) {
      camera.getWorldDirection(ahead);
      from.setFromMatrixPosition(camera.matrixWorld);
    }
    for (const w of this.people) {
      w.look.x += (ball.x - w.look.x) * k;
      w.look.y += (ball.y - w.look.y) * k;
      w.look.z += (ball.z - w.look.z) * k;
      if (w.wait > 0) w.wait -= dt;
      else if (w.act && (w.left -= dt) <= 0) w.act = undefined;
      w.next -= dt;
      if (w.next < -3) w.next = 9 + w.habit * 16;
      // Nobody sees them: they keep the time, their bodies wait.
      w.owed += dt;
      if (camera && w.owed < UNSEEN) {
        const dx = w.place.x - from.x,
          dz = w.place.z - from.z;
        if (dx * ahead.x + dz * ahead.z < 0.35 * Math.hypot(dx, dz)) continue;
      }
      const sits = w.place.seat !== undefined;
      input.state = sits ? 'sit' : 'idle';
      input.distance = 0;
      input.dt = w.owed;
      w.owed = 0;
      input.seat = w.place.seat;
      input.act = w.wait > 0 ? undefined : w.act;
      input.activity = w.next < 0 && !w.act ? 'talk' : 'none';
      this.shape(w);
      w.rig.move(input);
    }
  }

  /** The last word about what somebody does in this picture (`input`). */
  protected shape(w: Watcher): void {
    void w;
  }

  dispose(): void {
    this.invite = undefined;
    this.uncurtain();
    for (const w of this.people) {
      w.rig.group.removeFromParent();
      w.rig.dispose();
    }
    this.people.length = 0;
  }
}
