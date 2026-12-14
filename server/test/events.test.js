const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const Event = require('../models/Event');

const User = require('../models/User');
const { hash, token } = require('../services/security');
process.env.JWT_SECRET = 'test-secret-only-at-least-32-characters';
let mongo, adminToken;
const staff = (method, path) => {
  const call = request(app)[method](path);
  return call.set('Authorization', 'Bearer ' + adminToken);
};
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  const u = await User.create({
    name: 'Admin',
    email: 'admin@example.com',
    passwordHash: await hash('test-password-123'),
    role: 'admin',
  });
  adminToken = token(u._id);
});

const sample = (extra = {}) => ({
  title: 'Java Workshop',
  location: 'Lab 2',
  date: new Date(Date.now() + 86400000).toISOString(),
  capacity: 2,
  ...extra,
});
const createEvent = async (extra) => (await staff('post', '/api/events').send(sample(extra))).body;
const rsvp = (id, email) =>
  request(app).post(`/api/events/${id}/rsvp`).send({ name: 'Test', email });

test('creates and lists an event', async () => {
  await staff('post', '/api/events').send(sample()).expect(201);
  const res = await request(app).get('/api/events').expect(200);
  assert.strictEqual(res.body.length, 1);
  assert.strictEqual(res.body[0].seatsLeft, 2);
});

test('rejects past dates without saving the event', async () => {
  const date = new Date(Date.now() - 60000).toISOString();
  await staff('post', '/api/events')
    .send(sample({ date }))
    .expect(400, { message: 'Choose a future date and time' });
  await request(app).get('/api/events').expect(200, []);
});

test('rejects invalid input', async () => {
  await staff('post', '/api/events').send({}).expect(400);
  await staff('post', '/api/events')
    .send(sample({ capacity: 0 }))
    .expect(400);
  await request(app).get('/api/events/abc').expect(400);
  const event = await createEvent();
  await rsvp(event._id, 'not-an-email').expect(400);
});

test('blocks duplicate email, ignoring case', async () => {
  const event = await createEvent();
  await rsvp(event._id, 'a@example.com').expect(201);
  await rsvp(event._id, 'A@Example.com').expect(409);
});

test('never exceeds capacity with simultaneous requests', async () => {
  const event = await createEvent();
  const results = await Promise.all(
    [1, 2, 3, 4, 5].map((i) => rsvp(event._id, `u${i}@example.com`)),
  );
  assert.strictEqual(results.filter((r) => r.status === 201).length, 2);
  assert.strictEqual(results.filter((r) => r.status === 409).length, 3);
});

test('cancelling a nonexistent registration returns 404', async () => {
  const event = await createEvent();
  const missingId = new mongoose.Types.ObjectId();
  await staff('delete', `/api/events/${event._id}/rsvp/${missingId}`).expect(404, {
    message: 'Registration not found',
  });
});

test('cancelling frees a seat', async () => {
  const event = await createEvent({ capacity: 1 });
  await rsvp(event._id, 'a@example.com').expect(201);
  await staff(
    'delete',
    `/api/events/${event._id}/rsvp/${(await Event.findById(event._id)).attendees[0]._id}`,
  ).expect(200);
  await rsvp(event._id, 'b@example.com').expect(201);
});

test('edit cannot drop capacity below registrations', async () => {
  const event = await createEvent();
  await rsvp(event._id, 'a@example.com');
  await rsvp(event._id, 'b@example.com');
  await staff('put', `/api/events/${event._id}`)
    .send({ expectedRevision: 1, capacity: 1 })
    .expect(409);
  await staff('put', `/api/events/${event._id}`)
    .send({ expectedRevision: 1, capacity: 5 })
    .expect(200);
});

test('blocks RSVP for a past event, and deletes it', async () => {
  const event = await createEvent();
  await Event.findByIdAndUpdate(event._id, { date: new Date(Date.now() - 60000) });
  await rsvp(event._id, 'a@example.com').expect(409);
  await staff('delete', `/api/events/${event._id}`).expect(204);
  await request(app).get(`/api/events/${event._id}`).expect(404);
});

test('anonymous users cannot create events or see staff list', async () => {
  await request(app).post('/api/events').send(sample()).expect(401);
  await request(app).get('/api/events/manage').expect(401);
});
test('employee cannot manage another event or create employees', async () => {
  const e = await createEvent();
  const u = await User.create({
    name: 'Employee',
    email: 'employee@example.com',
    passwordHash: await hash('test-password-123'),
    role: 'employee',
  });
  const t = 'Bearer ' + token(u._id);
  await request(app)
    .put('/api/events/' + e._id)
    .set('Authorization', t)
    .send({ title: 'Other', expectedRevision: 1 })
    .expect(404);
  await request(app).post('/api/staff/employees').set('Authorization', t).send({}).expect(403);
  await request(app).get('/api/events/manage').set('Authorization', t).expect(200, []);
});
test('public responses hide attendee details', async () => {
  const e = await createEvent();
  await rsvp(e._id, 'private@example.com').expect(201);
  const r = await request(app)
    .get('/api/events/' + e._id)
    .expect(200);
  assert.equal(r.body.attendees, undefined);
  assert.equal(r.body.attendeeCount, 1);
});

const base = '/api/events';
async function employee() {
  const user = await User.create({
    name: 'Owner',
    email: 'owner@example.com',
    role: 'employee',
    passwordHash: await hash('employee-test-only-123'),
  });
  return (method, path) => {
    const call = request(app)[method](path);
    return call.set('Authorization', 'Bearer ' + token(user._id));
  };
}
const submit = async (actor, extra) =>
  (await actor('post', base).send(sample(extra)).expect(201)).body;
const edit = (actor, e, fields) =>
  actor('put', base + '/' + e._id).send({ expectedRevision: e.revision, ...fields });
const decide = (e, action = 'approve', reason) =>
  staff('patch', base + '/' + e._id + '/' + action).send({
    expectedRevision: e.revision,
    rejectionReason: reason,
  });

const cases = [
  [
    'admin publishes',
    async () => {
      const e = await createEvent({ approvalStatus: 'PENDING', revision: 7 });
      assert.equal(e.approvalStatus, 'APPROVED');
      assert.equal(e.revision, 1);
    },
  ],
  [
    'employee cannot self-approve',
    async (actor) => {
      const e = await submit(actor, {
        approvalStatus: 'APPROVED',
        revision: 9,
        assignedEmployee: null,
      });
      assert.equal(e.approvalStatus, 'PENDING');
      assert.equal(e.revision, 1);
      assert.ok(e.assignedEmployee);
    },
  ],
  ...['PENDING', 'REJECTED'].flatMap((status) =>
    ['list', 'detail', 'registration'].map((kind) => [
      status + ' hidden from ' + kind,
      async (actor) => {
        const e = await submit(actor);
        if (status === 'REJECTED') await decide(e, 'reject', 'Fix').expect(200);
        if (kind === 'list') await request(app).get(base).expect(200, []);
        if (kind === 'detail')
          await request(app)
            .get(base + '/' + e._id)
            .expect(404);
        if (kind === 'registration') await rsvp(e._id, 'a@example.com').expect(404);
      },
    ]),
  ),
  ...['approve', 'reject'].flatMap((action) =>
    ['anonymous', 'employee', 'inactive'].map((role) => [
      role + ' cannot ' + action,
      async (actor) => {
        const e = await submit(actor);
        if (role === 'inactive') await User.updateOne({ role: 'admin' }, { active: false });
        const path = base + '/' + e._id + '/' + action;
        const req =
          role === 'anonymous'
            ? request(app).patch(path)
            : (role === 'inactive' ? staff : actor)('patch', path);
        await req
          .send({ expectedRevision: 1, rejectionReason: 'Fix' })
          .expect(role === 'employee' ? 403 : 401);
      },
    ]),
  ),
  ...[undefined, '  ', 42, 'x'.repeat(501)].map((reason, i) => [
    'invalid reason ' + i,
    async (actor) => {
      await decide(await submit(actor), 'reject', reason).expect(400);
    },
  ]),
  [
    'review privacy and trimmed limit',
    async (actor) => {
      const e = await submit(actor);
      const reason = 'x'.repeat(500);
      const { body } = await decide(e, 'reject', ' ' + reason + ' ').expect(200);
      assert.ok(body.reviewedBy && body.reviewedAt);
      assert.equal(body.revision, 2);
      const [own] = (await actor('get', base + '/manage')).body;
      assert.equal(own.rejectionReason, reason);
      assert.equal(own.reviewedBy, undefined);
    },
  ],
  [
    'public projection',
    async (actor) => {
      const e = await submit(actor);
      await decide(e).expect(200);
      for (const { body } of [
        await request(app).get(base + '/' + e._id),
        await rsvp(e._id, 'a@example.com'),
      ]) {
        assert.equal(body.title, e.title);
        for (const key of [
          'approvalStatus',
          'revision',
          'reviewedBy',
          'reviewedAt',
          'rejectionReason',
          'attendees',
          'assignedEmployee',
          'createdBy',
        ])
          assert.ok(!(key in body));
      }
    },
  ],
  [
    'employee resubmits',
    async (actor) => {
      const e = (await decide(await submit(actor), 'reject', 'Fix')).body;
      const { body } = await edit(actor, e, { title: 'Fixed' }).expect(200);
      assert.equal(body.approvalStatus, 'PENDING');
      assert.equal(body.revision, 3);
      const stored = await Event.findById(e._id);
      assert.ok(!stored.reviewedAt && !stored.reviewedBy && !stored.rejectionReason);
    },
  ],
  [
    'unchanged content and forged fields ignored',
    async (actor) => {
      const e = (await decide(await submit(actor), 'reject', 'Fix')).body;
      const { body } = await edit(actor, e, {
        title: ' ' + e.title + ' ',
        date: e.date,
        approvalStatus: 'APPROVED',
        revision: 99,
        rejectionReason: '',
      }).expect(200);
      assert.equal(body.revision, 2);
      assert.equal(body.rejectionReason, 'Fix');
      assert.equal(body.approvalStatus, 'REJECTED');
    },
  ],
  [
    'admin preserves rejection',
    async (actor) => {
      const e = (await decide(await submit(actor), 'reject', 'Fix')).body;
      const { body } = await edit(staff, e, { location: 'Lab 3' }).expect(200);
      assert.equal(body.approvalStatus, 'REJECTED');
      assert.equal(body.rejectionReason, 'Fix');
      assert.equal(body.revision, 3);
    },
  ],
  [
    'unassignment revokes edits',
    async (actor) => {
      const e = await submit(actor);
      const { body } = await edit(staff, e, { assignedEmployee: null }).expect(200);
      assert.equal(body.revision, 2);
      await edit(actor, body, { title: 'Other' }).expect(404);
    },
  ],
  [
    'stale edit',
    async (actor) => {
      const e = await submit(actor);
      await edit(actor, e, { title: 'New' }).expect(200);
      await edit(staff, e, { title: 'Old' }).expect(409);
    },
  ],
  [
    'stale review',
    async (actor) => {
      const e = await submit(actor);
      await edit(actor, e, { title: 'New' }).expect(200);
      await decide(e).expect(409);
    },
  ],
  [
    'competing decisions',
    async (actor) => {
      const e = await submit(actor);
      const results = await Promise.all([decide(e), decide(e, 'reject', 'Fix')]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    },
  ],
  [
    'approved cannot be rejected',
    async () => {
      await decide(await createEvent(), 'reject', 'Fix').expect(409);
    },
  ],
  [
    'rejected cannot be approved',
    async (actor) => {
      const e = (await decide(await submit(actor), 'reject', 'Fix')).body;
      await decide(e).expect(409);
    },
  ],
  [
    'legacy compatibility',
    async () => {
      const { insertedId } = await Event.collection.insertOne(
        sample({ date: new Date(Date.now() + 86400000), attendees: [] }),
      );
      await request(app)
        .get(base + '/' + insertedId)
        .expect(200);
      await rsvp(insertedId, 'a@example.com').expect(201);
      const [e] = (await staff('get', base + '/manage')).body;
      assert.equal(e.approvalStatus, 'APPROVED');
      assert.equal(e.revision, 0);
      assert.equal((await edit(staff, e, { title: 'Updated' }).expect(200)).body.revision, 1);
      await edit(staff, e, { title: 'Stale' }).expect(409);
    },
  ],
  [
    'reopening preserves registrations and limits',
    async (actor) => {
      const e = (await decide(await submit(actor, { capacity: 1 }))).body;
      await rsvp(e._id, 'a@example.com').expect(201);
      const id = (await Event.findById(e._id)).attendees[0].id;
      const { body } = await edit(actor, e, { title: 'New', attendees: [] }).expect(200);
      assert.equal(body.approvalStatus, 'PENDING');
      await decide(body).expect(200);
      assert.equal((await Event.findById(e._id)).attendees[0].id, id);
      await rsvp(e._id, 'A@example.com').expect(409);
      await rsvp(e._id, 'b@example.com').expect(409);
    },
  ],
  [
    'RSVP loses eligibility mid-write',
    async (actor, t) => {
      const e = await createEvent();
      beforeWrite(t, { approvalStatus: 'PENDING' });
      await rsvp(e._id, 'a@example.com').expect(404);
      assert.equal((await Event.findById(e._id)).attendees.length, 0);
    },
  ],
  [
    'assignment changes mid-edit',
    async (actor, t) => {
      const e = await submit(actor);
      beforeWrite(t, { assignedEmployee: null });
      await edit(actor, e, { title: 'Lost' }).expect(409);
      assert.equal((await Event.findById(e._id)).title, e.title);
    },
  ],
  [
    'employee cannot delete',
    async (actor) => {
      const e = await submit(actor);
      await actor('delete', base + '/' + e._id).expect(403);
    },
  ],
  [
    'admin can delete pending',
    async (actor) => {
      const e = await submit(actor);
      await staff('delete', base + '/' + e._id).expect(204);
    },
  ],
  [
    'approval checks start during write',
    async (actor, t) => {
      const e = await submit(actor);
      beforeWrite(t, { date: new Date(0) });
      await decide(e).expect(400);
    },
  ],
];

function beforeWrite(t, fields) {
  const original = Event.findOneAndUpdate;
  t.mock.method(Event, 'findOneAndUpdate', async function (filter, ...args) {
    await Event.collection.updateOne({ _id: filter._id }, { $set: fields });
    return original.call(this, filter, ...args);
  });
}
cases.forEach(([name, run], i) =>
  test('A' + String(i + 1).padStart(2, '0') + ' ' + name, async (t) => run(await employee(), t)),
);

test('started event cannot be approved', async () => {
  const e = await submit(await employee());
  await Event.updateOne({ _id: e._id }, { date: new Date(0) });
  await decide(e).expect(400);
  assert.equal((await Event.findById(e._id)).approvalStatus, 'PENDING');
});

for (const action of ['edit', 'approve', 'reject']) {
  test(action + ' requires a nonnegative integer revision', async () => {
    const e = await submit(await employee());
    for (const revision of [undefined, null, '1', -1, 1.5]) {
      const invalid = { ...e, revision };
      await (
        action === 'edit' ? edit(staff, invalid, { title: 'New' }) : decide(invalid, action, 'Fix')
      ).expect(400);
    }
  });
}
test('event validation does not echo invalid values', async () => {
  const response = await staff('post', '/api/events')
    .send(sample({ date: 'private-invalid-date' }))
    .expect(400);
  assert.doesNotMatch(response.body.message, /private-invalid-date/);
});
