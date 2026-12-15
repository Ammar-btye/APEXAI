import { defineConfig } from 'vite';
import { bridge } from './apex/bridge.js';

function connect(server) {
  server.middlewares.use(bridge());
}

export default defineConfig({
  root: 'apex/web',
  build: { outDir: '../../dist', emptyOutDir: true },
  plugins: [{name:'apex-live', configureServer:connect, configurePreviewServer:connect}],
});
