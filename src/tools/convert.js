import { h, ICONS, loading, download, shareOrDownload, pickFile, toast, sound, fmtBytes, extOf, Cancelled } from '../ui.js';
import { categoryOf, targetsFor, convert, renderPdfPages, officeServerOn } from '../lib/convert-engines.js';

const CAT_LABEL = { image: 'Image', pdf: 'PDF document', docx: 'Word document', md: 'Markdown', txt: 'Text file', html: 'Web page', csv: 'Spreadsheet data', json: 'JSON data', audio: 'Audio', video: 'Video', office: 'Office file' };
const QUALITY_COLOR = { great: 'var(--ok)', good: 'var(--fg2)', basic: 'var(--warn)', 'needs server': 'var(--bad)' };

export function render(root, { file, onFile }) {
  const st = { file: null, cat: null, target: null, result: null, history: [] };
  const left = h('section', { class: 'stack', style: { flex: '1 1 400px', minWidth: 0 }, 'aria-label': 'File and formats' });
  const right = h('section', { class: 'card card-hot stack', style: { flex: '999 1 520px', minWidth: 0 }, 'aria-label': 'Preview' });
  const hist = h('section', { class: 'stack', style: { gap: '10px' }, 'aria-label': 'Done this session' });
  root.append(h('div', { class: 'wrap page' },
    h('h1', { class: 'page-title' }, 'Convert'),
    h('p', { class: 'muted', style: { margin: '0 0 24px' } }, 'Real conversions, done on your device (Office files use the converter server). Only the formats your file can actually become are shown.'),
    h('div', { class: 'split' }, left, right), h('div', { style: { height: '28px' } }), hist));

  const choose = async () => { const f = await pickFile(); if (f) setFile(f); };
  onFile((f) => { setFile(f); return true; });

  function setFile(f) {
    const cat = categoryOf(f);
    if (!cat) { toast(`.${extOf(f.name) || '?'} files aren’t supported yet.`); return; }
    if (st.result?.url) URL.revokeObjectURL(st.result.url);
    Object.assign(st, { file: f, cat, target: null, result: null });
    paintLeft(); paintRight();
  }

  function paintLeft() {
    if (!st.file) {
      left.replaceChildren(h('div', { class: 'dropzone', role: 'button', tabindex: '0', onclick: choose, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } } },
        h('div', { html: ICONS.upload, style: { width: '56px', height: '56px', color: 'var(--accent)' } }),
        h('div', { class: 'pixel' }, 'Drop a file here'),
        h('div', { class: 'muted' }, 'Images, PDF, Word, Markdown, text, CSV, JSON, audio, video'),
        h('span', { class: 'btn-primary btn', style: { pointerEvents: 'none' } }, 'Choose file')),
        h('div', { class: 'note' }, officeServerOn() ? 'PowerPoint, Excel and other Office files are converted on our converter server.' : 'PowerPoint, Excel and old .doc files need the converter server, which isn’t switched on for this site yet.'));
      return;
    }
    const targets = targetsFor(st.cat, st.file);
    const groups = [...new Set(targets.map((t) => t.group))];
    left.replaceChildren(
      h('div', { class: 'card row', style: { flexWrap: 'nowrap', gap: '14px', padding: '14px' } },
        h('div', { class: 'mono', style: { width: '52px', height: '60px', flex: 'none', borderRadius: '6px', background: 'var(--surf2)', border: '1px solid var(--accent)', display: 'grid', placeItems: 'end center', paddingBottom: '6px', fontSize: '11px', fontWeight: 600, color: 'var(--accent)', textTransform: 'uppercase' } }, extOf(st.file.name).slice(0, 5) || '?'),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { fontWeight: 600, overflowWrap: 'anywhere' } }, st.file.name), h('div', { class: 'muted', style: { fontSize: '13px' } }, `${CAT_LABEL[st.cat]} · ${fmtBytes(st.file.size)}`)),
        h('button', { class: 'icon-btn', 'aria-label': 'Choose a different file', onclick: choose, html: ICONS.close })),
      ...groups.map((g) => h('div', { class: 'stack', style: { gap: '10px' } },
        h('h2', { class: 'mono muted', style: { fontSize: '13px', letterSpacing: '.08em', fontWeight: 600 } }, 'CONVERT TO — ' + g.toUpperCase()),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px' } },
          targets.filter((t) => t.group === g).map((t) => {
            const disabled = t.quality === 'needs server';
            const on = st.target === t;
            return h('button', {
              class: 'card', disabled, 'aria-pressed': String(on), title: t.note || '',
              style: { padding: '12px 14px', textAlign: 'left', minHeight: '72px', borderColor: on ? 'var(--accent)' : 'var(--line)', background: on ? 'var(--accent-soft)' : 'var(--surf)', opacity: disabled ? 0.6 : 1, cursor: disabled ? 'not-allowed' : 'pointer' },
              onclick: () => run(t),
            }, h('div', { class: 'pixel', style: { fontSize: '15px' } }, t.label), h('div', { style: { fontSize: '12px', color: QUALITY_COLOR[t.quality] } }, t.quality));
          })),
        ...targets.filter((t) => t.group === g && t.note).map((t) => h('div', { class: 'muted', style: { fontSize: '12px' } }, `${t.label}: ${t.note}`)))),
      h('p', { class: 'muted', style: { fontSize: '13px', margin: 0 } }, 'great = matches the original · good = small differences · basic = text only'));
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
      sound.play('ok');
      paintRight(); paintHistory();
    } catch (e) {
      if (!(e instanceof Cancelled)) { console.error(e); toast(e.message || 'That conversion failed.', 6000); }
      st.target = null; paintLeft();
    } finally { clearTimeout(showTimer); ui?.close(); }
  }

  async function preview(r) {
    const type = r.blob.type;
    const frame = { width: '100%', maxHeight: '560px', borderRadius: '8px', background: 'var(--bg)' };
    if (type.startsWith('image/')) return h('img', { src: r.url, alt: 'Converted image', style: { ...frame, objectFit: 'contain', display: 'block' } });
    if (type.startsWith('audio/')) return h('audio', { src: r.url, controls: true, style: { width: '100%' } });
    if (type.startsWith('video/')) return h('video', { src: r.url, controls: true, style: { ...frame, display: 'block' } });
    if (type === 'application/pdf') {
      try {
        const { pages, total } = await renderPdfPages(new Uint8Array(await r.blob.arrayBuffer()), { scale: 1.3, maxPages: 3 });
        return h('div', { class: 'stack', style: { gap: '10px' } }, h('div', { class: 'mono muted', style: { fontSize: '12px' } }, `${total} page${total === 1 ? '' : 's'}${total > 3 ? ' · showing the first 3' : ''}`),
          pages.map((p) => h('img', { src: URL.createObjectURL(p), alt: 'PDF page', style: { width: '100%', borderRadius: '4px', boxShadow: '0 4px 24px rgba(0,0,0,.35)' } })));
      } catch { return h('div', { class: 'muted' }, 'Preview not available — the file is ready to download.'); }
    }
    if (r.pages) return h('div', { class: 'stack', style: { gap: '10px' } }, h('div', { class: 'mono muted', style: { fontSize: '12px' } }, `${r.pages.length} pages in a ZIP · first page:`), h('img', { src: URL.createObjectURL(r.pages[0]), alt: 'First page', style: { width: '100%', borderRadius: '4px' } }));
    if (type.startsWith('text/html')) return h('iframe', { sandbox: '', srcdoc: await r.blob.text(), title: 'HTML preview', style: { ...frame, height: '520px', border: '1px solid var(--line)', background: '#fff' } });
    if (type.startsWith('text/') || type.includes('json') || type.includes('csv')) {
      const t = await r.blob.text();
      return h('pre', { class: 'mono', style: { ...frame, margin: 0, padding: '16px', overflow: 'auto', fontSize: '13px', whiteSpace: 'pre-wrap', border: '1px solid var(--line)' } }, t.slice(0, 20000) + (t.length > 20000 ? '\n…' : ''));
    }
    return h('div', { class: 'muted' }, 'Ready to download.');
  }

  async function paintRight() {
    if (!st.result) {
      right.replaceChildren(h('h2', { class: 'section-title' }, 'Preview'),
        h('div', { class: 'muted', style: { padding: '60px 0', textAlign: 'center' } }, st.file ? 'Pick a format on the left to see the result here.' : 'Your converted file shows up here before you download it.'));
      return;
    }
    const r = st.result;
    const pv = await preview(r);
    right.replaceChildren(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', { class: 'section-title', style: { overflowWrap: 'anywhere' } }, 'Preview · ' + r.name), h('span', { class: 'mono muted', style: { fontSize: '12px' } }, fmtBytes(r.blob.size))),
      pv,
      h('div', { class: 'row' },
        h('button', { class: 'btn-primary btn', style: { flex: '1 1 220px' }, onclick: () => { download(r.blob, r.name); sound.play('ok'); } }, 'Download ' + extOf(r.name).toUpperCase()),
        h('button', { class: 'btn', style: { minHeight: '56px' }, onclick: () => shareOrDownload(r.blob, r.name) }, 'Share')));
  }

  function paintHistory() {
    if (!st.history.length) { hist.replaceChildren(); return; }
    hist.replaceChildren(h('h2', { class: 'section-title' }, 'Done this session'),
      ...st.history.slice(0, 12).map((x) => h('div', { class: 'card row', style: { padding: '12px 16px', justifyContent: 'space-between' } },
        h('span', { class: 'mono', style: { fontSize: '14px', overflowWrap: 'anywhere' } }, `${x.from} → ${x.name}`),
        h('span', { class: 'row', style: { gap: '12px' } }, h('span', { class: 'ok', style: { fontSize: '13px' } }, `done ✓ · ${fmtBytes(x.size)}`),
          h('button', { class: 'btn', onclick: () => download(x.blob, x.name) }, 'Download')))));
  }

  if (file) setFile(file); else { paintLeft(); paintRight(); }
  return () => { if (st.result?.url) URL.revokeObjectURL(st.result.url); };
}
