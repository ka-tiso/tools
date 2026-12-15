// Colour maths for the QR contrast rules.
export function hexToRgb(hex) {
  const m = hex.replace('#', '').match(/^([0-9a-f]{6})$/i);
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hh = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh / 6, s, l];
}
function hslToRgb([hh, s, l]) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}
function shift(hex, dl) {
  const [hh, s, l] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([hh, s, Math.max(0, Math.min(1, l + dl))]));
}

/**
 * QR rules for old phone cameras: the code must be darker than its background,
 * with a contrast ratio of at least `min`. Returns safe colours and what changed.
 */
export function safeQrColors(fg, bg, min = 4.5) {
  const notes = [];
  let f = fg.toUpperCase(), b = bg.toUpperCase();
  if (luminance(f) > luminance(b)) { [f, b] = [b, f]; notes.push('Light codes on dark backgrounds fail on many phones, so the colours were swapped.'); }
  let guard = 0;
  while (contrast(f, b) < min && guard++ < 60) {
    if (luminance(f) > 0.002) f = shift(f, -0.03); else b = shift(b, +0.03);
  }
  if (f !== fg.toUpperCase() && !notes.length) notes.push(`${fg.toUpperCase()} is too light to scan reliably, so the code colour was darkened to ${f}.`);
  if (b !== bg.toUpperCase() && luminance(fg) <= luminance(bg)) notes.push(`The background was lightened to ${b} for contrast.`);
  return { fg: f, bg: b, ratio: contrast(f, b), notes };
}
