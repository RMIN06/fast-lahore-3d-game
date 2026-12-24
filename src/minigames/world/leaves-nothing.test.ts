import { BoxGeometry, Group, InstancedMesh, MeshBasicMaterial } from 'three';
import { expect, test, vi } from 'vitest';
import { AudioEngine } from '../../world/audio-engine';
import { freeTree } from './flow';

// What a game round the campus takes, it gives back.

test('a swarm of kites gives back its list of places too', () => {
  const root = new Group();
  const swarm = new InstancedMesh(
    new BoxGeometry(),
    new MeshBasicMaterial(),
    4,
  );
  root.add(swarm);
  const gone = vi.fn();
  swarm.addEventListener('dispose', gone);
  freeTree(root);
  expect(gone).toHaveBeenCalledOnce();
});

test('the sound loop of a game is forgotten when it was given back', () => {
  const engine = new AudioEngine();
  const inside = engine as unknown as {
    loops: unknown[];
    restLoops: (now: number) => void;
  };
  const before = inside.loops.length;
  engine.loop('air');
  for (let i = 0; i < 5; i += 1) engine.loop('kite-flutter').free();
  inside.restLoops(1);
  expect(inside.loops.length).toBe(before + 1);
});
