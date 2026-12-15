import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { bridge } from './apex/bridge.js';

function connect(server) {
  server.middlewares.use(bridge());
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
