import { describe, expect, test } from 'vitest';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import { FIRST_COLORS } from '../../systems/wardrobe';
import type { Peer } from '../protocol';
import { isNew, lookOnLine, Wardrobe, wearNote } from './wear';

const mine: Avatar = {
  ...DEFAULT_AVATAR,
  outfitColor: '#12ab34',
  wear: { cloth: 'checks', legs: '#1b2b4b', shades: true },
};
const peer = (look: Avatar): Peer =>
  ({ id: 'p2', name: 'Sara', look, away: false }) as Peer;

describe('clothes in a room', () => {
  test('the server and old players get only what they know', () => {
    const look = lookOnLine(mine);
    expect(Object.keys(look).sort()).toEqual(
      ['body', 'hair', 'outfitColor', 'skinTone'].sort(),
    );
    expect(FIRST_COLORS).toContain(look.outfitColor);
    for (const c of FIRST_COLORS)
      expect(lookOnLine({ ...mine, outfitColor: c }).outfitColor).toBe(c);
  });

  test('the note puts the real clothes on the friend, also after the server spoke again', () => {
    const wardrobe = new Wardrobe();
    const seen = peer(lookOnLine(mine) as Avatar);
    expect(wardrobe.dress(seen)).toBe(seen);
    wardrobe.hear('p2', wearNote(mine));
    for (let i = 0; i < 2; i += 1)
      expect(wardrobe.dress(seen).look).toEqual(mine);
    wardrobe.forget('p2');
    expect(wardrobe.dress(seen)).toBe(seen);
  });

  test('only who is new or came back has to be told', () => {
    const here = peer(mine);
    expect(isNew(undefined, here)).toBe(true);
    expect(isNew(here, here)).toBe(false);
    expect(isNew({ ...here, away: true }, here)).toBe(true);
    expect(isNew(undefined, { ...here, away: true })).toBe(false);
  });
});
