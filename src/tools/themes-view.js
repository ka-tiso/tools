import { h, ICONS, sound, toast } from '../ui.js';
import { THEMES, applyTheme, savedTheme, resolve } from '../themes.js';

export function render(root) {
  let applied = savedTheme();
  let sel = Math.max(0, THEMES.findIndex((t) => t.id === applied));

  const pvLabel = h('span');
  const pvBody = h('div', { class: 'pv-body' });
  const pv = h('div', { class: 'pv-window' }, h('div', { class: 'pv-bar' }, h('i'), h('i'), h('i'), pvLabel), pvBody);
  const name = h('div', { class: 'section-title', style: { color: 'var(--accent)' } });
  const about = h('p', { style: { margin: 0, color: 'var(--fg2)', maxWidth: '35rem' } });

  pvBody.append(
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('span', { class: 'pixel', style: { fontSize: '0.875rem' } }, 'tools//'), h('span', { class: 'muted', style: { fontSize: '0.8125rem' } }, '19:30')),
    h('div', { class: 'pv-tiles' }, h('div', { class: 'pv-tile on', html: ICONS.video, style: { padding: '1.5rem' } }), h('div', { class: 'pv-tile' }), h('div', { class: 'pv-tile' }), h('div', { class: 'pv-tile' })),
    h('div', { class: 'pixel', style: { fontSize: '1.75rem' } }, 'Video → AI'),
    h('div', { style: { fontSize: '0.875rem', color: 'var(--muted)' } }, 'Turn any video into a smart frame pack.'),
    h('div', { class: 'pv-row' }, h('span', { class: 'pv-start' }, '▶ Start'),
      h('span', { class: 'pv-status', style: { color: 'var(--ok)' } }, '✓ scan passed'),
      h('span', { class: 'pv-status', style: { color: 'var(--bad)' } }, '✕ colour too light')));

  const items = THEMES.map((t, i) => {
    const b = h('button', {
      class: 'theme-item', role: 'option', 'aria-selected': 'false',
      onclick: () => { show(i); apply(); },
      onmouseenter: () => show(i), onfocus: () => show(i),
    });
    b.innerHTML = ICONS.arrow;
    b.append(t.name, h('span', { class: 'current' }));
    return b;
  });
  const list = h('div', { class: 'theme-list', role: 'listbox', 'aria-label': 'Theme' }, items);
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); show((sel + 1) % THEMES.length, true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); show((sel - 1 + THEMES.length) % THEMES.length, true); }
  });

  function show(i, focus) {
    if (i !== sel) sound.play('tick');
    sel = i;
    const t = THEMES[i];
    items.forEach((el, j) => {
      el.classList.toggle('on', j === i);
      el.setAttribute('aria-selected', String(j === i));
      el.tabIndex = j === i ? 0 : -1;
      el.querySelector('.current').textContent = THEMES[j].id === applied ? '● in use' : '';
    });
    if (focus) items[i].focus();
    pv.dataset.theme = resolve(t.id);
    pvLabel.textContent = 'preview · ' + t.name;
    name.textContent = t.name;
    about.textContent = t.about + (t.id === 'system' ? ` Right now that means ${resolve('system') === 'light' ? 'Light' : 'Dark'} mode.` : '');
  }
  function apply() {
    applied = THEMES[sel].id;
    applyTheme(applied);
    sound.play('ok');
    show(sel);
    toast(`Theme: ${THEMES[sel].name}`, 1600);
  }

  root.append(h('div', { class: 'wrap' },
    h('h1', { class: 'page-title', style: { marginTop: '1.75rem' } }, 'Display'),
    h('p', { class: 'muted', style: { margin: 0 } }, '↑ ↓ to move · Enter or click to apply'),
    h('div', { class: 'theme-page' }, list,
      h('section', { class: 'theme-preview', 'aria-label': 'Preview' }, pv, h('div', { class: 'stack', style: { gap: '0.375rem' } }, name, about)))));
  show(sel);
  requestAnimationFrame(() => items[sel].focus({ preventScroll: true }));
}
