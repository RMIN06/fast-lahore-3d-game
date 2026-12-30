// On a slow line the first picture and its letters come before everything else: before
// the pictures of the next pages, and before the program of the campus.

/** Longer than this the rest does not wait: the way into the game counts too. */
const MOST_MS = 6000;
const FONTS = ['20px "Protest Strike"', '20px Figtree'];

/** Resolves when this picture is there, or will never be. */
const arrived = (image: HTMLImageElement) =>
  image.complete
    ? Promise.resolve()
    : new Promise<void>((done) => {
        image.addEventListener('load', () => done(), { once: true });
        image.addEventListener('error', () => done(), { once: true });
      });

let seen: Promise<void> | undefined;

/** True for everybody at once: the letters and the pictures of the first page are here. */
export function firstSeen(): Promise<void> {
  return (seen ??= Promise.race([
    Promise.allSettled([
      ...FONTS.map((font) => document.fonts.load(font)),
      ...[...document.querySelectorAll<HTMLImageElement>('.start img')].map(
        arrived,
      ),
    ]).then(() => undefined),
    new Promise<void>((done) => setTimeout(done, MOST_MS)),
  ]));
}
