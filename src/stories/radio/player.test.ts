import { afterEach, describe, expect, it } from 'vitest';
import { useDuffStore } from '../../state/duff-store';
import { holdDuff, stopDuff } from '../../systems/duff-control';
import { BREAKS } from './breaks';
import { radio } from './player';

afterEach(() => {
  radio.stop();
  useDuffStore.getState().stop();
});

describe('campus radio', () => {
  const id = BREAKS[0]!.id;
  it('is off while the Quran is open and does not come back by itself', () => {
    radio.play(id);
    expect(radio.playing).toBe(id);
    holdDuff('quran')();
    expect(radio.playing).toBeUndefined();
  });
  it('is off after "stop the duff", as on the way to the title', () => {
    radio.play(id);
    stopDuff();
    expect(radio.playing).toBeUndefined();
  });
  it("gives way to the phone's own duff", () => {
    radio.play(id);
    useDuffStore.setState({ on: true });
    expect(radio.playing).toBeUndefined();
  });
});
