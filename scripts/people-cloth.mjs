// Clothes of the people: numbers and contact sheets (src/dev/people/cloth-tool.ts). Needs ffmpeg for the pictures.
//   node scripts/people-cloth.mjs count out.json [ids|all] [level]
//   node scripts/people-cloth.mjs sheet out.png ids "Walk 0.25;Pray bowing" 0,90,180 [cells per row] [marks] [level] [zoom]
// PRAYING=1: in socks and with the head covered. PEOPLE_DIR=<folder, from public/>: another set of files.
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { run } = await server.ssrLoadModule('/src/dev/people/cloth-tool.ts');
await run(process.argv.slice(2));
await server.close();
