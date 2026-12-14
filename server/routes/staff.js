const router = require('express').Router();
const User = require('../models/User');
const security = require('../services/security');
const { hash, token } = security;
const { auth, admin, logout } = require('../middleware/auth');
const { HttpError } = require('../utils');
const safe = (u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role, active: u.active });
const attempts = new Map();
router.post('/login', async (req, res) => {
  const key = req.ip;
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const a = attempts.get(key) || { count: 0, until: now + 60000 };
  if (++a.count > 10) throw new HttpError(429, 'Try again in one minute');
  attempts.set(key, a);
  const { email, password } = req.body || {};
  const u =
    typeof email === 'string' &&
    (await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash').lean());
  if (!u || !u.active || !(await security.verify(password, u.passwordHash)))
    throw new HttpError(401, 'Invalid credentials');
  // Match the exact credential snapshot that passed scrypt, including legacy users.
  const version = u.tokenVersion === undefined ? 0 : u.tokenVersion;
  if (!Number.isSafeInteger(version) || version < 0)
    throw new HttpError(401, 'Invalid credentials');
  const current = await User.findOne({
    _id: u._id,
    email: u.email,
    active: true,
    passwordHash: u.passwordHash,
    tokenVersion: u.tokenVersion === undefined ? { $exists: false } : version,
  });
  if (!current || current.tokenVersion !== version) throw new HttpError(401, 'Invalid credentials');
  attempts.delete(key);
  res.json({ token: token(u._id, version), user: safe(current) });
});
router.post('/logout', logout);
router.get('/me', auth, (req, res) => res.json(safe(req.user)));
router.get('/employees', auth, admin, async (req, res) =>
  res.json((await User.find({ role: 'employee' }).sort('name')).map(safe)),
);
router.post('/employees', auth, admin, async (req, res) => {
  const { name, email, password } = req.body || {};
  const u = await User.create({
    name,
    email,
    passwordHash: await hash(password),
    role: 'employee',
  });
  res.status(201).json(safe(u));
});
router.patch('/employees/:id', auth, admin, async (req, res) => {
  const body = req.body || {};
  const fields = {};
  for (const key of ['name', 'email', 'active']) {
    if (body[key] !== undefined) fields[key] = body[key];
  }
  if (body.password !== undefined) fields.passwordHash = await hash(body.password);
  const update = { $set: fields };
  if (fields.active !== undefined && typeof fields.active !== 'boolean')
    throw new HttpError(400, 'Active must be a boolean');
  if (fields.passwordHash || fields.active === false) update.$inc = { tokenVersion: 1 };
  const user = await User.findOneAndUpdate({ _id: req.params.id, role: 'employee' }, update, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!user) throw new HttpError(404, 'Employee not found');
  res.json(safe(user));
});
module.exports = router;
