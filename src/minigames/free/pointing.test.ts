import { afterEach, expect, test, vi } from 'vitest';
import { useMiniGameStore } from '../../state/minigame-store';
import { bareContext } from '../board/testing';
import { Pointing } from './pointing';

afterEach(() => {
  vi.unstubAllGlobals();
  useMiniGameStore.setState({ card: undefined, menu: false });
});

/** A window and a canvas that only know who listens to them. */
function setUp() {
  for (const name of [
    'HTMLInputElement',
    'HTMLTextAreaElement',
    'HTMLSelectElement',
    'HTMLButtonElement',
  ])
    vi.stubGlobal(name, class {});
  const window = {};
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', {
    documentElement: { classList: { add: vi.fn(), remove: vi.fn() } },
  });
  const canvas = {
    style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  const heard = new Map<string, (e: unknown) => void>();
  const handlers = {
    key: vi.fn(() => true),
    press: vi.fn(),
    release: vi.fn(),
  };
  const pointing = new Pointing(
    {
      ...bareContext(),
      renderer: { domElement: canvas } as never,
      listen: ((_: unknown, type: string, fn: (e: unknown) => void) =>
        void heard.set(type, fn)) as never,
    },
    handlers,
  );
  const send = (type: string, code = '') =>
    heard.get(type)!({
      code,
      button: 0,
      clientX: 50,
      clientY: 50,
      target: canvas,
      preventDefault: () => undefined,
    });
  return { pointing, handlers, send };
}

test('E on the start card and keys in the Esc menu are not for the game', () => {
  const { pointing, handlers, send } = setUp();
  const signs = [
    { card: { goal: 'Read.', keys: [] }, menu: false },
    { card: undefined, menu: true },
  ];
  for (const sign of signs) {
    useMiniGameStore.setState(sign);
    send('keydown', 'KeyE');
    send('mousedown');
    expect(handlers.key).not.toHaveBeenCalled();
    expect(handlers.press).not.toHaveBeenCalled();
    expect(pointing.held.size).toBe(0);
  }
  useMiniGameStore.setState({ card: undefined, menu: false });
  send('keydown', 'KeyE');
  send('mousedown');
  expect(handlers.key).toHaveBeenCalledWith('KeyE', undefined);
  expect(handlers.press).toHaveBeenCalledOnce();
});

test('what was held when the menu opened can be let go in it', () => {
  const { pointing, handlers, send } = setUp();
  send('keydown', 'KeyA');
  send('mousedown');
  useMiniGameStore.setState({ menu: true });
  send('keyup', 'KeyA');
  send('mouseup');
  expect(pointing.held.size).toBe(0);
  expect(handlers.release).toHaveBeenCalledOnce();
});
