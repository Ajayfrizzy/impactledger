import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Forge serves Custom UI from an app-specific resource URL rather than the
  // origin root. Relative asset references are therefore required; root-based
  // `/assets/...` URLs resolve against Atlassian's host and leave the iframe
  // blank because its JavaScript never loads.
  base: './',
  plugins: [react()],
  // The Forge manifest already points at this directory. Vite emits both the
  // entry HTML and its fingerprinted assets here as one deployable resource.
  build: {
    outDir: 'build',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    restoreMocks: true,
  },
});
