const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest')(require('../app'));
const User = require('../models/User');
const { hash } = require('../services/security');

const password = 'test-password-only';
let db, admin;
async function login(email) {
  const { body } = await request.post('/api/staff/login').send({ email, password }).expect(200);
  return 'Bearer ' + body.token;
}
before(async () => {
  process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await User.create({
    name: 'Admin',
    email: 'admin@example.org',
    role: 'admin',
    passwordHash: await hash(password),
  });
  admin = await login('admin@example.org');
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
const me = (token) => request.get('/api/staff/me').set('Authorization', token);
const logout = (token) => request.post('/api/staff/logout').set('Authorization', token);
const update = (id, changes) =>
  request
    .patch('/api/staff/employees/' + id)
    .set('Authorization', admin)
    .send(changes);

test('logout is repeatable and revokes only this session', async () => {
  const other = await login('admin@example.org');
  await logout(other).expect(204);
  await logout(other).expect(204);
  await me(other).expect(401);
  await me(admin).expect(200);
});

for (const change of ['password', 'reactivation']) {
  test(change + ' invalidates all previous sessions', async () => {
    const email = change + '@example.org';
    const user = await User.create({
      name: change,
      email,
      role: 'employee',
      passwordHash: await hash(password),
    });
    const tokens = [await login(email), await login(email)];
    if (change === 'password') {
      await update(user.id, { password: password + '2' }).expect(200);
    } else {
      await update(user.id, { active: false }).expect(200);
      await update(user.id, { active: true }).expect(200);
    }
    for (const token of tokens) await me(token).expect(401);
    assert.notEqual(tokens[0], tokens[1]);
  });
}
