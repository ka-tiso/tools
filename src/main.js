// Standalone file converter: the same Convert tool as the Tools web app, on its own page.
import './styles.css';
import { h, ICONS, toast } from './ui.js';
import { applyTheme, savedTheme } from './themes.js';
import { render } from './tools/convert.js';

applyTheme(savedTheme());

const FULL_APP = 'https://dynamik-tools.vercel.app/';
const view = h('main', { id: 'view' });
document.getElementById('app').append(
  h('header', { class: 'topbar' }, h('div', { class: 'wrap' },
    h('span', { class: 'brand' }, h('span', { class: 'brand-mark' }, 't//'), h('span', { class: 'brand-name' }, 'file converter')),
    h('div', { class: 'top-right' }, h('a', { class: 'nav-btn', href: FULL_APP }, 'All tools')))),
  view);

let handler = null;
let cleanup = null;
function show(file, handoff = {}) {
  if (typeof cleanup === 'function') cleanup();
  view.replaceChildren();
  cleanup = render(view, { file, handoff, onFile: (fn) => { handler = fn; }, openIn });
}
// Video → AI and QR codes live in the full Tools app; everything else stays here.
function openIn(route, file, opts) {
  if (route === 'convert') { show(file, opts); return; }
  toast(`${route === 'video' ? 'Video → AI' : 'QR codes'} is part of the full Tools app (${FULL_APP}).`, 5000);
}
window.__openIn = openIn;
window.__openFile = (f) => (handler ? handler(f) : show(f));

// Drop a file anywhere on the page.
const overlay = h('div', { class: 'drop-overlay', 'aria-hidden': 'true' },
  h('div', {}, h('div', { html: ICONS.upload, style: { width: '4rem', height: '4rem', margin: '0 auto 1rem', color: 'var(--accent)' } }), h('div', { class: 'pixel' }, 'Drop to convert')));
document.body.append(overlay);
let depth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; overlay.classList.add('show'); });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) overlay.classList.remove('show'); });
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; overlay.classList.remove('show');
  const f = e.dataTransfer.files[0]; if (f) window.__openFile(f);
});

show();
