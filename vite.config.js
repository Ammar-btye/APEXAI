import { defineConfig } from 'vite';
import { raceServer } from './server.js';

export default defineConfig({ plugins: [raceServer()] });
