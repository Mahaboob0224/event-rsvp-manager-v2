const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const request = require('supertest')(app);
const User = require('../models/User');
const Revoked = require('../models/RevokedSession');
const security = require('../services/security');
const { ensureIndexes, start } = require('../server');

const password = 'fixture-password';
const email = 'employee@example.org';
let db, user, admin, token, claims, passwordHash;
const login = (pass = password) => request.post('/api/staff/login').send({ email, password: pass });
const me = (value) => request.get('/api/staff/me').set('Authorization', 'Bearer ' + value);
const logout = () => request.post('/api/staff/logout').set('Authorization', 'Bearer ' + token);
const patch = (data) =>
  request
    .patch('/api/staff/employees/' + user.id)
    .set('Authorization', 'Bearer ' + admin)
    .send(data);
const read = () => User.findById(user.id).select('+passwordHash').lean();

before(async () => {
  process.env.JWT_SECRET = randomBytes(48).toString('hex');
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await ensureIndexes();
  passwordHash = await security.hash(password);
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Revoked.deleteMany({})]);
  const owner = await User.create({
    name: 'Admin',
    email: 'admin@example.org',
    passwordHash,
    role: 'admin',
  });
  admin = security.token(owner.id);
  user = await User.create({ name: 'Employee', email, passwordHash, role: 'employee' });
  token = security.token(user.id);
  claims = security.decode(token);
});

const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
function signed(payload, header = { alg: 'HS256', typ: 'JWT' }) {
  const data = encode(header) + '.' + encode(payload);
  return data + '.' + createHmac('sha256', process.env.JWT_SECRET).update(data).digest('base64url');
}

test('version-zero fixture has a unique 32-byte session ID and eight-hour lifetime', () => {
  assert.equal(claims.tokenVersion, 0);
  assert.equal(claims.exp - claims.iat, 28800);
  assert.equal(Buffer.from(claims.jti, 'base64url').length, 32);
  assert.notEqual(token, security.token(user.id));
});
test('legacy signed JWT cannot authenticate or log out', async () => {
  token = signed({ sub: user.id, exp: claims.exp });
  await me(token).expect(401);
  await logout().expect(401);
});
test('strict bearer transport and signed segments', async () => {
  for (const value of [token, 'Basic ' + token, 'Bearer ' + token + ', Bearer ' + token])
    await request.get('/api/staff/me').set('Authorization', value).expect(401);
  for (const value of [
    token + '.',
    token + '=',
    token.split('.').slice(0, 2).join('.') + '.',
    'a..c',
  ])
    assert.equal(security.decode(value), null);
});
test('rejects changed signature and unexpected header', () => {
  const [h, p, s] = token.split('.');
  assert.equal(security.decode([h, p, (s[0] === 'A' ? 'B' : 'A') + s.slice(1)].join('.')), null);
  assert.equal(security.decode(signed(claims, { alg: 'none', typ: 'JWT' })), null);
});
for (const [name, invalid] of Object.entries({
  subject: [{ sub: 'unknown' }, { sub: 'A'.repeat(24) }],
  identifier: [{ jti: undefined }, { jti: 'A'.repeat(42) }, { jti: 'B'.repeat(43) }],
  version: [undefined, null, -1, 1.2, '0', 2 ** 53].map((tokenVersion) => ({ tokenVersion })),
  shape: [{ role: 'admin' }, { iat: undefined }],
  expiry: [{ iat: 1, exp: 28801 }, { exp: 'later' }],
  lifetime: [{ exp: 0 }, { exp: 2 ** 53 }],
}))
  test('rejects invalid signed ' + name, () => {
    for (const change of invalid)
      assert.equal(security.decode(signed({ ...claims, ...change })), null);
    if (name === 'lifetime') {
      const iat = claims.iat + 3600;
      assert.equal(security.decode(signed({ ...claims, iat, exp: iat + 28800 })), null);
    }
  });

test('missing stored version works as zero and migrates on reset', async () => {
  await User.collection.updateOne({ _id: user._id }, { $unset: { tokenVersion: 1 } });
  const { body } = await login().expect(200);
  assert.equal(security.decode(body.token).tokenVersion, 0);
  assert.deepEqual(Object.keys(body.user).sort(), ['_id', 'active', 'email', 'name', 'role']);
  await me(body.token).expect(200);
  await patch({ password: password + '2' }).expect(200);
  assert.equal((await read()).tokenVersion, 1);
  await me(body.token).expect(401);
});
test('explicit null version is not legacy', async () => {
  await User.collection.updateOne({ _id: user._id }, { $set: { tokenVersion: null } });
  await login().expect(401);
  await me(token).expect(401);
});
test('combined reset and disable increments once, ordinary edits preserve version', async () => {
  await patch({ password: password + '2', active: false }).expect(200);
  await logout().expect(401);
  await patch({ active: true, name: 'Updated', tokenVersion: 0, role: 'admin' }).expect(200);
  const saved = await read();
  assert.equal(saved.tokenVersion, 1);
  assert.equal(saved.role, 'employee');
  await logout().expect(401);
  await login(password + '2').expect(200);
});
test('invalid active or password cannot partially change account', async () => {
  await patch({ active: 'false' }).expect(400);
  await patch({ active: false, password: 'short' }).expect(400);
  await me(token).expect(200);
  assert.equal((await read()).tokenVersion, 0);
});

test(
  'two resets reach the write together and both increments persist',
  { timeout: 10000 },
  async (t) => {
    const write = User.findOneAndUpdate.bind(User);
    const barrier = Promise.withResolvers();
    let arrivals = 0;
    t.mock.method(User, 'findOneAndUpdate', async (...args) => {
      if (++arrivals === 2) barrier.resolve();
      await barrier.promise;
      return write(...args);
    });
    const choices = [password + 'A', password + 'B'];
    await Promise.all(choices.map((password) => patch({ password }).expect(200)));
    const saved = await read();
    assert.equal(saved.tokenVersion, 2);
    const matches = await Promise.all(choices.map((p) => security.verify(p, saved.passwordHash)));
    assert.equal(matches.filter(Boolean).length, 1);
    await login(choices[matches.indexOf(false)]).expect(401);
    const result = await login(choices[matches.indexOf(true)]).expect(200);
    assert.equal(security.decode(result.body.token).tokenVersion, 2);
    await me(token).expect(401);
  },
);
test('reset after credential verification blocks old login', { timeout: 10000 }, async (t) => {
  const verified = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const verify = security.verify;
  t.mock.method(security, 'verify', async (...args) => {
    const ok = await verify(...args);
    verified.resolve();
    await resume.promise;
    return ok;
  });
  const pending = login().then((res) => res);
  await verified.promise;
  try {
    await patch({ password: password + 'new' }).expect(200);
  } finally {
    resume.resolve();
  }
  const response = await pending;
  assert.equal(response.status, 401);
  assert.equal(response.body.token, undefined);
  await login().expect(401);
  await login(password + 'new').expect(200);
});

test('simultaneous logout persists one expiry and leaves sibling usable', async () => {
  const sibling = (await login().expect(200)).body.token;
  await Promise.all(Array.from({ length: 6 }, () => logout().expect(204)));
  const records = await Revoked.find().lean();
  assert.equal(records.length, 1);
  assert.equal(records[0].jti, claims.jti);
  assert.equal(records[0].expiresAt.getTime(), claims.exp * 1000);
  assert.ok(!JSON.stringify(records).includes(token));
  await me(token).expect(401);
  await me(sibling).expect(200);
});
const unavailable = { message: 'Session service unavailable' };
const failure = async () => {
  throw new Error('private database detail');
};
test('lookup failure denies protected data without leaking details', async (t) => {
  t.mock.method(Revoked, 'exists', failure);
  await me(token).expect(503, unavailable);
});
test('write failure cannot report logout success', async (t) => {
  t.mock.method(Revoked, 'updateOne', failure);
  await logout().expect(503, unavailable);
});
for (const confirmed of [true, false])
  test('duplicate logout requires confirmation: ' + confirmed, async (t) => {
    if (confirmed) await logout().expect(204);
    t.mock.method(Revoked, 'updateOne', async () => {
      throw Object.assign(new Error('duplicate'), { code: 11000 });
    });
    if (confirmed) await logout().expect(204);
    else await logout().expect(503, unavailable);
  });
test('unacknowledged revocation fails closed', async (t) => {
  t.mock.method(Revoked, 'updateOne', async () => ({ acknowledged: false }));
  await logout().expect(503, unavailable);
});
test('real revocation indexes are unique and expire at signed time', async () => {
  const indexes = await Revoked.collection.indexes();
  assert.equal(indexes.find((i) => i.key.jti)?.unique, true);
  assert.equal(indexes.find((i) => i.key.expiresAt)?.expireAfterSeconds, 0);
});
for (const scenario of ['creation failure', 'wrong TTL', 'missing uniqueness']) {
  test('startup refuses to listen on ' + scenario, async (t) => {
    t.mock.method(mongoose, 'connect', async () => mongoose);
    const listen = t.mock.method(app, 'listen', () => {});
    if (scenario === 'creation failure') t.mock.method(Revoked, 'createIndexes', failure);
    else
      t.mock.method(Revoked.collection, 'indexes', async () => [
        { key: { jti: 1 }, unique: scenario !== 'missing uniqueness' },
        { key: { expiresAt: 1 }, expireAfterSeconds: scenario === 'wrong TTL' ? 1 : 0 },
      ]);
    await assert.rejects(start(), /Session indexes unavailable|private database detail/);
    assert.equal(listen.mock.callCount(), 0);
  });
}
