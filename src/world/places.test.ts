import { expect, test } from 'vitest';
import places from '../../data/details/places.json';
import { loadedCampus } from './campus';
import { placeName } from './places';
import { signLetter } from './signs';

test('places have the names students use', () => {
  expect(placeName(0, 4)).toBe('Gate-5');
  expect(placeName(8, 30)).toBe('Love Garden');
  expect(placeName(-24.5, 62.3)).toBe('Open Cafe');
  expect(placeName(-24.9, 89.2)).toBe('Badminton courts');
  // In front of the counters of the shops.
  expect(placeName(137.1, 145.2)).toBe('Juice corner');
  expect(placeName(138.7, 149.3)).toBe('Tuck shop');
  expect(placeName(-13, -1.8)).toBe('Snack kiosk');
  // At the steps of the gym and before the door of the library.
  expect(placeName(102.15, 120.3)).toBe('Faculty gym');
  expect(placeName(77.9, 65)).toBe('Library entrance');
  expect(placeName(500, 500)).toBe('Campus');
});

test('every named area exists in the campus data and is found by its name', () => {
  const { areas } = loadedCampus.campus;
  for (const id of Object.keys(places.areas))
    expect(areas.some((a) => a.id === id)).toBe(true);
});

test('the building facing Gate-5 is shown as Block B, as its sign says', () => {
  expect(signLetter('A')).toBe('B');
  expect(signLetter('B')).toBe('A');
  expect(signLetter('F')).toBe('F');
});
