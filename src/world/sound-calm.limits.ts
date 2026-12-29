// Limits of the owner's calm rule that more than one test needs.

/** May be sharper, each up to its own limit and for a reason. */
export const SHARPER: Record<string, readonly [most: number, why: string]> = {
  rain: [-32, 'water is broad noise, and it lasts only as long as the shower'],
  'fx-rain-gutter': [-32.5, 'water from a pipe, heard only beside it'],
  'fx-rain-tyres': [-31, 'tyres on wet asphalt, only while a car passes'],
  'fx-bike-horn': [-29.5, 'a horn has to warn'],
  'fx-drive-grass': [-30.5, 'wheels off the road, only while it happens'],
  'fx-drive-squeal': [-32, 'tyres that slide, only while it happens'],
  'fx-bomb-boom': [-24, 'the one great bang of its scene'],
  'fx-bomb-stones': [-24.5, 'stones that fall after the bang'],
  'fx-bomb-rumble': [-32.5, 'the building shakes, a few seconds'],
  'fx-bomb-siren': [-31.5, 'a siren has to warn'],
  'fx-bomb-alarm': [-31.5, 'an alarm has to warn'],
  'fx-demo-pour': [-29.0, 'water poured close by, a few seconds'],
};
