import { h, ICONS, loading, download, shareOrDownload, pickFile, toast, sound, fmtBytes, fmtTime, baseName, Cancelled } from '../ui.js';
import { openVideo, analyse, plan, extract, contactSheets, storyboardPdf, zipPack, sheetsZip, promptText, DETAIL } from '../lib/video-pack.js';

const isPhone = () => matchMedia('(pointer: coarse)').matches && innerWidth < 900;

export function render(root, { file, onFile, navigate }) {
  const st = { info: null, an: null, name: '', detail: 1, maxFrames: 600, format: 'sheets', frames: [], removed: new Set(), cache: new Map(), busy: false };
  const body = h('div', { class: 'stack', style: { gap: '24px' } });
  root.append(h('div', { class: 'wrap page' },
    h('h1', { class: 'page-title' }, 'Video → AI'),
    h('p', { class: 'muted', style: { margin: '0 0 24px' } }, 'Smart frames for Claude or any AI that reads images. Your video never leaves this device.'),
    body));

  const start = async (f) => {
    if (!f) return;
    if (!(f.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v|ogv)$/i.test(f.name))) { toast('That is not a video file. Try the Convert tool for other files.'); return; }
    if (st.busy) return;
    await load(f);
  };
  onFile((f) => { start(f); return true; });

  function empty() {
    body.replaceChildren(h('label', { class: 'dropzone', tabindex: '0', onclick: async (e) => { e.preventDefault(); start(await pickFile({ accept: 'video/*' })); },
      onkeydown: async (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(await pickFile({ accept: 'video/*' })); } } },
      h('div', { html: ICONS.upload, style: { width: '56px', height: '56px', color: 'var(--accent)' } }),
      h('div', { class: 'pixel' }, 'Drop a video here'),
      h('div', { class: 'muted' }, 'mp4, mov, webm — anything your browser can play'),
      h('span', { class: 'btn-primary btn', style: { pointerEvents: 'none' } }, 'Choose video')),
    h('div', { class: 'src-btns', style: { margin: '0 auto' } },
      h('button', { class: 'btn', onclick: async () => start(await pickFile({ accept: 'video/*' })) }, h('span', { html: ICONS.folder, style: { display: 'contents' } }), 'Files'),
      h('button', { class: 'btn', onclick: async () => start(await pickFile({ accept: 'video/*' })) }, h('span', { html: ICONS.photo, style: { display: 'contents' } }), 'Gallery'),
      h('button', { class: 'btn', onclick: async () => start(await pickFile({ accept: 'video/*', capture: 'environment' })) }, h('span', { html: ICONS.camera, style: { display: 'contents' } }), 'Camera')));
  }

  async function load(f) {
    st.busy = true;
    const ctl = new AbortController();
    const ui = loading({ title: 'Video → AI', iconName: 'video', onCancel: () => ctl.abort() });
    try {
      ui.set(null, 'Opening video…');
      if (st.info) { URL.revokeObjectURL(st.info.url); for (const v of st.cache.values()) URL.revokeObjectURL(v.url); }
      st.cache = new Map(); st.removed = new Set();
      try { st.info = await openVideo(f); }
      catch {
        ui.close(); st.busy = false;
        body.replaceChildren(h('div', { class: 'note note-bad' }, 'Your browser can\'t play this video format. ',
          h('a', { href: '#/convert', onclick: (e) => { e.preventDefault(); window.__openFile(f); } }, 'Convert it to MP4 first'), ', then bring it back here.'));
        return;
      }
      st.name = f.name; st.size = f.size;
      if (isPhone() && st.info.duration > 15 * 60) toast('Long video on a phone — this may take a while and use a lot of memory.', 5000);
      st.an = await analyse(st.info, { signal: ctl.signal, onProgress: (p) => ui.set(p * 70, p < 0.5 ? 'Reading video in 1-second chunks…' : 'Measuring motion and finding scene cuts…') });
      await replan(ui, ctl.signal, 70);
      sound.play('ok');
      results();
    } catch (e) {
      if (!(e instanceof Cancelled)) { console.error(e); toast('Something went wrong while reading the video.'); }
      if (!st.an) empty();
    } finally { ui.close(); st.busy = false; }
  }

  async function replan(ui, signal, from = 0) {
    const times = plan(st.an, { detail: st.detail, maxFrames: st.maxFrames });
    st.frames = await extract(st.info, times, { cache: st.cache, signal, onProgress: (p) => ui.set(from + p * (100 - from), 'Picking frames…') });
  }

  const kept = () => st.frames.filter((f) => !st.removed.has(f.t.toFixed(3)));

  function timeline() {
    const c = h('canvas', { role: 'img', 'aria-label': 'Motion over time, with kept frames and scene cuts', style: { width: '100%', height: '150px', display: 'block' } });
    const draw = () => {
      const css = getComputedStyle(document.documentElement);
      const col = (n) => css.getPropertyValue(n).trim();
      const w = c.clientWidth || 800, hh = 150, dpr = devicePixelRatio || 1;
      c.width = w * dpr; c.height = hh * dpr;
      const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
      const D = st.an.duration, barsH = 110;
      const n = st.an.chunks.length, bw = w / n;
      for (const ch of st.an.chunks) {
        const bh = Math.max(2, ch.intensity * (barsH - 6));
        ctx.globalAlpha = ch.intensity > 0.5 ? 0.9 : 0.4; ctx.fillStyle = col('--accent');
        ctx.fillRect(ch.s * bw + 0.5, barsH - bh, Math.max(1, bw - 1), bh);
      }
      ctx.globalAlpha = 1; ctx.fillStyle = col('--line2'); ctx.fillRect(0, barsH, w, 1);
      ctx.fillStyle = col('--accent');
      for (const f of kept()) ctx.fillRect((f.t / D) * w, barsH + 6, 1.5, 14);
      ctx.strokeStyle = col('--warn'); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
      for (const t of st.an.cuts) { const x = (t / D) * w; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, barsH + 20); ctx.stroke(); }
      ctx.setLineDash([]); ctx.fillStyle = col('--muted'); ctx.font = '11px "JetBrains Mono", monospace';
      for (let i = 0; i <= 4; i++) { const t = (D * i) / 4; const tx = fmtTime(t); ctx.fillText(tx, Math.min(w - ctx.measureText(tx).width, (w * i) / 4), hh - 4); }
    };
    requestAnimationFrame(draw);
    const ro = new ResizeObserver(draw); ro.observe(c);
    return { el: c, draw };
  }

  function results() {
    const a = st.an;
    const tl = timeline();
    const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' } });
    const countEl = h('h2', { class: 'section-title' });
    const summary = h('div', { class: 'mono', style: { fontSize: '13px', padding: '12px 14px', borderRadius: '10px', background: 'var(--surf2)', lineHeight: '1.6' } });
    const paintGrid = () => {
      const all = st.frames;
      countEl.textContent = `Preview · ${kept().length} frames kept`;
      grid.replaceChildren(...all.map((f) => {
        const key = f.t.toFixed(3), off = st.removed.has(key);
        return h('button', {
          class: 'card', style: { padding: 0, overflow: 'hidden', opacity: off ? 0.35 : 1, textAlign: 'left', borderColor: off ? 'var(--line)' : f.tag === 'cut' ? 'var(--warn)' : 'var(--line)' },
          'aria-pressed': String(!off), 'aria-label': `Frame at ${fmtTime(f.t, 1)} — ${off ? 'removed, click to keep' : 'kept, click to remove'}`,
          onclick: () => { off ? st.removed.delete(key) : st.removed.add(key); paintGrid(); tl.draw(); paintSummary(); },
        }, h('img', { src: f.url, alt: '', loading: 'lazy', style: { width: '100%', aspectRatio: `${f.w} / ${f.h}`, objectFit: 'cover', display: 'block' } }),
        h('div', { class: 'mono', style: { padding: '6px 8px', fontSize: '12px', display: 'flex', justifyContent: 'space-between', color: f.tag === 'action' ? 'var(--accent)' : f.tag === 'cut' ? 'var(--warn)' : 'var(--muted)' } },
          h('span', {}, fmtTime(f.t, 1)), h('span', {}, off ? 'removed' : f.tag === 'start' ? 'start' : f.tag)));
      }));
    };
    const paintSummary = () => {
      const n = kept().length, sheets = Math.ceil(n / 12);
      const est = st.format === 'zip' ? n * 110000 : sheets * 420000;
      summary.replaceChildren(
        st.format === 'zip' ? `${n} frames + contact sheets + manifest` : st.format === 'pdf' ? `1 PDF · ${sheets + 1} pages` : `${sheets} contact sheets`,
        h('br'), `about ${fmtBytes(est)}`, h('br'),
        h('span', { class: 'ok' }, st.format === 'zip' ? '✓ for developers and API pipelines' : sheets <= 20 ? '✓ small enough for one chat message' : '! large — split it across a few messages'));
    };

    const detailIn = h('input', { type: 'range', class: 'range', min: 0, max: 4, step: 1, value: st.detail, id: 'detail' });
    const detailLabel = h('span', { class: 'mono', style: { fontSize: '12px', color: 'var(--accent)' } }, DETAIL[st.detail].label);
    detailIn.addEventListener('input', () => { detailLabel.textContent = DETAIL[+detailIn.value].label; });
    detailIn.addEventListener('change', async () => {
      st.detail = +detailIn.value;
      const ctl = new AbortController();
      const ui = loading({ title: 'Video → AI', iconName: 'video', onCancel: () => ctl.abort() });
      try { await replan(ui, ctl.signal); st.removed.clear(); } catch (e) { if (!(e instanceof Cancelled)) toast('Could not update the frames.'); }
      finally { ui.close(); }
      paintGrid(); tl.draw(); paintSummary();
    });
    const fmtOpt = (val, title, desc) => h('label', { class: 'row', style: { gap: '10px', padding: '12px', border: '1px solid var(--line)', borderRadius: '10px', alignItems: 'flex-start', flexWrap: 'nowrap', cursor: 'pointer' } },
      h('input', { type: 'radio', name: 'fmt', value: val, checked: st.format === val, style: { accentColor: 'var(--accent)', marginTop: '4px', width: '18px', height: '18px', flex: 'none' }, onchange: () => { st.format = val; paintSummary(); } }),
      h('span', {}, h('strong', {}, title), h('br'), h('span', { class: 'muted', style: { fontSize: '14px' } }, desc)));

    const dlBtn = h('button', { class: 'btn-primary btn' }, isPhone() ? 'Share to an AI app' : 'Download pack');
    const altBtn = h('button', { class: 'btn' }, isPhone() ? 'Save to phone' : 'Share');
    const copyBtn = h('button', { class: 'btn' }, 'Copy prompt');
    const prompt = () => promptText({ name: st.name, an: a, frames: kept(), detail: st.detail, format: st.format });

    async function build() {
      const frames = kept();
      if (!frames.length) { toast('Keep at least one frame.'); return null; }
      const ctl = new AbortController();
      const ui = loading({ title: 'Packing', iconName: 'video', onCancel: () => ctl.abort() });
      try {
        const sheets = await contactSheets(frames, { name: st.name, signal: ctl.signal, onProgress: (p) => ui.set(p * 85, 'Drawing contact sheets…') });
        ui.set(90, 'Packing files…');
        const base = baseName(st.name) + '-ai-pack';
        if (st.format === 'pdf') return { blob: await storyboardPdf(sheets, { prompt: prompt(), title: `${st.name} — AI pack` }), name: base + '.pdf' };
        if (st.format === 'zip') {
          const manifest = { source: st.name, duration: a.duration, width: a.width, height: a.height, fps: a.fps, detail: DETAIL[st.detail].label,
            sceneCuts: a.cuts, frames: frames.map((f, i) => ({ index: i + 1, time: +f.t.toFixed(3), tag: f.tag, motion: +(a.chunks[Math.floor(f.t)]?.intensity ?? 0).toFixed(3) })) };
          return { blob: await zipPack({ frames, sheets, prompt: prompt(), manifest }), name: base + '.zip' };
        }
        if (sheets.length === 1) return { blob: sheets[0].blob, name: base + '.jpg' };
        return { blob: await sheetsZip(sheets, prompt()), name: base + '-sheets.zip' };
      } catch (e) { if (!(e instanceof Cancelled)) { console.error(e); toast('Could not build the pack.'); } return null; }
      finally { ui.close(); }
    }
    const doDownload = async () => { const r = await build(); if (r) { download(r.blob, r.name); sound.play('ok'); toast('Pack saved. Paste the prompt with it in your AI chat.'); } };
    const doShare = async () => { const r = await build(); if (r) { await shareOrDownload(r.blob, r.name, prompt()); sound.play('ok'); } };
    dlBtn.onclick = isPhone() ? doShare : doDownload;
    altBtn.onclick = isPhone() ? doDownload : doShare;
    copyBtn.onclick = async () => { try { await navigator.clipboard.writeText(prompt()); toast('Prompt copied'); } catch { toast('Could not copy — your browser blocked it.'); } };

    body.replaceChildren(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('div', { class: 'row', style: { gap: '8px' } },
          h('span', { class: 'chip', style: { color: 'var(--fg)' } }, st.name), h('span', { class: 'chip' }, fmtTime(a.duration)),
          h('span', { class: 'chip' }, `${a.width}×${a.height}`), h('span', { class: 'chip' }, `≈${a.fps} fps`), h('span', { class: 'chip' }, fmtBytes(st.size)),
          h('span', { class: 'chip ok' }, `${a.cuts.length} scene cuts`)),
        h('button', { class: 'btn', onclick: async () => start(await pickFile({ accept: 'video/*' })) }, 'Another video')),
      h('section', { class: 'card stack', style: { gap: '10px' }, 'aria-label': 'Motion timeline' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', { class: 'section-title' }, 'Motion timeline'),
          h('div', { class: 'row muted', style: { gap: '16px', fontSize: '13px' } },
            h('span', {}, h('span', { style: { display: 'inline-block', width: '10px', height: '10px', background: 'var(--accent)', opacity: .6, marginRight: '6px' } }), 'motion per second'),
            h('span', {}, h('span', { style: { display: 'inline-block', width: '2px', height: '12px', background: 'var(--accent)', marginRight: '6px' } }), 'frame kept'),
            h('span', {}, h('span', { style: { display: 'inline-block', height: '12px', borderLeft: '2px dashed var(--warn)', marginRight: '6px' } }), 'scene cut'))),
        tl.el),
      h('div', { class: 'split' },
        h('section', { class: 'main stack', style: { gap: '12px' }, 'aria-label': 'Frames' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, countEl, h('span', { class: 'muted', style: { fontSize: '13px' } }, 'click a frame to drop it')), grid),
        h('aside', { class: 'side card card-hot stack sticky', 'aria-label': 'Build the pack' },
          h('h2', { class: 'section-title' }, 'Build the pack'),
          h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('label', { class: 'label', for: 'detail' }, 'Detail'), detailLabel), detailIn,
            h('div', { class: 'row muted', style: { justifyContent: 'space-between', fontSize: '12px' } }, h('span', {}, 'fewer frames'), h('span', {}, 'every frame in action'))),
          h('fieldset', { style: { border: 0, padding: 0, margin: 0 }, class: 'stack' },
            h('legend', { class: 'label', style: { marginBottom: '8px' } }, 'Format'),
            fmtOpt('sheets', 'Contact sheets', '12 frames per image, timestamps printed on. Fewest uploads.'),
            fmtOpt('pdf', 'PDF storyboard', 'One file: the prompt, then every sheet.'),
            fmtOpt('zip', 'ZIP: frames + JSON', 'Every frame, the sheets and a manifest — for developers.')),
          summary, dlBtn, h('div', { class: 'row' }, altBtn, copyBtn))));
    paintGrid(); paintSummary();
  }

  if (file) start(file); else empty();
  return () => { if (st.info) URL.revokeObjectURL(st.info.url); for (const v of st.cache.values()) URL.revokeObjectURL(v.url); };
}
