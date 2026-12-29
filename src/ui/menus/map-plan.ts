import { loadedCampus } from '../../world/campus';
import { mapFrame } from '../map-model';

/** Left, top, width and height of the drawing of the campus, in metres. */
export const mapPlan = () => mapFrame(loadedCampus.campus, 11);
