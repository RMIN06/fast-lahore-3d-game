import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { Tape } from './racket-tape';
import type { Athlete } from './sports/athlete';

const body = () =>
  ({
    root: new Object3D(),
    solver: { joints: new Map() },
  }) as unknown as Athlete;

describe('the slow repeat', () => {
  it('shows where everybody was, and leaves them facing the right way', () => {
    const players = [body(), body()];
    const ball = new Object3D();
    const tape = new Tape(players, [ball, new Object3D(), new Object3D()]);
    const yaw = -2.81;
    for (let i = 0; i < 60; i += 1) {
      players[0]!.root.rotation.y = yaw;
      players[1]!.root.rotation.y = yaw + Math.PI;
      ball.position.x = i / 60;
      tape.record(1 / 60);
    }
    ball.position.x = 9;
    tape.show(0.5);
    expect(ball.position.x).toBeGreaterThan(0.4);
    expect(ball.position.x).toBeLessThan(0.6);
    // The body writes only this one angle in the next picture.
    for (const [i, want] of [yaw, yaw + Math.PI].entries()) {
      const { rotation } = players[i]!.root;
      expect(rotation.x).toBeCloseTo(0, 4);
      expect(rotation.y).toBeCloseTo(want, 4);
      expect(rotation.z).toBeCloseTo(0, 4);
    }
  });
});
