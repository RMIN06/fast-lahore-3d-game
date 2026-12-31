import { z } from 'zod';
import { photoChoicesSchema } from './photo-choices';
import { hexColour, OUTFIT_COLORS, wearSchema } from './wardrobe';

export { OUTFIT_COLORS };

// Local save (ARCHITECTURE §6): nothing leaves the browser without a login (src/account). Versioned schema
// with step-by-step migrations; bad or unknown data never crashes the game.

export const SAVE_VERSION = 2;
export const SAVE_KEY = `fast-lahore.save.v${SAVE_VERSION}`;
/** Older keys that are migrated forward, then removed. */
export const LEGACY_SAVE_KEYS = ['fast-lahore.save.v1'];

/** Shown as an example: year 00 and number 0000, so it is never a real student's. */
export const SAMPLE_ROLL_NUMBER = '00L-0000';
/** FAST roll number pattern (GAMEPLAY_SPEC §1), two digits, L, four digits. Soft check only. */
export const ROLL_NUMBER_PATTERN = /^\d{2}L-\d{4}$/;
export const rollNumberWarning = (roll: string): string | undefined =>
  ROLL_NUMBER_PATTERN.test(roll.trim())
    ? undefined
    : `This does not look like a FAST roll number (e.g. ${SAMPLE_ROLL_NUMBER}). You can still continue.`;

export const BODIES = ['male', 'female'] as const;
export const SKIN_TONES = ['#f1c9a5', '#d9a47c', '#b07a52', '#7a4e33'] as const;
export const HAIR_STYLES = ['short', 'long', 'tied', 'covered'] as const;
/** Automatic measures the computer and adjusts itself (src/systems/quality.ts). */
export const GRAPHICS = [
  'auto',
  'smooth',
  'low',
  'medium',
  'high',
  'ultra',
] as const;
/** Real time in Lahore, or a whole day in 24 minutes. */
export const CLOCKS = ['lahore', 'fast'] as const;
/** Parts of the picture a player can set apart from the picture level. */
export const DETAILS = [
  'sharpness',
  'shadows',
  'plants',
  'people',
  'distance',
  'effects',
] as const;
export const DETAIL_LEVELS = ['smooth', 'low', 'medium', 'high'] as const;

export const avatarSchema = z.strictObject({
  body: z.enum(BODIES),
  skinTone: z.enum(SKIN_TONES),
  hair: z.enum(HAIR_STYLES),
  /** Any colour (src/systems/wardrobe.ts). */
  outfitColor: hexColour,
  /** Prints, trousers, scarf and sunglasses; missing in older saves. */
  wear: wearSchema.optional(),
});
export const profileSchema = z.strictObject({
  rollNumber: z.string().trim().min(1).max(20),
  displayName: z.string().trim().max(40).optional(),
  departmentId: z.string().min(1),
  avatar: avatarSchema,
});
/** Settings the game no longer knows (a volume that is gone) fall away on loading. */
export const settingsSchema = z.object({
  graphics: z.enum(GRAPHICS),
  /** Own level for single parts; a missing part follows `graphics`. */
  detail: z.partialRecord(z.enum(DETAILS), z.enum(DETAIL_LEVELS)).optional(),
  /** Frame rate Automatic aims for. */
  targetFps: z.union([z.literal(30), z.literal(45), z.literal(60)]).optional(),
  showFps: z.boolean().optional(),
  /** Which clock the campus follows; missing (older saves) means Lahore time. */
  clock: z.enum(CLOCKS).optional(),
  /** Left and Right arrow turn the player; missing means they step sideways. */
  arrowKeysTurn: z.boolean().optional(),
  /** Horror scenes in small games (teacher catches you); missing means yes. */
  scary: z.boolean().optional(),
  /** The picture shakes at explosions and falls; missing means yes. */
  shake: z.boolean().optional(),
  /** Fast drives and replays smear, on high quality; missing means yes. */
  motionBlur: z.boolean().optional(),
  /** The small map in the lower left corner; missing means yes. */
  miniMap: z.boolean().optional(),
  /** How large the words of the HUD are; missing means 1. */
  hudScale: z.number().min(0.8).max(1.6).optional(),
  /** Clock, place, task and bars stay on the screen all the time; missing means no. */
  hudAlways: z.boolean().optional(),
  /** How fast the mouse turns the view; missing means 1. */
  mouse: z.number().min(0.25).max(3).optional(),
  /** Master volume 0..1 (M12 audio). */
  volume: z.number().min(0).max(1),
  /**
   * Mixer (M12): ambience, effects and UI buses, 0..1 each. Optional so older
   * saves load; footsteps came later and are optional for the same reason.
   */
  audio: z
    .object({
      ambience: z.number().min(0).max(1),
      effects: z.number().min(0).max(1),
      ui: z.number().min(0).max(1),
      footsteps: z.number().min(0).max(1).optional(),
    })
    .optional(),
  /** Last choices for group photos; unreadable ones are forgotten, not the save. */
  groupPhoto: photoChoicesSchema.optional().catch(undefined),
});
const positionSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  /** Camera yaw in radians (three.js, about +Y). */
  yaw: z.number().finite(),
});

/** v1: the shape in ARCHITECTURE §6 (time of day only, no weekday). */
const saveV1Schema = z.strictObject({
  version: z.literal(1),
  profile: profileSchema,
  position: positionSchema,
  timeOfDay: z.number().min(0).max(24),
  settings: settingsSchema,
});
/** v2 (M5+): weekday and minutes, plus when the save was written. */
export const saveSchema = z.strictObject({
  version: z.literal(2),
  profile: profileSchema,
  position: positionSchema,
  time: z.strictObject({
    day: z.number().int().min(0).max(6),
    minutes: z.number().min(0).max(1440),
  }),
  settings: settingsSchema,
  savedAt: z.iso.datetime(),
});

export type Profile = z.infer<typeof profileSchema>;
export type Avatar = Profile['avatar'];
export type Settings = z.infer<typeof settingsSchema>;
export type Detail = NonNullable<Settings['detail']>;
export type SaveGame = z.infer<typeof saveSchema>;

export const DEFAULT_MIX = {
  ambience: 0.8,
  effects: 0.9,
  ui: 0.6,
  footsteps: 0.5,
};
export const DEFAULT_SETTINGS: Settings = {
  graphics: 'auto',
  clock: 'lahore',
  volume: 0.8,
  audio: DEFAULT_MIX,
};
/** Nothing is stored yet: a new player begins by day, whatever the hour in Lahore is. */
export const NEW_PLAYER_SETTINGS: Settings = {
  ...DEFAULT_SETTINGS,
  clock: 'fast',
};
export const DEFAULT_AVATAR: Avatar = {
  body: 'male',
  skinTone: SKIN_TONES[1],
  hair: 'short',
  outfitColor: OUTFIT_COLORS[0],
};

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Keeps what this version of the game knows. Fields it does not know are left out,
 * and a field with a value it does not know gets its default, so that a save from a
 * newer or an older version still opens.
 */
function tidy(schema: z.ZodType, value: unknown, fallback?: unknown): unknown {
  if (schema instanceof z.ZodOptional)
    return value === undefined
      ? undefined
      : tidy(schema.unwrap() as z.ZodType, value, fallback);
  const known = isObject(fallback) ? fallback : {};
  if (schema instanceof z.ZodObject) {
    if (!isObject(value)) return fallback;
    const out: Loose = {};
    for (const [key, child] of Object.entries(
      schema.shape as Record<string, z.ZodType>,
    )) {
      const kept = tidy(child, value[key], known[key]);
      if (kept !== undefined) out[key] = kept;
    }
    return out;
  }
  if (schema instanceof z.ZodRecord) {
    if (!isObject(value)) return fallback;
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry) => schema.safeParse(Object.fromEntries([entry])).success,
      ),
    );
  }
  const read = schema.safeParse(value);
  return read.success ? read.data : fallback;
}

/** Settings from any version of the game. */
export const readSettings = (value: unknown): Settings =>
  settingsSchema.parse(
    tidy(
      settingsSchema,
      { ...DEFAULT_SETTINGS, ...(isObject(value) ? value : {}) },
      DEFAULT_SETTINGS,
    ),
  );

/** What a save may lack. Who and where the player is it must know. */
const SPARE = {
  profile: { avatar: DEFAULT_AVATAR },
  settings: DEFAULT_SETTINGS,
  savedAt: new Date(0).toISOString(),
};

/** Migrations keyed by the version they upgrade from. */
const MIGRATIONS: Record<number, (save: unknown) => unknown> = {
  1: (input) => {
    const v1 = saveV1Schema.parse(tidy(saveV1Schema, input, SPARE));
    return {
      version: 2,
      profile: v1.profile,
      position: v1.position,
      // v1 had no weekday; assume Monday (the default start day).
      time: { day: 0, minutes: Math.min(v1.timeOfDay * 60, 1439.99) },
      settings: v1.settings,
      savedAt: new Date(0).toISOString(),
    };
  },
};

export type LoadResult =
  | { ok: true; save: SaveGame; migratedFrom?: number }
  | { ok: false; error: string };

/** Parse and migrate any stored save text to the current version. */
export function parseSave(text: string): LoadResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Save is not valid JSON' };
  }
  const start =
    data && typeof data === 'object' && 'version' in data
      ? (data as { version: unknown }).version
      : undefined;
  if (typeof start !== 'number' || !Number.isInteger(start))
    return { ok: false, error: 'Save has no version' };
  if (start > SAVE_VERSION)
    return {
      ok: false,
      error: `Save version ${start} is newer than this game`,
    };
  try {
    for (let v = start; v < SAVE_VERSION; v += 1) {
      const migrate = MIGRATIONS[v];
      if (!migrate)
        return { ok: false, error: `No migration from version ${v}` };
      data = migrate(data);
    }
    const save = saveSchema.parse(tidy(saveSchema, data, SPARE));
    return start < SAVE_VERSION
      ? { ok: true, save, migratedFrom: start }
      : { ok: true, save };
  } catch (error) {
    return {
      ok: false,
      error: `Save is invalid: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
    };
  }
}

/** Minimal storage interface (window.localStorage in the browser). */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function writeSave(storage: SaveStorage, save: SaveGame): void {
  storage.setItem(SAVE_KEY, JSON.stringify(saveSchema.parse(save)));
}

/** Load the current save, or migrate a legacy one forward and rewrite it. */
export function readSave(storage: SaveStorage): LoadResult | undefined {
  const current = storage.getItem(SAVE_KEY);
  if (current !== null) return parseSave(current);
  for (const key of LEGACY_SAVE_KEYS) {
    const legacy = storage.getItem(key);
    if (legacy === null) continue;
    const result = parseSave(legacy);
    if (result.ok) {
      writeSave(storage, result.save);
      storage.removeItem(key);
    }
    return result;
  }
  return undefined;
}

export function deleteSave(storage: SaveStorage): void {
  storage.removeItem(SAVE_KEY);
  LEGACY_SAVE_KEYS.forEach((key) => storage.removeItem(key));
}

/** Every key path in the save format (no-progression checks, M10). */
export function saveSchemaKeys(): string[] {
  const out: string[] = [];
  const walk = (schema: z.ZodType, path: string) => {
    if (schema instanceof z.ZodObject)
      for (const [key, child] of Object.entries(
        schema.shape as Record<string, z.ZodType>,
      )) {
        out.push(`${path}${key}`);
        walk(child, `${path}${key}.`);
      }
    else if (schema instanceof z.ZodOptional)
      walk(schema.unwrap() as z.ZodType, path);
  };
  walk(saveSchema, '');
  return out;
}
