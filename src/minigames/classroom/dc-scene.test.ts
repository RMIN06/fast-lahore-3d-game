import { beforeEach, describe, expect, test } from 'vitest';
import { fx } from '../../fx/screen';
import { useAppStore } from '../../state/app-store';
import { useConductStore } from '../../state/conduct-store';
import { OFFICE_SECONDS, PLAIN_SECONDS } from './dc-scene';
import { SneakGame } from './sneak';
import { roomContext } from './testing';

const DT = 1 / 30;

/** Never hides the phone, until the way to the office begins. */
function toOffice(seed = 1) {
  const ctx = roomContext('C-1-CS1', seed);
  const game = new SneakGame(ctx, 'radar');
  let now = 0;
  const scene = () => game.hud().classroom.state.split('|').at(-1);
  const step = () => {
    now += DT * 1000;
    ctx.input.frame(now, DT);
    game.update(DT);
  };
  const press = () => {
    ctx.input.down('KeyE', now);
    ctx.input.up('KeyE', now);
  };
  ctx.input.down('Space', now);
  for (let i = 0; i < 30 * 200 && scene() !== 'office'; i += 1) step();
  expect(scene()).toBe('office');
  return { ctx, game, step, press };
}
const notices = () => useConductStore.getState().notices;

const scary = (on: boolean) => {
  const { settings } = useAppStore.getState();
  useAppStore.setState({ settings: { ...settings, scary: on } });
};

describe('the way to the DC office', () => {
  beforeEach(() => {
    useConductStore.setState({ notices: 0, wasted: false });
    scary(true);
  });

  test('watched to the end: one notice, after the scene', () => {
    const { ctx, game, step } = toOffice();
    let t = 0;
    while (!notices() && t < 60) {
      step();
      t += DT;
    }
    expect(Math.abs(t - OFFICE_SECONDS)).toBeLessThan(0.6);
    expect(game.result()).toBeUndefined();
    for (let i = 0; i < 90 && !game.result(); i += 1) step();
    expect(game.result()?.score).toMatchObject({ caught: 2, won: 0 });
    game.dispose();
    expect(notices()).toBe(1);
    expect(ctx.scene.children.length).toBe(0);
  });

  test('E goes past it at once when it has been seen', () => {
    const { game, step, press } = toOffice();
    for (let i = 0; i < 3; i += 1) step();
    press();
    step();
    step();
    expect(notices()).toBe(1);
    for (let i = 0; i < 90 && !game.result(); i += 1) step();
    expect(game.result()).toBeDefined();
    game.dispose();
    expect(notices()).toBe(1);
  });

  test('Esc in the middle: the notice comes all the same, once', () => {
    const { ctx, game, step } = toOffice();
    for (let i = 0; i < 60; i += 1) step();
    expect(notices()).toBe(0);
    game.dispose();
    expect(notices()).toBe(1);
    expect(ctx.scene.children.length).toBe(0);
  });

  test('without scary scenes it is short and never dark', () => {
    scary(false);
    fx.goal.black = fx.now.black = 0;
    const { game, step } = toOffice();
    let t = 0,
      black = 0;
    while (!notices() && t < 60) {
      step();
      black = Math.max(black, fx.goal.black);
      t += DT;
    }
    expect(Math.abs(t - PLAIN_SECONDS)).toBeLessThan(0.3);
    expect(t).toBeLessThan(5);
    expect(black).toBe(0);
    game.dispose();
    expect(notices()).toBe(1);
  });
});

/** What the strange moments touch. */
type Inside = {
  oddAt: { wall: number; dark: number };
  odd: { busy: boolean };
  teacher: { x: number; z: number; doing: string; facing: boolean };
  watch: { phone: number };
  stage: { room: { width: number } };
};

test('once in a lesson the teacher stands at the wall, and a sound comes first', () => {
  scary(true);
  const ctx = roomContext('C-1-CS1', 3);
  const game = new SneakGame(ctx, 'radar');
  const inside = game as unknown as Inside;
  inside.oddAt.wall = 0;
  inside.oddAt.dark = Infinity;
  let now = 0,
    began = -1,
    faced = -1,
    times = 0,
    was = false,
    side = 0;
  for (let i = 0; i < 30 * 30; i += 1) {
    now += DT * 1000;
    ctx.input.frame(now, DT);
    game.update(DT);
    const { odd, teacher, stage } = inside;
    if (odd.busy && !was) {
      times += 1;
      began = i * DT;
    }
    if (odd.busy && teacher.facing && faced < 0) faced = i * DT;
    if (odd.busy && faced >= 0)
      side = Math.max(side, Math.abs(teacher.x) / (stage.room.width / 2));
    was = odd.busy;
  }
  expect(times).toBe(1);
  expect(faced - began).toBeGreaterThan(0.45);
  // Beside the wall, not at the board.
  expect(side).toBeGreaterThan(0.75);
  game.dispose();
});
