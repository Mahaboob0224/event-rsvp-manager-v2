const express = require('express');
const mongoose = require('mongoose');
const path = require('node:path');
const { HttpError } = require('./utils');

const app = express();
app.use(express.json());
app.get('/api/health', async (req, res) => {
  const connection = mongoose.connection;
  let timer,
    ok = false;
  if (connection.readyState === 1) {
    try {
      const result = await Promise.race([
        connection.db.command({ ping: 1 }, { timeoutMS: 2000 }),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 2000);
        }),
      ]);
      ok = result?.ok === 1;
    } catch {
      // Never expose driver errors to a public probe.
    } finally {
      clearTimeout(timer);
    }
  }
  res
    .set('Cache-Control', 'no-store')
    .status(ok ? 200 : 503)
    .json({ ok });
});
app.use('/api/staff', require('./routes/staff'));
app.use('/api/events', require('./routes/events'));
app.use('/api', (req, res) => res.status(404).json({ message: 'Route not found' }));

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve(__dirname, '../client/dist');
  app.use(express.static(dist));
  app.get('/{*splat}', (req, res, next) => {
    const parts = req.params.splat || [];
    if (!req.accepts('html') || parts[0] === 'assets' || path.extname(parts.at(-1) || ''))
      return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

// Mongoose's default cast and validator messages can contain submitted values.
function validationMessage({ message, path }) {
  if (
    /^(Name|Email|Title|Location|Date|Capacity) is required$/.test(message) ||
    [
      'Enter a valid email',
      'Capacity must be at least 1',
      'Capacity cannot exceed 10000',
      'Capacity must be a whole number',
    ].includes(message)
  )
    return message;
  return 'Invalid ' + path;
}
// Central error handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 11000) return res.status(409).json({ message: 'Email already exists' });
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(validationMessage).join(', ');
    return res.status(400).json({ message });
  }
  // A single attendee field that fails validation arrives as a ValidatorError
  if (err.name === 'ValidatorError')
    return res.status(400).json({ message: validationMessage(err) });
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path}` });
  const status = err.status || 500;
  if (err instanceof HttpError) return res.status(status).json({ message: err.message });
  if (status >= 500) console.error('Internal request failure');
  res.status(status).json({
    message:
      status >= 500
        ? 'Something went wrong'
        : err.type === 'entity.parse.failed'
          ? 'Invalid JSON'
          : err.message,
  });
});

module.exports = app;
