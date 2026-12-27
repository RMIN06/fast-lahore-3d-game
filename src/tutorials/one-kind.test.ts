import { afterEach, expect, test } from 'vitest';
import { useAppStore } from '../state/app-store';
import { DEFAULT_AVATAR } from '../systems/save';
import farewell from './games/farewell';
import { hands, looks } from './kit';
import type { C } from './kit';

// tutorials.test.ts draws every film once with the figure of a man. The film of
// Farewell day has a second cast.

/** Takes everything that is drawn and keeps the colours. */
function paper(): { c: C; colours: Set<string> } {
  const colours = new Set<string>(),
    kept: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 };
  const c = new Proxy(kept, {
    get(of, name: string) {
      if (name in of) return of[name];
      return (...a: unknown[]) =>
        /Gradient/.test(name)
          ? { addColorStop: () => undefined }
          : name === 'measureText'
            ? { width: String(a[0]).length * 10 }
            : name === 'getTransform'
              ? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
              : undefined;
    },
    set(of, name: string, value: unknown) {
      if (typeof value === 'string') colours.add(value);
      of[name] = value;
      return true;
    },
  }) as unknown as C;
  return { c, colours };
}
const play = (body: 'male' | 'female') => {
  useAppStore.setState({
    profile: {
      ...useAppStore.getState().profile,
      avatar: { ...DEFAULT_AVATAR, body },
    } as never,
  });
  return farewell.steps.map((step) => {
    const { c, colours } = paper();
    for (let t = 0; t <= step.seconds; t += 0.2) step.draw(c, t);
    return colours;
  });
};
const before = useAppStore.getState();
afterEach(() => useAppStore.setState(before, true));

test('nothing is handed over between a man and a woman', () => {
  expect(() => hands(looks.you, looks.girl)).toThrow();
  expect(() => hands(looks.youGirl, looks.boy)).toThrow();
  expect(() => hands(looks.you, looks.boy)).not.toThrow();
  expect(() => hands(looks.youGirl, looks.girl)).not.toThrow();
});

test('Farewell day has girls only for a woman and men only for a man', () => {
  const his = play('male'),
    hers = play('female');
  const scarf = looks.youGirl.scarf;
  hers.forEach((colours, i) =>
    expect(colours, farewell.steps[i]!.title).not.toEqual(his[i]),
  );
  expect(his.every((colours) => !colours.has('#4a7f6b'))).toBe(true);
  expect(hers.some((colours) => colours.has(scarf))).toBe(true);
});
