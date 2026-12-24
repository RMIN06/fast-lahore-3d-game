import { describe, expect, test } from 'vitest';
import { Group, Vector3 } from 'three';
import { Players } from '../sports/players';
import { handsAt, TABLE, turnOf, Wrestler } from './wrestlers';

describe('two people at the table', () => {
  const root = new Group(),
    players = new Players();
  const you = new Wrestler(
      players,
      { id: 'a', body: 'male', shirt: '#888888' },
      1,
      root,
    ),
    other = new Wrestler(
      players,
      { id: 'b', body: 'male', shirt: '#888888' },
      -1,
      root,
    );
  const middle = new Vector3(),
    p = new Vector3();
  const joint = (w: Wrestler, name: string) =>
    w.athlete.world(p.copy(w.athlete.solver.joints.get(name)!.at), p).clone();

  test.each([0, 0.5, -0.5, 1, -1])(
    'hands together and elbows on the pads at %f',
    (lean) => {
      const turn = turnOf(lean);
      handsAt(turn, middle);
      for (let i = 0; i < 90; i += 1)
        for (const w of [you, other]) w.update(1 / 30, turn, 0, middle);
      const said: string[] = [];
      for (const [w, side] of [
        [you, 1],
        [other, -1],
      ] as const) {
        const palm = w.athlete.palm(1, new Vector3()),
          elbow = joint(w, 'lowerarm_r'),
          shoulder = joint(w, 'upperarm_r');
        const f = (v: Vector3) =>
          v
            .toArray()
            .map((x) => x.toFixed(2))
            .join(' ');
        said.push(
          `${side}: palm ${f(palm)} of ${f(middle)}, elbow ${f(elbow)}, shoulder ${f(shoulder)}`,
        );
        expect(palm.distanceTo(middle), said.join('\n')).toBeLessThan(0.06);
        expect(elbow.y, said.join('\n')).toBeGreaterThan(TABLE.table.h - 0.01);
        expect(elbow.y, said.join('\n')).toBeLessThan(TABLE.table.h + 0.12);
        expect(elbow.z * side, said.join('\n')).toBeGreaterThan(0.08);
        expect(elbow.z * side, said.join('\n')).toBeLessThan(0.34);
      }
    },
  );
});
