import { mergeConfig } from 'vite';
import base from './vite.config';

// The same app without file watching or live reload, for measuring speed and
// taking screenshots while files are still being edited (npm run dev:frozen).
// Restart it to pick up changes.
export default mergeConfig(base, {
  cacheDir: 'node_modules/.vite-frozen',
  server: { port: 5180, strictPort: true, hmr: false, watch: null },
});
