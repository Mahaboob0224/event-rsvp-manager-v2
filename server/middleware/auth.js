const User = require('../models/User');
const RevokedSession = require('../models/RevokedSession');
const { decode } = require('../services/security');
const { HttpError } = require('../utils');

const unavailable = () => new HttpError(503, 'Session service unavailable');
const unauthorized = () => new HttpError(401, 'Sign in required');

async function session(req) {
  const values = req.headersDistinct.authorization || [];
  const bearer = values.length === 1 && /^Bearer (\S+)$/i.exec(values[0]);
  const claims = bearer && decode(bearer[1]);
  if (!claims) throw unauthorized();
  const record = await User.findById(claims.sub)
    .lean()
    .catch(() => {
      throw unavailable();
    });
  const version = record?.tokenVersion === undefined ? 0 : record.tokenVersion;
  if (record?.active !== true || version !== claims.tokenVersion) throw unauthorized();
  req.user = User.hydrate(record);
  return claims;
}

async function auth(req, res, next) {
  const { jti } = await session(req);
  let revoked;
  try {
    revoked = await RevokedSession.exists({ jti });
  } catch {
    throw unavailable();
  }
  if (revoked) throw unauthorized();
  next();
}

async function logout(req, res) {
  const { jti, exp } = await session(req);
  const expiresAt = new Date(exp * 1000);
  try {
    const result = await RevokedSession.updateOne(
      { jti },
      {
        $setOnInsert: { expiresAt },
      },
      { upsert: true },
    );
    if (!result.acknowledged || !(result.matchedCount || result.upsertedCount)) throw unavailable();
  } catch (error) {
    if (error.code !== 11000) throw unavailable();
    try {
      if (!(await RevokedSession.exists({ jti, expiresAt }))) throw unavailable();
    } catch {
      throw unavailable();
    }
  }
  res.sendStatus(204);
}

function admin(req, res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Admin access required');
  next();
}
module.exports = { auth, admin, logout };
