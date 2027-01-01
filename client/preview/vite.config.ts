import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const here = path.resolve('client/preview');
const swap = (name: string, file: string) => ({ find: new RegExp(`^${name}$`), replacement: path.join(here, file) });

/** Builds the app as plain files with no server. Only the pieces below are swapped; all app code is the real code. */
export default defineConfig({
  root: here,
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'copy-database',
    closeBundle() {
      const from = path.resolve('node_modules/@electric-sql/pglite/dist'), to = path.resolve('dist/preview/db');
      mkdirSync(to, { recursive: true });
      // The bundler also adds its own copies, which are never used.
      for (const f of readdirSync(path.resolve('dist/preview/assets'))) if (/\.(wasm|data)$/.test(f)) rmSync(path.resolve('dist/preview/assets', f));
      cpSync(`${from}/pglite.wasm`, `${to}/pglite.wasm`); cpSync(`${from}/initdb.wasm`, `${to}/initdb.wasm`);
      cpSync(path.resolve('server/assets/NotoSansBengali.ttf'), path.resolve('dist/preview/bangla.ttf'));
      // The host does not serve unknown file types, so the start-up data travels as text.
      writeFileSync(`${to}/start.json`, JSON.stringify({ data: readFileSync(`${from}/pglite.data`).toString('base64') }));
    },
  }],
  resolve: { alias: [
    swap('express', 'express.ts'), swap('express-session', 'session.ts'), swap('connect-pg-simple', 'store.ts'), swap('pg', 'pg.ts'), swap('node:path', 'path.ts'), swap('node:crypto', 'crypto.ts'),
    { find: /^pdfkit$/, replacement: path.resolve('node_modules/pdfkit/js/pdfkit.standalone.js') }, { find: /^\.\/fonts$/, replacement: path.join(here, 'fonts.ts') },
    swap('helmet', 'nothing.ts'), swap('express-rate-limit', 'nothing.ts'), swap('dotenv/config', 'nothing.ts'),
    { find: /^(\.\/|\.\.\/)transport$/, replacement: path.join(here, 'transport.ts') },
  ] },
  define: { 'process.env': JSON.stringify({ HASH_ROUNDS: '4', DATABASE_URL: 'browser', SESSION_SECRET: 'browser', DEMO_MODE: 'true', DEMO_PASSWORD: 'Demo@12345' }) },
  build: { outDir: path.resolve('dist/preview'), emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 3000 },
});
