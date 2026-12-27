import { expect, it } from 'vitest';
import { capsOf } from '../../ui/keys-parse';
import { BAT, BOWL, LET_GO, MORE, REVIEW, RUN, SKIP } from './keys';

it('has real keys and few words on every sign', () => {
  for (const keys of [BAT, BOWL, LET_GO, MORE, REVIEW, RUN, SKIP]) {
    expect(keys.length).toBeLessThanOrEqual(6);
    for (const [key, does] of keys) {
      const { caps } = capsOf(key);
      expect(caps.length, key).toBeGreaterThan(0);
      for (const { cap } of caps)
        expect(cap.codes.length, key).toBeGreaterThan(0);
      expect(does.split(' ').length, does).toBeLessThanOrEqual(4);
    }
  }
});
