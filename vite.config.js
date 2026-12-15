import { defineConfig } from 'vite';

export default defineConfig({
  // ffmpeg.wasm starts its own worker; Vite must not pre-bundle it.
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
