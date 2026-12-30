import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { FriendOnMap } from './menus/map-friends';
import { FriendDots } from './minimap-friends';

/** As much of an element as the dots need. */
class Fake {
  children: Fake[] = [];
  parent: Fake | undefined;
  className = '';
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  private readonly on = new Set<string>();
  classList = {
    toggle: (name: string, set: boolean) =>
      void (set ? this.on.add(name) : this.on.delete(name)),
    contains: (name: string) => this.on.has(name),
  };
  append(child: Fake) {
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
  }
}
beforeAll(() => vi.stubGlobal('document', { createElement: () => new Fake() }));
afterAll(() => vi.unstubAllGlobals());
const made = () => {
  const glass = new Fake();
  return { glass, dots: new FriendDots(glass as unknown as HTMLElement) };
};

const friend = (id: string, more: Partial<FriendOnMap> = {}): FriendOnMap => ({
  id,
  name: 'Ali',
  colour: 'rgb(1, 2, 3)',
  at: [10, 20],
  y: 0,
  away: false,
  ...more,
});

it('has a dot for each friend, in his colour, and takes it away again', () => {
  const { glass, dots } = made();
  const put = vi.fn();
  dots.show([friend('p2'), friend('p3', { at: [900, 0] })], 0, put);
  expect(glass.children).toHaveLength(2);
  const first = glass.children[0]!;
  expect(first.style.background).toBe('rgb(1, 2, 3)');
  // Far ones wait at the edge.
  expect(put.mock.calls.map((c) => c[3])).toEqual([true, true]);
  dots.show([friend('p2')], 0, put);
  expect(glass.children).toEqual([first]);
  dots.clear();
  expect(glass.children).toHaveLength(0);
});

it('is pale for another floor and for somebody who is away', () => {
  const { glass, dots } = made();
  dots.show([friend('p2', { y: 4, away: true })], 0, vi.fn());
  const { classList } = glass.children[0]!;
  expect(classList.contains('is-other')).toBe(true);
  expect(classList.contains('is-away')).toBe(true);
  dots.show([friend('p2')], 0.3, vi.fn());
  expect(classList.contains('is-other')).toBe(false);
  expect(classList.contains('is-away')).toBe(false);
});
