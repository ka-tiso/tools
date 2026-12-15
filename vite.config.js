import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the same build works at a site's root (Vercel) or in a sub-folder (GitHub Pages).
  base: './',
  // ffmpeg.wasm starts its own worker; Vite must not pre-bundle it.
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
