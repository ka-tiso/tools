// Small DOM helpers, icons, loading screen, toasts and sounds shared by every tool.
import { nextSteps, shelfItems, onShelf, asFile } from './lib/shelf.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v; // only ever used with our own static SVG strings
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const svg = (body, sw = 1.8) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  video: svg('<path d="M2 7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/><path d="m17 10 5-3v10l-5-3"/>', 1.6),
  convert: svg('<path d="M4 7h13l-3-3"/><path d="M20 17H7l3 3"/>', 1.6),
  qr: svg('<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z"/><path d="M14 14h3v3h-3zM20 14v1M14 20h1"/><path d="M18 18h3v3h-3z"/>', 1.6),
  theme: svg('<path d="M12 3a9 9 0 1 0 0 18"/><path d="M12 3a9 9 0 0 1 0 18z"/>', 1.6),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 1.6),
  back: svg('<path d="M15 18 9 12l6-6"/>', 2.4),
  fwd: svg('<path d="m9 18 6-6-6-6"/>', 2.4),
  home: svg('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>', 2.2),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 2),
  soundOn: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>', 2),
  soundOff: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>', 2),
  upload: svg('<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M20 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4"/>', 1.6),
  download: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>', 2),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', 1.8),
  photo: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>', 1.8),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 1.8),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 2),
  arrow: '<svg class="arrow" viewBox="0 0 6 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h2v2H0zM2 2h2v2H2zM4 3h2v2H4zM2 4h2v2H2zM0 6h2v2H0z"/></svg>',
};

export const icon = (name, cls) => h('span', { class: cls || 'ico', html: ICONS[name], style: { display: 'contents' } });

/* ---------- toast ---------- */
let toastTimer;
export function toast(msg, ms = 3200) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

/* ---------- sound (off by default) ---------- */
let audio;
export const sound = {
  get on() { try { return localStorage.getItem('tools.sound') === '1'; } catch { return false; } },
  set on(v) { try { localStorage.setItem('tools.sound', v ? '1' : '0'); } catch { /* ignore */ } },
  play(kind = 'tick') {
    if (!this.on) return;
    try {
      audio ||= new AudioContext();
      const o = audio.createOscillator(), g = audio.createGain();
      const f = { tick: 880, ok: 1320, back: 520 }[kind] || 880;
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.04, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (kind === 'ok' ? 0.16 : 0.06));
      o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.2);
    } catch { /* audio not available */ }
  },
};

/* ---------- loading screen ---------- */
const TIPS = [
  'Contact sheets fit 12 frames in one image, so a whole video fits in one chat upload.',
  'Raise Detail if you need every frame of a fast moment.',
  'Press T anywhere to change the theme.',
  'Plug in a controller — the menus work with it too.',
  'Everything runs on your device. Your files are never uploaded.',
];

export function loading({ title, iconName = 'video', onCancel }) {
  const fill = h('div');
  const bar = h('div', { class: 'bar indet', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
  const step = h('div', { class: 'muted' }, 'Starting…');
  const pct = h('span', {}, '');
  const tip = h('div', { class: 'tip' }, h('span', { class: 'pixel', style: { color: 'var(--accent)', fontSize: '0.75rem' } }, 'TIP '), TIPS[0]);
  let ti = 0;
  const tipTimer = setInterval(() => { ti = (ti + 1) % TIPS.length; tip.lastChild.textContent = TIPS[ti]; }, 5000);
  const cancel = onCancel ? h('button', { class: 'btn cancel pixel', onclick: () => onCancel() }, 'Esc · Cancel') : null;
  const el = h('div', { class: 'loading', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'loading-tile', html: ICONS[iconName] }),
    h('div', { class: 'stack', style: { gap: '0.5rem', alignItems: 'center' } }, h('div', { class: 'loading-title' }, title), step),
    h('div', { class: 'stack', style: { gap: '0.375rem', alignItems: 'stretch' } }, bar, h('div', { class: 'mono muted', style: { fontSize: '0.75rem', display: 'flex', justifyContent: 'space-between' } }, pct, h('span'))),
    tip,
    h('div', { class: 'spinner', html: '<svg viewBox="0 0 28 28" shape-rendering="crispEdges" aria-hidden="true"><rect x="11" y="0" width="6" height="6" fill="var(--accent)"/><rect x="19" y="3" width="6" height="6" fill="var(--accent)" opacity=".7"/><rect x="22" y="11" width="6" height="6" fill="var(--accent)" opacity=".45"/><rect x="19" y="19" width="6" height="6" fill="var(--line2)"/><rect x="11" y="22" width="6" height="6" fill="var(--line2)"/><rect x="3" y="19" width="6" height="6" fill="var(--line2)"/><rect x="0" y="11" width="6" height="6" fill="var(--line2)"/><rect x="3" y="3" width="6" height="6" fill="var(--line2)"/></svg><span>working</span>' }),
    cancel);
  const onKey = (e) => { if (e.key === 'Escape' && onCancel) { e.stopPropagation(); onCancel(); } };
  window.addEventListener('keydown', onKey, true);
  document.body.append(el);
  cancel?.focus();
  return {
    set(p, text) {
      if (text) step.textContent = text;
      if (p == null) { bar.classList.add('indet'); pct.textContent = ''; return; }
      bar.classList.remove('indet');
      const v = Math.max(0, Math.min(100, p));
      fill.style.width = v + '%'; bar.setAttribute('aria-valuenow', Math.round(v)); pct.textContent = Math.floor(v) + '%';
    },
    close() { clearInterval(tipTimer); window.removeEventListener('keydown', onKey, true); el.remove(); },
  };
}

/* ---------- files ---------- */
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function shareOrDownload(blob, name, text) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name, text }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  download(blob, name);
  return 'downloaded';
}

export function pickFile({ accept = '', capture } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, capture, style: { display: 'none' } });
    input.addEventListener('change', () => { resolve(input.files[0] || null); input.remove(); });
    document.body.append(input); input.click();
  });
}

export const fmtBytes = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
export const fmtTime = (s, dec = 0) => {
  const m = Math.floor(s / 60), r = s - m * 60;
  const sec = dec ? r.toFixed(dec).padStart(3 + dec, '0') : String(Math.floor(r)).padStart(2, '0');
  return `${m}:${sec}`;
};
export const extOf = (name) => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
export const baseName = (name) => name.replace(/\.[^.]+$/, '');
/* ---------- connecting tools ---------- */

// "Send to" row: buttons that open this file in another tool.
export function sendTo(fileOrBlob, name, { exclude, label = 'Send to' } = {}) {
  const file = asFile(fileOrBlob, name);
  const steps = nextSteps(file).filter((s) => s.route !== exclude);
  if (!steps.length) return null;
  return h('div', { class: 'sendto' }, h('span', { class: 'label' }, label),
    steps.map((s) => h('button', { class: 'btn', onclick: () => window.__openIn(s.route, file, s.opts) },
      h('span', { html: ICONS[s.icon], style: { display: 'contents' } }), s.label)));
}

// Recent files strip. Updates itself while it is on screen.
export function shelfStrip({ title = 'Recent files', filter = () => true, onPick }) {
  const el = h('div', { class: 'stack', style: { gap: '0.5rem' } });
  let off = null;
  const paint = () => {
    if (off && !el.isConnected && el.dataset.drawn) { off(); return; }
    el.dataset.drawn = '1';
    const list = shelfItems().filter((x) => filter(x.file));
    el.hidden = !list.length;
    el.replaceChildren(h('div', { class: 'mono muted', style: { fontSize: '0.75rem', letterSpacing: '.08em' } }, title.toUpperCase()),
      h('div', { class: 'shelf' }, list.map((x) => h('button', { class: 'shelf-item', title: `${x.file.name} · from ${x.from}`, onclick: () => onPick(x.file) },
        h('span', { class: 'ext' }, (x.file.name.match(/\.([a-z0-9]+)$/i)?.[1] || 'file').slice(0, 4)),
        h('span', { class: 'nm' }, x.file.name)))));
  };
  off = onShelf(paint);
  paint();
  return el;
}

export class Cancelled extends Error { constructor() { super('Cancelled'); this.name = 'Cancelled'; } }
