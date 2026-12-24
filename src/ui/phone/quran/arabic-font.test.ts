import { afterEach, expect, test, vi } from 'vitest';
import { arabicFont } from './use-answer';

afterEach(() => vi.unstubAllGlobals());

/** `answers`: does the typeface arrive the 1st, 2nd… time it is asked for? */
function browser(...answers: boolean[]) {
  const kept: { status: string }[] = [];
  let asked = 0;
  const fetchFont = () => {
    asked += 1;
    return answers.shift() ?? false;
  };
  let sheet: { status: string } | undefined;
  vi.stubGlobal('document', {
    fonts: {
      // Like a browser: the face of the style sheet is fetched once.
      load: async () => {
        sheet ??= { status: fetchFont() ? 'loaded' : 'error' };
        if (sheet.status === 'error') throw new Error('network');
        return [sheet];
      },
      add: (face: { status: string }) => kept.push(face),
      has: (face: { status: string }) => kept.includes(face),
    },
  });
  vi.stubGlobal(
    'FontFace',
    class {
      status = 'unloaded';
      async load() {
        if (!fetchFont()) throw new Error('network');
        this.status = 'loaded';
      }
    },
  );
  return () => asked;
}

test('the Arabic typeface is asked for again after a failed download', async () => {
  const asked = browser(false, false, true);
  await expect(arabicFont()).rejects.toThrow('network');
  await arabicFont();
  expect(asked()).toBe(3);
  await arabicFont();
  expect(asked()).toBe(3);
});

test('when it arrives at once it is asked for once', async () => {
  const asked = browser(true);
  await arabicFont();
  await arabicFont();
  expect(asked()).toBe(1);
});
