const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');

const source = path.resolve(__dirname, '..');
const root = fs.mkdtempSync(path.join(source, 'fixture-'));
const server = path.join(root, 'server');
const dist = path.join(root, 'client/dist');
const html = '<script type="module" src="/assets/app.js"></script>';
let db, api;
before(async () => {
  for (const name of fs.readdirSync(source)) {
    if (
      /\.js$/.test(name) ||
      ['models', 'middleware', 'routes', 'services', 'utils'].includes(name)
    )
      fs.cpSync(path.join(source, name), path.join(server, name), { recursive: true });
  }
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), html);
  fs.writeFileSync(path.join(dist, 'assets/app.js'), 'void 0');
  db = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: 'production',
    PORT: '0',
    MONGO_URI: db.getUri(),
    JWT_SECRET: randomBytes(32).toString('hex'),
    ADMIN_EMAIL: 'admin@example.org',
    ADMIN_PASSWORD: randomBytes(24).toString('hex'),
  });
  api = request(require(path.join(server, 'app')));
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
  fs.rmSync(root, { recursive: true, force: true });
});

const health = (ok) =>
  api
    .get('/api/health')
    .expect('Cache-Control', /no-store/)
    .expect(ok ? 200 : 503, { ok });

test('disconnected database is unavailable', () => health(false));
test('production starts without dotenv and serves a real ping on the assigned port', async (t) => {
  const listener = await require(path.join(server, 'server')).start();
  t.after(() => listener.close());
  if (!listener.listening) await once(listener, 'listening');
  assert.equal(listener.address().address, '0.0.0.0');
  assert.ok(listener.address().port > 0);
  const ping = t.mock.method(mongoose.connection.db, 'command');
  await request(listener).get('/api/health').expect(200, { ok: true });
  assert.ok(ping.mock.calls.some((c) => c.arguments[0].ping === 1));
});
test('failed ping is sanitized', async (t) => {
  t.mock.method(mongoose.connection.db, 'command', async () => {
    throw Error('private');
  });
  await health(false);
});
test('stalled ping has a deadline', { timeout: 5000 }, async (t) => {
  t.mock.method(mongoose.connection.db, 'command', () => new Promise(() => {}));
  await health(false);
});
test('production serves assets and browser routes without swallowing API or asset errors', async () => {
  await api.get('/assets/app.js').expect(200, 'void 0');
  for (const url of ['/', '/events/123']) await api.get(url).accept('html').expect(200, html);
  for (const url of ['/assets/missing', '/missing.js'])
    await api.get(url).accept('html').expect(404);
  await api.get('/api/unknown').accept('html').expect(404, { message: 'Route not found' });
  await api.get('/api/events').expect(200, []);
  await api.get('/api/staff/me').expect(401);
});
test('development leaves hosting to Vite', async () => {
  process.env.NODE_ENV = 'development';
  try {
    const file = require.resolve(path.join(server, 'app'));
    delete require.cache[file];
    await request(require(file)).get('/').accept('html').expect(404);
  } finally {
    process.env.NODE_ENV = 'production';
  }
});
test('changing forwarded chains cannot evade the login limit', async () => {
  for (let i = 1; i <= 11; i++)
    await api
      .post('/api/staff/login')
      .set('X-Forwarded-For', '192.0.2.' + i + ', 198.51.100.' + i)
      .send({})
      .expect(i <= 10 ? 401 : 429);
});
test('missing bundle or index stops startup before connecting', () => {
  for (const name of ['assets/app.js', 'index.html']) {
    fs.unlinkSync(path.join(dist, name));
    const result = spawnSync(process.execPath, ['server.js'], {
      cwd: server,
      encoding: 'utf8',
      timeout: 8000,
      env: { ...process.env, MONGO_URI: 'invalid-private-uri' },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /build/i);
    assert.ok(!result.stderr.includes('invalid-private-uri'));
  }
});
