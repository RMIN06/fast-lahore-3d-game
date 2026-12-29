/** The colour of a friend: in the list, in the talk and over his head. */
const COLOURS = [
  '#ffb224',
  '#4fd6cd',
  '#ff8fa3',
  '#a5e887',
  '#c3b0ff',
  '#ff9d5c',
  '#8ec5ff',
  '#f2e27a',
] as const;
export const colourOf = (id: string): string =>
  COLOURS[(Math.max(1, Number(id.slice(1)) || 1) - 1) % COLOURS.length]!;
