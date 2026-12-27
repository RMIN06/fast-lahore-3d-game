import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAppStore } from '../state/app-store';
import { audioEngine } from '../state/audio-store';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { curtainOpen } from '../state/curtain';
import { useFirstStepsStore } from '../state/first-steps-store';
import { isLearning } from '../systems/first-steps';
import { useFaithStore } from '../state/faith-store';
import { heardGreeting } from '../state/greeting-store';
import { crowd, playerBody, useSalamStore } from '../state/salam-store';
import type { CrowdPerson } from '../state/salam-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { pretend } from '../state/pretend';
import { actorPoses, useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';
import {
  areApart,
  areFriends,
  duringJummah,
  GreetingPace,
  mannerOf,
  meets,
  mustHush,
  notices,
  onGreeting,
  SALAM,
  tellGreeting,
  voicesOf,
} from '../systems/greetings';
import type {
  GreetingKind,
  Manner,
  Scene,
  Speaker,
} from '../systems/greetings';
import type { Archetype, Vec3 } from '../systems/npc';
import type { SoundPath } from '../world/audio-engine';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { npcLook } from '../world/npc-meshes';
import { isPrayerPlace } from '../world/quiet-places';
import { CUES, Voices } from '../world/voices';

// People on the campus greet: someone who sees the player come near, whoever
// the player begins to talk to, and friends who meet. The rules are in
// src/systems/greetings.ts, the sound in src/world/voices.ts, the line on the
// screen in src/ui/GreetingLine.tsx. Others listen with `onGreeting`.

const FOLLOW_EVERY = 0.1;
const LOOK_EVERY = 0.25;
/** The recordings are fetched when somebody is this near (m). */
const FETCH = 8;
/** Friends are heard and seen greeting from this close (m), and read about from here. */
const OVERHEAR = 12,
  READ = 6;
const FRIENDS_GAIN = 0.45;
/** Staff behind a counter stand this near to who speaks with them (m). */
const COUNTER = 4.5;
/** A moment to look around after a menu, a game or the start (s). */
const SETTLE = 2;
const MOUTH = 1.5;

const WHO: Record<Archetype, string> = {
  student: 'A student',
  faculty: 'A teacher',
  guard: 'The guard',
  cafe_staff: 'Cafe staff',
  librarian: 'The librarian',
  medical: 'Medical staff',
  shopkeeper: 'The shopkeeper',
};

const kinds = new Map<string, string>();
/** Kind of room the player is in; `prayer` for prayer places in the open. */
function placeKind(): string | undefined {
  const { spaceId } = useWorldStore.getState().location;
  const [x, , z] = usePlayerStore.getState().position;
  if (isPrayerPlace(spaceId, x, z)) return 'prayer';
  if (!spaceId) return undefined;
  if (!kinds.size)
    for (const layout of interiorLayouts(loadedCampus.campus))
      for (const floor of layout.floors)
        for (const room of floor.rooms) kinds.set(room.spaceId, room.kind);
  return kinds.get(spaceId);
}

function sceneNow(): Scene {
  const app = useAppStore.getState();
  const faith = useFaithStore.getState();
  return {
    playing:
      curtainOpen() &&
      !pretend.empty &&
      usePlayerStore.getState().mode !== 'free',
    overlay: app.overlay,
    game: Boolean(useMiniGameStore.getState().active),
    camera: useCameraStore.getState().up,
    quran: faith.quiet || Boolean(faith.heard?.on),
    jummah: duringJummah(gameClock.day, gameClock.minutes),
    place: placeKind(),
  };
}

const speakerOf = ({ npc: { day } }: CrowdPerson): Speaker => ({
  id: day.id,
  body: day.body,
  archetype: day.archetype,
  person: npcLook(day).look.person,
});

/** Not praying, not running, not in the middle of a class. */
function isFree({ npc, motion }: CrowdPerson): boolean {
  if (motion.activity === 'pray' || motion.state === 'run') return false;
  const doing = npc.day.activities[npc.index]?.kind;
  if (doing === 'prayer') return npc.status !== 'dwell';
  return !(doing === 'class' && npc.status === 'dwell');
}

const path: SoundPath = { outside: true, cutoff: 20000, gain: 1 };
/** No wall or closed door between the player and them. */
function inSight([x, y, z]: Readonly<Vec3>): boolean {
  audioEngine.pathOf(x, y + MOUTH, z, path);
  return path.gain > 0.9 && path.outside !== audioEngine.indoors;
}

const stands = ({ npc, yaw }: CrowdPerson) => ({ position: npc.position, yaw });
const seconds = () => performance.now() / 1000;

/** Somebody who says salam, and to whom. */
interface Turn {
  kind: GreetingKind;
  speaker: Speaker;
  who: string;
  position: () => Readonly<Vec3>;
  listener: { id: string; body: 'male' | 'female' };
  manner: Manner;
  /** Their words are on the screen in another way already. */
  untold?: boolean;
}

class Greeters {
  readonly pace = new GreetingPace();
  readonly voices = new Voices(audioEngine);
  private readonly apart = new Set<string>();
  private seen: string | undefined;
  private settledAt = 0;

  /** Who would be heard with which recording now? */
  private voice(
    speaker: Speaker,
    kind: GreetingKind,
    now: number,
    listener?: Speaker['body'],
  ) {
    return voicesOf(speaker, CUES, kind, listener).find((v) =>
      this.pace.mayVoice(v.cue.id, now),
    );
  }

  greet(turn: Turn, now: number) {
    const { kind, speaker, listener, manner, position } = turn;
    const own = this.voice(speaker, kind, now, listener.body);
    const whispered = manner === 'whisper';
    const friends = kind === 'friends';
    const voiced =
      own !== undefined &&
      this.voices.say({
        ...own,
        position,
        whispered,
        gain: friends ? FRIENDS_GAIN : 1,
      });
    this.pace.greeted(
      friends ? [speaker.id, listener.id] : [speaker.id],
      now,
      voiced
        ? { cue: own.cue.id, length: own.cue.length / own.rate }
        : undefined,
    );
    const [x, y, z] = position();
    const greeting = {
      kind,
      speaker: speaker.id,
      listener: listener.id,
      bodies: [speaker.body, listener.body] as const,
      at: [x, y, z] as Vec3,
      voiced,
      whispered,
      ...(voiced && own.cue.hello ? { hello: true } : {}),
    };
    if (!turn.untold) useSalamStore.getState().show(turn.who, greeting);
    tellGreeting(greeting);
  }

  look(now: number, scene: Scene) {
    const manner = mannerOf(scene, 'notice');
    if (manner === 'silent') {
      this.settledAt = now + SETTLE;
      this.seen = undefined;
      return;
    }
    // The start of the game has its own files to fetch first.
    if (now < this.settledAt) return;
    const player = usePlayerStore.getState();
    const at = player.position;
    const near: { p: CrowdPerson; d: number }[] = [];
    for (const p of crowd.people.values()) {
      const [x, y, z] = p.npc.position;
      const d = Math.hypot(x - at[0], z - at[2]);
      if (d < OVERHEAR && Math.abs(y - at[1]) < 2) near.push({ p, d });
    }
    near.sort((a, b) => a.d - b.d);
    const { focus } = useTaskStore.getState();
    if (
      (near[0] && near[0].d < FETCH) ||
      focus?.type === 'actor' ||
      focus?.fixture?.kind === 'counter'
    )
      void this.voices.load();
    // A new student has one salam to say: to the friend who waits (src/ui/FirstSteps.tsx).
    const learning = isLearning(useFirstStepsStore.getState().step);
    if (learning || !this.toPlayer(near, now, manner))
      this.toFriends(near, now, manner);
  }

  private toPlayer(
    near: readonly { p: CrowdPerson; d: number }[],
    now: number,
    manner: Manner,
  ): boolean {
    const player = usePlayerStore.getState();
    const willing = near.filter(
      ({ p }) =>
        notices(stands(p), player) &&
        isFree(p) &&
        this.pace.may('notice', p.npc.day.id, now) &&
        inSight(p.npc.position),
    );
    // Rather someone whose recording was not the last one heard.
    const next =
      willing.find(({ p }) => this.voice(speakerOf(p), 'notice', now)) ??
      willing[0];
    const id = next?.p.npc.day.id;
    // Noticing takes a moment.
    const sure = id !== undefined && id === this.seen;
    this.seen = id;
    if (!next || !sure) return false;
    const { npc } = next.p;
    this.greet(
      {
        kind: 'notice',
        speaker: speakerOf(next.p),
        who: WHO[npc.day.archetype],
        position: () => npc.position,
        listener: { id: 'player', body: playerBody() },
        manner,
      },
      now,
    );
    return true;
  }

  private toFriends(
    near: readonly { p: CrowdPerson; d: number }[],
    now: number,
    manner: Manner,
  ) {
    if (this.apart.size > 400) this.apart.clear();
    const free = near.filter(({ p }) => isFree(p)).slice(0, 12);
    for (let i = 0; i < free.length; i += 1)
      for (let k = i + 1; k < free.length; k += 1) {
        const a = free[i]!,
          b = free[k]!;
        const [one, two] = [a.p.npc.day.id, b.p.npc.day.id];
        if (!areFriends(one, two)) continue;
        const pair = one < two ? `${one}|${two}` : `${two}|${one}`;
        if (areApart(stands(a.p), stands(b.p))) this.apart.add(pair);
        else if (this.apart.has(pair) && meets(stands(a.p), stands(b.p))) {
          this.apart.delete(pair);
          if (
            !this.pace.may('friends', one, now) ||
            !this.pace.may('friends', two, now) ||
            !inSight(a.p.npc.position)
          )
            continue;
          const [first, other] = this.voice(
            speakerOf(a.p),
            'friends',
            now,
            b.p.npc.day.body,
          )
            ? [a, b]
            : [b, a];
          const { npc } = first.p;
          this.greet(
            {
              kind: 'friends',
              speaker: speakerOf(first.p),
              who: `${WHO[npc.day.archetype]} to a friend`,
              position: () => npc.position,
              listener: { id: other.p.npc.day.id, body: other.p.npc.day.body },
              manner,
              untold: first.d > READ,
            },
            now,
          );
          return;
        }
      }
  }

  /** The player begins to talk: whoever answers says salam first. */
  talk(now: number) {
    const { dialogue, engine, focus } = useTaskStore.getState();
    const manner = mannerOf(sceneNow(), 'talk');
    if (!dialogue || manner === 'silent') return;
    const { speaker: name, text } = dialogue.runner.current;
    const turn = {
      kind: 'talk' as const,
      listener: { id: 'player', body: playerBody() },
      manner,
      untold: text.includes(SALAM),
    };
    const pose = actorPoses(engine).find((p) => p.name === name);
    if (pose) {
      const speaker: Speaker = {
        id: `actor:${pose.name}`,
        body: pose.body,
        archetype:
          pose.id === 'friend'
            ? 'student'
            : pose.id === 'doctor'
              ? 'medical'
              : 'faculty',
      };
      if (this.pace.may('talk', speaker.id, now))
        this.greet(
          { ...turn, speaker, who: name, position: () => pose.position },
          now,
        );
      return;
    }
    // At a counter: the nearest of the staff, if anybody is there.
    const at = focus?.position ?? usePlayerStore.getState().position;
    let staff: CrowdPerson | undefined,
      nearest = COUNTER;
    for (const p of crowd.people.values()) {
      const [x, y, z] = p.npc.position;
      const d = Math.hypot(x - at[0], z - at[2]);
      if (
        d < nearest &&
        Math.abs(y - at[1]) < 2 &&
        !['student', 'faculty', 'guard'].includes(p.npc.day.archetype)
      ) {
        staff = p;
        nearest = d;
      }
    }
    if (!staff || !this.pace.may('talk', staff.npc.day.id, now)) return;
    const { npc } = staff;
    this.greet(
      {
        ...turn,
        speaker: speakerOf(staff),
        who: name,
        position: () => npc.position,
      },
      now,
    );
  }
}

export function Greetings() {
  // The hand, the nod or the wave that goes with the words (src/systems/acts/social.ts).
  useEffect(() => onGreeting(heardGreeting), []);
  const state = useRef<{ greeters: Greeters; look: number; follow: number }>(
    undefined,
  );
  state.current ??= { greeters: new Greeters(), look: 0, follow: 0 };

  useEffect(() => {
    const { greeters } = state.current!;
    const stop = useTaskStore.subscribe((s, before) => {
      if (s.dialogue && !before.dialogue) greeters.talk(seconds());
    });
    return () => {
      stop();
      greeters.voices.hush();
      useSalamStore.getState().clear();
    };
  }, []);

  useFrame((_, delta) => {
    const s = state.current!;
    s.follow += delta;
    s.look += delta;
    const { greeters } = s;
    const speaks = greeters.voices.speaking !== undefined;
    const looks = s.look >= LOOK_EVERY;
    if (!looks && !(speaks && s.follow >= FOLLOW_EVERY)) return;
    s.follow = 0;
    const scene = sceneNow();
    if (speaks) {
      if (mustHush(scene)) greeters.voices.hush();
      else greeters.voices.follow();
    }
    if (!looks) return;
    s.look = 0;
    greeters.look(seconds(), scene);
  });
  return null;
}
