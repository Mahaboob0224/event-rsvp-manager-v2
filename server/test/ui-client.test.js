const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const client = createRequire(require.resolve('../../client/package.json'));
const h = client('react').createElement;
const { renderToStaticMarkup: render } = client('react-dom/server');
const theme = () => import('../../client/src/theme.js');
const password = () => import('../../client/src/components/PasswordInput.js');

function browser(saved, dark) {
  const values = new Map([['rsvp.theme', saved]]);
  return {
    localStorage: { getItem: (key) => values.get(key), setItem: (k, v) => values.set(k, v) },
    matchMedia: (query) => ({ matches: dark && query === '(prefers-color-scheme: dark)' }),
    document: { documentElement: { dataset: {}, style: {} } },
  };
}

test('first visit and invalid preferences follow the system', async () => {
  const { initialTheme } = await theme();
  assert.equal(initialTheme(browser(null, true)), 'dark');
  assert.equal(initialTheme(browser('invalid', false)), 'light');
});
test('explicit choices survive reload and override either system setting', async () => {
  const { initialTheme, applyTheme, opposite } = await theme();
  const env = browser('light', true);
  assert.equal(initialTheme(env), 'light');
  applyTheme(opposite('light'), env);
  assert.equal(env.document.documentElement.dataset.theme, 'dark');
  assert.equal(env.document.documentElement.style.colorScheme, 'dark');
  env.matchMedia = () => ({ matches: false });
  assert.equal(initialTheme(env), 'dark');
  applyTheme(opposite('dark'), env);
  assert.equal(initialTheme(env), 'light');
});
test('blocked storage still permits switching', async () => {
  const { initialTheme, applyTheme } = await theme();
  const env = browser(null, true);
  Object.defineProperty(env, 'localStorage', {
    get() {
      throw Error('blocked');
    },
  });
  assert.equal(initialTheme(env), 'dark');
  applyTheme('light', env);
  assert.equal(env.document.documentElement.dataset.theme, 'light');
});
test('theme button names the destination and cannot submit', async () => {
  const { default: Toggle } = await import('../../client/src/components/ThemeToggle.js');
  for (const mode of ['light', 'dark']) {
    const html = render(h(Toggle, { initial: mode }));
    assert.match(html, /type="button"/);
    assert.ok(html.includes('Switch to ' + (mode === 'dark' ? 'light' : 'dark') + ' mode'));
  }
});
test('password controls start masked and preserve native validation', async () => {
  const { default: Password } = await password();
  for (const required of [true, false]) {
    const html = render(
      h(Password, { label: 'New password', required, minLength: 12, autoComplete: 'new-password' }),
    );
    assert.match(html, /type="password"/);
    assert.match(html, /name="password"/);
    assert.match(html, /minlength="12"/i);
    assert.match(html, /autocomplete="new-password"/i);
    assert.equal(html.includes('required='), required);
    assert.match(html, /<button[^>]+type="button"/);
    assert.match(html, /aria-label="Show password"/);
    assert.equal(html.match(/for="([^"]+)"/)[1], html.match(/<input[^>]+id="([^"]+)"/)[1]);
  }
});
test('revealing a password changes type and action together', async () => {
  const { visibility } = await password();
  assert.deepEqual(visibility(true), { type: 'text', action: 'Hide password' });
  assert.deepEqual(visibility(false), { type: 'password', action: 'Show password' });
});
