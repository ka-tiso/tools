// Video → AI pack: analyse a video in 1-second chunks, pick frames adaptively, and package them.
import { zipSync } from 'fflate';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Cancelled, fmtTime } from '../ui.js';

const ANALYSIS_W = 64;
export const DETAIL = [
  { label: 'Light', calmGap: 12, actionRate: 2 },
  { label: 'Balanced', calmGap: 8, actionRate: 4 },
  { label: 'Detailed', calmGap: 5, actionRate: 8 },
  { label: 'High', calmGap: 3, actionRate: 15 },
  { label: 'Every frame in action', calmGap: 2, actionRate: Infinity },
];

export function openVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.crossOrigin = 'anonymous';
    // Some browsers read a video's details but can't decode its picture (e.g. HEVC, or
    // H.264 without the codec). No error fires then, so check for a picture and set a time limit.
    let settled = false;
    const fail = () => { if (settled) return; settled = true; clearTimeout(timer); URL.revokeObjectURL(url); video.removeAttribute('src'); reject(new Error('unsupported')); };
    const timer = setTimeout(fail, 15000);
    video.onloadedmetadata = () => { if (!video.videoWidth) fail(); };
    video.onloadeddata = () => {
      if (settled) return;
      if (!video.videoWidth || !isFinite(video.duration)) { fail(); return; }
      settled = true; clearTimeout(timer);
      resolve({ video, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight });
    };
    video.onerror = fail;
    video.src = url;
  });
}

function seek(video, t) {
  const target = Math.max(0, Math.min(t, video.duration - 0.001));
  if (Math.abs(video.currentTime - target) < 1e-4 && video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { video.removeEventListener('seeked', done); clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, 4000);
    video.addEventListener('seeked', done);
    video.currentTime = target;
  });
}

/** Browsers do not expose frame rate, so measure it from a short muted playback. */
export async function estimateFps(video) {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return 30;
  const times = [];
  try {
    await new Promise((resolve) => {
      let n = 0;
      const cb = (_now, meta) => { times.push(meta.mediaTime); if (++n < 12) video.requestVideoFrameCallback(cb); else resolve(); };
      video.requestVideoFrameCallback(cb);
      video.play().catch(resolve);
      setTimeout(resolve, 1500);
    });
  } finally { video.pause(); }
  const deltas = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 0.004);
  if (!deltas.length) return 30;
  deltas.sort((a, b) => a - b);
  const fps = 1 / deltas[Math.floor(deltas.length / 2)];
  return Math.min(120, Math.max(10, Math.round(fps)));
}

/**
 * Pass 1 — read the whole video at low resolution.
 * Motion is the share of pixels that changed, so a still background counts for nothing.
 */
export async function analyse(info, { onProgress, signal }) {
  const { video, duration, width, height } = info;
  const fps = await estimateFps(video);
  const step = Math.max(0.25, duration / 2400);
  const w = ANALYSIS_W, hh = Math.max(8, Math.round(ANALYSIS_W * height / width));
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let prev = null, prevHist = null;
  const samples = [];
  for (let t = 0; t < duration; t += step) {
    if (signal?.aborted) throw new Cancelled();
    await seek(video, t);
    ctx.drawImage(video, 0, 0, w, hh);
    const d = ctx.getImageData(0, 0, w, hh).data;
    const gray = new Uint8Array(w * hh), hist = new Float32Array(32);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const g = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; gray[j] = g; hist[g >> 3]++; }
    for (let k = 0; k < 32; k++) hist[k] /= gray.length;
    let changed = 0, histDiff = 0;
    if (prev) {
      for (let j = 0; j < gray.length; j++) if (Math.abs(gray[j] - prev[j]) > 14) changed++;
      for (let k = 0; k < 32; k++) histDiff += Math.abs(hist[k] - prevHist[k]);
      histDiff /= 2;
    }
    samples.push({ t, motion: prev ? changed / gray.length : 0, histDiff });
    prev = gray; prevHist = hist;
    onProgress?.(Math.min(1, t / duration));
  }
  // 1-second chunks
  const chunks = [];
  for (let s = 0; s < Math.ceil(duration); s++) {
    const inChunk = samples.filter((x) => x.t >= s && x.t < s + 1 && x.t > 0);
    chunks.push({ s, motion: inChunk.length ? inChunk.reduce((a, x) => a + x.motion, 0) / inChunk.length : 0 });
  }
  const cuts = samples.filter((x) => x.histDiff > 0.35 && x.motion > 0.35).map((x) => x.t);
  const sorted = chunks.map((x) => x.motion).sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const lo = 0.02, hi = Math.max(0.15, p90);
  for (const ch of chunks) ch.intensity = Math.max(0, Math.min(1, (ch.motion - lo) / (hi - lo)));
  return { fps, step, chunks, cuts, duration, width, height };
}

/** Pass 2 — decide which moments to keep. */
export function plan(an, { detail = 2, maxFrames = 600 }) {
  const d = DETAIL[detail];
  const actionRate = Math.min(an.fps, d.actionRate);
  const rateFor = (ch, k) => (1 / d.calmGap) + Math.pow(ch.intensity, 1.5) * (actionRate - 1 / d.calmGap) * k;
  const build = (k) => {
    const out = [{ t: 0, tag: 'start' }];
    let acc = 0;
    for (const ch of an.chunks) {
      const len = Math.min(1, an.duration - ch.s);
      acc += rateFor(ch, k) * len;
      const n = Math.floor(acc);
      acc -= n;
      for (let i = 0; i < n; i++) out.push({ t: ch.s + ((i + 0.5) / n) * len, tag: ch.intensity > 0.5 ? 'action' : 'calm' });
    }
    for (const c of an.cuts) out.push({ t: Math.min(an.duration - 0.05, c + 0.04), tag: 'cut' });
    out.sort((a, b) => a.t - b.t);
    const minGap = 0.6 / an.fps;
    return out.filter((f, i) => i === 0 || f.tag === 'cut' || f.t - out[i - 1].t >= minGap);
  };
  let k = 1, frames = build(k);
  for (let i = 0; i < 12 && frames.length > maxFrames; i++) { k *= (maxFrames / frames.length) * 0.97; frames = build(k); }
  if (frames.length > maxFrames) frames = frames.filter((_, i) => i % Math.ceil(frames.length / maxFrames) === 0);
  return frames;
}

/** Pass 3 — grab the chosen frames at full quality (max 1280 px wide). Reuses frames already in `cache`. */
export async function extract(info, times, { cache, onProgress, signal }) {
  const { video, width, height } = info;
  const k = Math.min(1, 1280 / width);
  const c = document.createElement('canvas'); c.width = Math.round(width * k); c.height = Math.round(height * k);
  const ctx = c.getContext('2d');
  const out = [];
  let i = 0;
  for (const f of times) {
    if (signal?.aborted) throw new Cancelled();
    const key = f.t.toFixed(3);
    let hit = cache.get(key);
    if (!hit) {
      await seek(video, f.t);
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      hit = { t: f.t, blob, url: URL.createObjectURL(blob), w: c.width, h: c.height };
      cache.set(key, hit);
    }
    out.push({ ...hit, tag: f.tag });
    onProgress?.(++i / times.length);
  }
  return out;
}

async function blobToImage(blob) { return createImageBitmap(blob); }

/** 12 frames per image with timestamps printed on, in time order. */
export async function contactSheets(frames, { name, onProgress, signal }) {
  const per = 12, cols = 4, gut = 10, head = 64;
  const aspect = frames[0].w / frames[0].h;
  const cw = aspect >= 1 ? 480 : 300, ch = Math.round(cw / aspect);
  const sheets = [];
  const total = Math.ceil(frames.length / per);
  for (let s = 0; s < total; s++) {
    if (signal?.aborted) throw new Cancelled();
    const group = frames.slice(s * per, s * per + per);
    const rows = Math.ceil(group.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cw + (cols + 1) * gut; c.height = head + rows * (ch + gut) + gut;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#ffffff'; ctx.font = '600 24px Inter, Arial, sans-serif'; ctx.textBaseline = 'middle';
    ctx.fillText(`${name} — sheet ${s + 1} of ${total} — ${fmtTime(group[0].t, 1)} to ${fmtTime(group[group.length - 1].t, 1)}`, gut + 4, head / 2);
    for (let i = 0; i < group.length; i++) {
      const f = group[i];
      const x = gut + (i % cols) * (cw + gut), y = head + Math.floor(i / cols) * (ch + gut);
      const bmp = await blobToImage(f.blob);
      ctx.drawImage(bmp, x, y, cw, ch); bmp.close?.();
      const label = fmtTime(f.t, 1) + (f.tag === 'cut' ? '  CUT' : f.tag === 'action' ? '  FAST' : '');
      ctx.font = '700 22px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(x + 6, y + ch - 38, tw + 16, 32);
      ctx.fillStyle = f.tag === 'cut' ? '#ffb020' : '#ffffff'; ctx.fillText(label, x + 14, y + ch - 22);
      ctx.fillStyle = '#ffffff'; ctx.font = '600 16px Inter, Arial, sans-serif';
      ctx.fillText(String(s * per + i + 1), x + cw - 30, y + 18);
    }
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    sheets.push({ blob, from: group[0].t, to: group[group.length - 1].t });
    onProgress?.((s + 1) / total);
  }
  return sheets;
}

export function busyStretches(an) {
  const out = [];
  let start = null;
  an.chunks.forEach((ch, i) => {
    const busy = ch.intensity > 0.5;
    if (busy && start == null) start = ch.s;
    if ((!busy || i === an.chunks.length - 1) && start != null) { out.push([start, busy ? ch.s + 1 : ch.s]); start = null; }
  });
  return out;
}

export function promptText({ name, an, frames, detail, format }) {
  const d = DETAIL[detail];
  const cuts = an.cuts.slice(0, 40).map((t) => fmtTime(t, 1));
  const busy = busyStretches(an).slice(0, 20).map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`);
  const how = format === 'zip'
    ? 'Each image file is one frame; its timestamp in seconds is in the file name, and manifest.json lists every frame.'
    : 'Each contact sheet shows up to 12 frames in time order, left to right, top to bottom. The timestamp (minutes:seconds) is printed on every frame. FAST marks fast-moving moments and CUT marks the first frame after a scene change.';
  return [
    'I\'m sharing frames from a video so you can understand what happens in it.',
    '',
    `Video: ${name} — ${fmtTime(an.duration)} long, ${an.width}×${an.height}, about ${an.fps} fps.`,
    `How the frames were picked: the video was analysed in 1-second chunks. Calm stretches are sampled about once every ${d.calmGap} seconds; fast-moving stretches get up to ${Math.min(an.fps, d.actionRate)} frames per second; the first frame after every scene cut is always included. ${frames.length} frames in total.`,
    `How to read them: ${how}`,
    cuts.length ? `Scene cuts at: ${cuts.join(', ')}${an.cuts.length > 40 ? ', …' : ''}.` : 'No hard scene cuts were detected.',
    busy.length ? `Busiest moments: ${busy.join(', ')}.` : 'There are no especially fast-moving stretches.',
    'The pack contains no audio.',
    '',
    'My question: [write your question here]',
  ].join('\n');
}

const winAnsi = (s) => s.replace(/[→]/g, '->').replace(/[–—]/g, '-').replace(/×/g, 'x').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x20-\x7E\n]/g, '?');

export async function storyboardPdf(sheets, { prompt, title }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([842, 595]);
  page.drawText(winAnsi(title), { x: 40, y: 545, size: 20, font: bold, color: rgb(0, 0, 0) });
  let y = 510;
  for (const para of winAnsi(prompt).split('\n')) {
    const words = para.split(' '); let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize(test, 11) > 762) { page.drawText(line, { x: 40, y, size: 11, font }); y -= 16; line = w; }
      else line = test;
    }
    page.drawText(line, { x: 40, y, size: 11, font }); y -= 16;
    if (y < 40) break;
  }
  for (const s of sheets) {
    const img = await pdf.embedJpg(new Uint8Array(await s.blob.arrayBuffer()));
    const k = Math.min(802 / img.width, 555 / img.height);
    const p = pdf.addPage([842, 595]);
    p.drawImage(img, { x: (842 - img.width * k) / 2, y: (595 - img.height * k) / 2, width: img.width * k, height: img.height * k });
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}

export async function zipPack({ frames, sheets, prompt, manifest }) {
  const files = {};
  const enc = new TextEncoder();
  for (const f of frames) files[`frames/frame_${String(frames.indexOf(f) + 1).padStart(4, '0')}_t${f.t.toFixed(3)}s.jpg`] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }];
  for (let i = 0; i < sheets.length; i++) files[`contact-sheets/sheet_${String(i + 1).padStart(3, '0')}.jpg`] = [new Uint8Array(await sheets[i].blob.arrayBuffer()), { level: 0 }];
  files['prompt.txt'] = enc.encode(prompt);
  files['manifest.json'] = enc.encode(JSON.stringify(manifest, null, 2));
  return new Blob([zipSync(files)], { type: 'application/zip' });
}

export async function sheetsZip(sheets, prompt) {
  const files = { 'prompt.txt': new TextEncoder().encode(prompt) };
  for (let i = 0; i < sheets.length; i++) files[`sheet_${String(i + 1).padStart(3, '0')}.jpg`] = [new Uint8Array(await sheets[i].blob.arrayBuffer()), { level: 0 }];
  return new Blob([zipSync(files)], { type: 'application/zip' });
}
