import { expect, test } from 'vitest';
import { locationLabel } from './world-store';

const inLab = (roomCode: string, roomName: string) =>
  locationLabel({
    buildingId: 'A',
    buildingLabel: 'Admin Block',
    floorLabel: 'Ground Floor',
    roomCode,
    roomName,
  });

test('a room is not named twice on the sign of the place', () => {
  const block = 'Block B · Admin Block · Ground Floor';
  expect(inLab('CS LAB-1', 'CS Lab 1')).toBe(`${block} · CS LAB-1`);
  expect(inLab('LAB-05', 'CS Lab 5')).toBe(`${block} · LAB-05`);
  expect(inLab('CE-1', 'CE-1')).toBe(`${block} · CE-1`);
  expect(inLab('CS-1', 'Lecture room')).toBe(`${block} · CS-1 Lecture room`);
});

test('the F Block is named once', () => {
  const at = {
    buildingId: 'F',
    buildingLabel: 'F Block',
    floorLabel: 'Ground Floor',
  };
  expect(locationLabel(at)).toBe('Block F · Ground Floor');
});
