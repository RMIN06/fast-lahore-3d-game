import { describe, expect, it } from 'vitest';
import { capsOf } from '../ui/keys-parse';
import { gallery } from './kit/gallery';
import type { C } from './kit';
import type { Tutorial } from './types';

// Every file in games/ is checked here, so a new tutorial needs no test of its own.
const files = import.meta.glob<{ default: Tutorial }>('./games/*.ts', {
  eager: true,
});

/** A canvas that draws nothing and complains about numbers that are none. */
function paper(): { c: C; calls: () => number; depth: () => number } {
  let calls = 0,
    depth = 0;
  const check = (name: string, values: unknown[]) => {
    calls += 1;
    for (const v of values)
      if (typeof v === 'number' && !Number.isFinite(v))
        throw new Error(`${name}(${values.join(', ')})`);
      else if (v === undefined && name !== 'fill' && name !== 'stroke')
        throw new Error(`${name}: undefined`);
      else if (typeof v === 'string' && /NaN|undefined/.test(v))
        throw new Error(`${name}: ${v}`);
  };
  const shades = { addColorStop: (...a: unknown[]) => check('stop', a) };
  const kept: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 };
  const c = new Proxy(kept, {
    get(of, name: string) {
      if (name in of) return of[name];
      return (...a: unknown[]) => {
        check(name, a);
        if (name === 'save') depth += 1;
        if (name === 'restore') depth -= 1;
        if (name === 'arc' && (a[2] as number) < 0)
          throw new Error(`arc with the radius ${String(a[2])}`);
        if (
          name === 'ellipse' &&
          ((a[2] as number) < 0 || (a[3] as number) < 0)
        )
          throw new Error(`ellipse with ${String(a[2])}, ${String(a[3])}`);
        if (/Gradient/.test(name)) return shades;
        if (name === 'measureText') return { width: String(a[0]).length * 10 };
        if (name === 'getTransform')
          return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        return undefined;
      };
    },
    set(of, name: string, value: unknown) {
      check(name, [value]);
      of[name] = value;
      return true;
    },
  }) as unknown as C;
  return { c, calls: () => calls, depth: () => depth };
}

describe.each(Object.entries(files))('%s', (file, { default: tutorial }) => {
  it('has the name of its game and three to seven steps', () => {
    expect(`./games/${tutorial.id}.ts`).toBe(file);
    expect(tutorial.steps.length).toBeGreaterThanOrEqual(3);
    expect(tutorial.steps.length).toBeLessThanOrEqual(7);
    for (const color of Object.values(tutorial.theme))
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    const titles = tutorial.steps.map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
  it.each(tutorial.steps.map((s, i) => [`${i + 1} ${s.title}`, s] as const))(
    'step %s',
    (_, step) => {
      expect(step.title.length).toBeLessThanOrEqual(34);
      expect(step.text.length).toBeGreaterThan(10);
      expect(step.text.length).toBeLessThanOrEqual(150);
      expect(step.seconds).toBeGreaterThanOrEqual(4);
      expect(step.seconds).toBeLessThanOrEqual(9);
      expect(step.keys?.length ?? 0).toBeLessThanOrEqual(3);
      for (const key of step.keys ?? []) {
        // Every cap must be a real key: "Klick" would be a word on a cap.
        const { caps } = capsOf(key.key);
        expect(caps.length, key.key).toBeGreaterThan(0);
        for (const { cap } of caps)
          expect(cap.codes.length, `"${key.key}" is no key`).toBeGreaterThan(0);
        for (const [from, to] of key.down) {
          expect(from).toBeGreaterThanOrEqual(0);
          expect(to).toBeGreaterThan(from);
          expect(to).toBeLessThanOrEqual(step.seconds);
        }
      }
      for (let t = 0; t <= step.seconds; t += 0.1) {
        const { c, calls, depth } = paper();
        try {
          step.draw(c, t);
        } catch (error) {
          throw new Error(`at ${t.toFixed(1)} s: ${String(error)}`, {
            cause: error,
          });
        }
        expect(calls(), `nothing drawn at ${t.toFixed(1)} s`).toBeGreaterThan(
          5,
        );
        expect(depth(), `save without restore at ${t.toFixed(1)} s`).toBe(0);
      }
    },
  );
});

describe('the drawing kit', () => {
  it.each(Object.entries(gallery))('page %s', (_, page) => {
    for (let t = 0; t < 4; t += 0.23) {
      const { c, depth } = paper();
      page(c, t);
      expect(depth()).toBe(0);
    }
  });
});
