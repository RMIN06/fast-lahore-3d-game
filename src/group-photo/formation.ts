import { OWN_POSES, POSES } from '../systems/photo-choices';
import type { OwnPose, Pose, Spot } from '../systems/photo-choices';
import type { Part } from './data';

// Who stands where in the picture. Pure rules, unit tested: men on one side and
// women together on the other with room between them, tall people behind, nobody
// hidden, and arms round shoulders only between men who stand side by side.
//
// Axes of the group: people look to -z (at the camera), +x is on their right,
// +z behind them. Metres.

export interface Member {
  id: string;
  body: 'male' | 'female';
  height: number;
  part: Part | 'player';
}

export const POSE_LABEL: Record<Pose, string> = {
  smile: 'A nice smile',
  victory: 'Victory!',
  friends: 'Best friends',
  front: 'Two in front',
  funny: 'The funny one',
  jump: 'Everybody jump!',
};
export const OWN_LABEL: Record<OwnPose, string> = {
  smile: 'Smile',
  folded: 'Hands folded',
  proud: 'Hands behind',
  victory: 'Victory sign',
  thumbs: 'Thumbs up',
  heart: 'Hand on heart',
  point: 'Point at a friend',
  thinker: 'Deep in thought',
  strong: 'Strong arms',
  ears: 'Rabbit ears',
  squat: 'Down in front',
  jump: 'Jump',
};
/** The squat is for men: their clothes are cut for it. */
export const canPose = (body: Member['body'], pose: OwnPose): boolean =>
  pose !== 'squat' || body === 'male';
/** Picture after picture; then from the start again. */
export const poseOf = (picture: number): Pose => POSES[picture % POSES.length]!;

/** Acts of the pack `photo` (src/realism/acts/photo.ts). */
export type PhotoAct =
  | 'photo.smile'
  | 'photo.folded'
  | 'photo.proud'
  | 'photo.victory'
  | 'photo.victoryL'
  | 'photo.armL'
  | 'photo.armLUp'
  | 'photo.armLDown'
  | 'photo.armR'
  | 'photo.armRUp'
  | 'photo.armRDown'
  | 'photo.armBoth'
  | 'photo.squat'
  | 'photo.squatVictory'
  | 'photo.strong'
  | 'photo.thinker'
  | 'photo.ears'
  | 'photo.thumbs'
  | 'photo.heart'
  | 'photo.point'
  | 'photo.pointL'
  | 'photo.jump'
  | 'photo.jumpHappy';

export interface Slot {
  id: string;
  body: Member['body'];
  height: number;
  x: number;
  z: number;
  act: PhotoAct;
  /** Low in front. */
  low: boolean;
  /** Has an arm round the shoulders of these. */
  touches: string[];
}

/** From a man to the nearest woman, middle to middle (m). */
export const APART = 0.95;
/** Neighbours in a row; closer for an arm round the shoulders. */
const BESIDE = 0.58,
  ARM = 0.5,
  WIDE = 0.74;
const BEHIND = 0.62,
  BEFORE = 0.75;
/** From the middle of the group to the camera (m). */
export const CAMERA_AWAY = 4.8;
/** Those behind stand between the front ones as the camera sees it, not as the ground does. */
const FARTHER = (CAMERA_AWAY + BEHIND) / CAMERA_AWAY;

const STILL: Record<Part | 'player', PhotoAct> = {
  caller: 'photo.folded',
  strong: 'photo.proud',
  calm: 'photo.folded',
  lively: 'photo.smile',
  joker: 'photo.proud',
  late: 'photo.smile',
  player: 'photo.smile',
};
const FUNNY: Record<Part | 'player', PhotoAct> = {
  caller: 'photo.thinker',
  strong: 'photo.strong',
  calm: 'photo.victoryL',
  lively: 'photo.ears',
  joker: 'photo.ears',
  late: 'photo.strong',
  player: 'photo.victory',
};
/** With the outer hand, so that nobody behind is hidden: see `place`. */
const VICTORY: readonly PhotoAct[] = ['photo.victory', 'photo.victoryL'];
const OWN: Record<OwnPose, PhotoAct> = {
  smile: 'photo.smile',
  folded: 'photo.folded',
  proud: 'photo.proud',
  victory: 'photo.victory',
  thumbs: 'photo.thumbs',
  heart: 'photo.heart',
  point: 'photo.point',
  thinker: 'photo.thinker',
  strong: 'photo.strong',
  ears: 'photo.ears',
  squat: 'photo.squat',
  jump: 'photo.jumpHappy',
};

/** What the player has chosen for the places and poses. */
export interface Plan {
  /** With the pose `own`: by id; who has none smiles. */
  own?: Readonly<Record<string, OwnPose>>;
  /** Where the player stands, as seen in the picture. */
  spot?: Spot;
}
const ownPose = (m: Member, plan: Plan): OwnPose => {
  const pose = plan.own?.[m.id] ?? 'smile';
  return canPose(m.body, pose) ? pose : 'smile';
};
/** Everybody gets a pose of their own; the same one is not given twice while there are others. */
export function surprise(
  members: readonly Pick<Member, 'id' | 'body'>[],
  random: () => number,
): Record<string, OwnPose> {
  const out: Record<string, OwnPose> = {};
  let left: OwnPose[] = [];
  for (const m of members) {
    if (!left.some((p) => canPose(m.body, p))) left = [...OWN_POSES];
    const fit = left.filter((p) => canPose(m.body, p));
    const pose =
      fit[Math.min(fit.length - 1, Math.floor(random() * fit.length))]!;
    left = left.filter((p) => p !== pose);
    out[m.id] = pose;
  }
  return out;
}

/** One arm, a little higher or lower for somebody of another height. */
function arm(side: 'L' | 'R', own: Member, other: Member): PhotoAct {
  const higher = other.height - own.height;
  return `photo.arm${side}${higher > 0.05 ? 'Up' : higher < -0.05 ? 'Down' : ''}`;
}

/** Where in the front row of their side the player stands. */
type Place = 'inner' | 'middle' | 'outer';

/** The tallest stand behind; whoever is late takes the place at the end. */
function rows(
  people: readonly Member[],
  at: Place,
): [front: Member[], back: Member[]] {
  const behind = Math.floor(people.length / 2);
  const tall = people
    .filter((m) => m.part !== 'player')
    .sort((a, b) => b.height - a.height)
    .slice(0, behind);
  const outwards = (a: Member, b: Member) =>
    Number(a.part === 'late') - Number(b.part === 'late') ||
    b.height - a.height;
  const front = people
    .filter((m) => m.part !== 'player' && !tall.includes(m))
    .sort(outwards);
  const player = people.find((m) => m.part === 'player');
  if (player)
    front.splice(
      at === 'inner'
        ? 0
        : at === 'outer'
          ? front.length
          : Math.ceil(front.length / 2),
      0,
      player,
    );
  return [front, tall.sort(outwards)];
}

/** Low in front they need room for their knees. */
const KNEES = 0.78;

/** One half of the group: only men, or only women. `side`: -1 is on their left. */
function place(
  people: readonly Member[],
  side: -1 | 1,
  inner: number,
  pose: Pose | 'own',
  plan: Plan = {},
  at: Place = 'inner',
): Slot[] {
  const men = people[0]?.body === 'male',
    hand = side === -1 ? 0 : 1;
  const own = pose === 'own';
  const down = (m: Member) => own && ownPose(m, plan) === 'squat';
  const gap =
    pose === 'friends' && men
      ? ARM
      : pose === 'jump' || pose === 'funny' || own
        ? WIDE
        : BESIDE;
  const slots: Slot[] = people.filter(down).map((m, i) => ({
    id: m.id,
    body: m.body,
    height: m.height,
    x: side * (inner + i * KNEES),
    z: -BEFORE,
    act: i % 2 ? 'photo.squatVictory' : 'photo.squat',
    low: true,
    touches: [],
  }));
  const [front, behind] = rows(
    people.filter((m) => !down(m)),
    at,
  );
  // Behind means between two of the front row; at the end of all stands the
  // player if they want to.
  const aside =
    at === 'outer' &&
    front.at(-1)?.part === 'player' &&
    behind.length >= front.length
      ? [0.5, 0]
      : [0, 0.5];
  [front, behind].forEach((row, back) =>
    row.forEach((m, i) => {
      const low =
        pose === 'front' &&
        men &&
        back === 0 &&
        m.part !== 'player' &&
        people.length > 2;
      slots.push({
        id: m.id,
        body: m.body,
        height: m.height,
        x: side * (inner + (i + aside[back]!) * gap + (low ? i * 0.2 : 0)),
        z: low ? -BEFORE : back * BEHIND,
        act: STILL[m.part],
        low,
        touches: [],
      });
      const slot = slots.at(-1)!;
      const outer = VICTORY[(i + back + hand) % 2]!;
      const mine = ownPose(m, plan);
      if (own)
        slot.act =
          mine === 'victory'
            ? outer
            : mine === 'jump' && m.part === 'calm'
              ? 'photo.jump'
              : OWN[mine];
      else if (pose === 'victory') slot.act = outer;
      else if (pose === 'funny') slot.act = FUNNY[m.part];
      else if (pose === 'jump')
        slot.act = m.part === 'calm' ? 'photo.jump' : 'photo.jumpHappy';
      else if (low)
        slot.act = m.part === 'joker' ? 'photo.squatVictory' : 'photo.squat';
      else if (pose === 'friends' && !men) slot.act = VICTORY[(i + hand) % 2]!;
      else if (pose === 'friends' && row.length > 1) {
        const inside = row[i - 1],
          outside = row[i + 1];
        slot.touches = [inside, outside].flatMap((o) => (o ? [o.id] : []));
        // Outwards is to the left of those who stand on the left, and so on.
        slot.act =
          inside && outside
            ? 'photo.armBoth'
            : outside
              ? arm(side === -1 ? 'L' : 'R', m, outside)
              : arm(side === -1 ? 'R' : 'L', m, inside!);
      }
    }),
  );
  // One points at the nearest friend of one's own side, never across.
  for (const s of slots) {
    if (s.act !== 'photo.point') continue;
    const near = slots
      .filter((o) => o !== s && !o.low)
      .sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x))[0];
    s.act = !near
      ? 'photo.thumbs'
      : near.x > s.x
        ? 'photo.point'
        : 'photo.pointL';
  }
  return slots;
}

/** Do the men stand on the right (+x) for once, so that the player is where they want to be? */
export const mirrored = (members: readonly Member[], plan: Plan): boolean => {
  const player = members.find((m) => m.part === 'player');
  return player?.body === 'male'
    ? plan.spot === 'left'
    : player?.body === 'female' && plan.spot === 'right';
};

/** The places of everybody for a pose, the player among them if a member. */
export function formation(
  members: readonly Member[],
  pose: Pose | 'own',
  plan: Plan = {},
): Slot[] {
  const men = members.filter((m) => m.body === 'male'),
    women = members.filter((m) => m.body === 'female');
  const both = men.length > 0 && women.length > 0;
  const half = both ? APART / 2 : 0;
  // In the middle of the picture is where men and women meet; else the middle of the row.
  const at =
    (plan.spot ?? 'middle') !== 'middle' ? 'outer' : both ? 'inner' : 'middle';
  const side = mirrored(members, plan) ? 1 : -1;
  return centred([
    ...place(men, side, half, pose, plan, at),
    ...place(women, side === 1 ? -1 : 1, half, pose, plan, at),
  ]);
}

/** Middle of the group on x = 0, so that nobody is cut off; the back row on the lines of sight. */
function centred(slots: Slot[]): Slot[] {
  const xs = slots.map((s) => s.x);
  const shift = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const s of slots) s.x -= shift;
  // Men who hold each other keep their distance: they move aside together.
  const linked = slots.filter((s) => s.z > 0 && s.touches.length > 0);
  const aside =
    (linked.reduce((sum, s) => sum + s.x, 0) / (linked.length || 1)) *
    (FARTHER - 1);
  for (const s of slots)
    if (linked.includes(s)) s.x += aside;
    else if (s.z > 0) s.x *= FARTHER;
  return slots;
}

/** A selfie: the player at 0, 0 holds the phone, the others look over the shoulder. */
export function selfieFormation(
  members: readonly Member[],
  player: Member['body'],
  pose: Pose | 'own',
  plan: Plan = {},
): Slot[] {
  // Nobody jumps or sits down out of a picture this narrow.
  const kind = pose === 'jump' || pose === 'front' ? 'victory' : pose;
  const own = Object.fromEntries(
    Object.entries(plan.own ?? {}).map(([id, p]) => [
      id,
      p === 'jump' || p === 'squat' ? 'victory' : p,
    ]),
  );
  const men = members.filter((m) => m.body === 'male'),
    women = members.filter((m) => m.body === 'female');
  const near = 0.5,
    far = 0.8;
  const slots = [
    ...place(men, -1, player === 'male' ? near : far, kind, { own }),
    ...place(women, 1, player === 'female' ? near : far, kind, { own }),
  ];
  for (const s of slots) s.z += BEFORE;
  return slots;
}

/** Who is not in the picture watches from behind the camera, men and women apart. */
export function asideSpots(
  members: readonly Pick<Member, 'id' | 'body'>[],
): { id: string; x: number; z: number }[] {
  const count = { male: 0, female: 0 };
  return members.map(({ id, body }) => ({
    id,
    x: (body === 'male' ? -1 : 1) * (1.3 + (count[body] += 1) * 0.8 - 0.8),
    z: -CAMERA_AWAY - 0.5,
  }));
}

/** A point of the group's axes in the world, for a group at `at` that looks along `yaw`. */
export function inWorld(
  at: readonly [number, number, number],
  yaw: number,
  x: number,
  z: number,
): [number, number, number] {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [at[0] + x * c + z * s, at[1], at[2] - x * s + z * c];
}

/**
 * Everybody comes to look at the screen in the player's hands: a half circle in
 * front of the player at 0, 0, who looks to +z here. Men on the side of -x.
 */
export function lookSpots(
  members: readonly Member[],
): { id: string; body: Member['body']; x: number; z: number }[] {
  return (['male', 'female'] as const).flatMap((body) => {
    const side = body === 'male' ? -1 : 1;
    return members
      .filter((m) => m.body === body)
      .sort((a, b) => a.height - b.height)
      .map((m, i) => {
        // Small ones near, tall ones look over their shoulders.
        const back = i >= 2;
        const r = back ? 1.95 : 1.3;
        const turn =
          side * ((back ? 0.42 : 0.44) + (i % 2) * (back ? 0.4 : 0.62));
        return { id: m.id, body, x: Math.sin(turn) * r, z: Math.cos(turn) * r };
      });
  });
}
