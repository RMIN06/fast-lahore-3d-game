import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { defineConfig, loadEnv } from 'vite';
import type { Connect, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { GET as quran } from './api/quran';
import { stripNotes } from './scripts/strip-notes';
import { PACKED } from './src/world/packed';

/** What the game loads from public/, for src/world/warm-up.ts. */
const gameFiles = ['draco', 'world', 'navmesh'].flatMap((folder) =>
  readdirSync(`public/${folder}`, { recursive: true, withFileTypes: true })
    .filter(
      (f) =>
        f.isFile() &&
        // The licence, the decoder for old browsers and the bake's record.
        !['LICENSE.txt', 'draco_decoder.js', 'campus.json'].includes(f.name),
    )
    .map((f) =>
      `${f.parentPath}/${f.name}`
        .replaceAll('\\', '/')
        .replace(/^public\//, ''),
    ),
);

/** What the campus cannot start without comes first, then its fine detail, then the people. */
const turn = (file: string) =>
  file.startsWith('world/people/')
    ? 3
    : /-[nm]\.webp$/.test(file)
      ? 2
      : file.startsWith('draco/')
        ? 0
        : 1;
gameFiles.sort((a, b) => turn(a) - turn(b));

/** A mark of each file's content for its address (src/world/packed.ts). The decoder never changes and is loaded by its plain name. */
const marks = Object.fromEntries(
  gameFiles.map((file) => [
    file,
    file.startsWith('draco/')
      ? ''
      : createHash('sha256')
          .update(readFileSync(`public/${file}`))
          .digest('hex')
          .slice(0, 8),
  ]),
);

/** Writes the packed copies that src/world/packed.ts asks for. */
const pack: Plugin = {
  name: 'pack-game-files',
  apply: 'build',
  closeBundle() {
    for (const file of gameFiles.filter((f) => PACKED.test(f)))
      if (existsSync(`dist/${file}`))
        writeFileSync(
          `dist/${file}.gz`,
          gzipSync(readFileSync(`dist/${file}`), { level: 9 }),
        );
  },
};

/** The physics library carries its machine code as text; as a file of its own it is a third smaller and starts sooner. */
const physicsFile: Plugin = {
  name: 'physics-file',
  apply: 'build',
  transform(code, id) {
    if (!id.includes('rapier3d-compat')) return null;
    return {
      code: code.replace(
        /\w+\.toByteArray\("(AGFz[^"]+)"\)\.buffer/,
        (_, text: string) =>
          `fetch(import.meta.ROLLUP_FILE_URL_${this.emitFile({
            type: 'asset',
            name: 'physics.wasm',
            source: Buffer.from(text, 'base64'),
          })})`,
      ),
      map: null,
    };
  },
};

/** /api/quran on this computer: the same function that Vercel runs. */
const quranApi: Plugin = (() => {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    if (req.method !== 'GET' || !/^\/api\/quran(\?|$)/.test(req.url ?? ''))
      return next();
    void quran(new Request(new URL(req.url!, 'http://localhost'))).then(
      async (reply) => {
        res.statusCode = reply.status;
        reply.headers.forEach((value, name) => res.setHeader(name, value));
        res.end(await reply.text());
      },
      next,
    );
  };
  const start = (server: {
    config: { mode: string; root: string };
    middlewares: Connect.Server;
  }) => {
    // From .env.local, for this server only: it never reaches the game's code.
    const { UMMAH_API_KEY } = loadEnv(
      server.config.mode,
      server.config.root,
      'UMMAH_',
    );
    if (UMMAH_API_KEY) process.env.UMMAH_API_KEY ??= UMMAH_API_KEY;
    server.middlewares.use(serve);
  };
  return {
    name: 'quran-api',
    configureServer: start,
    configurePreviewServer: start,
  };
})();

/** The notes in data/ name private photos; players get the data without them. (The workers are built without these plugins; they read no data.) */
const privateNotes: Plugin = {
  name: 'private-notes',
  apply: 'build',
  enforce: 'pre', // while it is still JSON
  transform: (code, id) =>
    /\/data\/.*\.json$/.test(id) && !id.includes('/node_modules/')
      ? { code: stripNotes(code), map: null }
      : null,
};

export default defineConfig({
  plugins: [react(), pack, physicsFile, privateNotes, quranApi],
  define: { __GAME_FILES__: JSON.stringify(marks) },
  server: {
    // Test artefacts, private references and docs never reload the app
    // (a reload mid-run sent long e2e tests back to the title screen).
    watch: {
      ignored: [
        '**/test-results/**',
        '**/playwright-report/**',
        '**/reference/**',
        '**/docs/**',
      ],
    },
  },
});
