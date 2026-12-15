// Copies the ffmpeg.wasm core into public/ so the app serves it itself (no CDN at runtime).
import { cpSync, existsSync, mkdirSync } from 'node:fs';
const src = 'node_modules/@ffmpeg/core/dist/esm';
const dest = 'public/ffmpeg';
if (existsSync(src)) {
  mkdirSync(dest, { recursive: true });
  for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) cpSync(`${src}/${f}`, `${dest}/${f}`);
  console.log('ffmpeg core copied to public/ffmpeg');
}
