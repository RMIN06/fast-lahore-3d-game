import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { MINIGAMES } from '../../minigames/registry';
import { SHARED_GAMES } from './index';

// The browser tests with friends run seldom. When a game gets other modes or
// sides, an offer in them is refused ("Your game does not know this game yet"),
// so every game, mode and side that is written there is looked up here.

const FOLDER = 'tests/';
const files = readdirSync(FOLDER).filter((f) => /^multiplayer-.*\.ts$/.test(f));
const isGame = (id: string) => Object.hasOwn(MINIGAMES, id);

type Offer = [game: string, mode: string, sides: string | undefined];

/** What a text offers: as arguments, in a list, or as a message. */
function offersIn(text: string): Offer[] {
  const found: Offer[] = [];
  const word = `['"]([\\w-]+)['"]`;
  for (const [, game, mode, sides] of text.matchAll(
    new RegExp(`${word},\\s*${word}(?:,\\s*['"](two|each)['"])?`, 'g'),
  ))
    if (isGame(game!) && !isGame(mode!)) found.push([game!, mode!, sides]);
  for (const [, game, mode, sides] of text.matchAll(
    new RegExp(
      `game: ${word},\\s*mode: ${word},\\s*sides: ['"](two|each)['"]`,
      'g',
    ),
  ))
    found.push([game!, mode!, sides]);
  // One offer for several games: it has to fit all games of this file.
  for (const [, mode, sides] of text.matchAll(
    new RegExp(`offerGame\\(\\s*\\w+,\\s*${word},\\s*['"](two|each)['"]`, 'g'),
  ))
    for (const [, game] of text.matchAll(new RegExp(word, 'g')))
      if (isGame(game!)) found.push([game!, mode!, sides]);
  return found;
}

const known = ([game, mode, sides]: Offer) =>
  SHARED_GAMES.some(
    (g) =>
      g.id === game &&
      g.modes.includes(mode) &&
      (sides === undefined || g.sides === sides),
  );

describe('the browser tests offer only games that exist', () => {
  test.each(files)('%s', (file) => {
    const text = readFileSync(FOLDER + file, 'utf8');
    const offers = offersIn(text);
    // Whoever offers in another way must not slip through unseen.
    if (/offerGame\(/.test(text)) expect(offers).not.toEqual([]);
    expect(offers.filter((o) => !known(o))).toEqual([]);
  });
  test('an old mode or an old side is found', () => {
    const old = `begin(pages, 'quiz', 'five'); ['basketball', 'freethrows', 'each'];
      send({ t: 'offer', game: 'cricket', mode: 'quick', sides: 'two' });
      ['badminton', 'tabletennis']; offerGame(game, 'five', 'two', 2);`;
    expect(offersIn(old).filter((o) => !known(o)).length).toBeGreaterThan(6);
    expect(offersIn(`offerGame('cricket', 'match', 'two', 8)`)).toEqual([
      ['cricket', 'match', 'two'],
    ]);
  });
});
