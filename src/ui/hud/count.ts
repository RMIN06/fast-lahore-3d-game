// A number that counts to its new value instead of jumping. Pure.

/** So long the counting takes (ms): look.css --t-count. */
export const COUNT_MS = 600;

/** Fast first, slow at the end. */
const ease = (t: number) => 1 - (1 - t) ** 3;

/** The number shown `ms` after it began to change from `from` to `to`. */
export function countAt(from: number, to: number, ms: number): number {
  if (ms >= COUNT_MS || from === to) return to;
  if (ms <= 0) return from;
  const at = from + (to - from) * ease(ms / COUNT_MS);
  // Whole numbers stay whole, and it never stands on the old value.
  const whole = Number.isInteger(from) && Number.isInteger(to);
  if (!whole) return at;
  const stepped = to > from ? Math.ceil(at) : Math.floor(at);
  return stepped === from ? from + Math.sign(to - from) : stepped;
}

/** "+40", "−33": what floats off beside a number. */
export const changeText = (from: number, to: number, unit = ''): string => {
  const by = Math.round(to - from);
  return by === 0 ? '' : `${by > 0 ? '+' : '−'}${Math.abs(by)}${unit}`;
};
