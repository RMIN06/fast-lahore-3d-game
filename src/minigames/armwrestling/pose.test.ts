import { describe, expect, test } from 'vitest';
import { Group, Line3, Vector3 } from 'three';
import { Players } from '../sports/players';
import type { Situation } from './strain';
import { handsAt, PIVOT, TABLE, turnOf, Wrestler } from './wrestlers';

const TOP = TABLE.table.h;
const DEEP = TABLE.table.size[0]! / 2;

const situation = (more: Partial<Situation> = {}): Situation => ({
  act: 'grip',
  lean: 0,
  push: 0,
  guard: 0,
  tired: 0,
  close: true,
  ...more,
});

/** Shortest way between two arms, looked for step by step (m). */
function gap(a: Line3, b: Line3) {
  const p = new Vector3(),
    q = new Vector3();
  let least = Infinity;
  for (let i = 0; i <= 20; i += 1) {
    b.closestPointToPoint(a.at(i / 20, p), true, q);
    least = Math.min(least, p.distanceTo(q));
  }
  return least;
}

describe.each(['male', 'female'] as const)('two at the table: %s', (body) => {
  const root = new Group(),
    players = new Players();
  const make = (side: 1 | -1) =>
    new Wrestler(
      players,
      { id: `t${side}`, body, shirt: '#888888' },
      side,
      root,
    );
  const you = make(1),
    other = make(-1);
  const middle = new Vector3();
  const at = (w: Wrestler, name: string) => w.joint(name, new Vector3());

  const pose = (
    turn: number,
    mine: Partial<Situation>,
    theirs: Partial<Situation>,
    frames: number,
    dt = 1 / 30,
  ) => {
    handsAt(turn, middle);
    for (let i = 0; i < frames; i += 1) {
      you.update(dt, turn, situation(mine), middle);
      other.update(dt, turn, situation(theirs), middle);
    }
  };

  test('hands locked, elbows on the pads, nothing through the table, in 200 states', () => {
    let n = 0;
    pose(0, {}, {}, 60);
    for (let step = 0; step <= 40; step += 1)
      for (const [push, guard, tired] of [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 1, 1],
        [0.5, 0, 0.6],
      ] as const) {
        const lean = -1 + step / 20;
        const turn = turnOf(lean);
        pose(
          turn,
          { lean, push, guard, tired },
          { lean: -lean, push: guard, guard: push, tired },
          4,
        );
        n += 1;
        for (const w of [you, other]) {
          const said = `lean ${lean}, push ${push}, guard ${guard}, side ${w.side}`;
          expect(w.palm(new Vector3()).distanceTo(middle), said).toBeLessThan(
            0.02,
          );
          const elbow = at(w, 'lowerarm_r'),
            shoulder = at(w, 'upperarm_r'),
            wrist = at(w, 'hand_r'),
            back = at(w, 'spine_03');
          expect(Math.abs(elbow.x), said).toBeLessThan(0.01);
          expect(Math.abs(elbow.y - PIVOT), said).toBeLessThan(0.01);
          expect(elbow.z * w.side, said).toBeGreaterThan(0.06);
          expect(elbow.z * w.side, said).toBeLessThan(0.27);
          // Bones have flesh round them: 3.5 cm at the wrist, more above.
          expect(wrist.y, said).toBeGreaterThan(TOP + 0.03);
          expect(shoulder.y, said).toBeGreaterThan(TOP + 0.1);
          expect(back.z * w.side, said).toBeGreaterThan(DEEP + 0.08);
          // The bench is under them: 0.45 m, and the hips are not in it.
          const hip = at(w, 'pelvis');
          expect(hip.y, said).toBeGreaterThan(0.5);
          expect(hip.y, said).toBeLessThan(0.68);
        }
        const arm = (w: Wrestler) =>
          new Line3(at(w, 'lowerarm_r'), at(w, 'hand_r'));
        expect(gap(arm(you), arm(other))).toBeGreaterThan(0.03);
      }
    expect(n).toBeGreaterThanOrEqual(200);
  });

  test('both do the same, each on their own side', () => {
    const now = { push: 0.7, guard: 0.2, tired: 0.3 };
    for (const lean of [-0.8, -0.3, 0, 0.5]) {
      // First the player leads by this much, then the other one.
      pose(turnOf(lean), { ...now, lean }, { lean: -lean }, 90);
      const a = ['head', 'upperarm_r', 'pelvis'].map((j) => at(you, j));
      pose(turnOf(-lean), { lean: -lean }, { ...now, lean }, 90);
      const b = ['head', 'upperarm_r', 'pelvis'].map((j) => at(other, j));
      a.forEach((p, i) => {
        p.x *= -1;
        p.z *= -1;
        // Breath and trembling are not in step.
        expect(p.distanceTo(b[i]!)).toBeLessThan(0.02);
      });
    }
  });

  test('no jump from hands together to the handshake', () => {
    const names = ['hand_r', 'hand_l', 'head', 'upperarm_r', 'pelvis'];
    const was = new Map<string, Vector3>();
    const run = (seconds: number, turn: number, s: Partial<Situation>) => {
      for (let i = 0; i < seconds * 60; i += 1) {
        pose(turn, s, { ...s, lean: -(s.lean ?? 0) }, 1, 1 / 60);
        for (const w of [you, other])
          for (const name of names) {
            const p = at(w, name),
              key = name + w.side,
              old = was.get(key);
            if (old)
              expect(p.distanceTo(old), `${name} in ${s.act}`).toBeLessThan(
                0.04,
              );
            was.set(key, p);
            if (name.startsWith('hand'))
              expect(p.y, `${name} in ${s.act}`).toBeGreaterThan(TOP + 0.02);
          }
      }
    };
    pose(0, { act: 'rest' }, { act: 'rest' }, 60);
    run(1.4, 0, {});
    run(0.5, 0, { push: 1 });
    run(0.5, 0, { guard: 1, tired: 1 });
    // The winner's way, then the loser's: hands go back together in between.
    run(1.4, 0, { act: 'cheer' });
    run(1.5, 0, { act: 'shake' });
    run(1, 0, { act: 'rest' });
    run(1.4, 0, {});
    run(1.4, 0, { act: 'rub' });
    run(1.5, 0, { act: 'shake' });
    run(1, 0, { act: 'rest' });
  });
});
