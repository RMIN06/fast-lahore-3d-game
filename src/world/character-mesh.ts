import { skinOf } from '../systems/wardrobe';
import { Color } from 'three';
import type { BufferGeometry } from 'three';
import type { AnimState, Body, Euler, Pose } from '../systems/character';
import type { Avatar } from '../systems/save';
import {
  isBuilt,
  LOD_DISTANCES,
  personInfo,
  PersonRig,
} from '../realism/people';
import type { Level, LevelHandle, PersonId } from '../realism/people';
import type { ActName } from '../realism/acts';
import type { MotionInput } from '../realism/people-motion';
import { shadeBodies } from '../realism/contact-shade';

// The characters the game places: a saved avatar or an NPC's look, mapped onto
// the invented people of src/realism/people.ts (art/people.py, own work on CC0
// sources). Everything that used the first block-shaped rig keeps working.

export { LOD_DISTANCES };

/** What a character looks like: a player avatar, or an NPC in a role colour. */
export type Look = Omit<Avatar, 'outfitColor' | 'body'> & {
  outfitColor: string;
  /** A particular person; without it body and hair decide. */
  person?: PersonId;
};

/** Rigs of one crowd that wear the same look; freed together by the cache. */
export interface SharedCharacter {
  person: PersonId;
  rigs: Set<CharacterRig>;
}

/** The avatar's hair choice picks one of four students per body. */
const STUDENTS: Record<Body, Record<Avatar['hair'], PersonId>> = {
  male: {
    short: 'student_m1',
    long: 'student_m2',
    tied: 'student_m4',
    covered: 'student_m3',
  },
  female: {
    short: 'student_f1',
    long: 'student_f2',
    tied: 'student_f3',
    covered: 'student_f4',
  },
};

/** Who shows this look; someone not built (yet) is replaced by another student. */
export const personFor = (body: Body, look: Look): PersonId => {
  const wanted = look.person ?? STUDENTS[body][look.hair];
  if (isBuilt(wanted)) return wanted;
  return Object.values(STUDENTS[body]).find(isBuilt) ?? wanted;
};

/**
 * How far skin moves to the chosen tone: all the way for an avatar, a part of
 * the way for NPCs so that every face keeps its own colour.
 */
const NPC_TONE = 0.35;

/** Triangles of a level handle (known before the model is loaded). */
export const triangleCount = (g: BufferGeometry): number =>
  (g.userData as { triangles?: number }).triangles ??
  (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;

export interface Reading {
  state: AnimState;
  /** Gait cycle 0..1 of a walking or running pose. */
  phase: number;
}

/** How far in front of the hip a foot is, in shin lengths. */
const reach = (thigh?: Euler, shin?: Euler): number =>
  Math.sin(thigh?.[0] ?? 0) + Math.sin((thigh?.[0] ?? 0) + (shin?.[0] ?? 0));

/**
 * Which state a pose of systems/character.ts shows. The realistic people play
 * recorded clips, so callers that still hand over a computed pose (task actors,
 * mini-games, the dev preview) are understood instead of copied joint by joint.
 */
export function readPose(pose: Pose, out: Reading): Reading {
  const r = pose.rotations;
  const spine = r.spine;
  const chest = r.chest;
  const arm = r.upperArm_L?.[0] ?? 0;
  out.phase = 0;
  if ((r.thigh_L?.[2] ?? 0) > 0.02) out.state = 'sit';
  else if ((r.foot_R?.[0] ?? 0) > 0.29 && (r.upperArm_R?.[2] ?? 0) > 0.4)
    out.state = 'kick';
  else if (arm < -1 && (r.foreArm_L?.[0] ?? 0) < -0.3) out.state = 'swing';
  else if ((r.upperArm_L?.[2] ?? 0) < -0.29 && (spine?.[0] ?? 0) > 0.05)
    out.state = 'jump';
  else if (chest && spine && spine[0] > 0.03 && chest[0] === 0) {
    out.state = spine[0] > 0.12 ? 'run' : 'walk';
    const side = -chest[1] / 0.08;
    const lead = reach(r.thigh_L, r.shin_L) - reach(r.thigh_R, r.shin_R);
    const cos = Math.sqrt(Math.max(0, 1 - side * side)) * (lead < 0 ? -1 : 1);
    const turn = Math.atan2(side, cos) / (2 * Math.PI);
    out.phase = turn - Math.floor(turn);
  } else out.state = 'idle';
  return out;
}

/** Ground one cycle of a computed pose covers (m), for callers that stand still. */
const POSE_STRIDE = { walk: 1.25, run: 2.55 } as const;

/** A realistic person with the look of an avatar or NPC. */
export class CharacterRig extends PersonRig {
  /** Level handles; hiding all but one shows that level at any distance. */
  readonly levels: readonly LevelHandle[];
  readonly lod: {
    autoUpdate: boolean;
    readonly levels: readonly { distance: number }[];
  };
  private readonly shared?: SharedCharacter;
  private readonly reading: Reading = { state: 'idle', phase: 0 };
  private clockAt = 0;
  private lastX = Number.NaN;
  private lastZ = 0;
  private lastPhase = 0;

  constructor(body: Body, look: Look, shared?: SharedCharacter) {
    const person = shared?.person ?? personFor(body, look);
    super(person);
    this.restyle();
    this.dress(look.wear);
    this.tint(
      new Color(look.outfitColor),
      new Color(skinOf(look)),
      shared ? NPC_TONE : 1,
    );
    this.shared = shared;
    shared?.rigs.add(this);
    this.lod = {
      autoUpdate: true,
      levels: LOD_DISTANCES.map((distance) => ({ distance })),
    };
    const shown = [true, true, true];
    this.levels = personInfo(person).triangles.map((triangles, level) => {
      const pick = () => {
        const only = shown.filter(Boolean).length === 1;
        this.forceLevel = only ? (shown.indexOf(true) as Level) : undefined;
      };
      return {
        geometry: { userData: { triangles } } as unknown as BufferGeometry,
        get visible() {
          return shown[level]!;
        },
        set visible(on: boolean) {
          shown[level] = on;
          pick();
        },
      };
    });
  }

  /**
   * Drive the person from a pose of systems/character.ts, once per frame.
   * The ground covered is read from the group's own movement. `act`: see docs/ACTS.md;
   * `seat`: height of the seat under somebody who sits (m).
   */
  applyPose(pose: Pose, act?: ActName, seat?: number): void {
    const now = performance.now() / 1000;
    const dt = Math.min(Math.max(now - this.clockAt, 0), 0.1);
    this.clockAt = now;
    const before = this.reading.state;
    const { state, phase } = readPose(pose, this.reading);
    const { x, z } = this.group.position;
    let distance = Math.hypot(x - this.lastX, z - this.lastZ);
    if (!(distance < 2)) distance = 0;
    if (distance === 0 && (state === 'walk' || state === 'run')) {
      const step = phase - this.lastPhase;
      if (before === state)
        distance = (step - Math.floor(step)) * POSE_STRIDE[state];
    }
    this.lastX = x;
    this.lastZ = z;
    this.lastPhase = phase;
    this.move({ state, distance, dt, act, seat });
  }

  /** Whoever moves has a shade under the feet (src/realism/contact-shade.ts). */
  override move(input: MotionInput): void {
    shadeBodies.add(this);
    super.move(input);
  }

  /** Free the rig; the crowd it belongs to lets go of it as well. */
  override dispose(): void {
    shadeBodies.delete(this);
    this.shared?.rigs.delete(this);
    super.dispose();
  }
}
