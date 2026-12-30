import { download, fileUrl, GAME_BYTES, unpack } from './packed';
import { LATER, partsAtStart, rankOf } from './start-files';
import type { StartPlace } from './start-files';

// One line for everything the campus downloads, the most needed first. Without it a slow
// connection is shared by dozens of files at once, and the walls outside the window wait
// for the chairs of a room nobody has entered.

/**
 * Few at a time, so that what comes next can still be chosen. With six the line stood still
 * for seconds while the busy page took in what had arrived.
 */
const AT_ONCE = 12;

/** A line on which nothing at all arrives for this long is stuck (ms); longer at every try. */
const SILENCE = 12_000;
const TRIES = 5;
/** When the last bytes of any file came. */
let heard = 0;

interface Job {
  file: string;
  /** Somebody waits for it; else it is only fetched for later. */
  wanted: boolean;
  running: boolean;
  /** It has arrived, and is kept until somebody asks. */
  here: boolean;
  data: Promise<ArrayBuffer>;
  start: () => void;
  give: (data: Promise<ArrayBuffer>) => void;
}

const jobs = new Map<string, Job>();
/** Bytes that have arrived of every file, also of those still on their way. */
const arrived = new Map<string, number>();
const complete = new Set<string>();
let running = 0;
/** See `fetchBetween`. */
const between: (() => Promise<unknown>)[] = [];
let holding = 0;
let parts: ReadonlySet<string> = partsAtStart([]);
/** For the speed of the line: bytes, and the time in which anything was on its way (ms). */
const line = { bytes: 0, busy: 0, since: 0 };

const rank = (file: string) => rankOf(file, parts);
let favourites: ReadonlySet<string> = new Set();
/** What somebody waits for goes before what is only fetched ahead at the same rank. */
const turnOf = ({ file, wanted }: Job) =>
  favourites.has(file) ? -1 : rank(file) + (wanted ? 0 : 0.5);

/**
 * These files are fetched at once, before everything else, until the returned function is
 * called: the player's figure on the registration page. Nothing new begins beside them.
 */
export function favour(files: readonly string[]): () => void {
  const mine = new Set(files);
  favourites = mine;
  for (const file of files)
    if (!jobs.has(file) && !complete.has(file)) add(file, false);
  next();
  return () => {
    const last = favourites === mine;
    if (last) favourites = new Set();
    // What arrived and nobody asked for is not kept.
    for (const file of files)
      if (jobs.get(file)?.here && !favourites.has(file)) jobs.delete(file);
    if (last) next();
  };
}

/** Tells where play will begin; files still waiting are put in order again. */
export function startAt(places: readonly StartPlace[]): void {
  parts = partsAtStart(places);
}

/** Reads an answer and counts its bytes as they come. */
async function read(file: string, response: Response): Promise<ArrayBuffer> {
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const count = (bytes: number) => {
    heard = performance.now();
    if (!complete.has(file)) line.bytes += bytes; // else the browser had it stored
    arrived.set(file, (arrived.get(file) ?? 0) + bytes);
  };
  arrived.set(file, 0);
  const reader = response.body?.getReader();
  if (!reader) {
    const data = await response.arrayBuffer();
    count(data.byteLength);
    return data;
  }
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    size += value.byteLength;
    count(value.byteLength);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.byteLength;
  }
  return all.buffer;
}

/** Is anything still on its way, or waiting, that play cannot begin without? */
const urgent = () =>
  [...jobs.values()].some((j) => !j.here && turnOf(j) < LATER);

/** Has everything arrived that play cannot begin without? */
const allHere = () => needed(GAME_BYTES).every((file) => complete.has(file));

/** Files that can wait are held back no longer than this for `fetchBetween` (ms). */
const HOLD_AT_MOST = 15_000;

/**
 * Fetches something that is not in this line, such as parts of the program, once everything
 * play cannot begin without has arrived and before all that can wait.
 */
export function fetchBetween(work: () => Promise<unknown>): void {
  between.push(work);
  next();
}

function next(): void {
  // What can wait does not take a share of a slow line from what cannot.
  for (const work of between.length && allHere() ? between.splice(0) : []) {
    holding += 1;
    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      holding -= 1;
      clearTimeout(late);
      next();
    };
    const late = setTimeout(release, HOLD_AT_MOST);
    void work().then(release, release);
  }
  // Favourites do not wait until one of the others is through.
  for (const file of favourites) {
    const job = jobs.get(file);
    if (job && !job.running) job.start();
  }
  if ([...favourites].some((f) => jobs.get(f)?.here === false)) return;
  const hurry = holding > 0 || urgent();
  while (running < AT_ONCE) {
    let best: Job | undefined,
      turn = Infinity;
    for (const job of jobs.values()) {
      if (job.running) continue;
      const mine = turnOf(job);
      if (mine < turn) [best, turn] = [job, mine];
    }
    if (!best || (hurry && turn >= LATER)) return;
    best.start();
  }
}

/**
 * Downloads a file. A connection can hang without an error, and then the campus would load
 * for ever: when the whole line has been silent for a while, this asks again. One slow file
 * among others that arrive is left alone.
 */
async function insist(file: string): Promise<ArrayBuffer> {
  for (let turn = 1; ; turn += 1) {
    const stop = new AbortController();
    let since = performance.now(),
      last = since;
    const watch = setInterval(() => {
      const now = performance.now();
      // The page itself stood still (a long frame, a sleeping laptop): count anew.
      if (now - last > 3000) since = now;
      last = now;
      if (now - Math.max(since, heard) > SILENCE * turn) stop.abort();
    }, 1000);
    try {
      return await download(
        fileUrl(file),
        (response) => read(file, response),
        undefined,
        stop.signal,
      );
    } catch (error) {
      if (!stop.signal.aborted || turn === TRIES) throw error;
    } finally {
      clearInterval(watch);
    }
  }
}

function add(file: string, wanted: boolean): Job {
  let give!: Job['give'];
  const data = new Promise<ArrayBuffer>((done) => (give = done));
  data.catch(() => undefined); // whoever asked hears of it
  const job: Job = {
    file,
    wanted,
    running: false,
    here: false,
    data,
    give,
    start: () => {
      job.running = true;
      if (!running++) line.since = performance.now();
      const work = insist(file);
      job.give(work);
      work
        .then(
          () => {
            complete.add(file);
            job.here = true;
            // Kept until somebody asks only if that is soon; the browser stores the rest.
            if (job.wanted || (rank(file) >= LATER && !favourites.has(file)))
              jobs.delete(file);
          },
          () => jobs.delete(file),
        )
        .finally(() => {
          if (!--running) line.busy += performance.now() - line.since;
          next();
        });
    },
  };
  jobs.set(file, job);
  return job;
}

/**
 * A file from public/ as it is served, in its turn. Everybody who asks while it is on its
 * way gets the same one.
 * @example const picture = new Blob([await fetched('world/tex/lawn-c.webp')]);
 */
export function fetched(file: string): Promise<ArrayBuffer> {
  const job = jobs.get(file) ?? add(file, true);
  job.wanted = true;
  if (complete.has(file) && job.running) jobs.delete(file); // it was kept for this
  next();
  return job.data;
}

/**
 * Loads a file from public/, unpacked.
 * @example const model = await gltfLoader.parseAsync(await loadFile('world/north.glb'), '');
 */
export const loadFile = async (file: string): Promise<ArrayBuffer> =>
  unpack(await fetched(file));

/** Fetches files before anybody asks. The returned function gives up those that wait. */
export function fetchAhead(files: readonly string[]): () => void {
  const mine = files.filter((f) => !jobs.has(f) && !complete.has(f));
  for (const file of mine) add(file, false);
  next();
  return () => {
    for (const file of mine) {
      const job = jobs.get(file);
      if (job && !job.wanted && !job.running) jobs.delete(file);
    }
  };
}

/** Has this file been downloaded in this visit? */
export const hasArrived = (file: string): boolean => complete.has(file);

const needed = (sizes: Readonly<Record<string, number>>) =>
  Object.keys(sizes).filter((file) => rank(file) < LATER);

/** Share of what play needs that has arrived, 0 to 1; undefined where sizes are not known. */
export function shareArrived(
  sizes: Readonly<Record<string, number>> = GAME_BYTES,
): number | undefined {
  let all = 0,
    here = 0;
  for (const file of needed(sizes)) {
    all += sizes[file]!;
    here += complete.has(file)
      ? sizes[file]!
      : Math.min(sizes[file]!, arrived.get(file) ?? 0);
  }
  return all ? here / all : undefined;
}

/**
 * How long the rest of these files will take at the speed measured so far (s). Whatever
 * else is on its way shares the line with them, so it counts too.
 */
export function secondsLeft(
  files: readonly string[],
  sizes: Readonly<Record<string, number>> = GAME_BYTES,
): number {
  const busy = line.busy + (running ? performance.now() - line.since : 0);
  const missing = files.filter((file) => !complete.has(file));
  if (!missing.length) return 0;
  const others = [...jobs.values()].filter((j) => j.running && !j.here);
  let bytes = 0;
  for (const file of new Set([...missing, ...others.map((j) => j.file)]))
    bytes += Math.max(0, (sizes[file] ?? 0) - (arrived.get(file) ?? 0));
  return bytes <= 0 ? 0 : line.bytes ? (bytes * busy) / line.bytes / 1000 : 60;
}
