import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

// Encode text as UTF-8 bytes (the library defaults to Latin-1).
qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

export const QUIET = 4; // modules of empty margin on every side — the standard minimum
export const LOGO_FRACTION = 0.22; // logo side as a share of the code width (≈5% of its area)

export function makeMatrix(text, ecc) {
  const qr = qrcode(0, ecc);
  qr.addData(text, 'Byte');
  qr.make(); // throws if the data does not fit
  const n = qr.getModuleCount();
  const m = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(qr.isDark(r, c)); m.push(row); }
  return m;
}

const isFinder = (r, c, n) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

function roundRect(ctx, x, y, w, hh, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + hh, rad); ctx.arcTo(x + w, y + hh, x, y + hh, rad);
  ctx.arcTo(x, y + hh, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
}

/** Draw the code onto a canvas `size` px square. */
const DOT_R = 0.5, DOT_BRIDGE = 0.62;

export function drawQr(canvas, m, { fg, bg, dots = 'square', logo = null, size = 600 }) {
  const n = m.length, total = n + QUIET * 2, cell = size / total;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = fg;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!m[r][c] || isFinder(r, c, n)) continue;
    const x = (c + QUIET) * cell, y = (r + QUIET) * cell;
    if (dots === 'dots') {
      // Full-size dots, joined to dark neighbours by a short bridge. Loose dots with gaps
      // between them fail on many phone scanners; joined dots still look dotted but read reliably.
      ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, cell * DOT_R, 0, Math.PI * 2); ctx.fill();
      const t = cell * DOT_BRIDGE, o = (cell - t) / 2;
      if (c + 1 < n && m[r][c + 1] && !isFinder(r, c + 1, n)) ctx.fillRect(x + cell / 2, y + o, cell, t);
      if (r + 1 < n && m[r + 1][c] && !isFinder(r + 1, c, n)) ctx.fillRect(x + o, y + cell / 2, t, cell);
    }
    else if (dots === 'rounded') { roundRect(ctx, x + 0.04 * cell, y + 0.04 * cell, cell * 0.92, cell * 0.92, cell * 0.32); ctx.fill(); }
    else ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cell), Math.ceil(cell));
  }
  // Finder patterns stay solid in every style: scanners rely on them.
  for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    const x = (fc + QUIET) * cell, y = (fr + QUIET) * cell, rad = dots === 'square' ? 0 : cell * 1.6;
    ctx.fillStyle = fg; roundRect(ctx, x, y, 7 * cell, 7 * cell, rad); ctx.fill();
    ctx.fillStyle = bg; roundRect(ctx, x + cell, y + cell, 5 * cell, 5 * cell, rad * 0.6); ctx.fill();
    ctx.fillStyle = fg; roundRect(ctx, x + 2 * cell, y + 2 * cell, 3 * cell, 3 * cell, rad * 0.4); ctx.fill();
  }
  if (logo) {
    const side = n * cell * LOGO_FRACTION, pad = cell * 0.8;
    const x = (size - side) / 2, y = (size - side) / 2;
    ctx.fillStyle = bg; roundRect(ctx, x - pad, y - pad, side + pad * 2, side + pad * 2, cell * 1.2); ctx.fill();
    const k = Math.min(side / logo.width, side / logo.height);
    const w = logo.width * k, hh = logo.height * k;
    ctx.drawImage(logo, (size - w) / 2, (size - hh) / 2, w, hh);
  }
  return canvas;
}

function decode(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
}

function sameBytes(res, text) {
  if (!res) return false;
  const want = new TextEncoder().encode(text);
  const got = res.binaryData || [];
  return got.length === want.length && want.every((v, i) => v === got[i]);
}

/**
 * Scan test: decode the code at small, medium and large sizes, then again with blur and glare.
 * The smallest size gives every module about 3 px — roughly a phone at arm's length.
 */
export function scanCheck(m, text, opts) {
  const n = m.length + QUIET * 2;
  const small = Math.max(150, n * 3);
  const checks = [];
  for (const [label, size] of [[`Read at ${small} px (small print)`, small], [`Read at ${small * 2} px`, small * 2], [`Read at ${Math.max(600, small * 4)} px`, Math.max(600, small * 4)]]) {
    const c = drawQr(document.createElement('canvas'), m, { ...opts, size });
    checks.push({ label, ok: sameBytes(decode(c), text) });
  }
  // Blur + glare + noise, like a quick photo under a ceiling light.
  const base = drawQr(document.createElement('canvas'), m, { ...opts, size: small * 2 });
  const rough = document.createElement('canvas');
  rough.width = rough.height = base.width;
  const ctx = rough.getContext('2d', { willReadFrequently: true });
  ctx.filter = 'blur(1.2px)'; ctx.drawImage(base, 0, 0); ctx.filter = 'none';
  const g = ctx.createRadialGradient(base.width * 0.7, base.height * 0.3, 0, base.width * 0.7, base.height * 0.3, base.width * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, base.width, base.height);
  const img = ctx.getImageData(0, 0, base.width, base.height);
  let seed = 9;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const d = ((seed >> 16) % 25) - 12;
    img.data[i] += d; img.data[i + 1] += d; img.data[i + 2] += d;
  }
  ctx.putImageData(img, 0, 0);
  checks.push({ label: 'Read with blur, glare and noise', ok: sameBytes(decode(rough), text) });
  return checks;
}

/** Vector version for print. */
export function qrSvg(m, { fg, bg, dots = 'square', logoDataUrl = null, logoAspect = 1 }) {
  const n = m.length, total = n + QUIET * 2;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="${dots === 'square' ? 'crispEdges' : 'geometricPrecision'}">`, `<rect width="${total}" height="${total}" fill="${bg}"/>`];
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!m[r][c] || isFinder(r, c, n)) continue;
    const x = c + QUIET, y = r + QUIET;
    if (dots === 'dots') {
      parts.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${DOT_R}" fill="${fg}"/>`);
      const o = (1 - DOT_BRIDGE) / 2;
      if (c + 1 < n && m[r][c + 1] && !isFinder(r, c + 1, n)) parts.push(`<rect x="${x + 0.5}" y="${y + o}" width="1" height="${DOT_BRIDGE}" fill="${fg}"/>`);
      if (r + 1 < n && m[r + 1][c] && !isFinder(r + 1, c, n)) parts.push(`<rect x="${x + o}" y="${y + 0.5}" width="${DOT_BRIDGE}" height="1" fill="${fg}"/>`);
    }
    else if (dots === 'rounded') parts.push(`<rect x="${x + 0.04}" y="${y + 0.04}" width="0.92" height="0.92" rx="0.32" fill="${fg}"/>`);
    else path += `M${x} ${y}h1v1h-1z`;
  }
  if (path) parts.push(`<path d="${path}" fill="${fg}"/>`);
  for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    const x = fc + QUIET, y = fr + QUIET, rad = dots === 'square' ? 0 : 1.6;
    parts.push(`<rect x="${x}" y="${y}" width="7" height="7" rx="${rad}" fill="${fg}"/>`,
      `<rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="${rad * 0.6}" fill="${bg}"/>`,
      `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${rad * 0.4}" fill="${fg}"/>`);
  }
  if (logoDataUrl) {
    const side = n * LOGO_FRACTION, pad = 0.8, x0 = (total - side) / 2;
    parts.push(`<rect x="${x0 - pad}" y="${x0 - pad}" width="${side + pad * 2}" height="${side + pad * 2}" rx="1.2" fill="${bg}"/>`);
    const w = logoAspect >= 1 ? side : side * logoAspect, hh = logoAspect >= 1 ? side / logoAspect : side;
    parts.push(`<image href="${logoDataUrl}" x="${(total - w) / 2}" y="${(total - hh) / 2}" width="${w}" height="${hh}" preserveAspectRatio="xMidYMid meet"/>`);
  }
  parts.push('</svg>');
  return parts.join('');
}
