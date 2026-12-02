import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@forge\/bridge$/,
        replacement: fileURLToPath(new URL('./bridge.ts', import.meta.url)),
      },
    ],
  },
  server: { host: '127.0.0.1', strictPort: true },
  build: { outDir: 'harness-build', emptyOutDir: true },
});
