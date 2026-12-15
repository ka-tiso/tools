// Real file conversions that run in the browser, plus an optional server for Office files.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { zipSync } from 'fflate';
import { extOf, baseName, Cancelled } from '../ui.js';

const OFFICE_API = (import.meta.env.VITE_OFFICE_API || '').replace(/\/$/, '');

/* ---------- what can become what ---------- */
const IMG_IN = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'svg', 'ico', 'heic', 'heif', 'tif', 'tiff'];
const AUDIO_IN = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'wma', 'aiff', 'aif'];
const VIDEO_IN = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'wmv', 'flv', '3gp', 'mpg', 'mpeg', 'ogv'];
const OFFICE_IN = ['pptx', 'ppt', 'xlsx', 'xls', 'doc', 'odt', 'odp', 'ods', 'rtf', 'pps', 'ppsx'];

export function categoryOf(file) {
  const e = extOf(file.name);
  if (IMG_IN.includes(e) || (file.type.startsWith('image/') && !e)) return 'image';
  if (e === 'pdf') return 'pdf';
  if (e === 'docx') return 'docx';
  if (e === 'md' || e === 'markdown') return 'md';
  if (e === 'txt' || e === 'log' || file.type === 'text/plain') return 'txt';
  if (e === 'html' || e === 'htm') return 'html';
  if (e === 'csv' || e === 'tsv') return 'csv';
  if (e === 'json') return 'json';
  if (AUDIO_IN.includes(e) || file.type.startsWith('audio/')) return 'audio';
  if (VIDEO_IN.includes(e) || file.type.startsWith('video/')) return 'video';
  if (OFFICE_IN.includes(e)) return 'office';
  return null;
}

const T = (ext, label, quality, group, note) => ({ ext, label, quality, group, note });
export function targetsFor(cat, file) {
  const e = extOf(file.name).replace('jpeg', 'jpg');
  const office = (note) => T('pdf', 'PDF', OFFICE_API ? 'great' : 'needs server', 'Documents', OFFICE_API ? 'Exact layout, made on the converter server' : note);
  const list = {
    image: [T('png', 'PNG', 'great', 'Images'), T('jpg', 'JPG', 'great', 'Images'), T('webp', 'WEBP', 'great', 'Images'), T('ico', 'ICO', 'good', 'Images', 'App/website icon, 256 px'), T('pdf', 'PDF', 'great', 'Documents')],
    pdf: [T('png', 'PNG', 'great', 'Images', 'One image per page'), T('jpg', 'JPG', 'great', 'Images', 'One image per page'), T('txt', 'TXT', 'good', 'Documents', 'Text only — scanned pages have none')],
    docx: [T('html', 'HTML', 'good', 'Documents'), T('md', 'MD', 'good', 'Documents'), T('txt', 'TXT', 'great', 'Documents'),
      OFFICE_API ? office() : T('pdf', 'PDF', 'basic', 'Documents', 'Text and headings only — no images or tables layout')],
    md: [T('html', 'HTML', 'great', 'Documents'), T('pdf', 'PDF', 'basic', 'Documents', 'Text and headings only'), T('txt', 'TXT', 'great', 'Documents')],
    txt: [T('pdf', 'PDF', 'good', 'Documents'), T('html', 'HTML', 'great', 'Documents'), T('md', 'MD', 'great', 'Documents')],
    html: [T('txt', 'TXT', 'good', 'Documents'), T('md', 'MD', 'good', 'Documents'), T('pdf', 'PDF', 'basic', 'Documents', 'Text and headings only')],
    csv: [T('json', 'JSON', 'great', 'Data'), T(e === 'tsv' ? 'csv' : 'tsv', e === 'tsv' ? 'CSV' : 'TSV', 'great', 'Data'), T('html', 'HTML table', 'great', 'Data')],
    json: [T('csv', 'CSV', 'good', 'Data', 'Works for a list of records')],
    audio: [T('mp3', 'MP3', 'great', 'Audio'), T('wav', 'WAV', 'great', 'Audio'), T('m4a', 'M4A', 'great', 'Audio'), T('ogg', 'OGG', 'great', 'Audio'), T('flac', 'FLAC', 'great', 'Audio')],
    video: [T('mp4', 'MP4', 'great', 'Video', 'Plays everywhere'), T('webm', 'WEBM', 'good', 'Video', 'Slow to make in a browser'), T('gif', 'GIF', 'good', 'Video', 'First 15 s, 480 px wide'),
      T('mp3', 'MP3', 'great', 'Audio', 'Just the sound'), T('wav', 'WAV', 'great', 'Audio', 'Just the sound')],
    office: [office('Office files need the converter server (LibreOffice) — it isn’t switched on for this site yet')],
  }[cat] || [];
  // MP4 → MP4 is allowed: re-encoding fixes phone videos (e.g. HEVC) that a browser won't play.
  return list.filter((t) => t.ext !== e || cat === 'office' || (cat === 'video' && t.ext === 'mp4'))
    .map((t) => (cat === 'video' && t.ext === e ? { ...t, label: 'MP4', note: 'Re-encode — fixes videos that won’t play' } : t));
}

/* ---------- helpers ---------- */
const readText = (f) => f.text();
const blob = (data, type) => new Blob([data], { type });
const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const htmlDoc = (title, bodyHtml) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#111}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}img{max-width:100%}</style></head><body>\n${bodyHtml}\n</body></html>`;

async function decodeImage(file) {
  if (extOf(file.name) === 'svg' || file.type === 'image/svg+xml') {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const w = img.naturalWidth || 1024, hh = img.naturalHeight || 1024, k = Math.max(1, 1024 / Math.max(w, hh));
      const c = new OffscreenCanvas(Math.round(w * k), Math.round(hh * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.transferToImageBitmap();
    } finally { URL.revokeObjectURL(url); }
  }
  try { return await createImageBitmap(file); }
  catch {
    const e = extOf(file.name);
    if (e === 'heic' || e === 'heif') throw new Error('This browser can’t open HEIC photos. Safari on iPhone or Mac can — or set your iPhone camera to “Most Compatible”.');
    if (e === 'tif' || e === 'tiff') throw new Error('This browser can’t open TIFF images. Safari can.');
    throw new Error('This image could not be read.');
  }
}
function canvasFrom(bmp, { bg } = {}) {
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(bmp, 0, 0);
  return c;
}
async function pngToIco(bmp) {
  const size = Math.min(256, Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(size, size);
  const k = Math.min(size / bmp.width, size / bmp.height);
  c.getContext('2d').drawImage(bmp, (size - bmp.width * k) / 2, (size - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  const png = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  const head = new DataView(new ArrayBuffer(22));
  head.setUint16(2, 1, true); head.setUint16(4, 1, true);
  head.setUint8(6, size === 256 ? 0 : size); head.setUint8(7, size === 256 ? 0 : size);
  head.setUint16(10, 1, true); head.setUint16(12, 32, true); head.setUint32(14, png.length, true); head.setUint32(18, 22, true);
  return blob([new Uint8Array(head.buffer), png], 'image/x-icon');
}

/* PDF text writer for simple documents (headings, paragraphs, lists). */
const winAnsi = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/•/g, '-').replace(/→/g, '->').replace(/ /g, ' ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
async function blocksToPdf(blocks, title) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold), mono = await pdf.embedFont(StandardFonts.Courier);
  const W = 595, H = 842, M = 56;
  let page = pdf.addPage([W, H]), y = H - M;
  const line = (text, f, size, indent = 0) => {
    const words = winAnsi(text).split(/\s+/); let cur = '';
    const flush = () => { if (y < M + size) { page = pdf.addPage([W, H]); y = H - M; } page.drawText(cur, { x: M + indent, y: y - size, size, font: f, color: rgb(0.07, 0.07, 0.07) }); y -= size * 1.45; cur = ''; };
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (f.widthOfTextAtSize(t, size) > W - M * 2 - indent && cur) { flush(); cur = w; } else cur = t; }
    if (cur) flush();
  };
  for (const b of blocks) {
    if (b.type === 'h') { y -= 6; line(b.text, bold, [0, 22, 18, 15, 13, 12, 12][b.level] || 13); y -= 2; }
    else if (b.type === 'li') line('-  ' + b.text, font, 11, 14);
    else if (b.type === 'pre') { for (const l of b.text.split('\n')) line(l || ' ', mono, 9.5); y -= 4; }
    else if (b.text.trim()) { line(b.text, font, 11); y -= 5; }
  }
  return blob(await pdf.save(), 'application/pdf');
}
function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  const walk = (el) => {
    for (const n of el.children) {
      const tag = n.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) out.push({ type: 'h', level: +tag[1], text: n.textContent });
      else if (tag === 'li') out.push({ type: 'li', text: n.textContent });
      else if (tag === 'pre') out.push({ type: 'pre', text: n.textContent });
      else if (['p', 'blockquote', 'td', 'th', 'dt', 'dd', 'figcaption'].includes(tag)) out.push({ type: 'p', text: n.textContent });
      else if (n.children.length) walk(n);
      else if (n.textContent.trim()) out.push({ type: 'p', text: n.textContent });
    }
  };
  walk(doc.body);
  return out;
}
function htmlToMd(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const inline = (n) => [...n.childNodes].map((c) => {
    if (c.nodeType === 3) return c.textContent.replace(/\s+/g, ' ');
    const t = c.tagName?.toLowerCase();
    if (t === 'strong' || t === 'b') return `**${inline(c)}**`;
    if (t === 'em' || t === 'i') return `*${inline(c)}*`;
    if (t === 'code') return '`' + c.textContent + '`';
    if (t === 'a') return `[${inline(c)}](${c.getAttribute('href') || ''})`;
    if (t === 'br') return '  \n';
    if (t === 'img') return `![${c.getAttribute('alt') || ''}](${(c.getAttribute('src') || '').startsWith('data:') ? 'image' : c.getAttribute('src')})`;
    return inline(c);
  }).join('');
  const block = (el, depth = 0) => [...el.children].map((n) => {
    const t = n.tagName.toLowerCase();
    if (/^h[1-6]$/.test(t)) return '#'.repeat(+t[1]) + ' ' + inline(n).trim();
    if (t === 'p') return inline(n).trim();
    if (t === 'pre') return '```\n' + n.textContent + '\n```';
    if (t === 'blockquote') return block(n).split('\n').map((l) => '> ' + l).join('\n');
    if (t === 'ul' || t === 'ol') return [...n.children].map((li, i) => '  '.repeat(depth) + (t === 'ol' ? `${i + 1}. ` : '- ') + inline(li).trim()).join('\n');
    if (t === 'table') return [...n.querySelectorAll('tr')].map((tr, i) => { const cells = [...tr.children].map((c) => inline(c).trim().replace(/\|/g, '\\|')); return '| ' + cells.join(' | ') + ' |' + (i === 0 ? '\n|' + cells.map(() => ' --- |').join('') : ''); }).join('\n');
    if (t === 'hr') return '---';
    return n.children.length ? block(n, depth) : inline(n).trim();
  }).filter(Boolean).join('\n\n');
  return block(doc.body) + '\n';
}
function parseCsv(text, delim) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}
const csvCell = (v, d) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /["\n\r]/.test(s) || s.includes(d) ? '"' + s.replace(/"/g, '""') + '"' : s; };

let pdfjs;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs;
}
export async function renderPdfPages(data, { scale = 2, type = 'image/png', maxPages = Infinity, onProgress, signal } = {}) {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ data }).promise;
  const out = [];
  const n = Math.min(doc.numPages, maxPages);
  for (let i = 1; i <= n; i++) {
    if (signal?.aborted) throw new Cancelled();
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    await page.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
    out.push(await new Promise((r) => c.toBlob(r, type, 0.9)));
    onProgress?.(i / n);
  }
  return { pages: out, total: doc.numPages };
}

/* ---------- ffmpeg.wasm (loaded only when needed, ~30 MB) ---------- */
let ffmpegP;
async function getFfmpeg(onStatus) {
  if (!ffmpegP) {
    ffmpegP = (async () => {
      onStatus?.('Loading the audio/video engine (about 30 MB, once)…');
      const { FFmpeg } = await import('@ffmpeg/ffmpeg');
      const ff = new FFmpeg();
      await ff.load({ coreURL: new URL(import.meta.env.BASE_URL + 'ffmpeg/ffmpeg-core.js', document.baseURI).href, wasmURL: new URL(import.meta.env.BASE_URL + 'ffmpeg/ffmpeg-core.wasm', document.baseURI).href });
      return ff;
    })();
    ffmpegP.catch(() => { ffmpegP = null; });
  }
  return ffmpegP;
}
const FF_ARGS = {
  mp3: ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'], wav: ['-vn', '-c:a', 'pcm_s16le'], m4a: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
  ogg: ['-vn', '-c:a', 'libvorbis', '-q:a', '5'], flac: ['-vn', '-c:a', 'flac'],
  mp4: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'],
  webm: ['-c:v', 'libvpx', '-b:v', '1.5M', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libvorbis'],
  gif: ['-t', '15', '-vf', 'fps=10,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0'],
};
const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif' };
async function viaFfmpeg(file, to, { onProgress, onStatus, signal }) {
  if (file.size > 1.5e9) throw new Error('This file is over 1.5 GB — too big to convert inside a browser tab.');
  const ff = await getFfmpeg(onStatus);
  onStatus?.('Converting…');
  const inName = 'in.' + (extOf(file.name) || 'bin'), outName = 'out.' + to;
  const prog = ({ progress }) => onProgress?.(Math.max(0, Math.min(1, progress)));
  ff.on('progress', prog);
  const abort = () => ff.terminate();
  signal?.addEventListener('abort', abort);
  try {
    await ff.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
    const code = await ff.exec(['-i', inName, ...FF_ARGS[to], outName]);
    if (signal?.aborted) throw new Cancelled();
    if (code !== 0) throw new Error('The audio/video engine could not convert this file.');
    const data = await ff.readFile(outName);
    return blob(data, MIME[to]);
  } catch (e) {
    if (signal?.aborted) { ffmpegP = null; throw new Cancelled(); }
    throw e;
  } finally {
    ff.off('progress', prog);
    signal?.removeEventListener('abort', abort);
    if (!signal?.aborted) { try { await ff.deleteFile(inName); } catch { /* ignore */ } try { await ff.deleteFile(outName); } catch { /* ignore */ } }
  }
}

async function viaServer(file, to, { onStatus, signal }) {
  if (!OFFICE_API) throw new Error('The converter server isn’t set up for this site yet, so Office files can’t be converted here.');
  onStatus?.('Uploading to the converter server…');
  const res = await fetch(`${OFFICE_API}/api/convert?to=${to}&ext=${encodeURIComponent(extOf(file.name))}`, { method: 'POST', body: file, signal, headers: { 'Content-Type': 'application/octet-stream' } });
  if (!res.ok) throw new Error((await res.text().catch(() => '')) || 'The converter server could not convert this file.');
  return res.blob();
}

/* ---------- main entry ---------- */
export async function convert(file, cat, to, opts = {}) {
  const base = baseName(file.name);
  const named = (b, ext = to) => ({ blob: b, name: `${base}.${ext}` });
  switch (cat) {
    case 'image': {
      const bmp = await decodeImage(file);
      if (to === 'ico') return named(await pngToIco(bmp));
      if (to === 'pdf') {
        const jpg = await canvasFrom(bmp, { bg: '#fff' }).convertToBlob({ type: 'image/jpeg', quality: 0.92 });
        const pdf = await PDFDocument.create(); const img = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
        pdf.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        return named(blob(await pdf.save(), 'application/pdf'));
      }
      const type = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[to];
      const out = await canvasFrom(bmp, { bg: to === 'jpg' ? '#fff' : null }).convertToBlob({ type, quality: 0.92 });
      if (out.type !== type) throw new Error(`This browser can’t save ${to.toUpperCase()} images.`);
      return named(out);
    }
    case 'pdf': {
      const data = new Uint8Array(await file.arrayBuffer());
      if (to === 'txt') {
        const lib = await loadPdfjs(); const doc = await lib.getDocument({ data }).promise; let text = '';
        for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); text += tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n\n'; opts.onProgress?.(i / doc.numPages); }
        if (!text.trim()) throw new Error('This PDF has no text in it — it is probably scanned pictures of pages.');
        return named(blob(text, 'text/plain;charset=utf-8'));
      }
      const type = to === 'jpg' ? 'image/jpeg' : 'image/png';
      const { pages } = await renderPdfPages(data, { type, onProgress: opts.onProgress, signal: opts.signal });
      if (pages.length === 1) return named(pages[0]);
      const files = {};
      for (let i = 0; i < pages.length; i++) files[`${base}-page-${String(i + 1).padStart(3, '0')}.${to}`] = [new Uint8Array(await pages[i].arrayBuffer()), { level: 0 }];
      return { blob: blob(zipSync(files), 'application/zip'), name: `${base}-${to}-pages.zip`, pages };
    }
    case 'docx': {
      if (to === 'pdf' && OFFICE_API) return named(await viaServer(file, 'pdf', opts));
      const mammoth = (await import('mammoth')).default;
      const arrayBuffer = await file.arrayBuffer();
      if (to === 'txt') return named(blob((await mammoth.extractRawText({ arrayBuffer })).value, 'text/plain;charset=utf-8'));
      const html = (await mammoth.convertToHtml({ arrayBuffer })).value;
      if (to === 'html') return named(blob(htmlDoc(base, html), 'text/html;charset=utf-8'));
      if (to === 'md') return named(blob(htmlToMd(html), 'text/markdown;charset=utf-8'));
      return named(await blocksToPdf(htmlToBlocks(html), base));
    }
    case 'md': {
      const { marked } = await import('marked');
      const html = await marked.parse(await readText(file));
      if (to === 'html') return named(blob(htmlDoc(base, html), 'text/html;charset=utf-8'));
      if (to === 'txt') return named(blob(new DOMParser().parseFromString(html, 'text/html').body.innerText || new DOMParser().parseFromString(html, 'text/html').body.textContent, 'text/plain;charset=utf-8'));
      return named(await blocksToPdf(htmlToBlocks(html), base));
    }
    case 'txt': {
      const text = await readText(file);
      if (to === 'md') return named(blob(text, 'text/markdown;charset=utf-8'));
      if (to === 'html') return named(blob(htmlDoc(base, text.split(/\n{2,}/).map((p) => `<p>${escHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')), 'text/html;charset=utf-8'));
      return named(await blocksToPdf(text.split(/\n{2,}/).map((p) => ({ type: 'p', text: p })), base));
    }
    case 'html': {
      const html = await readText(file);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
      if (to === 'txt') return named(blob(doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim(), 'text/plain;charset=utf-8'));
      if (to === 'md') return named(blob(htmlToMd(doc.body.innerHTML), 'text/markdown;charset=utf-8'));
      return named(await blocksToPdf(htmlToBlocks(doc.body.innerHTML), base));
    }
    case 'csv': {
      const text = await readText(file);
      const delim = extOf(file.name) === 'tsv' || (!text.includes(',') && text.includes('\t')) ? '\t' : ',';
      const rows = parseCsv(text, delim);
      if (to === 'json') { const [head, ...rest] = rows; return named(blob(JSON.stringify(rest.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? '']))), null, 2), 'application/json')); }
      if (to === 'html') return named(blob(htmlDoc(base, `<table>${rows.map((r, i) => `<tr>${r.map((c) => `<${i ? 'td' : 'th'}>${escHtml(c)}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('\n')}</table>`), 'text/html;charset=utf-8'));
      const d = to === 'tsv' ? '\t' : ',';
      return named(blob(rows.map((r) => r.map((c) => csvCell(c, d)).join(d)).join('\n'), to === 'tsv' ? 'text/tab-separated-values' : 'text/csv'));
    }
    case 'json': {
      let data;
      try { data = JSON.parse(await readText(file)); } catch { throw new Error('This JSON file has a syntax error.'); }
      if (!Array.isArray(data)) data = Array.isArray(Object.values(data)[0]) ? Object.values(data)[0] : [data];
      const keys = [...new Set(data.flatMap((r) => (r && typeof r === 'object' && !Array.isArray(r) ? Object.keys(r) : [])))];
      const lines = keys.length ? [keys.join(','), ...data.map((r) => keys.map((k) => csvCell(r?.[k], ',')).join(','))] : data.map((r) => (Array.isArray(r) ? r : [r]).map((c) => csvCell(c, ',')).join(','));
      return named(blob(lines.join('\n'), 'text/csv'));
    }
    case 'audio':
    case 'video':
      return named(await viaFfmpeg(file, to, opts), extOf(file.name) === to ? `converted.${to}` : to);
    case 'office':
      return named(await viaServer(file, to, opts));
  }
  throw new Error('This conversion isn’t available.');
}

export const officeServerOn = () => !!OFFICE_API;
