import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { bridge } from './apex/bridge.js';

function connect(server) {
  server.middlewares.use(bridge(fileURLToPath(new URL('./.runtime/pairings.json',import.meta.url))));
}

export default defineConfig({
  root: 'apex/web',
  build: {
    outDir: '../../dist', emptyOutDir: true,
    rollupOptions: {
      input: ['index.html', 'online.html'].map(file =>
        fileURLToPath(new URL('./apex/web/' + file, import.meta.url))),
    },
  },
  plugins: [{name:'apex-live', configureServer:connect, configurePreviewServer:connect}],
});
