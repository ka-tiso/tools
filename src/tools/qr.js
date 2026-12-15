import { h, ICONS, download, shareOrDownload, pickFile, toast, sound, shelfStrip } from '../ui.js';
import { shelve, isImage, asFile } from '../lib/shelf.js';
import { makeMatrix, drawQr, scanCheck, qrSvg } from '../lib/qr-render.js';
import { safeQrColors } from '../lib/color.js';

const KINDS = {
  link: { label: 'Link', fields: [['url', 'Link', 'https://example.com']] },
  text: { label: 'Text', fields: [['text', 'Text', 'Anything you like', 'area']] },
  wifi: { label: 'Wi-Fi', fields: [['ssid', 'Network name', 'MyWiFi'], ['password', 'Password', ''], ['security', 'Security', 'WPA', 'select:WPA|WEP|nopass']] },
  contact: { label: 'Contact', fields: [['first', 'First name', ''], ['last', 'Last name', ''], ['phone', 'Phone', '+254 700 000000'], ['email', 'Email', ''], ['org', 'Company', ''], ['site', 'Website', '']] },
  email: { label: 'Email', fields: [['to', 'To', 'name@example.com'], ['subject', 'Subject', ''], ['body', 'Message', '', 'area']] },
  sms: { label: 'SMS', fields: [['number', 'Phone number', ''], ['message', 'Message', '', 'area']] },
  phone: { label: 'Call', fields: [['number', 'Phone number', '']] },
};

const esc = (s) => s.replace(/([\\;,:"])/g, '\\$1');
function payload(kind, v) {
  switch (kind) {
    case 'link': { const u = (v.url || '').trim(); return !u ? '' : /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; }
    case 'text': return v.text || '';
    case 'wifi': return v.ssid ? `WIFI:T:${v.security || 'WPA'};S:${esc(v.ssid)};P:${v.security === 'nopass' ? '' : esc(v.password || '')};;` : '';
    case 'contact': {
      if (!v.first && !v.last && !v.phone && !v.email) return '';
      return ['BEGIN:VCARD', 'VERSION:3.0', `N:${v.last || ''};${v.first || ''}`, `FN:${[v.first, v.last].filter(Boolean).join(' ')}`,
        v.org && `ORG:${v.org}`, v.phone && `TEL:${v.phone}`, v.email && `EMAIL:${v.email}`, v.site && `URL:${v.site}`, 'END:VCARD'].filter(Boolean).join('\n');
    }
    case 'email': {
      if (!v.to) return '';
      const q = new URLSearchParams(); if (v.subject) q.set('subject', v.subject); if (v.body) q.set('body', v.body);
      const qs = q.toString().replace(/\+/g, '%20');
      return `mailto:${v.to}${qs ? '?' + qs : ''}`;
    }
    case 'sms': return v.number ? `SMSTO:${v.number}:${v.message || ''}` : '';
    case 'phone': return v.number ? `tel:${v.number.replace(/\s+/g, '')}` : '';
  }
  return '';
}

export function render(root, { onFile, file, handoff, openIn }) {
  const st = {
    kind: 'link', values: { link: { url: '' } }, mode: 'bw',
    fg: '#0E6B2C', bg: '#F2FFEC', dots: 'rounded', logo: null, logoUrl: null, logoName: '', passed: false,
  };
  const canvas = h('canvas', { width: 600, height: 600, role: 'img', 'aria-label': 'QR code preview', style: { width: '100%', height: 'auto', display: 'block', borderRadius: '0.75rem' } });
  const empty = h('div', { class: 'muted', style: { textAlign: 'center', padding: '5rem 1rem' } }, 'Type something to make a code');
  const previewBox = h('div', { style: { width: 'min(22.5rem, 100%)', alignSelf: 'center', padding: '0', borderRadius: '1rem', boxShadow: '0 0 3rem var(--glow-soft)' } }, empty);
  const checksBox = h('div', { class: 'card', style: { background: 'var(--surf2)', padding: '1rem' } });
  const notes = h('div', { class: 'stack', style: { gap: '0.5rem' } });
  const pngBtn = h('button', { class: 'btn-primary btn', style: { flex: '2 1 12.5rem' } }, 'Save PNG');
  const svgBtn = h('button', { class: 'btn', style: { flex: '1 1 6.875rem', minHeight: '3.5rem' } }, 'SVG');
  const shareBtn = h('button', { class: 'btn', style: { flex: '1 1 6.875rem', minHeight: '3.5rem' } }, 'Share');

  const kindBar = h('div', { class: 'pills', role: 'group', 'aria-label': 'What the code holds' });
  const fieldsBox = h('div', { class: 'stack', style: { gap: '0.75rem' } });
  const modeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Style' });
  const colorBox = h('div', { class: 'stack', style: { gap: '0.75rem' } });
  const logoName = h('div', { style: { fontSize: '0.875rem', flex: '1', minWidth: '0', overflowWrap: 'anywhere' } });

  function paintKinds() {
    kindBar.replaceChildren(...Object.entries(KINDS).map(([k, d]) => h('button', {
      class: 'pill', 'aria-pressed': String(k === st.kind), onclick: () => { st.kind = k; st.values[k] ||= {}; sound.play('tick'); paintKinds(); paintFields(); update(); },
    }, d.label)));
  }
  function paintFields() {
    const vals = st.values[st.kind];
    fieldsBox.replaceChildren(...KINDS[st.kind].fields.map(([key, label, ph, type]) => {
      const id = `qr-${st.kind}-${key}`;
      let input;
      if (type?.startsWith('select:')) {
        input = h('select', { id, class: 'input' }, type.slice(7).split('|').map((o) => h('option', { value: o, selected: (vals[key] || ph) === o }, o === 'nopass' ? 'None (open network)' : o)));
        vals[key] ||= ph;
      } else if (type === 'area') input = h('textarea', { id, class: 'input', placeholder: ph });
      else input = h('input', { id, class: 'input', placeholder: ph, autocomplete: 'off', type: key === 'email' || key === 'to' ? 'email' : key === 'phone' || key === 'number' ? 'tel' : key === 'url' || key === 'site' ? 'url' : 'text' });
      if (type !== 'select' && !type?.startsWith('select:')) input.value = vals[key] || '';
      input.addEventListener('input', () => { vals[key] = input.value; update(); });
      return h('label', { class: 'field', for: id }, h('span', {}, label), input);
    }));
  }
  function paintMode() {
    modeSeg.replaceChildren(
      h('button', { 'aria-pressed': String(st.mode === 'bw'), onclick: () => { st.mode = 'bw'; paintMode(); update(); } }, 'Black & white'),
      h('button', { 'aria-pressed': String(st.mode === 'color'), onclick: () => { st.mode = 'color'; paintMode(); update(); } }, 'Colour'));
    colorBox.hidden = st.mode !== 'color';
  }
  const colorInput = (key, label) => {
    const inp = h('input', { type: 'color', value: st[key], 'aria-label': label, style: { width: '2.75rem', height: '2.75rem', padding: 0, border: '1px solid var(--line2)', borderRadius: '0.5rem', background: 'none' } });
    const code = h('span', { class: 'mono muted', style: { fontSize: '0.75rem', marginLeft: 'auto' } }, st[key]);
    inp.addEventListener('input', () => { st[key] = inp.value.toUpperCase(); code.textContent = st[key]; update(); });
    return h('label', { class: 'row', style: { gap: '0.625rem', flex: '1 1 10rem', padding: '0.5rem 0.625rem', border: '1px solid var(--line)', borderRadius: '0.625rem', fontSize: '0.875rem' } }, inp, label, code);
  };
  const dotSeg = h('div', { class: 'pills' });
  const paintDots = () => dotSeg.replaceChildren(...[['square', 'Square'], ['rounded', 'Rounded'], ['dots', 'Dots']].map(([k, l]) =>
    h('button', { class: 'pill', 'aria-pressed': String(st.dots === k), onclick: () => { st.dots = k; paintDots(); update(); } }, l)));
  colorBox.append(h('div', { class: 'row' }, colorInput('fg', 'Code colour'), colorInput('bg', 'Background')), h('div', { class: 'label' }, 'Shape'), dotSeg);

  async function setLogo(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('The logo has to be an image (PNG, JPG, SVG or WebP).'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      // Keep a data URL for the SVG export.
      const c = document.createElement('canvas'); const k = Math.min(1, 512 / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      st.logo = c; st.logoUrl = c.toDataURL('image/png'); st.logoName = file.name;
      URL.revokeObjectURL(url); paintLogo(); update();
    };
    img.onerror = () => { toast('That image could not be read.'); URL.revokeObjectURL(url); };
    img.src = url;
  }
  const logoBtns = h('div', { class: 'row', style: { gap: '0.5rem' } });
  const logoRecent = h('div');
  function paintLogo() {
    logoName.replaceChildren(st.logo ? h('span', {}, st.logoName, h('br'), h('span', { class: 'muted', style: { fontSize: '0.75rem' } }, 'covers about 5% of the code · error correction set to High')) : h('span', { class: 'muted' }, 'No logo — optional. Drop an image here or choose one.'));
    logoBtns.replaceChildren(
      h('button', { class: 'btn', onclick: async () => setLogo(await pickFile({ accept: 'image/*' })) }, st.logo ? 'Replace' : 'Add logo'),
      ...(st.logo ? [h('button', { class: 'btn', onclick: () => { st.logo = null; st.logoUrl = null; paintLogo(); update(); } }, 'Remove')] : []));
  }
  onFile((f) => { if (f.type.startsWith('image/')) { setLogo(f); return true; } return false; });

  let matrix = null, text = '', colors = null, timer = 0;
  function update() { clearTimeout(timer); timer = setTimeout(rebuild, 120); }
  function rebuild() {
    text = payload(st.kind, st.values[st.kind]);
    notes.replaceChildren();
    st.passed = false;
    if (!text) { previewBox.replaceChildren(empty); checksBox.replaceChildren(h('div', { class: 'muted' }, 'The scan check runs as soon as there is something to encode.')); setButtons(); return; }
    colors = st.mode === 'bw' ? { fg: '#000000', bg: '#FFFFFF', ratio: 21, notes: [] } : safeQrColors(st.fg, st.bg);
    for (const n of colors.notes) notes.append(h('div', { class: 'note note-warn' }, n));
    const ecc = st.logo ? 'H' : 'M';
    try { matrix = makeMatrix(text, ecc); }
    catch { matrix = null; notes.append(h('div', { class: 'note note-bad' }, 'Too much to fit in one QR code. Shorten it, or put the content on a web page and encode the link.')); previewBox.replaceChildren(empty); setButtons(); return; }
    if (matrix.length > 117) notes.append(h('div', { class: 'note note-warn' }, 'This is a very dense code. Older phones read it more easily if you shorten the text or use a link.'));
    const opts = { fg: colors.fg, bg: colors.bg, dots: st.mode === 'bw' ? 'square' : st.dots, logo: st.logo };
    drawQr(canvas, matrix, { ...opts, size: 600 });
    previewBox.replaceChildren(canvas);
    const checks = [
      { label: st.mode === 'bw' ? 'Contrast 21 : 1 — black on white' : `Contrast ${colors.ratio.toFixed(1)} : 1 — dark code on light background`, ok: colors.ratio >= 4.5 },
      { label: '4-module quiet zone on every side', ok: true },
      { label: `Error correction: ${ecc === 'H' ? 'High (logo-safe)' : 'Medium'}`, ok: true },
      ...scanCheck(matrix, text, opts),
    ];
    st.passed = checks.every((c) => c.ok);
    const passCount = checks.filter((c) => c.ok).length;
    checksBox.replaceChildren(
      h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '0.5rem' } }, h('strong', {}, 'Scan check'),
        h('span', { class: `mono ${st.passed ? 'ok' : 'bad'}`, style: { fontSize: '0.8125rem' } }, `${st.passed ? 'PASSED' : 'FAILED'} ${passCount}/${checks.length}`)),
      ...checks.map((c) => h('div', { class: 'row', style: { gap: '0.625rem', fontSize: '0.875rem', color: 'var(--fg2)', flexWrap: 'nowrap' } },
        h('span', { class: c.ok ? 'ok' : 'bad', 'aria-label': c.ok ? 'passed' : 'failed' }, c.ok ? '✓' : '✕'), c.label)),
      !st.passed && h('div', { class: 'note note-bad', style: { marginTop: '0.625rem' } }, 'Saving is blocked until every check passes. Try Square shape, Black & white, a smaller logo, or less text.'));
    setButtons();
  }
  function setButtons() { for (const b of [pngBtn, svgBtn, shareBtn, moreBtn]) b.disabled = !st.passed; }

  const fileBase = () => 'qr-' + st.kind;
  const pngBlob = () => new Promise((res) => {
    const c = drawQr(document.createElement('canvas'), matrix, { fg: colors.fg, bg: colors.bg, dots: st.mode === 'bw' ? 'square' : st.dots, logo: st.logo, size: 1200 });
    c.toBlob(res, 'image/png');
  });
  pngBtn.onclick = async () => { const b = await pngBlob(); shelve(asFile(b, fileBase() + '.png'), 'QR codes'); download(b, fileBase() + '.png'); sound.play('ok'); };
  const moreBtn = h('button', { class: 'btn', style: { flex: '1 1 100%' }, onclick: async () => openIn('convert', asFile(await pngBlob(), fileBase() + '.png')) },
    h('span', { html: ICONS.convert, style: { display: 'contents' } }), 'More formats (JPG, WebP, ICO, PDF) in Convert');
  shareBtn.onclick = async () => { await shareOrDownload(await pngBlob(), fileBase() + '.png'); };
  svgBtn.onclick = () => {
    const s = qrSvg(matrix, { fg: colors.fg, bg: colors.bg, dots: st.mode === 'bw' ? 'square' : st.dots, logoDataUrl: st.logoUrl, logoAspect: st.logo ? st.logo.width / st.logo.height : 1 });
    download(new Blob([s], { type: 'image/svg+xml' }), fileBase() + '.svg'); sound.play('ok');
  };

  root.append(h('div', { class: 'wrap page' },
    h('h1', { class: 'page-title' }, 'QR codes'),
    h('p', { class: 'muted', style: { margin: '0 0 1.5rem' } }, 'Every code is test-scanned before you can save it.'),
    h('div', { class: 'split' },
      h('section', { class: 'card stack main', style: { flex: '1 1 26.25rem' }, 'aria-label': 'Settings' },
        kindBar, fieldsBox,
        h('div', { class: 'stack', style: { gap: '0.5rem' } }, h('div', { class: 'label' }, 'Style'), modeSeg), colorBox,
        h('div', { class: 'row', style: { padding: '0.75rem', border: '1px dashed var(--line2)', borderRadius: '0.75rem', flexWrap: 'nowrap' } },
          h('div', { html: ICONS.photo, style: { width: '1.75rem', height: '1.75rem', color: 'var(--accent)', flex: 'none' } }), logoName, logoBtns), logoRecent),
      h('section', { class: 'card card-hot stack side', style: { flex: '1 1 28.75rem' }, 'aria-label': 'Preview' },
        previewBox, notes, checksBox, h('div', { class: 'row' }, pngBtn, svgBtn, shareBtn, moreBtn)))));
  // Logo picks from images used elsewhere this session.
  logoRecent.append(shelfStrip({ title: 'Recent images', filter: isImage, onPick: setLogo }));

  // Handed a file by another tool: an image becomes the logo, short text becomes the code.
  async function takeHandoff() {
    if (!file) return;
    if (handoff.as === 'text') {
      const t = (await file.text()).trim();
      if (/^(https?:\/\/|www\.)\S+$/i.test(t)) { st.kind = 'link'; st.values.link = { url: t }; }
      else { st.kind = 'text'; st.values.text = { text: t }; }
      paintKinds(); paintFields(); update();
    } else if (isImage(file)) setLogo(file);
  }
  paintKinds(); paintFields(); paintMode(); paintDots(); paintLogo(); rebuild(); takeHandoff();
  return () => clearTimeout(timer);
}
