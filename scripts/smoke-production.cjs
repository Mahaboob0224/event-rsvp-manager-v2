const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { MongoMemoryServer } = require('node:module').createRequire(
  require.resolve('../server/package.json'),
)('mongodb-memory-server');

async function main() {
  const db = await MongoMemoryServer.create();
  const windows = process.platform === 'win32';
  const stop = new AbortController();
  const { signal } = stop;
  let child;
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => stop.abort());
  try {
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    const origin = 'http://127.0.0.1:' + port;
    const email = 'admin@example.org';
    const password = randomBytes(24).toString('hex');
    // npm forwards stdin to the server. Closing our pipe ends only this fixture,
    // including on Windows where process-tree enumeration may be unavailable.
    child = spawn(
      process.execPath,
      [process.env.npm_execpath, '--node-options=--require=./scripts/smoke-stdin.cjs', 'start'],
      {
        detached: !windows,
        stdio: ['pipe', 'inherit', 'inherit'],
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(port),
          MONGO_URI: db.getUri(),
          JWT_SECRET: randomBytes(32).toString('hex'),
          ADMIN_EMAIL: email,
          ADMIN_PASSWORD: password,
        },
      },
    );
    const get = (url, options) =>
      fetch(origin + url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
        ...options,
      });
    for (let i = 0; i < 100; i++) {
      assert.equal(child.exitCode, null, 'npm start exited early');
      const response = await get('/api/health').catch(() => null);
      if (response?.ok) {
        assert.deepEqual(await response.json(), { ok: true });
        break;
      }
      await delay(200, undefined, { signal });
    }
    assert.equal((await get('/api/health')).status, 200);
    const html = await (await get('/')).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
    assert.ok(assets.length >= 2);
    for (const [, url] of assets) {
      const asset = await get(url);
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get('content-type'), /javascript|css/);
      assert.ok((await asset.text()).length);
    }
    for (let i = 0; i < 2; i++)
      assert.equal(
        await (await get('/events/123', { headers: { accept: 'text/html' } })).text(),
        html,
      );
    assert.deepEqual(await (await get('/api/events')).json(), []);
    const missing = await get('/api/missing');
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { message: 'Route not found' });
    const login = await get('/api/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).user.role, 'admin');
    console.log('Passed health, assets, refresh, events, JSON 404 and admin login.');
    if (process.argv.includes('--interactive')) {
      console.log('Open ' + origin + ' and press Enter to finish.');
      process.stdin.resume();
      await once(process.stdin, 'data', { signal });
    }
  } finally {
    process.stdin.pause();
    try {
      if (child?.pid && child.exitCode === null && !child.signalCode) {
        const exited = once(child, 'exit', { signal: AbortSignal.timeout(10000) });
        child.stdin.end();
        const [code] = await exited;
        assert.equal(code, 0, 'npm start failed during shutdown');
      }
    } finally {
      await db.stop();
    }
  }
}

main().catch((error) => {
  if (error.name === 'AbortError') return;
  console.error(
    'Smoke check failed',
    error.code || error.name,
    error.stack?.match(/smoke-production\.cjs:\d+/)?.[0],
  );
  process.exitCode = 1;
});
