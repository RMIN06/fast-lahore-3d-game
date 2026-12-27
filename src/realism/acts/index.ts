import { loadFile } from '../../world/packed';
import { parseMotions, sameSkeleton } from '../people-clips';
import type { Clip, ClipSet } from '../people-clips';
import { patiently } from '../patiently';
import { CAFE_ACTS } from './cafe';
import { CROWD_ACTS } from './crowd';
import { FIGHT_ACTS } from './fight';
import { PHOTO_ACTS } from './photo';
import { SOCIAL_ACTS } from './social';
import { STUDY_ACTS } from './study';
import type { ActName, ActRecord, ActSpec, HeldSpec } from './types';

export { PACKS } from './types';
export type {
  ActName,
  ActRecord,
  ActSpec,
  HeldSpec,
  Pack,
  Touches,
} from './types';

// All acts of all packs. A pack's file is fetched when one of its acts is first
// wanted; until it has come, and if it never comes, people go on as before.

/** An act that is ready to be shown. */
export interface Act {
  readonly name: ActName;
  readonly spec: ActSpec;
  readonly fade: number;
  readonly held: readonly HeldSpec[];
  /** Named 'act:<act name>', loops as the spec says. */
  readonly clip: Clip;
}

const FADE = 0.4;
/** A pack that could not be loaded is asked for again after this long (ms). */
const AGAIN = 60_000;

const specs = new Map<ActName, ActSpec>();
/** Add acts; only tests and tools call this, the game's own acts are all here already. */
export function registerActs(record: ActRecord): void {
  for (const [name, spec] of Object.entries(record))
    specs.set(name as ActName, spec);
}
for (const record of [
  PHOTO_ACTS,
  SOCIAL_ACTS,
  CAFE_ACTS,
  STUDY_ACTS,
  CROWD_ACTS,
  FIGHT_ACTS,
])
  registerActs(record);

export const actNames = (): ActName[] => [...specs.keys()];
export const actSpec = (name: ActName): ActSpec | undefined => specs.get(name);
export const packOf = (name: ActName): string =>
  name.slice(0, name.indexOf('.'));

/** Where packs come from; tests and tools replace this. */
export const actSource = {
  load: (pack: string): Promise<ArrayBuffer> =>
    loadFile(`world/people/acts-${pack}.glb`),
};

const ready = new Map<ActName, Act>();
/** Packs asked for; the time from which a failed one may be asked for again. */
const asked = new Map<string, number>();
const said = new Set<string>();
const complain = (key: string, ...what: unknown[]) => {
  if (!said.has(key)) console.warn(...what);
  said.add(key);
};

async function fetchPack(pack: string, set: ClipSet): Promise<void> {
  asked.set(pack, Infinity);
  try {
    const { skeleton, clips } = parseMotions(
      await patiently(() => actSource.load(pack)),
    );
    if (!sameSkeleton(skeleton, set.skeleton))
      throw new Error(`acts-${pack}.glb was made for another skeleton`);
    for (const [name, spec] of specs) {
      if (packOf(name) !== pack) continue;
      const clip = clips[spec.clip];
      if (clip) ready.set(name, readyAct(name, spec, clip));
      else complain(name, `Act ${name}: no clip ${spec.clip} in its pack`);
    }
  } catch (error) {
    asked.set(pack, Date.now() + AGAIN);
    complain(pack, `Acts of ${pack} could not be loaded:`, error);
  }
}

const readyAct = (name: ActName, spec: ActSpec, clip: Clip): Act => ({
  name,
  spec,
  fade: spec.fade ?? FADE,
  held: spec.held ? [spec.held].flat() : [],
  clip: { ...clip, name: `act:${name}`, loop: spec.loop },
});

/**
 * An act, if it is there; the first call for one of a pack starts the download.
 * Cheap enough for every frame.
 */
export function actFor(name: ActName, set: ClipSet): Act | undefined {
  const act = ready.get(name);
  if (act) return act;
  if (!specs.has(name)) {
    complain(name, `There is no act ${name}`);
    return undefined;
  }
  const pack = packOf(name);
  const after = asked.get(pack);
  if (after === undefined || Date.now() > after) void fetchPack(pack, set);
  return undefined;
}

/** Tests only: forget what was loaded. */
export function forgetPacks(): void {
  ready.clear();
  asked.clear();
  said.clear();
}
