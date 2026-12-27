import { Group, PerspectiveCamera } from 'three';
import { describe, expect, test } from 'vitest';
import { npcCurtain } from '../../state/npc-store';
import { InputState } from '../../systems/input-map';
import { rng } from '../../systems/npc';
import { placeOf } from '../places';
import type { MiniGameContext } from '../types';
import { ArmSession } from './game';

describe('arm wrestling at the table', () => {
  test('a match from the first round to leaving, with nothing left behind', () => {
    const scene = new Group(),
      input = new InputState(),
      venue = placeOf('arm-table');
    input.setContext('minigame');
    const session = new ArmSession(
      {
        scene,
        input,
        venue,
        camera: new PerspectiveCamera(),
        random: rng(4),
        listen: () => {},
      } as unknown as MiniGameContext,
      'easy',
    );
    expect(scene.children).toHaveLength(1);
    // The crowd keeps away from the table meanwhile.
    expect(npcCurtain.current?.([venue.center[0], 0, venue.center[1]])).toBe(
      true,
    );
    // The same two keys all the time; the rings say which one.
    expect(session.hud().keys).toHaveLength(2);
    let pushes = 0;
    for (let i = 0; i < 60 * 240 && session.phase !== 'ask'; i += 1) {
      const { beat } = session.round;
      if (beat.kind === 'push' && !beat.hit && beat.t >= beat.at) {
        session.push();
        pushes += 1;
      }
      session.update(1 / 60);
    }
    expect(session.phase).toBe('ask');
    expect(session.wins).toEqual([2, expect.any(Number)]);
    expect(pushes).toBeGreaterThan(4);
    expect(session.hud().question?.options).toHaveLength(3);
    expect(session.hud().keys).toEqual([]);
    input.down('Digit2');
    session.update(1 / 60);
    input.up('Digit2');
    expect(session.opponent).toBe('medium');
    expect(session.phase).toBe('ready');
    // Doing nothing loses.
    for (let i = 0; i < 60 * 240 && session.phase !== 'ask'; i += 1)
      session.update(1 / 60);
    expect(session.wins).toEqual([0, 2]);
    input.down('Digit3');
    session.update(1 / 60);
    expect(session.result()?.score).toEqual({ won: 1, played: 2, best: 1 });
    session.dispose();
    expect(scene.children).toHaveLength(0);
    expect(npcCurtain.current).toBeUndefined();
  });
});
