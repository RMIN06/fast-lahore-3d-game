import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { Athlete } from './athlete';
import type { Motion, Stance, Tracks } from './athlete';
import { FIELD_READY } from './motion';
import { FREE_HANDS, RUN_WITH_BAT } from './motion-cricket';
import * as field from './motion-cricket-field';
import { Players } from './players';

// Every clip is played on a body of average joints: nothing under the ground,
// the ball met where the clip says, back in the stance at the end.

const all = Object.entries(field).filter(
  (e): e is [string, Motion] =>
    typeof e[1] === 'object' && 'tracks' in e[1] && 'contact' in e[1],
);
const stanceOf = (name: string): Stance =>
  /SET_OFF|CALL/.test(name)
    ? RUN_WITH_BAT
    : name === 'FOLLOW_THROUGH'
      ? FREE_HANDS
      : FIELD_READY;
const DT = 1 / 120;
const p = new Vector3();

beforeAll(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterAll(() => vi.restoreAllMocks());

function run(name: string, m: Motion, each: (who: Athlete, t: number) => void) {
  const who = new Athlete(
    new Players().figure({ id: 'x', body: 'male', shirt: '#808080' }),
    stanceOf(name),
  );
  if (stanceOf(name) === RUN_WITH_BAT) who.holdThing(new Object3D());
  who.place(0, 0, 0, 0);
  for (let i = 0; i < 120; i += 1) who.update(DT);
  const joints = () => [...who.solver.joints.values()].map((j) => j.at.clone());
  const before = joints();
  who.play(m);
  for (let t = DT; who.busy && t < 5; t += DT) {
    who.update(DT);
    each(who, t);
  }
  for (let i = 0; i < 90; i += 1) who.update(DT);
  return { before, after: joints() };
}

describe.each(all)('%s', (name, m) => {
  test('rows are in order', () => {
    expect(m.contact).toBeGreaterThan(0);
    expect(m.contact).toBeLessThan(m.seconds);
    for (const [key, rows] of Object.entries(m.tracks) as [
      keyof Tracks,
      number[][],
    ][])
      rows.forEach((row, i) => {
        expect(row.every(Number.isFinite), `${key} ${i}`).toBe(true);
        if (i) expect(row[0], `${key} ${i}`).toBeGreaterThan(rows[i - 1]![0]!);
        expect(row[0], `${key} ${i}`).toBeLessThanOrEqual(m.seconds + 1e-9);
      });
  });
  test('nothing goes into the ground, and he comes back to his stance', () => {
    const low: Record<string, number> = {};
    const { before, after } = run(name, m, (who) => {
      const seen = (j: string, room: number) => {
        const y = who.solver.joints.get(j)!.at.y - room;
        low[j] = Math.min(low[j] ?? Infinity, y);
      };
      for (const s of ['l', 'r']) {
        seen(`foot_${s}`, 0.03);
        seen(`calf_${s}`, 0.04);
        seen(`hand_${s}`, 0.02);
        seen(`lowerarm_${s}`, 0.03);
        seen(`upperarm_${s}`, 0.08);
      }
      seen('pelvis', 0.09);
      seen('head', 0.08);
    });
    for (const [what, y] of Object.entries(low))
      expect(y, what).toBeGreaterThan(-0.02);
    after.forEach((at, i) =>
      expect(at.distanceTo(before[i]!)).toBeLessThan(0.12),
    );
  });
});

test('at full stretch both feet leave the ground, and the hands are far out', () => {
  let flies = 0,
    out = 0;
  run('FLY_RIGHT', field.FLY_RIGHT, (who, t) => {
    const y = (j: string) => who.solver.joints.get(j)!.at.y;
    if (Math.min(y('foot_l'), y('foot_r')) > 0.2) flies += DT;
    if (Math.abs(t - field.FLY_RIGHT.contact) < DT)
      out = who.solver.joints.get('hand_r')!.at.x;
  });
  expect(flies).toBeGreaterThan(0.12);
  expect(out).toBeGreaterThan(1.1);
});

test('left is the mirror of right', () => {
  const at = (name: 'FLY_LEFT' | 'FLY_RIGHT', hand: string) => {
    run(name, field[name], (who, t) => {
      if (t <= 0.44) p.copy(who.solver.joints.get(hand)!.at);
    });
    return p.x;
  };
  expect(at('FLY_LEFT', 'hand_l')).toBeCloseTo(-at('FLY_RIGHT', 'hand_r'), 1);
});
