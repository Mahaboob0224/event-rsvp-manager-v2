const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

let api, requests, expired;
const originals = new Map(
  ['window', 'fetch', 'sessionStorage'].map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ]),
);
before(async () => {
  api = await import('../../client/src/api.js');
});
beforeEach(() => {
  requests = [];
  expired = 0;
  const storage = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
  });
  globalThis.window = new EventTarget();
  globalThis.window.addEventListener('session-expired', () => expired++);
  globalThis.fetch = (path, options) => {
    const deferred = Promise.withResolvers();
    requests.push({ ...deferred, path, options });
    return deferred.promise;
  };
  api.setSession('first');
});
after(() => {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});
const token = () => sessionStorage.getItem('token');
const reply = (index, status, data = {}) =>
  requests[index].resolve({
    status,
    ok: status >= 200 && status < 300,
    json: async () => data,
  });
const aborted = { name: 'AbortError' };

test('current 401 clears once before parsing even a broken body', async () => {
  const first = api.request('/staff/me');
  const second = api.request('/events/manage');
  let cleared;
  requests[0].resolve({
    status: 401,
    json() {
      cleared = token() === null;
      throw new Error('bad body');
    },
  });
  await assert.rejects(first, aborted);
  reply(1, 401);
  await assert.rejects(second, aborted);
  assert.ok(cleared);
  assert.equal(expired, 1);
});
test('stale 401 cannot end replacement session', async () => {
  const pending = api.request('/staff/me');
  api.setSession('second');
  reply(0, 401);
  await assert.rejects(pending, aborted);
  assert.equal(token(), 'second');
  assert.equal(expired, 0);
});
test('late bootstrap, managed data and employee results are discarded', async () => {
  const pending = ['/staff/me', '/events/manage', '/staff/employees'].map((path) =>
    api.request(path),
  );
  api.setSession(null);
  api.setSession('second');
  for (const [i, p] of pending.entries()) {
    reply(i, 200, { private: true });
    await assert.rejects(p, aborted);
  }
});
test('403, 503 and network failure retain session', async () => {
  for (const status of [403, 503]) {
    const result = api.request('/staff/employees');
    reply(requests.length - 1, status);
    await assert.rejects(result, { status });
  }
  const result = api.request('/staff/me');
  requests.at(-1).reject(new Error('offline'));
  await assert.rejects(result, /offline/);
  assert.equal(token(), 'first');
  assert.equal(expired, 0);
});
test('public and login requests omit bearer and never expire staff on 401', async () => {
  for (const send of [api.getEvents, () => api.addRsvp('id', {}), () => api.login({})]) {
    const result = send();
    assert.equal(requests.at(-1).options.headers.Authorization, undefined);
    reply(requests.length - 1, 401);
    await assert.rejects(result, { status: 401 });
  }
  assert.equal(token(), 'first');
});
test('only latest login may establish a session even if older finishes first', async () => {
  const first = api.login({});
  const second = api.login({});
  reply(0, 200, { token: 'obsolete', user: {} });
  assert.equal(await first, null);
  assert.equal(token(), 'first');
  reply(1, 200, { token: 'second', user: { name: 'new' } });
  assert.deepEqual(await second, { name: 'new' });
  assert.equal(token(), 'second');
});
test('logout captures token, clears immediately and suppresses obsolete failure', async () => {
  const result = api.logout();
  assert.equal(token(), null);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer first');
  api.setSession('second');
  reply(0, 401);
  assert.equal(await result, null);
  assert.equal(token(), 'second');
  const latest = api.logout();
  reply(1, 503);
  assert.equal(await latest, false);
  assert.equal(token(), null);
});
test('broken JSON retains HTTP status without exposing parser details', async () => {
  for (const status of [200, 403, 503]) {
    const result = api.request('/staff/me');
    requests.at(-1).resolve({
      status,
      ok: status === 200,
      json: async () => {
        throw new SyntaxError('private HTML');
      },
    });
    await assert.rejects(result, {
      status,
      message: status === 200 ? 'Invalid server response' : 'Request failed',
    });
    assert.equal(token(), 'first');
  }
});
test('invalid login cannot replace a valid session', async () => {
  for (const data of [
    null,
    { token: ' ', user: { name: 'a' } },
    { token: 'bad', user: {} },
    { token: 'bad', user: null },
  ]) {
    const result = api.login({});
    reply(requests.length - 1, 200, data);
    await assert.rejects(result, /Invalid login response/);
    assert.equal(token(), 'first');
  }
});
test('transport errors hide underlying details', async () => {
  const result = api.getEvents();
  requests[0].reject(new TypeError('private host'));
  await assert.rejects(result, {
    message: 'Network unavailable. Check your connection or try again if offline.',
  });
});
test('valid API messages survive and non-string messages use a fallback', async () => {
  for (const message of ['Event full', { detail: 'internal' }]) {
    const result = api.getEvents();
    reply(requests.length - 1, 409, { message });
    await assert.rejects(result, {
      status: 409,
      message: typeof message === 'string' ? message : 'Request failed',
    });
  }
});
test('204 skips decoding', async () => {
  const result = api.request('/events/id', 'DELETE');
  requests[0].resolve({ ok: true, status: 204 });
  assert.equal(await result, null);
});
