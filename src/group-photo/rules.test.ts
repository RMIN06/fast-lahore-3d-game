import { describe, expect, test } from 'vitest';
import { pointInPolygon } from '../systems/campus-geometry';
import { prayerTimes } from '../systems/prayer-times';
import { parseTime, sunAt } from '../systems/time';
import { SLOTS } from '../systems/timetable';
import { groundAt, isClear, isPrayerPlace } from '../stories/kit/ground';
import { loadedCampus } from '../world/campus';
import { outdoorBaseAt } from '../world/interiors';
import { LAWN_HEIGHT } from '../world/outdoor';
import outdoor from '../../data/details/outdoor.json';
import { groupPhoto } from './data';
import { photoLandmark, photoPlace, ROOM } from './place';
import { atPrayer, inClass, photoTime } from './times';

const at = parseTime;

describe('the place', () => {
  const place = photoPlace()!;
  test('is free grass of the central garden beside the fountain', () => {
    const lawn = loadedCampus.campus.areas.find(
      (a) => a.id === groupPhoto().place.area,
    )!;
    const [x, y, z] = place.at;
    expect(pointInPolygon([x, z], lawn.polygon!)).toBe(true);
    expect(y - outdoorBaseAt(x, z)).toBeCloseTo(LAWN_HEIGHT);
    const [fx, fz] = photoLandmark();
    expect(Math.hypot(x - fx, z - fz)).toBeLessThan(groupPhoto().place.within);
  });
  test('has no tree, bench or lamp where somebody stands or walks', () => {
    const [x, , z] = place.at;
    for (let dx = -ROOM; dx <= ROOM; dx += 0.25)
      for (let dz = -ROOM; dz <= ROOM; dz += 0.25)
        if (Math.hypot(dx, dz) <= ROOM)
          expect(
            isClear([x + dx, groundAt(x + dx, z + dz, 0), z + dz], 0.3),
          ).toBe(true);
    for (const [tx, tz, r] of outdoor.trunks as number[][])
      expect(Math.hypot(tx! - x, tz! - z)).toBeGreaterThan(ROOM + r!);
    expect(isClear(place.camera, 0.5)).toBe(true);
    expect(isClear(place.far, 0.4)).toBe(true);
  });
  test('is not a place of prayer, nor near one', () => {
    for (const p of [place.at, place.camera])
      expect(isPrayerPlace(p[0], p[2], 8)).toBe(false);
  });
  test('has the fountain behind the friends and the camera before them', () => {
    const [x, , z] = place.at;
    const ahead = [-Math.sin(place.yaw), -Math.cos(place.yaw)] as const;
    const dot = (px: number, pz: number) =>
      ((px - x) * ahead[0] + (pz - z) * ahead[1]) / Math.hypot(px - x, pz - z);
    expect(dot(place.camera[0], place.camera[2])).toBeGreaterThan(0.99);
    expect(dot(...photoLandmark())).toBeLessThan(-0.85);
    expect(
      Math.hypot(place.far[0] - x, place.far[2] - z),
    ).toBeGreaterThanOrEqual(6);
  });
});

describe('the time', () => {
  test('is never during one of their classes', () => {
    for (let day = 0; day < 5; day += 1)
      SLOTS.forEach((s, i) => {
        const free = groupPhoto().times.free[day]!.includes(i);
        const m = (s.from + s.to) / 2;
        expect(inClass(day, m)).toBe(!free);
        if (!free) expect(photoTime(day, m)).toBe(false);
      });
    for (const day of [5, 6]) expect(inClass(day, at('10:30'))).toBe(false);
  });
  test.each([20, 80, 172, 266, 358])(
    'is only in daylight, on day %i of the year',
    (date) => {
      for (let day = 0; day < 7; day += 1)
        for (let m = 0; m < 1440; m += 5)
          if (photoTime(day, m, date))
            expect(sunAt(m, date).elevationDeg).toBeGreaterThan(0.9);
    },
  );
  test('is not when people go to pray', () => {
    for (const date of [80, 358]) {
      const times = prayerTimes(date);
      for (const p of ['dhuhr', 'asr', 'maghrib'] as const)
        expect(photoTime(6, times[p] + 2, date)).toBe(false);
    }
    expect(atPrayer(4, at('13:30'))).toBe(true); // Jummah
  });
  test('comes often enough: two hours or more every day, all year', () => {
    for (const date of [20, 80, 172, 266, 358])
      for (let day = 0; day < 7; day += 1) {
        let open = 0;
        for (let m = 0; m < 1440; m += 1) open += +photoTime(day, m, date);
        expect(open).toBeGreaterThanOrEqual(120);
      }
  });
});
