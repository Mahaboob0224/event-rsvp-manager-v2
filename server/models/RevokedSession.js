const { Schema, model } = require('mongoose');

module.exports = model(
  'RevokedSession',
  new Schema({
    jti: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  }),
);
