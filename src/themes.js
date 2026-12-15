// Display themes. Names follow the Claude Code CLI's /theme list, plus System and Monochrome.
export const THEMES = [
  { id: 'system', name: 'System', about: 'Follows your phone or computer: dark when your device is dark, light when it is light.' },
  { id: 'dark', name: 'Dark mode', about: 'The signature look: near-black with neon-green glow.' },
  { id: 'light', name: 'Light mode', about: 'Paper-light background. Neon green is too faint on white, so accents switch to a deeper green that stays readable.' },
  { id: 'dark-daltonized', name: 'Dark-daltonized', about: 'Never puts green against red. Pass and fail become blue and orange, and every status also carries an icon.' },
  { id: 'light-daltonized', name: 'Light-daltonized', about: 'The light theme with blue and orange in place of green and red.' },
  { id: 'dark-ansi', name: 'Dark mode (ANSI colors only)', about: 'Only the 16 classic terminal colours, square corners and no glow — like an old console.' },
  { id: 'light-ansi', name: 'Light mode (ANSI colors only)', about: 'The classic terminal palette on a white screen.' },
  { id: 'monochrome', name: 'Monochrome', about: 'Everything in greyscale, pictures and previews included.' },
];

const KEY = 'tools.theme';
const media = matchMedia('(prefers-color-scheme: light)');

// Older saved names from before the rename.
const RENAMED = { 'dark-cbf': 'dark-daltonized', 'light-cbf': 'light-daltonized' };

export function savedTheme() {
  let t = 'system';
  try { t = localStorage.getItem(KEY) || 'system'; } catch { /* private mode */ }
  t = RENAMED[t] || t;
  return THEMES.some((x) => x.id === t) ? t : 'system';
}

export function resolve(id) {
  return id === 'system' ? (media.matches ? 'light' : 'dark') : id;
}

export function applyTheme(id) {
  try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
  document.documentElement.dataset.theme = resolve(id);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#030603');
}

media.addEventListener('change', () => { if (savedTheme() === 'system') applyTheme('system'); });
