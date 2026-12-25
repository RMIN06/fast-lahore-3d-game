import { expect, test } from 'vitest';
import places from '../../data/details/places.json';
import tasks from '../../data/tasks.json';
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
  expect(placeName(102, 126.5)).toBe('Beside the faculty gym');
  expect(placeName(77.9, 65)).toBe('Library entrance');
  expect(placeName(500, 500)).toBe('Campus');
});

test('the gates are written the same way everywhere', () => {
  const words = JSON.stringify([
    places.spots.map((s) => s.name),
    places.areas,
    loadedCampus.campus.gates.map((g) => g.label),
    loadedCampus.campus.areas.map((a) => a.label),
    tasks,
  ]);
  expect(words.match(/Gate \d/g)).toBeNull();
  for (const gate of ['Gate-2', 'Gate-3', 'Gate-5'])
    expect(words).toContain(gate);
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
