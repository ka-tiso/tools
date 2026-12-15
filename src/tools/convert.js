import { h, ICONS, loading, download, shareOrDownload, pickFile, toast, sound, fmtBytes, extOf, Cancelled, sendTo, shelfStrip } from '../ui.js';
import { shelve, asFile } from '../lib/shelf.js';
import { categoryOf, targetsFor, convert, renderPdfPages, officeServerOn } from '../lib/convert-engines.js';

const CAT_LABEL = { image: 'Image', pdf: 'PDF document', docx: 'Word document', md: 'Markdown', txt: 'Text file', html: 'Web page', csv: 'Spreadsheet data', json: 'JSON data', audio: 'Audio', video: 'Video', office: 'Office file' };
const QUALITY_COLOR = { great: 'var(--ok)', good: 'var(--fg2)', basic: 'var(--warn)', 'needs server': 'var(--bad)' };

export function render(root, { file, onFile, openIn, handoff }) {
  let hand = handoff; // e.g. { auto: 'mp4', then: 'video' } from the video tool
  const st = { file: null, cat: null, target: null, result: null, history: [] };
  const left = h('section', { class: 'stack', style: { flex: '1 1 25rem', minWidth: 0 }, 'aria-label': 'File and formats' });
  const right = h('section', { class: 'card card-hot stack', style: { flex: '999 1 32.5rem', minWidth: 0 }, 'aria-label': 'Preview' });
  const hist = h('section', { class: 'stack', style: { gap: '0.625rem' }, 'aria-label': 'Done this session' });
  root.append(h('div', { class: 'wrap page' },
    h('h1', { class: 'page-title' }, 'Convert'),
    h('p', { class: 'muted', style: { margin: '0 0 1.5rem' } }, 'Real conversions, done on your device (Office files use the converter server). Only the formats your file can actually become are shown.'),
    h('div', { class: 'split' }, left, right), h('div', { style: { height: '1.75rem' } }), hist));

  const choose = async () => { const f = await pickFile(); if (f) setFile(f); };
  onFile((f) => { setFile(f); return true; });

  function setFile(f) {
    const cat = categoryOf(f);
    if (!cat) { toast(`.${extOf(f.name) || '?'} files aren’t supported yet.`); return; }
    if (st.result?.url) URL.revokeObjectURL(st.result.url);
    Object.assign(st, { file: f, cat, target: null, result: null });
    shelve(f, 'Convert');
    paintLeft(); paintRight();
  }

  function paintLeft() {
    if (!st.file) {
      left.replaceChildren(h('div', { class: 'dropzone', role: 'button', tabindex: '0', onclick: choose, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } } },
        h('div', { html: ICONS.upload, style: { width: '3.5rem', height: '3.5rem', color: 'var(--accent)' } }),
        h('div', { class: 'pixel' }, 'Drop a file here'),
        h('div', { class: 'muted' }, 'Images, PDF, Word, Markdown, text, CSV, JSON, audio, video'),
        h('span', { class: 'btn-primary btn', style: { pointerEvents: 'none' } }, 'Choose file')),
        h('div', { class: 'note' }, officeServerOn() ? 'PowerPoint, Excel and other Office files are converted on our converter server.' : 'PowerPoint, Excel and old .doc files need the converter server, which isn’t switched on for this site yet.'),
        shelfStrip({ title: 'Recent files', onPick: setFile }));
      return;
    }
    const targets = targetsFor(st.cat, st.file);
    const groups = [...new Set(targets.map((t) => t.group))];
    left.replaceChildren(
      h('div', { class: 'card row', style: { flexWrap: 'nowrap', gap: '0.875rem', padding: '0.875rem' } },
        h('div', { class: 'mono', style: { width: '3.25rem', height: '3.75rem', flex: 'none', borderRadius: '0.375rem', background: 'var(--surf2)', border: '1px solid var(--accent)', display: 'grid', placeItems: 'end center', paddingBottom: '0.375rem', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--accent)', textTransform: 'uppercase' } }, extOf(st.file.name).slice(0, 5) || '?'),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { fontWeight: 600, overflowWrap: 'anywhere' } }, st.file.name), h('div', { class: 'muted', style: { fontSize: '0.8125rem' } }, `${CAT_LABEL[st.cat]} · ${fmtBytes(st.file.size)}`)),
        h('button', { class: 'icon-btn', 'aria-label': 'Choose a different file', onclick: choose, html: ICONS.close })),
      sendTo(st.file, st.file.name, { exclude: 'convert', label: 'Or open in' }),
      ...groups.map((g) => h('div', { class: 'stack', style: { gap: '0.625rem' } },
        h('h2', { class: 'mono muted', style: { fontSize: '0.8125rem', letterSpacing: '.08em', fontWeight: 600 } }, 'CONVERT TO — ' + g.toUpperCase()),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(7.5rem, 1fr))', gap: '0.625rem' } },
          targets.filter((t) => t.group === g).map((t) => {
            const disabled = t.quality === 'needs server';
            const on = st.target === t;
            return h('button', {
              class: 'card', disabled, 'aria-pressed': String(on), title: t.note || '',
              style: { padding: '0.75rem 0.875rem', textAlign: 'left', minHeight: '4.5rem', borderColor: on ? 'var(--accent)' : 'var(--line)', background: on ? 'var(--accent-soft)' : 'var(--surf)', opacity: disabled ? 0.6 : 1, cursor: disabled ? 'not-allowed' : 'pointer' },
              onclick: () => run(t),
            }, h('div', { class: 'pixel', style: { fontSize: '0.9375rem' } }, t.label), h('div', { style: { fontSize: '0.75rem', color: QUALITY_COLOR[t.quality] } }, t.quality));
          })),
        ...targets.filter((t) => t.group === g && t.note).map((t) => h('div', { class: 'muted', style: { fontSize: '0.75rem' } }, `${t.label}: ${t.note}`)))),
      h('p', { class: 'muted', style: { fontSize: '0.8125rem', margin: 0 } }, 'great = matches the original · good = small differences · basic = text only'));
  }

  async function run(t) {
    st.target = t; paintLeft();
    const ctl = new AbortController();
    let ui = null;
    const heavy = ['audio', 'video', 'office'].includes(st.cat) || st.cat === 'pdf';
    const showTimer = setTimeout(() => { ui = loading({ title: `To ${t.label}`, iconName: 'convert', onCancel: () => ctl.abort() }); }, heavy ? 0 : 350);
    try {
      const out = await convert(st.file, st.cat, t.ext, {
        signal: ctl.signal,
        onProgress: (p) => ui?.set(p * 100),
        onStatus: (s) => ui?.set(null, s),
      });
      if (st.result?.url) URL.revokeObjectURL(st.result.url);
      st.result = { ...out, url: URL.createObjectURL(out.blob), target: t };
      st.history.unshift({ from: st.file.name, name: out.name, blob: out.blob, size: out.blob.size });
      shelve(asFile(out.blob, out.name), 'Convert');
      sound.play('ok');
      paintRight(); paintHistory();
      if (hand?.then) { // handed over by another tool: send the result straight back
        const back = hand.then; hand = null;
        toast('Converted — continuing in ' + (back === 'video' ? 'Video → AI' : back), 2500);
        openIn(back, asFile(out.blob, out.name));
      }
    } catch (e) {
      if (!(e instanceof Cancelled)) { console.error(e); toast(e.message || 'That conversion failed.', 6000); }
      st.target = null; paintLeft();
    } finally { clearTimeout(showTimer); ui?.close(); }
  }

  async function preview(r) {
    const type = r.blob.type;
    const frame = { width: '100%', maxHeight: '35rem', borderRadius: '0.5rem', background: 'var(--bg)' };
    if (type.startsWith('image/')) return h('img', { src: r.url, alt: 'Converted image', style: { ...frame, objectFit: 'contain', display: 'block' } });
    if (type.startsWith('audio/')) return h('audio', { src: r.url, controls: true, style: { width: '100%' } });
    if (type.startsWith('video/')) return h('video', { src: r.url, controls: true, style: { ...frame, display: 'block' } });
    if (type === 'application/pdf') {
      try {
        const { pages, total } = await renderPdfPages(new Uint8Array(await r.blob.arrayBuffer()), { scale: 1.3, maxPages: 3 });
        return h('div', { class: 'stack', style: { gap: '0.625rem' } }, h('div', { class: 'mono muted', style: { fontSize: '0.75rem' } }, `${total} page${total === 1 ? '' : 's'}${total > 3 ? ' · showing the first 3' : ''}`),
          pages.map((p) => h('img', { src: URL.createObjectURL(p), alt: 'PDF page', style: { width: '100%', borderRadius: '0.25rem', boxShadow: '0 0.25rem 1.5rem rgba(0,0,0,.35)' } })));
      } catch { return h('div', { class: 'muted' }, 'Preview not available — the file is ready to download.'); }
    }
    if (r.pages) return h('div', { class: 'stack', style: { gap: '0.625rem' } }, h('div', { class: 'mono muted', style: { fontSize: '0.75rem' } }, `${r.pages.length} pages in a ZIP · first page:`), h('img', { src: URL.createObjectURL(r.pages[0]), alt: 'First page', style: { width: '100%', borderRadius: '0.25rem' } }));
    if (type.startsWith('text/html')) return h('iframe', { sandbox: '', srcdoc: await r.blob.text(), title: 'HTML preview', style: { ...frame, height: '32.5rem', border: '1px solid var(--line)', background: '#fff' } });
    if (type.startsWith('text/') || type.includes('json') || type.includes('csv')) {
      const t = await r.blob.text();
      return h('pre', { class: 'mono', style: { ...frame, margin: 0, padding: '1rem', overflow: 'auto', fontSize: '0.8125rem', whiteSpace: 'pre-wrap', border: '1px solid var(--line)' } }, t.slice(0, 20000) + (t.length > 20000 ? '\n…' : ''));
    }
    return h('div', { class: 'muted' }, 'Ready to download.');
  }

  async function paintRight() {
    if (!st.result) {
      right.replaceChildren(h('h2', { class: 'section-title' }, 'Preview'),
        h('div', { class: 'muted', style: { padding: '3.75rem 0', textAlign: 'center' } }, st.file ? 'Pick a format on the left to see the result here.' : 'Your converted file shows up here before you download it.'));
      return;
    }
    const r = st.result;
    const pv = await preview(r);
    right.replaceChildren(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', { class: 'section-title', style: { overflowWrap: 'anywhere' } }, 'Preview · ' + r.name), h('span', { class: 'mono muted', style: { fontSize: '0.75rem' } }, fmtBytes(r.blob.size))),
      pv,
      h('div', { class: 'row' },
        h('button', { class: 'btn-primary btn', style: { flex: '1 1 13.75rem' }, onclick: () => { download(r.blob, r.name); sound.play('ok'); } }, 'Download ' + extOf(r.name).toUpperCase()),
        h('button', { class: 'btn', style: { minHeight: '3.5rem' }, onclick: () => shareOrDownload(r.blob, r.name) }, 'Share')),
      h('div', { class: 'sendto' }, h('span', { class: 'label' }, 'Next'),
        h('button', { class: 'btn', onclick: () => setFile(asFile(r.blob, r.name)) }, h('span', { html: ICONS.convert, style: { display: 'contents' } }), 'Convert this result')),
      sendTo(r.blob, r.name, { exclude: 'convert', label: 'Send result to' }));
  }

  function paintHistory() {
    if (!st.history.length) { hist.replaceChildren(); return; }
    hist.replaceChildren(h('h2', { class: 'section-title' }, 'Done this session'),
      ...st.history.slice(0, 12).map((x) => h('div', { class: 'card row', style: { padding: '0.75rem 1rem', justifyContent: 'space-between' } },
        h('span', { class: 'mono', style: { fontSize: '0.875rem', overflowWrap: 'anywhere' } }, `${x.from} → ${x.name}`),
        h('span', { class: 'row', style: { gap: '0.75rem' } }, h('span', { class: 'ok', style: { fontSize: '0.8125rem' } }, `done ✓ · ${fmtBytes(x.size)}`),
          h('button', { class: 'btn', onclick: () => download(x.blob, x.name) }, 'Download')))));
  }

  if (file) {
    setFile(file);
    if (hand?.auto && st.file) {
      const t = targetsFor(st.cat, st.file).find((x) => x.ext === hand.auto && x.quality !== 'needs server');
      if (t) run(t); else { toast(`This file can’t be turned into ${hand.auto.toUpperCase()} here.`); hand = null; }
    }
  } else { paintLeft(); paintRight(); }
  return () => { if (st.result?.url) URL.revokeObjectURL(st.result.url); };
}
