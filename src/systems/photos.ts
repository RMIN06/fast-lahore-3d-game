// Pictures taken with the phone. They stay in this browser (IndexedDB) and
// never leave it. Small API, also for other parts of the game:
//
//   const off = onPhoto((photo) => …);        // every new picture
//   const seen = framed(photo, [x, y, z]);    // was this thing in it?
//   await photos(); await deletePhoto(id);

export interface PhotoInfo {
  id: string;
  /** Real time (ms since 1970), and the game's clock: "Mon 10:20". */
  at: number;
  clock: string;
  /** Name of the place, as on its sign. */
  place: string;
  /** The camera: where it was, where it looked (three.js angles), its lens. */
  eye: readonly [number, number, number];
  yaw: number;
  pitch: number;
  /** Height of the picture in degrees, and width / height. */
  fov: number;
  aspect: number;
  selfie: boolean;
  width: number;
  height: number;
  bytes: number;
}
export interface Photo extends PhotoInfo {
  /** JPEG, and a small copy for the album. */
  picture: Blob;
  small: Blob;
}

/** Enough for many walks, and well under what browsers allow. */
export const MOST_PHOTOS = 60,
  MOST_BYTES = 40e6;

/** Is there room for one more? Nothing is thrown away by itself. */
export const hasRoom = (
  album: readonly { bytes: number }[],
  bytes = 0,
): boolean =>
  album.length < MOST_PHOTOS &&
  album.reduce((sum, p) => sum + p.bytes, bytes) <= MOST_BYTES;

/**
 * Where a point lies in the picture: x and y from -1 to 1 (left to right,
 * bottom to top) and the distance in metres. Undefined when it is not in it.
 * Walls in between are not looked at.
 */
export function framed(
  photo: Pick<PhotoInfo, 'eye' | 'yaw' | 'pitch' | 'fov' | 'aspect'>,
  [px, py, pz]: readonly [number, number, number],
): { x: number; y: number; metres: number } | undefined {
  const dx = px - photo.eye[0],
    dy = py - photo.eye[1],
    dz = pz - photo.eye[2];
  const cy = Math.cos(photo.yaw),
    sy = Math.sin(photo.yaw);
  const right = dx * cy - dz * sy,
    level = -dx * sy - dz * cy;
  const cp = Math.cos(photo.pitch),
    sp = Math.sin(photo.pitch);
  const ahead = level * cp + dy * sp,
    up = dy * cp - level * sp;
  if (ahead < 0.05) return undefined;
  const half = Math.tan((photo.fov * Math.PI) / 360);
  const x = right / (ahead * half * photo.aspect),
    y = up / (ahead * half);
  return Math.abs(x) <= 1 && Math.abs(y) <= 1
    ? { x, y, metres: Math.hypot(dx, dy, dz) }
    : undefined;
}

// ---- keeping them ----

const DATABASE = 'fast-lahore.photos',
  STORE = 'photos';
/** Without IndexedDB (private windows, tests) they last until the page closes. */
const memory = new Map<string, Photo>();
let opened: Promise<IDBDatabase | undefined> | undefined;

function database(): Promise<IDBDatabase | undefined> {
  return (opened ??= new Promise((done) => {
    try {
      if (!globalThis.indexedDB) return done(undefined);
      const ask = indexedDB.open(DATABASE, 1);
      ask.onupgradeneeded = () =>
        ask.result.createObjectStore(STORE, { keyPath: 'id' });
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => done(undefined);
      ask.onblocked = () => done(undefined);
    } catch {
      done(undefined);
    }
  }));
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const db = await database();
  if (!db) return undefined;
  return new Promise((done, fail) => {
    const change = db.transaction(STORE, mode);
    const ask = work(change.objectStore(STORE));
    change.oncomplete = () => done(ask.result);
    change.onerror = change.onabort = () =>
      fail(change.error ?? new Error('The album could not be written'));
  });
}

type Listener = (photo: Photo) => void;
const taken = new Set<Listener>(),
  changed = new Set<() => void>();

/** Called with every new picture, whether or not the album had room for it. */
export function onPhoto(listener: Listener): () => void {
  taken.add(listener);
  return () => void taken.delete(listener);
}
/** Called when the album has changed. */
export function onAlbum(listener: () => void): () => void {
  changed.add(listener);
  return () => void changed.delete(listener);
}

/** The album, newest first. */
export async function photos(): Promise<Photo[]> {
  const kept = await run<Photo[]>('readonly', (s) => s.getAll()).catch(
    () => undefined,
  );
  return [...(kept ?? []), ...memory.values()].sort((a, b) => b.at - a.at);
}

/** Keeps a new picture. False when the album is full or cannot be written. */
export async function addPhoto(photo: Photo): Promise<boolean> {
  for (const l of taken) l(photo);
  if (!hasRoom(await photos(), photo.bytes)) return false;
  try {
    if (await database()) await run('readwrite', (s) => s.put(photo));
    else memory.set(photo.id, photo);
  } catch {
    return false; // the disk is full
  }
  for (const l of changed) l();
  return true;
}

export async function deletePhoto(id: string): Promise<void> {
  memory.delete(id);
  await run('readwrite', (s) => s.delete(id)).catch(() => undefined);
  for (const l of changed) l();
}

/** "campus-love-garden-mon-1020.jpg" */
export const fileName = (p: Pick<PhotoInfo, 'place' | 'clock'>): string =>
  `campus-${`${p.place} ${p.clock.replace(':', '')}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.jpg`;
