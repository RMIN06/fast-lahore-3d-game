import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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

export default defineConfig({
  plugins: [react()],
  define: { __GAME_FILES__: JSON.stringify(gameFiles) },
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
