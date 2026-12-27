import type { MakePart } from './parts';

// Vehicles that are pushed slide and fall over. Nothing happens here yet.

export const pushing: MakePart = () => ({
  update: () => undefined,
  home: () => undefined,
  dispose: () => undefined,
});
