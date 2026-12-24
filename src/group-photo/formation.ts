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

export const POSES = [
  'smile',
  'victory',
  'friends',
  'front',
  'funny',
  'jump',
] as const;
export type Pose = (typeof POSES)[number];
export const POSE_LABEL: Record<Pose, string> = {
  smile: 'A nice smile',
  victory: 'Victory!',
  friends: 'Best friends',
  front: 'Two in front',
  funny: 'The funny one',
  jump: 'Everybody jump!',
};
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
/** With the outer hand, so that nobody behind is hidden: see `hand`. */
const VICTORY: readonly PhotoAct[] = ['photo.victory', 'photo.victoryL'];

/** One arm, a little higher or lower for somebody of another height. */
function arm(side: 'L' | 'R', own: Member, other: Member): PhotoAct {
  const higher = other.height - own.height;
  return `photo.arm${side}${higher > 0.05 ? 'Up' : higher < -0.05 ? 'Down' : ''}`;
}

/** The tallest stand behind; whoever is late takes the place at the end. */
function rows(people: readonly Member[]): [front: Member[], back: Member[]] {
  const behind = Math.floor(people.length / 2);
  const tall = people
    .filter((m) => m.part !== 'player')
    .sort((a, b) => b.height - a.height)
    .slice(0, behind);
  const outwards = (a: Member, b: Member) =>
    Number(a.part === 'late') - Number(b.part === 'late') ||
    Number(b.part === 'player') - Number(a.part === 'player') ||
    b.height - a.height;
  return [
    people.filter((m) => !tall.includes(m)).sort(outwards),
    tall.sort(outwards),
  ];
}

function place(
  people: readonly Member[],
  side: -1 | 1,
  inner: number,
  pose: Pose,
): Slot[] {
  const men = side === -1,
    hand = men ? 0 : 1;
  const gap =
    pose === 'friends' && men
      ? ARM
      : pose === 'jump' || pose === 'funny'
        ? WIDE
        : BESIDE;
  const slots: Slot[] = [];
  rows(people).forEach((row, back) =>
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
        x: side * (inner + (i + back / 2) * gap + (low ? i * 0.2 : 0)),
        z: low ? -BEFORE : back * BEHIND,
        act: STILL[m.part],
        low,
        touches: [],
      });
      const slot = slots.at(-1)!;
      if (pose === 'victory') slot.act = VICTORY[(i + back + hand) % 2]!;
      else if (pose === 'funny') slot.act = FUNNY[m.part];
      else if (pose === 'jump')
        slot.act = m.part === 'calm' ? 'photo.jump' : 'photo.jumpHappy';
      else if (low)
        slot.act = m.part === 'joker' ? 'photo.squatVictory' : 'photo.squat';
      else if (pose === 'friends' && !men) slot.act = VICTORY[(i + hand) % 2]!;
      else if (pose === 'friends' && row.length > 1) {
        // Men stand on the left half: the next one outwards is on their left.
        const inside = row[i - 1],
          outside = row[i + 1];
        slot.touches = [inside, outside].flatMap((o) => (o ? [o.id] : []));
        slot.act =
          inside && outside
            ? 'photo.armBoth'
            : outside
              ? arm('L', m, outside)
              : arm('R', m, inside!);
      }
    }),
  );
  return slots;
}

/** The places of everybody for a pose, the player among them if a member. */
export function formation(members: readonly Member[], pose: Pose): Slot[] {
  const men = members.filter((m) => m.body === 'male'),
    women = members.filter((m) => m.body === 'female');
  const half = APART / 2;
  const both = men.length > 0 && women.length > 0;
  const slots = [
    ...place(men, -1, both ? half : 0, pose),
    ...place(women, 1, both ? half : 0, pose),
  ];
  return centred(slots);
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
  pose: Pose,
): Slot[] {
  // Nobody jumps or sits down out of a picture this narrow.
  const kind = pose === 'jump' || pose === 'front' ? 'victory' : pose;
  const men = members.filter((m) => m.body === 'male'),
    women = members.filter((m) => m.body === 'female');
  const near = 0.5,
    far = 0.8;
  const slots = [
    ...place(men, -1, player === 'male' ? near : far, kind),
    ...place(women, 1, player === 'female' ? near : far, kind),
  ];
  for (const s of slots) s.z += BEFORE;
  return slots;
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
