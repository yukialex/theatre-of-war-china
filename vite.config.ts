/// <reference types="vitest" />
import { defineConfig } from 'vite';

// Served from https://<user>.github.io/theatre-of-war-china/
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0 },
  // `npm run selfplay` runs long computer-only games; the normal test run leaves them out
  test: { include: process.env.SELFPLAY ? ['tools/*.test.ts'] : ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
