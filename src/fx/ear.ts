// Where the camera is, for loops and voices with a place in the world. Written
// every frame by CameraFx; plain numbers, nothing is allocated.

export const ear = {
  x: 0,
  y: 0,
  z: 0,
  /** Direction to the right of the view, on the ground. */
  rx: 1,
  rz: 0,
  answer: { gain: 1, pan: 0, cutoff: 20000 },
  /** Loudness, side and brightness of something at `at`. The object is reused. */
  hear(at: readonly [number, number, number] | undefined, ref: number) {
    const a = this.answer;
    if (!at) {
      a.gain = 1;
      a.pan = 0;
      a.cutoff = 20000;
      return a;
    }
    const dx = at[0] - this.x,
      dy = at[1] - this.y,
      dz = at[2] - this.z;
    const far = Math.hypot(dx, dy, dz);
    a.gain = far <= ref ? 1 : ref / far;
    if (far > 120) a.gain *= Math.max(0, 1 - (far - 120) / 60);
    a.pan = far < 0.3 ? 0 : (0.85 * (dx * this.rx + dz * this.rz)) / far;
    a.cutoff = Math.max(900, 20000 / (1 + Math.max(0, far - ref) / 18));
    return a;
  },
};
