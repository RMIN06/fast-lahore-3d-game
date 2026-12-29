import { describe, expect, it } from 'vitest';
import { showKeysOf } from '../../minigames/futsal/card';
import { SHARED_GAMES } from '../games';
import { PHRASE_IDS } from '../protocol';
import {
  firstName,
  gameWords,
  howTo,
  inviteLink,
  memberName,
  modeLabel,
  nameProblem,
  PHRASE_KEYS,
  phraseOf,
} from './words';

describe('words of the friends screens', () => {
  it('takes the display name, but never a roll number', () => {
    expect(firstName('  Ayesha ')).toBe('Ayesha');
    expect(firstName('A name that is far too long for a room')).toHaveLength(
      20,
    );
    for (const roll of ['23L-1234', '23l1234', 'Ali 23L-1234', undefined])
      expect(firstName(roll)).toBe('');
    // As it stands in the e-mail address.
    for (const roll of ['l211234', 'L21-1234', 'ali l211234'])
      expect(nameProblem(roll)).toMatch(/roll number/);
    expect(nameProblem('Ali 2004')).toBeUndefined();
    expect(nameProblem('23L-1234')).toMatch(/roll number/);
    expect(nameProblem('   ')).toMatch(/name/);
    expect(nameProblem('Ali')).toBeUndefined();
  });

  it('has one key for each phrase', () => {
    expect(PHRASE_KEYS).toHaveLength(PHRASE_IDS.length);
    expect(phraseOf('Digit1')).toBe(PHRASE_IDS[0]);
    expect(phraseOf('Numpad1')).toBe(PHRASE_IDS[0]);
    expect(phraseOf('Digit0')).toBe(PHRASE_IDS[9]);
    expect(phraseOf('Equal')).toBe(PHRASE_IDS[11]);
    expect(phraseOf('KeyW')).toBeUndefined();
  });

  it('tells how a game is played, without the keys that friends do not have', () => {
    expect(howTo('raindash', 'gate-library')?.keys.length).toBeGreaterThan(0);
    expect(howTo('societyweek', 'poems')?.goal).toBeTruthy();
    expect(howTo('cricket', 'match')?.keys.length).toBeGreaterThan(3);
    const futsal = (view: number) =>
      howTo('futsal', '3v3', view)!.keys.map(([key]) => key);
    // A game for one before it had another view, and there one changes players.
    showKeysOf('behind');
    // The last one: the quick calls, only with friends.
    const own = ['W A S D', 'J', 'K', 'Space', 'Shift', 'V', 'Q R G X'];
    expect(futsal(0)).toEqual(own);
    expect(futsal(1)).toContain('Hold left mouse');
    expect(futsal(1)).toContain('V');
    expect(futsal(1)).not.toContain('E');
    showKeysOf('side');
    const chess = howTo('chess', 'medium')!.keys.map(([key]) => key);
    expect(chess).toContain('Drag');
    expect(chess).not.toContain('H');
  });

  it('makes a link and names games and members', () => {
    expect(inviteLink('ABCDE', 'https://x.test/a?b=1#c')).toBe(
      'https://x.test/?room=ABCDE',
    );
    expect(gameWords('cricket', 'nothing')).toMatchObject({
      id: 'cricket',
      label: '',
    });
    for (const { id, modes } of SHARED_GAMES)
      for (const mode of modes) {
        expect(modeLabel(id, mode)).not.toBe('');
        expect(modeLabel(id, mode)).not.toContain('choose');
      }
    expect(gameWords('toString', 'x')).toBeUndefined();
    expect(memberName({ bot: 1 }, () => 'Ali')).toBe('Computer player');
    expect(memberName({ id: 'p1' }, () => 'Ali')).toBe('Ali');
  });
});
