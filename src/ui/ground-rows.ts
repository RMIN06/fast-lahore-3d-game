/** A row of the start screen of a match, alone or with friends. */
export interface GroundRow {
  id: string;
  label: string;
  options: readonly string[];
  at: number;
  /** Seen, but not changed here. */
  locked?: boolean;
}

/**
 * Arrows go through the rows of `box` and their values; false when the key did
 * nothing here.
 */
export function throughRows(
  box: HTMLElement,
  code: string,
  rows: readonly GroundRow[],
  choose: (row: string, option: number) => void,
): boolean {
  const list = [...box.querySelectorAll<HTMLElement>('[role=radiogroup]')];
  const row = list.findIndex((r) => r.contains(document.activeElement));
  const chosen = (r: number) =>
    list[r]?.querySelector<HTMLElement>('[aria-checked=true]');
  if (code === 'ArrowDown') chosen(Math.min(list.length - 1, row + 1))?.focus();
  else if (code === 'ArrowUp') chosen(Math.max(0, row - 1))?.focus();
  else if (code === 'ArrowLeft' || code === 'ArrowRight') {
    const r = Math.max(0, row);
    const now = rows[r];
    const to = (now?.at ?? 0) + (code === 'ArrowLeft' ? -1 : 1);
    if (!now?.options[to] || now.locked) return false;
    choose(now.id, to);
    list[r]!.querySelectorAll('button')[to]!.focus();
  } else return false;
  return true;
}
