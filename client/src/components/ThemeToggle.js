import { createElement as h, useState } from 'react';
import { applyTheme, opposite } from '../theme.js';

export default function ThemeToggle({ initial = document.documentElement.dataset.theme }) {
  const [mode, setMode] = useState(initial);
  const next = opposite(mode);
  const label = 'Switch to ' + next + ' mode';
  return h(
    'button',
    {
      type: 'button',
      className: 'theme-switch',
      'aria-label': label,
      title: label,
      onClick() {
        applyTheme(next);
        setMode(next);
      },
    },
    h(
      'svg',
      { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': true },
      h(
        'g',
        { className: 'sun' },
        h('circle', { cx: 12, cy: 12, r: 5, fill: 'currentColor' }),
        h('path', {
          d: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
        }),
      ),
      h('path', {
        className: 'moon',
        fill: 'currentColor',
        d: 'M21 14A9.5 9.5 0 0 1 10 3a9.4 9.4 0 1 0 11 11Z',
      }),
    ),
  );
}
