import { expect, test } from 'vitest';
import { sampleSchema } from '../protocol';
import { Track } from '../net/track';
import type { TrackPoint } from '../net/track';
import { vehicleOf } from './gait';
import { driverSample } from './sample';

test('a friend at the wheel is seen in his vehicle, in its colour', () => {
  const track = new Track();
  const drive = (ms: number, x: number) =>
    sampleSchema.parse(
      driverSample(ms, {
        id: 'real:0',
        kind: 'bike',
        colour: 0x9c1a1c,
        position: [x, 0.05, 3],
        yaw: 7,
        speed: 10,
        ahead: 10,
      }),
    );
  track.push([drive(0, 0), drive(100, 1), drive(200, 2)], 1000);
  const p: TrackPoint = { x: 0, y: 0, z: 0, yaw: 0, state: 'idle' };
  expect(track.at(1350, p)).toBe(true);
  expect(p.x).toBeGreaterThan(0);
  expect(vehicleOf(p.state)).toBe('bike');
  expect(p.colour).toBe(0x9c1a1c);
  expect(p.yaw).toBeCloseTo(7 - 2 * Math.PI, 1);
  expect(vehicleOf('walk')).toBeUndefined();
});
