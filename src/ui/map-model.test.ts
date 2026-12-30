import { describe, expect, it } from 'vitest';
import { loadedCampus } from '../world/campus';
import { mapBlocks, mapFrame, mapGoals } from './map-model';

const { campus } = loadedCampus;

describe('campus map model', () => {
  it('raises every block and keeps the south walls only', () => {
    const blocks = mapBlocks(campus);
    expect(blocks.map((b) => b.id).sort()).toEqual(
      campus.buildings
        .filter((b) => b.footprint)
        .map((b) => b.id)
        .sort(),
    );
    for (const b of blocks) {
      expect(b.walls.length).toBeGreaterThan(0);
      for (const w of b.walls) expect(w.facing).toBeGreaterThan(0);
    }
    const height = (id: string) => blocks.find((b) => b.id === id)!.rise;
    expect(height('F')).toBeGreaterThan(height('A'));
  });

  it('frames the whole campus', () => {
    const [left, top, width, height] = mapFrame(campus);
    for (const b of campus.buildings)
      for (const [x, z] of b.footprint ?? []) {
        expect(x).toBeGreaterThan(left);
        expect(x).toBeLessThan(left + width);
        expect(z).toBeGreaterThan(top);
        expect(z).toBeLessThan(top + height);
      }
  });

  it('finds the places of a task once each', () => {
    expect(
      mapGoals(campus, [
        'space:C-1-CS1',
        'space:C-2-X',
        'gate:G5',
        'area:nope',
      ]),
    ).toHaveLength(2);
    expect(mapGoals(campus, [])).toEqual([]);
    // Two names for one piece of ground are one mark.
    const area = campus.areas.find((a) => a.polygon)!;
    const twice = { ...campus, areas: [area, { ...area, id: 'same' }] };
    expect(mapGoals(twice, [`area:${area.id}`, 'area:same'])).toHaveLength(1);
  });
});
