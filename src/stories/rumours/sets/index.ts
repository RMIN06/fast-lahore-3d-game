import type { RumourId } from '../data';
import type { Kit, RumourSet } from './base';
import { CatSet, PigeonSet, RobotSet } from './creatures';
import { BicycleSet, CoolerSet, SamosaSet } from './street';

const SETS: Record<RumourId, new (kit: Kit) => RumourSet> = {
  samosa: SamosaSet,
  cat: CatSet,
  bicycle: BicycleSet,
  cooler: CoolerSet,
  robot: RobotSet,
  pigeon: PigeonSet,
};
export const makeSet = (id: RumourId, kit: Kit): RumourSet => new SETS[id](kit);
