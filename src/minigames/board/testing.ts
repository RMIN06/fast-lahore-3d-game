import { Group, PerspectiveCamera } from 'three';
import { InputState } from '../../systems/input-map';
import { rng } from '../../systems/npc';
import type { MiniGameContext } from '../types';

/** A mini-game context without browser, physics or graphics, for unit tests. */
export function bareContext(seed = 1): MiniGameContext {
  const input = new InputState();
  input.setContext('minigame');
  return {
    R: undefined as never,
    world: undefined as never,
    scene: new Group(),
    camera: new PerspectiveCamera(75, 16 / 9, 0.1, 100),
    input,
    player: {
      feet: () => [0, 0, 0],
      teleport: () => {},
      yaw: () => 0,
      pitch: () => 0,
      setYaw: () => {},
      action: () => {},
      collider: undefined as never,
    },
    venue: {
      id: 'room',
      label: 'Room',
      y: 1,
      center: [10, 20],
      u: [1, 0],
      v: [0, 1],
      length: 8,
      width: 5,
    },
    random: rng(seed),
    listen: () => {},
    data: undefined,
    focus: () => undefined,
    shelves: [],
  };
}
