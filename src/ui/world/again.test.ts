import { describe, expect, it } from 'vitest';
import { againFor } from './again';

const press = { code: 'Enter', repeat: false, onControl: false };
const done = {
  playing: false,
  covered: false,
  friends: false,
  last: { id: 'raindash' as const, mode: 'gate-library' },
};

describe('Enter on a result', () => {
  it('starts the same game again', () => {
    expect(againFor(press, done)).toEqual({
      id: 'raindash',
      mode: 'gate-library',
    });
  });
  it('does nothing with another key, on a button, or while something else is up', () => {
    expect(againFor({ ...press, code: 'KeyE' }, done)).toBeUndefined();
    expect(againFor({ ...press, onControl: true }, done)).toBeUndefined();
    expect(againFor({ ...press, repeat: true }, done)).toBeUndefined();
    expect(againFor(press, { ...done, playing: true })).toBeUndefined();
    expect(againFor(press, { ...done, covered: true })).toBeUndefined();
    expect(againFor(press, { ...done, friends: true })).toBeUndefined();
  });
  it('leaves other games alone', () => {
    expect(
      againFor(press, { ...done, last: { id: 'cricket', mode: 'match' } }),
    ).toBeUndefined();
    expect(againFor(press, { ...done, last: undefined })).toBeUndefined();
  });
});
