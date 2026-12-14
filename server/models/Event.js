const { Schema, model } = require('mongoose');

const attendeeSchema = new Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 60 },
  email: {
    type: String,
    required: [true, 'Email is required'],
    trim: true,
    lowercase: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email'],
  },
});

const eventSchema = new Schema(
  {
    title: { type: String, required: [true, 'Title is required'], trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
      maxlength: 100,
    },
    date: { type: Date, required: [true, 'Date is required'] },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      max: [10000, 'Capacity cannot exceed 10000'],
      validate: { validator: Number.isInteger, message: 'Capacity must be a whole number' },
    },
    category: { type: String, trim: true, maxlength: 60, default: 'General' },
    banner: { type: String, maxlength: 1000, validate: (v) => !v || /^https:\/\//i.test(v) },
    assignedEmployee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvalStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'] },
    revision: { type: Number, min: 0, validate: Number.isSafeInteger },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    attendees: [attendeeSchema],
  },
  { timestamps: true },
);

module.exports = model('Event', eventSchema);
