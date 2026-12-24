import campusJson from '../../../data/campus.json';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { bareContext } from '../board/testing';
import type { MiniGameContext } from '../types';
import { venueOf } from '../venue';

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const layouts = interiorLayouts(campus);

/** A classroom game without browser, physics or graphics, for unit tests. */
export const roomContext = (space = 'C-1-CS1', seed = 1): MiniGameContext => ({
  ...bareContext(seed),
  venue: venueOf(campus, layouts, { space })!,
});
export { campus, layouts };
