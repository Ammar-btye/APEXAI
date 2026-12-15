import { defineConfig } from 'vite';
import { raceServer } from './server.js';

export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'apex/web/index.html'] } },
  plugins: [raceServer()],
});
