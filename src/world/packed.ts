// Big files that hosting does not compress by itself. The build writes a packed
// copy next to each (vite.config.ts); together they save about 2 MB.

/** Files with a packed copy: names as in public/. */
export const PACKED =
  /^(navmesh\/campus\.bin|world\/(block-[A-F]|courtyard|cafe|north|south|furniture|people\/clips)\.glb)$/;

/** The name to download: the packed copy where there is one and the browser can open it. */
export const servedName = (file: string): string =>
  import.meta.env.PROD &&
  typeof DecompressionStream !== 'undefined' &&
  PACKED.test(file)
    ? `${file}.gz`
    : file;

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
  return download(
    import.meta.env.BASE_URL + servedName(file),
    async (response) => {
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      return unpack(await response.arrayBuffer());
    },
  );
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
