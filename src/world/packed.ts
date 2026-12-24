// Big files that hosting does not compress by itself. The build writes a packed
// copy next to each (vite.config.ts); together they save about 2 MB.

/** Files with a packed copy: names as in public/. */
export const PACKED =
  /^(navmesh\/campus\.bin|world\/(block-[A-F]|courtyard|cafe|north|south|extras|cat|furniture|people\/(clips|socks|acts-\w+|veils))\.glb)$/;

/** The name to download: the packed copy where there is one and the browser can open it. */
export const servedName = (file: string): string =>
  import.meta.env.PROD &&
  typeof DecompressionStream !== 'undefined' &&
  PACKED.test(file)
    ? `${file}.gz`
    : file;

/**
 * Files of public/ that the game loads, in the order in which the title page fetches
 * them, each with a mark of its content (written by vite.config.ts).
 */
declare const __GAME_FILES__: Readonly<Record<string, string>> | undefined;
export const GAME_FILES =
  typeof __GAME_FILES__ === 'undefined' ? {} : __GAME_FILES__;

/**
 * The address of a file from public/. Online it ends in the mark of its content: after
 * an update the browser cannot mix stored old files with new ones, and it keeps those
 * that did not change. Everything that loads a file asks here, so each is fetched once.
 * @example loader.load(fileUrl('world/tex/brick-c.webp'));
 */
export const fileUrl = (
  file: string,
  marks: Readonly<Record<string, string>> = GAME_FILES,
): string => {
  const mark = import.meta.env.PROD && marks[file];
  return `${import.meta.env.BASE_URL}${servedName(file)}${mark ? `?v=${mark}` : ''}`;
};

/** Downloads and reads a file; when the line drops, once more a moment later. */
export async function download<T>(
  url: string,
  read: (response: Response) => Promise<T>,
  wait = 1200,
): Promise<T> {
  try {
    return await read(await fetch(url));
  } catch (error) {
    // fetch reports a broken connection as a TypeError; a wrong answer stays wrong.
    if (!(error instanceof TypeError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, wait));
    return read(await fetch(url));
  }
}

/**
 * Loads a file from public/, unpacked.
 * @example const model = await gltfLoader.parseAsync(await loadFile('world/north.glb'), '');
 */
export async function loadFile(file: string): Promise<ArrayBuffer> {
  return download(fileUrl(file), async (response) => {
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return unpack(await response.arrayBuffer());
  });
}

/** Opens gzip data; anything else (some servers unpack it on the way) comes back as it is. */
export async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (a !== 0x1f || b !== 0x8b) return data;
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
