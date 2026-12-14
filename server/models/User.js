const { Schema, model } = require('mongoose');
module.exports = model(
  'User',
  new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      },
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ['admin', 'employee'], required: true },
      tokenVersion: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
      },
      active: { type: Boolean, default: true },
    },
    { timestamps: true },
  ),
);
