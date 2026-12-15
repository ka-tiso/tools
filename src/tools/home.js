import { h, ICONS, sound, pickFile, shelfStrip } from '../ui.js';

const TOOLS = [
  { id: 'video', name: 'Video → AI', icon: 'video', cta: '▶ Start',
    blurb: 'Turn any video into a smart frame pack. Calm parts get a few frames, fast action gets every frame — ready to upload to Claude or any AI.',
    chips: ['mp4 · mov · webm', 'runs on your device', 'contact sheets · pdf · zip'] },
  { id: 'convert', name: 'Convert', icon: 'convert', cta: '▶ Start',
    blurb: 'Real conversions, not renamed extensions. Drop a file and only the formats it can truly become light up, with a preview before you download.',
    chips: ['images · pdf · docs', 'audio · video', 'preview first'] },
  { id: 'qr', name: 'QR codes', icon: 'qr', cta: '▶ Start',
    blurb: 'Black & white or full colour with your logo. Every code is test-scanned before you can save it, so it works on phones back to 2020.',
    chips: ['link · wi-fi · contact', 'png · svg', 'scan-tested'] },
  { id: 'themes', name: 'Display', icon: 'theme', cta: '▶ Open',
    blurb: 'System, dark and light modes, the daltonized and ANSI-only versions, and monochrome — each with a live preview.',
    chips: ['8 modes', 'saved on this device'] },
  { id: null, name: 'More soon', icon: 'plus', cta: 'Coming soon',
    blurb: 'Every tool in this repo lands here as a new tile.', chips: ['new branch = new tool'] },
];

export function render(root, { navigate }) {
  let sel = Number(localStorage.getItem('tools.lastTile') || 0);
  if (!(sel >= 0 && sel < TOOLS.length)) sel = 0;

  const art = h('div', { class: 'home-art', 'aria-hidden': 'true' });
  const title = h('h1');
  const blurb = h('p');
  const chips = h('div', { class: 'row hero-chips', style: { gap: '0.5rem' } });
  const start = h('button', { class: 'btn-primary btn' });
  const tileEls = TOOLS.map((t, i) => h('button', {
    class: 'tile', role: 'tab', 'aria-label': t.name, onclick: () => { select(i, true); },
    ondblclick: () => launch(),
  }, h('span', { class: 'tile-box', html: ICONS[t.icon] }), h('span', { class: 'tile-name' }, t.name)));

  const row = h('div', { class: 'tiles', role: 'tablist', 'aria-label': 'Tools — use the left and right arrow keys' }, tileEls);
  row.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); select(Math.min(TOOLS.length - 1, sel + 1), true); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); select(Math.max(0, sel - 1), true); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); launch(); }
  });

  function select(i, focus, auto = false) {
    if (i !== sel && !auto) sound.play('tick');
    sel = i;
    if (!auto) localStorage.setItem('tools.lastTile', String(i));
    const t = TOOLS[i];
    tileEls.forEach((el, j) => {
      el.classList.toggle('on', j === i);
      el.classList.toggle('dim', !TOOLS[j].id && j !== i);
      el.setAttribute('aria-selected', String(j === i));
      el.tabIndex = j === i ? 0 : -1;
    });
    if (focus) { tileEls[i].focus(); tileEls[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
    if (auto) {
      // keep keyboard focus on the shown tile, and slide the row so it is in view (phones)
      if (row.contains(document.activeElement)) tileEls[i].focus({ preventScroll: true });
      const el = tileEls[i];
      row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2 });
    }
    art.innerHTML = ICONS[t.icon];
    title.textContent = t.name;
    blurb.textContent = t.blurb;
    chips.replaceChildren(...t.chips.map((c) => h('span', { class: 'chip' }, c)));
    start.textContent = t.cta;
    start.disabled = !t.id;
    // re-run the little fade-in on the text block
    text.replaceChildren(title, blurb, chips, actions, sources, recent);
  }
  function launch() {
    const t = TOOLS[sel];
    if (!t.id) return;
    sound.play('ok');
    navigate(t.id);
  }
  start.onclick = launch;

  const openPicked = async (opts) => { const f = await pickFile(opts); if (f) window.__openFile(f); };
  const actions = h('div', { class: 'row hero-actions', style: { marginTop: '0.5rem' } }, start,
    h('span', { class: 'muted', style: { fontSize: '0.875rem' } }, 'or drop a file anywhere'));
  const sources = h('div', { class: 'src-btns hero-sources', style: { marginTop: '0.25rem' } },
    h('button', { class: 'btn', onclick: () => openPicked({}) }, h('span', { html: ICONS.folder, style: { display: 'contents' } }), 'Files'),
    h('button', { class: 'btn', onclick: () => openPicked({ accept: 'image/*,video/*' }) }, h('span', { html: ICONS.photo, style: { display: 'contents' } }), 'Photos'),
    h('button', { class: 'btn', onclick: () => openPicked({ accept: 'video/*', capture: 'environment' }) }, h('span', { html: ICONS.camera, style: { display: 'contents' } }), 'Camera'));
  const recent = shelfStrip({ title: 'Recent files', onPick: (f) => window.__openFile(f) });
  recent.classList.add('hero-recent');
  const text = h('div', { class: 'hero-text' });
  root.append(h('section', { class: 'home' },
    h('div', { class: 'home-glow' }),
    h('div', { class: 'wrap' }, row),
    h('div', { class: 'wrap hero' }, text, art),
    h('div', { class: 'hints' }, h('div', { class: 'wrap' },
      h('span', {}, h('kbd', { class: 'kbd' }, '←'), h('kbd', { class: 'kbd' }, '→'), 'Choose'),
      h('span', {}, h('kbd', { class: 'kbd' }, 'Enter'), 'Start'),
      h('span', {}, h('kbd', { class: 'kbd' }, 'T'), 'Theme'),
      h('span', {}, h('kbd', { class: 'kbd' }, 'Esc'), 'Back'),
      h('span', { style: { marginLeft: 'auto' } }, h('span', { class: 'pad-dot' }), 'Controller supported')))));
  select(sel, false);
  requestAnimationFrame(() => tileEls[sel].focus({ preventScroll: true }));

  // Auto-play: while nobody is touching it, the menu flips back and forth through the
  // tools (not Display or "More soon"), 4 seconds on each. Any input stops it;
  // it picks up again after 10 seconds of quiet.
  const PLAY = TOOLS.map((t, i) => (['video', 'convert', 'qr'].includes(t.id) ? i : -1)).filter((i) => i >= 0);
  const STEP_MS = 4000, RESUME_MS = 10000;
  let dir = 1, timer = 0, resume = 0;
  const step = () => {
    if (document.hidden || !root.isConnected) return;
    const at = PLAY.indexOf(sel);
    if (at < 0) { select(PLAY[0], false, true); return; }
    if (at + dir >= PLAY.length || at + dir < 0) dir = -dir;
    select(PLAY[at + dir], false, true);
  };
  const play = () => { clearInterval(timer); timer = setInterval(step, STEP_MS); };
  const interrupt = () => { clearInterval(timer); timer = 0; clearTimeout(resume); resume = setTimeout(play, RESUME_MS); };
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  for (const ev of EVENTS) window.addEventListener(ev, interrupt, { passive: true, capture: true });
  row.addEventListener('pointerover', interrupt);
  play();

  return () => {
    clearInterval(timer); clearTimeout(resume);
    for (const ev of EVENTS) window.removeEventListener(ev, interrupt, { capture: true });
  };
}
