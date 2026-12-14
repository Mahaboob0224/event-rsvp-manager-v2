const mongoose = require('mongoose');
const fs = require('node:fs');
const path = require('node:path');
const app = require('./app');
const User = require('./models/User');
const RevokedSession = require('./models/RevokedSession');
const { hash } = require('./services/security');

async function ensureIndexes() {
  await Promise.all([User.init(), RevokedSession.createIndexes()]);
  const indexes = await RevokedSession.collection.indexes();
  const has = (field, check) =>
    indexes.some(
      (index) =>
        Object.keys(index.key).length === 1 &&
        index.key[field] === 1 &&
        !index.partialFilterExpression &&
        !index.sparse &&
        check(index),
    );
  if (!has('jti', (i) => i.unique === true) || !has('expiresAt', (i) => i.expireAfterSeconds === 0))
    throw new Error('Session indexes unavailable');
}

function checkBuild() {
  const dist = path.resolve(__dirname, '../client/dist');
  const base = new URL('http://localhost/');
  try {
    const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    let script = false;
    for (const [, tag, value] of html.matchAll(
      /<(script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi,
    )) {
      const url = new URL(value, base);
      if (url.origin !== base.origin) continue;
      const file = path.resolve(dist, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(dist + path.sep) || !fs.statSync(file).isFile()) throw Error();
      if (tag.toLowerCase() === 'script') script = true;
    }
    if (!script) throw Error();
  } catch {
    throw new Error('Missing client build. Run npm run build:railway.', { cause: 'build' });
  }
}

async function start() {
  const { JWT_SECRET, MONGO_URI, ADMIN_PASSWORD, ADMIN_EMAIL, PORT } = process.env;
  if (!JWT_SECRET || JWT_SECRET.length < 32 || JWT_SECRET.startsWith('replace-with'))
    throw new Error('JWT_SECRET must be at least 32 characters');
  if (process.env.NODE_ENV === 'production') checkBuild();
  await mongoose.connect(MONGO_URI);
  await ensureIndexes();
  if (!(await User.exists({ role: 'admin' }))) {
    if (!ADMIN_PASSWORD || ADMIN_PASSWORD.startsWith('replace-with'))
      throw new Error('Set a unique ADMIN_PASSWORD');
    await User.create({
      name: 'Administrator',
      email: ADMIN_EMAIL,
      passwordHash: await hash(ADMIN_PASSWORD),
      role: 'admin',
    });
  }
  return app.listen(PORT || 5000, '0.0.0.0', (error) => {
    if (error) {
      console.error('API listen failed. Check PORT.');
      process.exit(1);
    }
    console.log('API ready');
  });
}

module.exports = { ensureIndexes, start };
if (require.main === module)
  start().catch((error) => {
    console.error(
      error.cause === 'build'
        ? error.message
        : 'API startup failed. Check configuration, database and session indexes.',
    );
    process.exit(1);
  });
