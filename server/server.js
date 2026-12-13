const mongoose = require('mongoose');
const app = require('./app');
const User = require('./models/User');
const RevokedSession = require('./models/RevokedSession');
const { hash } = require('./services/security');

async function ensureIndexes() {
  await Promise.all([User.init(), RevokedSession.createIndexes()]);
  const indexes = await RevokedSession.collection.indexes();
  const has = (field, check) => indexes.some(index =>
    Object.keys(index.key).length === 1 && index.key[field] === 1 &&
    !index.partialFilterExpression && !index.sparse && check(index));
  if (!has('jti', i => i.unique === true) || !has('expiresAt', i => i.expireAfterSeconds === 0))
    throw new Error('Session indexes unavailable');
}

async function start() {
  const { JWT_SECRET, MONGO_URI, ADMIN_PASSWORD, ADMIN_EMAIL, PORT } = process.env;
  if (!JWT_SECRET || JWT_SECRET.length < 32 || JWT_SECRET.startsWith('replace-with'))
    throw new Error('JWT_SECRET must be at least 32 characters');
  await mongoose.connect(MONGO_URI);
  await ensureIndexes();
  if (!await User.exists({ role: 'admin' })) {
    if (!ADMIN_PASSWORD || ADMIN_PASSWORD.startsWith('replace-with'))
      throw new Error('Set a unique ADMIN_PASSWORD');
    await User.create({ name: 'Administrator', email: ADMIN_EMAIL,
      passwordHash: await hash(ADMIN_PASSWORD), role: 'admin' });
  }
  return app.listen(PORT || 5000, () => console.log('API ready'));
}

module.exports = { ensureIndexes, start };
if (require.main === module) start().catch(() => {
  console.error('API startup failed. Check configuration, database and session indexes.');
  process.exit(1);
});
