const router = require('express').Router();
const { auth, admin } = require('../middleware/auth');
const User = require('../models/User');
const Event = require('../models/Event');
const { HttpError, toResponse } = require('../utils');

// Only these fields may be set by the client (attendees are excluded on purpose)
const FIELDS = ['title', 'description', 'location', 'date', 'capacity', 'category', 'banner'];
const pickFields = (body = {}) =>
  Object.fromEntries(FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));

const published = { $or: [{ approvalStatus: 'APPROVED' }, { approvalStatus: { $exists: false } }] };

async function findEvent(id, filter = published) {
  const event = await Event.findOne({ _id: id, ...filter });
  if (!event) throw new HttpError(404, 'Event not found');
  return event;
}

const scope = (req) => (req.user.role === 'admin' ? {} : { assignedEmployee: req.user._id });
async function assignment(req) {
  if (req.user.role === 'employee') return req.user._id;
  const id = req.body?.assignedEmployee;
  if (id === undefined) return undefined;
  if (!id) return null;
  if (!(await User.exists({ _id: id, role: 'employee', active: true })))
    throw new HttpError(400, 'Choose an active employee');
  return id;
}
async function managed(req) {
  const event = await Event.findOne({ _id: req.params.id, ...scope(req) });
  if (!event) throw new HttpError(404, 'Event not found');
  return event;
}
router.get('/manage', auth, async (req, res) =>
  res.json((await Event.find(scope(req)).sort('date')).map((e) => toResponse(e, req.user))),
);
router.get('/', async (req, res) => {
  const events = await Event.find(published).sort('date');
  res.json(events.map((e) => toResponse(e)));
});

router.get('/:id', async (req, res) => {
  res.json(toResponse(await findEvent(req.params.id)));
});

router.post('/', auth, async (req, res) => {
  const event = new Event({
    ...pickFields(req.body),
    revision: 1,
    approvalStatus: req.user.role === 'admin' ? 'APPROVED' : 'PENDING',
    createdBy: req.user._id,
    assignedEmployee: await assignment(req),
  });
  if (event.date && event.date <= new Date())
    throw new HttpError(400, 'Choose a future date and time');
  await event.save();
  res.status(201).json(toResponse(event, req.user));
});

function versionFilter(req, event) {
  const expected = req.body?.expectedRevision;
  if (!Number.isSafeInteger(expected) || expected < 0)
    throw new HttpError(400, 'expectedRevision must be a nonnegative integer');
  if (expected !== (event.revision ?? 0)) throw conflict();
  // Match the exact stored snapshot, including pre-workflow documents.
  return {
    _id: event._id,
    ...scope(req),
    revision: event.revision === undefined ? { $exists: false } : event.revision,
    approvalStatus: event.approvalStatus === undefined ? { $exists: false } : event.approvalStatus,
  };
}

const conflict = () => new HttpError(409, 'Event changed. Refresh and try again.');
const afterWrite = { returnDocument: 'after', runValidators: true };

router.put('/:id', auth, async (req, res) => {
  const event = await managed(req);
  const filter = versionFilter(req, event);
  const fields = pickFields(req.body);
  if (req.user.role === 'admin' && req.body.assignedEmployee !== undefined)
    fields.assignedEmployee = await assignment(req);
  event.set(fields);
  await event.validate();
  const changes = {};
  for (const key of Object.keys(fields)) {
    if (event.isModified(key)) changes[key] = event.get(key);
  }
  if (!Object.keys(changes).length) return res.json(toResponse(event, req.user));

  const update = { $set: changes, $inc: { revision: 1 } };
  if (req.user.role === 'employee') {
    changes.approvalStatus = 'PENDING';
    update.$unset = { reviewedAt: 1, reviewedBy: 1, rejectionReason: 1 };
  }
  filter.$expr = { $lte: [{ $size: '$attendees' }, event.capacity] };
  const updated = await Event.findOneAndUpdate(filter, update, afterWrite);
  if (!updated) {
    const current = await Event.findOne({
      ...filter,
      $expr: { $gt: [{ $size: '$attendees' }, event.capacity] },
    });
    if (current)
      throw new HttpError(409, 'Capacity cannot be less than the people already registered');
    throw conflict();
  }
  res.json(toResponse(updated, req.user));
});

function review(approve) {
  return async (req, res) => {
    const event = await managed(req);
    const filter = versionFilter(req, event);
    if (event.approvalStatus !== 'PENDING') throw conflict();
    const fields = {
      approvalStatus: approve ? 'APPROVED' : 'REJECTED',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    };
    const update = { $set: fields, $inc: { revision: 1 } };
    if (approve) {
      filter.$expr = { $gt: ['$date', '$$NOW'] };
      update.$unset = { rejectionReason: 1 };
    } else {
      const reason = req.body.rejectionReason;
      if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500)
        throw new HttpError(400, 'Enter a rejection reason of 1 to 500 characters');
      fields.rejectionReason = reason.trim();
    }
    const updated = await Event.findOneAndUpdate(filter, update, afterWrite);
    if (!updated) {
      if (approve && (await Event.exists({ ...filter, $expr: { $lte: ['$date', '$$NOW'] } })))
        throw new HttpError(400, 'Cannot approve an event that has already started');
      throw conflict();
    }
    res.json(toResponse(updated, req.user));
  };
}
router.patch('/:id/approve', auth, admin, review(true));
router.patch('/:id/reject', auth, admin, review(false));

router.delete('/:id', auth, admin, async (req, res) => {
  await (await findEvent(req.params.id, {})).deleteOne();
  res.status(204).end();
});

router.post('/:id/rsvp', async (req, res) => {
  const event = await findEvent(req.params.id);
  const { name, email } = req.body ?? {};

  // Validate the attendee using the schema (this also lowercases the email)
  const attendee = event.attendees.create({ name, email });
  await attendee.validate();

  // One atomic update, so two people cannot both take the last seat
  const updated = await Event.findOneAndUpdate(
    {
      _id: event._id,
      ...published,
      date: { $gt: new Date() },
      'attendees.email': { $ne: attendee.email },
      $expr: { $lt: [{ $size: '$attendees' }, '$capacity'] },
    },
    { $push: { attendees: attendee } },
    { returnDocument: 'after' },
  );
  if (updated) return res.status(201).json(toResponse(updated));

  // The update did not match: find out why
  const current = await findEvent(req.params.id);
  if (current.date <= new Date()) throw new HttpError(409, 'This event has already started');
  if (current.attendees.some((a) => a.email === attendee.email)) {
    throw new HttpError(409, 'This email is already registered');
  }
  throw new HttpError(409, 'Event is full');
});

router.delete('/:id/rsvp/:attendeeId', auth, async (req, res) => {
  const event = await managed(req);
  if (!event.attendees.id(req.params.attendeeId))
    throw new HttpError(404, 'Registration not found');
  const updated = await Event.findOneAndUpdate(
    { _id: event._id, ...scope(req), 'attendees._id': req.params.attendeeId },
    { $pull: { attendees: { _id: req.params.attendeeId } } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new HttpError(404, 'Registration not found');
  res.json(toResponse(updated, req.user));
});

module.exports = router;
