import { describe, expect, test } from 'vitest';
import { reasonSign } from './reason-sign';

describe('the sign of a reason', () => {
  test.each([
    ['Caught throwing paper in class', 'paper'],
    ['Threw paper at the teacher', 'paper'],
    ['Used the phone in class twice', 'phone'],
    ['Whispered in the quiz and was seen twice', 'whisper'],
    ['Shouted in the library', 'noise'],
    ['Drove a car into the fountain', 'car'],
    ['Started a fight at the cafe', 'fight'],
    ['Pressed the forbidden button on air', 'button'],
    ['Blamed the wrong thing twice', 'button'],
  ] as const)('%s', (reason, sign) => {
    expect(reasonSign(reason)).toBe(sign);
  });

  test('what nobody knows gets the plain one', () => {
    expect(reasonSign('Something else entirely')).toBe('plain');
    expect(reasonSign('')).toBe('plain');
  });
});
