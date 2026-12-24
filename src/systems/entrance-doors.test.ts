import { describe, expect, it } from 'vitest';
import { ROOM_STYLES } from '../realism/rooms-style';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import {
  EntranceSwing,
  entranceDoors,
  HOLD,
  OPEN_AT,
  SWING,
} from './entrance-doors';
import type { Vec3 } from './fixtures';

const layouts = interiorLayouts(loadedCampus.campus);
const doors = entranceDoors(layouts, ROOM_STYLES.swingDoors.blocks);

describe('glass main doors', () => {
  it('hang in every entrance of the chosen blocks and swing inwards', () => {
    for (const id of ROOM_STYLES.swingDoors.blocks) {
      const l = layouts.find((x) => x.buildingId === id)!;
      const own = doors.filter((d) => d.buildingId === id);
      expect(own).toHaveLength(l.doors.length);
      own.forEach((d, i) => {
        const { u0, u1, v0, v1 } = l.doors[i]!.vestibule,
          dx = d.position[0] + Math.sin(d.yaw) * 0.1 - l.frame.origin[0],
          dz = d.position[2] + Math.cos(d.yaw) * 0.1 - l.frame.origin[1];
        const u = dx * l.frame.u[0] + dz * l.frame.u[1],
          v = dx * l.frame.v[0] + dz * l.frame.v[1];
        expect(u > u0 - 0.2 && u < u1 + 0.2).toBe(true);
        expect(v > v0 - 0.2 && v < v1 + 0.2).toBe(true);
      });
    }
  });

  it('open for somebody near, player or not, and close again', () => {
    const swing = new EntranceSwing(doors.slice(0, 2));
    const far: Vec3 = [1e4, 0, 1e4],
      at = doors[0]!.position,
      near: Vec3 = [at[0] + OPEN_AT - 0.2, at[1], at[2]];
    expect(swing.update(0.1, far, [])).toBe(false);
    expect(swing.startedBy(0, near)).toBe(true);
    expect(swing.update(0.1, near, [])).toBe(true);
    expect(swing.startedBy(0, near)).toBe(false);
    for (let t = 0; t < SWING; t += 0.1) swing.update(0.1, far, [near]);
    expect(swing.openness[0]).toBe(1);
    expect(swing.openness[1]).toBe(0);
    for (let t = 0; t < HOLD + SWING + 0.2; t += 0.1)
      swing.update(0.1, far, []);
    expect(swing.openness[0]).toBe(0);
  });

  it('do not mind people on another floor', () => {
    const swing = new EntranceSwing(doors.slice(0, 1));
    const [x, y, z] = doors[0]!.position;
    expect(swing.update(0.1, [x, y + 4, z], [])).toBe(false);
  });
});
