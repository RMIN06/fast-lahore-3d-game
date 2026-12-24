import { afterEach, describe, expect, it } from 'vitest';
import { useMusicStore } from '../../state/music-store';
import { holdMusic, stopMusic } from '../../systems/music-control';
import { PIECES } from './pieces';
import { radio } from './player';

afterEach(() => {
  radio.stop();
  useMusicStore.getState().stop();
});

describe('campus radio', () => {
  const piece = PIECES[0]!.id;
  it('is off while the Quran is open and does not come back by itself', () => {
    radio.play(piece);
    expect(radio.playing).toBe(piece);
    holdMusic('quran')();
    expect(radio.playing).toBeUndefined();
  });
  it('is off after "stop the music", as on the way to the title', () => {
    radio.play(piece);
    stopMusic();
    expect(radio.playing).toBeUndefined();
  });
  it("gives way to the phone's own music", () => {
    radio.play(piece);
    useMusicStore.setState({ on: true });
    expect(radio.playing).toBeUndefined();
  });
});
