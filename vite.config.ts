/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './src/manifest.ts';

export default defineConfig({
  plugins: [crx({ manifest })],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
