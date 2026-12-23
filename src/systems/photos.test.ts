import { expect, test, vi } from 'vitest';
import {
  addPhoto,
  deletePhoto,
  fileName,
  framed,
  hasRoom,
  MOST_BYTES,
  MOST_PHOTOS,
  onPhoto,
  photos,
} from './photos';
import type { Photo } from './photos';

const photo = (id: string, bytes = 1000): Photo => ({
  id,
  at: Number(id),
  clock: 'Mon 10:20',
  place: 'Love Garden',
  eye: [0, 1.6, 0],
  yaw: 0,
  pitch: 0,
  fov: 60,
  aspect: 1.5,
  selfie: false,
  width: 1200,
  height: 800,
  bytes,
  picture: new Blob(),
  small: new Blob(),
});

test('what is in the picture, and where', () => {
  const p = photo('1');
  // Yaw 0 looks north (-Z); east is on the right.
  expect(framed(p, [0, 1.6, -10])).toMatchObject({ x: 0, y: 0, metres: 10 });
  expect(framed(p, [3, 1.6, -10])!.x).toBeGreaterThan(0.2);
  expect(framed(p, [0, 4, -10])!.y).toBeGreaterThan(0.2);
  expect(framed(p, [0, 1.6, 10])).toBeUndefined();
  expect(framed(p, [20, 1.6, -10])).toBeUndefined();
  // Turned west, and looking up.
  expect(framed({ ...p, yaw: Math.PI / 2 }, [-10, 1.6, 0])!.x).toBeCloseTo(0);
  expect(framed({ ...p, pitch: Math.PI / 4 }, [0, 11.6, -10])!.y).toBeCloseTo(
    0,
  );
  // Zoomed in, the same thing is further out or gone.
  expect(framed({ ...p, fov: 15 }, [3, 1.6, -10])).toBeUndefined();
});

test('the album has a limit in number and in size', () => {
  const some = Array.from({ length: MOST_PHOTOS - 1 }, () => ({ bytes: 10 }));
  expect(hasRoom(some, 10)).toBe(true);
  expect(hasRoom([...some, { bytes: 1 }])).toBe(false);
  expect(hasRoom([{ bytes: MOST_BYTES }], 1)).toBe(false);
});

test('take, list newest first, delete; others hear of new pictures', async () => {
  const heard = vi.fn();
  const off = onPhoto(heard);
  expect(await addPhoto(photo('1'))).toBe(true);
  expect(await addPhoto(photo('2'))).toBe(true);
  expect(await addPhoto(photo('3', MOST_BYTES))).toBe(false);
  off();
  await addPhoto(photo('4'));
  expect(heard).toHaveBeenCalledTimes(3);
  expect((await photos()).map((p) => p.id)).toEqual(['4', '2', '1']);
  await deletePhoto('2');
  expect((await photos()).map((p) => p.id)).toEqual(['4', '1']);
  expect(fileName(photo('1'))).toBe('campus-love-garden-mon-1020.jpg');
});
