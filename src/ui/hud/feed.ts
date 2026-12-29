// The news at the right edge: short lines that come, stay a while and go. The same
// line again does not stack: it counts up and stays longer. Pure, no React.

export type FeedSign = 'note' | 'good' | 'bad' | 'friend' | 'place';

export interface FeedLine {
  id: number;
  text: string;
  sign: FeedSign;
  /** How often it was said while it stood there. */
  count: number;
  /** It goes at this moment (ms). */
  until: number;
}

/** A line can be read for so long (ms), and so long it takes to leave. */
export const STAY_MS = 3500,
  GO_MS = 400;
/** No more than these at once: the oldest goes early. */
export const MOST_LINES = 4;

/** The feed after `text` was said at `now`. */
export function told(
  lines: readonly FeedLine[],
  text: string,
  sign: FeedSign,
  now: number,
  nextId: number,
  stay = STAY_MS,
): FeedLine[] {
  const same = lines.find((l) => l.text === text && l.until > now);
  if (same)
    return lines.map((l) =>
      l === same ? { ...l, count: l.count + 1, until: now + stay } : l,
    );
  const next = [
    ...lines,
    { id: nextId, text, sign, count: 1, until: now + stay },
  ];
  // Too many: those that are over the number leave now, the oldest first.
  const live = next.filter((l) => l.until > now);
  const over = live.length - MOST_LINES;
  if (over <= 0) return next;
  const early = new Set(live.slice(0, over).map((l) => l.id));
  return next.map((l) => (early.has(l.id) ? { ...l, until: now } : l));
}

/** Lines that have left for good at `now`. */
export const swept = (lines: readonly FeedLine[], now: number): FeedLine[] =>
  lines.filter((l) => l.until + GO_MS > now);

/** Is it on its way out? */
export const going = (line: FeedLine, now: number): boolean =>
  line.until <= now;

/** When the feed has to be looked at again (ms from `now`), or undefined: it is empty. */
export function nextLook(
  lines: readonly FeedLine[],
  now: number,
): number | undefined {
  let soon: number | undefined;
  for (const l of lines) {
    const at = l.until > now ? l.until : l.until + GO_MS;
    if (soon === undefined || at < soon) soon = at;
  }
  return soon === undefined ? undefined : Math.max(0, soon - now);
}
