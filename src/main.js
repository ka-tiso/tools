import './styles.css';
import { h, ICONS, sound, toast } from './ui.js';
import { applyTheme, savedTheme } from './themes.js';
import * as home from './tools/home.js';
import * as themesView from './tools/themes-view.js';
import { isVideo } from './lib/shelf.js';

// Tools load on demand so the home screen stays fast.
const ROUTES = {
  '': { view: () => home },
  video: { view: () => import('./tools/video.js'), title: 'Video → AI' },
  convert: { view: () => import('./tools/convert.js'), title: 'Convert' },
  qr: { view: () => import('./tools/qr.js'), title: 'QR codes' },
  themes: { view: () => themesView, title: 'Display Settings' },
};

applyTheme(savedTheme());

/* ---------- history with our own back / forward / home ---------- */
const nav = {
  idx: history.state?.idx ?? 0,
  max: Number(sessionStorage.getItem('tools.navmax') || 0),
};
if (history.state?.idx == null) history.replaceState({ idx: 0 }, '');
const saveMax = () => sessionStorage.setItem('tools.navmax', String(nav.max));

export function navigate(route) {
  const hash = '#/' + route;
  if (location.hash === hash || (route === '' && (location.hash === '' || location.hash === '#/'))) return;
  nav.idx += 1; nav.max = nav.idx; saveMax();
  history.pushState({ idx: nav.idx }, '', hash);
  sound.play('tick');
  render();
}
const goBack = () => { if (nav.idx > 0) { sound.play('back'); history.back(); } };
const goFwd = () => { if (nav.idx < nav.max) { sound.play('tick'); history.forward(); } };
const goHome = () => navigate('');

window.addEventListener('popstate', (e) => { nav.idx = e.state?.idx ?? 0; render(); });
window.addEventListener('hashchange', () => {
  if (history.state?.idx == null) { nav.idx += 1; nav.max = nav.idx; saveMax(); history.replaceState({ idx: nav.idx }, ''); render(); }
});

/* ---------- shell ---------- */
// The T4F logo: a ring with pixel letters, drawn in the theme's accent colour (glow comes from CSS).
const LOGO = '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" stroke-width="4"/>'
  + '<path fill="currentColor" d="M12.5 24h12v3H20v13h-3V27h-4.5zM28.5 24h3v8h5v-8h3v16h-3v-5h-8zM42.5 24h9v3h-6v3.5h5v3h-5V40h-3z"/></svg>';

const navButtons = () => {
  // Icons only: arrows for back and forward, a house for home. Names stay for screen readers and tooltips.
  const back = h('button', { class: 'nav-btn nav-icon', onclick: goBack, 'aria-label': 'Back', title: 'Back', html: ICONS.back });
  const fwd = h('button', { class: 'nav-btn nav-icon', onclick: goFwd, 'aria-label': 'Forward', title: 'Forward', html: ICONS.fwd });
  const homeBtn = h('button', { class: 'nav-btn nav-icon', onclick: goHome, 'aria-label': 'Home', title: 'Home', html: ICONS.home });
  return { back, fwd, homeBtn };
};
const top = navButtons();
const bottom = navButtons();
const soundBtn = h('button', { class: 'icon-btn', 'aria-label': 'Sound effects', 'aria-pressed': String(sound.on) });
const paintSound = () => { soundBtn.innerHTML = sound.on ? ICONS.soundOn : ICONS.soundOff; soundBtn.setAttribute('aria-pressed', String(sound.on)); };
soundBtn.onclick = () => { sound.on = !sound.on; paintSound(); sound.play('ok'); toast(sound.on ? 'Sound effects on' : 'Sound effects off', 1500); };
paintSound();
const clock = h('span', { class: 'clock', 'aria-hidden': 'true' });
const tickClock = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
tickClock(); setInterval(tickClock, 15000);

const view = h('main', { id: 'view', tabindex: '-1' });
document.getElementById('app').append(
  h('header', { class: 'topbar' },
    h('div', { class: 'wrap' },
      h('nav', { class: 'nav', 'aria-label': 'Navigation' }, top.back, top.fwd, top.homeBtn),
      h('a', { class: 'brand', href: '#/', 'aria-label': 'T4F — home', onclick: (e) => { e.preventDefault(); goHome(); } },
        h('span', { class: 'brand-mark', 'aria-hidden': 'true', html: LOGO })),
      h('div', { class: 'top-right' },
        h('button', { class: 'icon-btn', 'aria-label': 'Theme and display (T)', onclick: () => navigate('themes'), html: ICONS.sun }),
        soundBtn, clock))),
  view,
  h('nav', { class: 'nav-bottom', 'aria-label': 'Navigation' }, bottom.back, bottom.homeBtn, bottom.fwd),
);

const updateNav = () => {
  for (const g of [top, bottom]) { g.back.disabled = nav.idx <= 0; g.fwd.disabled = nav.idx >= nav.max; }
};

/* ---------- rendering ---------- */
let cleanup = null;
let fileHandler = null;
let pending = null; // { file, opts } handed from one tool to the next
let renderSeq = 0;

// Tool code is downloaded on demand. On a patchy connection a download can fail,
// so try a few times before giving up, and then say so on the page itself.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function loadView(r) {
  for (let i = 0; ; i++) {
    try { return await r.view(); }
    catch (e) { if (i >= 2) throw e; await wait(700 * (i + 1)); }
  }
}
function showLoadError(r) {
  view.replaceChildren(h('div', { class: 'wrap page' }, h('div', { class: 'card load-error stack' },
    h('h1', { class: 'section-title' }, `Couldn’t load ${r.title || 'this tool'}`),
    h('p', { class: 'muted', style: { margin: 0 } }, 'Your connection dropped while the tool was downloading. Nothing you had open was lost.'),
    h('div', { class: 'row', style: { justifyContent: 'center' } },
      h('button', { class: 'btn-primary btn', onclick: () => render() }, 'Try again'),
      h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload page'),
      h('button', { class: 'btn', onclick: goHome }, 'Home')))));
}

async function render() {
  const seq = ++renderSeq;
  const route = location.hash.replace(/^#\/?/, '').split('?')[0];
  const r = ROUTES[route] ?? ROUTES[''];
  updateNav();
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null; fileHandler = null;
  document.title = r.title ? `${r.title} · T4F` : 'T4F';
  let mod;
  try { mod = await loadView(r); }
  catch { if (seq === renderSeq) showLoadError(r); return; }
  if (seq !== renderSeq) return;
  view.replaceChildren();
  const hand = pending; pending = null;
  cleanup = mod.render(view, {
    navigate, openIn, file: hand?.file, handoff: hand?.opts || {},
    onFile: (fn) => { fileHandler = fn; },
  });
  if (route) view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

/* ---------- drop a file anywhere ---------- */
const overlay = h('div', { class: 'drop-overlay', 'aria-hidden': 'true' },
  h('div', {}, h('div', { html: ICONS.upload, style: { width: '4rem', height: '4rem', margin: '0 auto 1rem', color: 'var(--accent)' } }),
    h('div', { class: 'pixel' }, 'Drop to open'), h('div', { class: 'muted' }, 'We pick the right tool for the file')));
document.body.append(overlay);
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; overlay.classList.add('show'); });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) overlay.classList.remove('show'); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; overlay.classList.remove('show');
  const f = e.dataTransfer.files[0];
  if (f) openFile(f);
});

// A file dropped or picked anywhere: the open tool takes it if it can,
// otherwise videos go to Video → AI and everything else to Convert.
export function openFile(file) {
  if (fileHandler && fileHandler(file) !== false) return;
  openIn(isVideo(file) ? 'video' : 'convert', file);
}
// Open a file in a given tool, with optional instructions for it (e.g. "convert to MP4, then come back").
export function openIn(route, file, opts = {}) {
  pending = { file, opts };
  if (location.hash === '#/' + route) render(); else navigate(route);
}
window.__openFile = openFile;
window.__openIn = openIn;

/* ---------- keyboard & controller ---------- */
const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
  if (document.querySelector('.loading')) return;
  if (e.key === 't' || e.key === 'T') { e.preventDefault(); navigate('themes'); }
  else if (e.key === 'Escape') { e.preventDefault(); goBack(); }
});

// Gamepad: D-pad / stick left-right move, A starts, B goes back, Start opens themes.
let padRaf = 0;
const padPrev = {};
function pollPad() {
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (!pad) { padRaf = 0; return; }
  const press = (i) => pad.buttons[i]?.pressed;
  const axis = pad.axes[0] || 0;
  const now = {
    left: press(14) || axis < -0.6, right: press(15) || axis > 0.6, up: press(12) || (pad.axes[1] || 0) < -0.6, down: press(13) || (pad.axes[1] || 0) > 0.6,
    a: press(0), b: press(1), start: press(9),
  };
  const fire = (k, key) => { if (now[k] && !padPrev[k]) document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); };
  fire('left', 'ArrowLeft'); fire('right', 'ArrowRight'); fire('up', 'ArrowUp'); fire('down', 'ArrowDown');
  if (now.a && !padPrev.a) (document.activeElement && document.activeElement !== document.body ? document.activeElement : null)?.click?.();
  if (now.b && !padPrev.b) goBack();
  if (now.start && !padPrev.start) navigate('themes');
  Object.assign(padPrev, now);
  padRaf = requestAnimationFrame(pollPad);
}
window.addEventListener('gamepadconnected', () => { toast('Controller connected', 1800); if (!padRaf) padRaf = requestAnimationFrame(pollPad); document.body.classList.add('has-pad'); });

render();

// Once the first screen is up, quietly download every tool so they open
// instantly later, even if the connection gets worse.
const warm = () => { for (const k of ['video', 'convert', 'qr']) ROUTES[k].view().catch(() => {}); };
if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 3000 }); else setTimeout(warm, 1500);
