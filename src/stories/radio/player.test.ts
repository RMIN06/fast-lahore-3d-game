import { afterEach, describe, expect, it } from 'vitest';
import { useDuffStore } from '../../state/duff-store';
import { usePlayerStore } from '../../state/player-store';
import { quietNow } from '../../state/quiet';
import { holdDuff, stopDuff } from '../../systems/duff-control';
import { loadedCampus } from '../../world/campus';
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
  it('does not even begin while the duff is held, or where people pray', () => {
    const release = holdDuff('jummah');
    expect(radio.play(id)).toBe(false);
    release();
    expect(radio.play(id)).toBe(true);
    const was = usePlayerStore.getState().position;
    const [x, z] = loadedCampus.campus.areas
      .find((a) => a.kind === 'prayer' && a.polygon)!
      .polygon!.reduce(
        ([a, b], [c, d], _, all) => [a + c / all.length, b + d / all.length],
        [0, 0],
      );
    usePlayerStore.setState({ position: [x, 0, z] });
    expect(quietNow()).toBe(true);
    expect(radio.play(id)).toBe(false);
    expect(radio.playing).toBeUndefined();
    usePlayerStore.setState({ position: was });
    expect(quietNow()).toBe(false);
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
