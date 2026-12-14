const { randomBytes, scrypt, timingSafeEqual, createHmac } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);
async function hash(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128)
    throw Object.assign(new Error('Password must contain 12–128 characters'), { status: 400 });
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
async function verify(password, stored) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const [salt, key] = stored.split(':');
  return timingSafeEqual(Buffer.from(key, 'hex'), await derive(password, salt, 64));
}
function sign(data) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error('Set JWT_SECRET to at least 32 characters');
  return createHmac('sha256', secret).update(data).digest('base64url');
}
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
const lifetime = 8 * 3600;
const validVersion = (v) => Number.isSafeInteger(v) && v >= 0;

function token(id, tokenVersion = 0) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    sub: String(id),
    tokenVersion,
    jti: randomBytes(32).toString('base64url'),
    iat,
    exp: iat + lifetime,
  };
  const data = header + '.' + encode(payload);
  return data + '.' + sign(data);
}

function decode(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  const [h, p, s, ...extra] = value.split('.');
  if (extra.length || h !== header || !p || !s) return null;
  const expected = Buffer.from(sign(h + '.' + p));
  const signature = Buffer.from(s);
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch {
    return null;
  }
  if (!claims || Object.keys(claims).length !== 5 || encode(claims) !== p) return null;
  const { sub, tokenVersion, jti, iat, exp } = claims;
  const now = Math.floor(Date.now() / 1000);
  if (
    typeof sub !== 'string' ||
    !/^[a-f0-9]{24}$/.test(sub) ||
    typeof jti !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(jti) ||
    Buffer.from(jti, 'base64url').toString('base64url') !== jti ||
    !validVersion(tokenVersion) ||
    !Number.isSafeInteger(iat) ||
    iat > now ||
    !Number.isSafeInteger(exp) ||
    exp !== iat + lifetime ||
    exp <= now
  )
    return null;
  return claims;
}
module.exports = { hash, verify, token, decode };
