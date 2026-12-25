import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { npcLook } from '../../world/npc-meshes';
import { Players } from '../sports/players';
import { inPicture, seedFor } from './friends';
import { Puffs, Steam } from './puffs';
import { keepClear, REACH, Rival } from './rival';
import { npcCurtain } from '../../state/npc-store';
import { Group } from 'three';

const run = (seconds: number, step: (dt: number) => void) => {
  for (let i = 0; i < seconds * 60; i += 1) step(1 / 60);
};

describe('the other player at the table', () => {
  const make = () => {
    const table = new Group(),
      players = new Players();
    const rival = new Rival(
      players,
      { id: 'test', body: 'male', shirt: '#334455' },
      table,
      { left: [-0.2, 0.03, -0.34], right: [0.2, 0.03, -0.34] },
    );
    return { table, players, rival };
  };
  it('reaches what lies near, not what lies far away', () => {
    const { rival } = make();
    expect(rival.reaches(new Vector3(0, 0.05, -0.2))).toBe(true);
    expect(rival.reaches(new Vector3(0, 0.05, 1.4))).toBe(false);
  });
  it('has the finger tips at the piece in time and goes home again', () => {
    const { rival } = make();
    const eye = new Vector3(0, 0.6, 0.6),
      piece = new Vector3(0.05, 0.06, -0.12);
    run(1, (dt) => rival.update(dt, eye));
    const home = rival.tips.clone();
    expect(home.distanceTo(piece)).toBeGreaterThan(0.08);
    rival.take((out) => void out.copy(piece), REACH, REACH + 0.5);
    run(REACH + 0.05, (dt) => rival.update(dt, eye));
    expect(rival.moving).toBe(true);
    expect(rival.tips.distanceTo(piece)).toBeLessThan(0.03);
    run(2, (dt) => rival.update(dt, eye));
    expect(rival.tips.distanceTo(home)).toBeLessThan(0.03);
    expect(rival.moving).toBe(false);
  });
  it('keeps the crowd out of the chair and gives it back', () => {
    const before = npcCurtain.current;
    const undo = keepClear(10, 0, 5);
    expect(npcCurtain.current!([10.4, 0, 5])).toBe(true);
    expect(npcCurtain.current!([13, 0, 5])).toBe(false);
    undo();
    expect(npcCurtain.current).toBe(before);
  });
});

describe('friends round the table', () => {
  const camera = new PerspectiveCamera(56, 16 / 9, 0.05, 50);
  camera.position.set(0, 1.4, 0.7);
  camera.lookAt(0, 0.9, -1);
  camera.updateMatrixWorld();
  it('are left out when only their hands would be in the picture', () => {
    expect(inPicture(new Vector3(0.6, 1.2, -1.2), camera, false)).toBe(true);
    // Right beside the camera, behind it, and past the edge.
    expect(inPicture(new Vector3(0.6, 1.2, 0.3), camera, true)).toBe(false);
    expect(inPicture(new Vector3(0, 1.2, 2.5), camera, true)).toBe(false);
    expect(inPicture(new Vector3(2.4, 1.2, -0.4), camera, true)).toBe(false);
  });
  it('are people of one kind with different faces', () => {
    for (const body of ['male', 'female'] as const) {
      const seed = seedFor('omer', body, undefined, 3);
      const faces = [0, 1, 2].map(
        (i) =>
          npcLook({
            id: `watch:${seed}:${i}`,
            archetype: 'student',
            body,
            spawn: [0, 0, 0],
            spawnAt: 0,
            activities: [],
          }).look.person,
      );
      expect(new Set(faces).size).toBe(3);
    }
  });
});

describe('little clouds', () => {
  const one = {
    x: 0,
    y: 0,
    z: 0,
    vy: 1,
    life: 1,
    from: 0.1,
    to: 0.3,
    thick: 1,
  };
  it('rise, grow and are gone', () => {
    const p = new Puffs(4);
    p.emit(one);
    expect(p.alive).toBe(1);
    run(0.5, (dt) => p.update(dt));
    const at = p.points.geometry.getAttribute('position');
    expect(at.getY(0)).toBeGreaterThan(0.1);
    expect(p.points.visible).toBe(true);
    run(0.7, (dt) => p.update(dt));
    expect(p.alive).toBe(0);
    expect(p.points.visible).toBe(false);
    p.dispose();
  });
  it('never need more room than they have', () => {
    const p = new Puffs(4);
    for (let i = 0; i < 9; i += 1) p.emit(one);
    expect(p.alive).toBe(4);
    p.dispose();
  });
  it('cold tea does not steam', () => {
    const s = new Steam([[0, 0, 0, 0.03]]);
    s.strength = 0;
    run(2, (dt) => s.update(dt));
    expect(s.puffs.points.visible).toBe(false);
    s.strength = 1;
    run(1, (dt) => s.update(dt));
    expect(s.puffs.alive).toBeGreaterThan(0);
    s.puffs.dispose();
  });
});
