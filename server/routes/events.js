const router = require('express').Router();
const {auth,admin}=require('../middleware/auth');
const User=require('../models/User');
const Event = require('../models/Event');
const { HttpError, toResponse } = require('../utils');

// Only these fields may be set by the client (attendees are excluded on purpose)
const FIELDS = ['title', 'description', 'location', 'date', 'capacity','category','banner'];
const pickFields = (body = {}) =>
  Object.fromEntries(FIELDS.filter(f => body[f] !== undefined).map(f => [f, body[f]]));

async function findEvent(id) {
  const event = await Event.findById(id);
  if (!event) throw new HttpError(404, 'Event not found');
  return event;
}

const scope=req=>req.user.role==='admin'?{}:{assignedEmployee:req.user._id};
async function assignment(req){if(req.user.role==='employee')return req.user._id;const id=req.body?.assignedEmployee;if(id===undefined)return undefined;if(!id)return null;if(!await User.exists({_id:id,role:'employee',active:true}))throw new HttpError(400,'Choose an active employee');return id;}
async function managed(req){const event=await Event.findOne({_id:req.params.id,...scope(req)});if(!event)throw new HttpError(404,'Event not found');return event;}
router.get('/manage',auth,async(req,res)=>res.json((await Event.find(scope(req)).sort('date')).map(e=>toResponse(e,true))));
router.get('/', async (req, res) => {
  const events = await Event.find().sort('date');
  res.json(events.map(e=>toResponse(e)));
});

router.get('/:id', async (req, res) => {
  res.json(toResponse(await findEvent(req.params.id)));
});

router.post('/', auth, async (req, res) => {
  const event = new Event({...pickFields(req.body),createdBy:req.user._id,assignedEmployee:await assignment(req)});
  if (event.date && event.date <= new Date()) throw new HttpError(400, 'Choose a future date and time');
  await event.save();
  res.status(201).json(toResponse(event));
});

router.put('/:id', auth, async (req, res) => {
  const event = await managed(req);
  const fields=pickFields(req.body);
  if(req.user.role==='admin' && req.body.assignedEmployee!==undefined)fields.assignedEmployee=await assignment(req);
  event.set(fields);
  await event.validate();

  // Atomic check: capacity can never drop below the number already registered
  const updated = await Event.findOneAndUpdate(
    { _id: event._id, ...scope(req), $expr: { $lte: [{ $size: '$attendees' }, event.capacity] } },
    fields,
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new HttpError(409, 'Capacity cannot be less than the people already registered');
  res.json(toResponse(updated));
});

router.delete('/:id', auth, admin, async (req, res) => {
  await (await findEvent(req.params.id)).deleteOne();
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
      date: { $gt: new Date() },
      'attendees.email': { $ne: attendee.email },
      $expr: { $lt: [{ $size: '$attendees' }, '$capacity'] }
    },
    { $push: { attendees: attendee } },
    { returnDocument: 'after' }
  );
  if (updated) return res.status(201).json(toResponse(updated));

  // The update did not match: find out why
  const current = await findEvent(req.params.id);
  if (current.date <= new Date()) throw new HttpError(409, 'This event has already started');
  if (current.attendees.some(a => a.email === attendee.email)) {
    throw new HttpError(409, 'This email is already registered');
  }
  throw new HttpError(409, 'Event is full');
});

router.delete('/:id/rsvp/:attendeeId', auth, async (req, res) => {
  const event = await managed(req);
  if (!event.attendees.id(req.params.attendeeId)) throw new HttpError(404, 'Registration not found');
  const updated = await Event.findOneAndUpdate(
    {_id:event._id,...scope(req),"attendees._id":req.params.attendeeId},
    { $pull: { attendees: { _id: req.params.attendeeId } } },
    { returnDocument: 'after' }
  );
  if(!updated)throw new HttpError(404,'Registration not found');
  res.json(toResponse(updated,true));
});

module.exports = router;
