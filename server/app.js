const express = require('express');

const app = express();
app.use(express.json());
app.use('/api/staff',require('./routes/staff'));
app.use('/api/events', require('./routes/events'));
app.use('/api', (req, res) => res.status(404).json({ message: 'Route not found' }));

// Central error handler
app.use((err, req, res, next) => {
  if(err.code===11000)return res.status(409).json({message:'Email already exists'});
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(e => e.message).join(', ');
    return res.status(400).json({ message });
  }
  // A single attendee field that fails validation arrives as a ValidatorError
  if (err.name === 'ValidatorError') return res.status(400).json({ message: err.message });
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path}` });
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ message: status === 500 ? 'Something went wrong' : err.message });
});

module.exports = app;