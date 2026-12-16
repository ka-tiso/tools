// Files opened or made this session, shared by every tool, so a result from one
// tool can go straight into another. Kept in memory only: nothing is uploaded or stored.
const items = [];
const subs = new Set();

export const isVideo = (f) => f.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v|ogv|3gp|wmv|flv|mpe?g)$/i.test(f.name);
export const isImage = (f) => (f.type.startsWith('image/') && f.type !== 'image/x-icon') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name);
export const isShortText = (f) => (f.type.startsWith('text/plain') || /\.txt$/i.test(f.name)) && f.size <= 1500;

export function asFile(blob, name) {
  return blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'application/octet-stream' });
}

export function shelve(file, from) {
  if (!file) return;
  const i = items.findIndex((x) => x.file === file || (x.file.name === file.name && x.file.size === file.size));
  if (i >= 0) items.splice(i, 1);
  items.unshift({ file, from });
  items.length = Math.min(items.length, 10);
  for (const fn of subs) fn();
}
export const shelfItems = () => items.slice();
export function onShelf(fn) { subs.add(fn); return () => subs.delete(fn); }

// Where a file can go next.
export function nextSteps(file) {
  const out = [];
  if (isVideo(file)) out.push({ route: 'video', label: 'Video Frame extractor', icon: 'video' });
  out.push({ route: 'convert', label: 'Convert', icon: 'convert' });
  if (isImage(file)) out.push({ route: 'qr', label: 'QR logo', icon: 'qr', opts: { as: 'logo' } });
  if (isShortText(file)) out.push({ route: 'qr', label: 'QR code from text', icon: 'qr', opts: { as: 'text' } });
  return out;
}
