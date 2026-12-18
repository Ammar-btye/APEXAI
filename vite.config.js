import { mailer } from './apex/verification.js';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { bridge } from './apex/bridge.js';
import { accounts, postgresAccounts } from './apex/accounts.js';
import { signingSecret } from './apex/database.js';

function connect(server) {
  // Neon writes to the project root, outside Vite's browser-facing web root.
  const root = fileURLToPath(new URL('.',import.meta.url));
  const env = loadEnv(server.config.mode,root,['DATABASE_URL','BETTER_AUTH_SECRET','RESEND_API_KEY','APEX_EMAIL_FROM']);
  const send = mailer(env);
  const users = env.DATABASE_URL
    ? postgresAccounts(env.DATABASE_URL,env.BETTER_AUTH_SECRET ||
        signingSecret(fileURLToPath(new URL('./.runtime/auth.secret',import.meta.url))),send)
    : accounts(fileURLToPath(new URL('./.runtime/accounts.sqlite',import.meta.url)),send);
  server.middlewares.use(bridge(fileURLToPath(new URL('./.runtime/pairings.json',import.meta.url)),users));
  server.httpServer?.once('close',users.close);
}

export default defineConfig({
  root: 'apex/web',
  server: {fs:{deny:['.env','.env.*','.neon','*.{crt,pem}','**/.git/**','**/.runtime/**','**/*.sqlite*']}},
  build: {
    outDir: '../../dist', emptyOutDir: true,
    rollupOptions: {
      input: ['index.html', 'online.html', 'features.html'].map(file =>
        fileURLToPath(new URL('./apex/web/' + file, import.meta.url))),
    },
  },
  plugins: [{name:'apex-live', configureServer:connect, configurePreviewServer:connect}],
});
