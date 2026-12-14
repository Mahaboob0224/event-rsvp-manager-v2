const key = 'rsvp.theme';

export function initialTheme(env = window) {
  try {
    const saved = env.localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // A browser can disable storage independently of media queries.
  }
  return env.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const opposite = (mode) => (mode === 'dark' ? 'light' : 'dark');

export function applyTheme(mode, env = window, persist = true) {
  const root = env.document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  if (persist) {
    try {
      env.localStorage.setItem(key, mode);
    } catch {
      // Keep the in-memory choice usable in private or restricted windows.
    }
  }
}
