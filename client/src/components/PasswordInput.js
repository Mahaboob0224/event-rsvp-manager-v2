import { createElement as h, useId, useState } from 'react';

export function visibility(shown) {
  return shown
    ? { type: 'text', action: 'Hide password' }
    : { type: 'password', action: 'Show password' };
}

export default function PasswordInput({ label, required, minLength, autoComplete }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const { type, action } = visibility(shown);

  return h(
    'div',
    { className: 'password-field' },
    h('label', { htmlFor: id }, label),
    h(
      'div',
      { className: 'password-control' },
      h('input', { id, name: 'password', type, required, minLength, autoComplete }),
      h(
        'button',
        {
          type: 'button',
          'aria-label': action,
          'aria-controls': id,
          title: action,
          onClick: () => setShown((previous) => !previous),
        },
        h(
          'svg',
          {
            viewBox: '0 0 24 24',
            width: 21,
            height: 21,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.8,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true,
          },
          h('path', {
            d: shown
              ? 'M3 3l18 18M9 5.4Q10.5 5 12 5c6 0 10 7 10 7s-1 2-3 4M6 6.8C3.5 8.7 2 12 2 12s4 7 10 7q3 0 5-1.6M10 10a3 3 0 0 0 4 4'
              : 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z',
          }),
          !shown && h('circle', { cx: 12, cy: 12, r: 3 }),
        ),
      ),
    ),
  );
}
