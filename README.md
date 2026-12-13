# Event RSVP Manager — RSVP Studio

MERN event management application with public event discovery and dedicated registration, staff authentication, admin and employee workspaces, event assignment, capacity analytics and masked attendee export.

## Setup (Windows CMD)
Install Node.js 22.12+ and create a MongoDB Atlas database. From this project folder:

```cmd
cd server
npm ci
copy .env.example .env
```
Edit `.env`: set your Atlas MONGO_URI, a unique random JWT_SECRET (generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 12 characters. Never commit `.env`. The first startup creates the admin only if none exists; changing the environment password later does not reset an existing admin.

```cmd
npm start
```
In a second terminal from the project root:
```cmd
cd client
npm ci
npm run dev
```
Open http://localhost:5173. Use Staff login with the credentials you configured. Existing events remain in the database; assign them to employees from the admin workspace.

## Architecture
React/Vite → Express REST API → Mongoose → MongoDB. Hash-based page routing, signed HS256 JWT sessions (8 hours), Node crypto scrypt password hashing, staff middleware and scoped event queries. Public responses omit attendee identities; staff responses mask emails. Admin creates employees and assigns events; employees create self-assigned events and manage their assigned events; only admin deletes events. Public users register without accounts. The original atomic RSVP update prevents duplicate emails and overbooking. Event banners use HTTPS image URLs, not uploads. Past events are labelled started (no end time is stored).

## Event approvals

Admin-created events publish immediately. Employee-created events start as PENDING and are assigned to their creator. Only APPROVED events appear publicly or accept registrations. Older records without a status remain public and a missing revision counts as zero. No migration is needed.

An employee changing event details sends the event back to PENDING and clears the review. Existing attendees keep their bookings while registration pauses. Unchanged submissions leave the review intact. Admin edits and assignments preserve status. Only admins can review or delete events.

### API

Use the staff bearer token and read the current revision from `GET /api/events/manage`. Employees see assigned events only. Reviewer identity is admin-only. Public responses omit review fields and attendee identities.

| Request | JSON body and behavior |
| --- | --- |
| POST /api/events | Send event details. New events start at revision 1. |
| PUT /api/events/:id | Send expectedRevision and editable fields (title, description, location, date, capacity, category, banner). Admins may also send assignedEmployee. |
| PATCH /api/events/:id/approve | Send `{"expectedRevision":1}`. Requires a pending event with a future start. |
| PATCH /api/events/:id/reject | Send `{"expectedRevision":1,"rejectionReason":"Please confirm the room."}`. Requires a pending event and 1–500 characters after trimming. |

Each actual edit, assignment change or decision increments the revision. Missing or invalid revisions and approval after the start return 400. Stale revisions and competing decisions return 409. Reload and review the latest details before retrying. Hidden events return 404 for public detail and RSVP requests.

## Demonstration and manual checks

1. In a test workspace, create an employee as admin. As that employee, submit a future event. Check the pending badge and verify the event is absent from Explore events.
2. As admin, follow the pending count to `#/staff/approvals`. Reject the event with a reason. Check the count drops and the employee sees the reason.
3. Change the location as the employee and resubmit. Open the queue in two admin tabs. Approve in one and attempt a second decision in the other. Confirm the stale tab reports a conflict and refreshes.
4. Register publicly. Edit the published event as its assigned employee and verify registration pauses until reapproval. Check the existing booking and masked CSV under Registrations. Verify cancellation frees the seat and another employee cannot manage the event.

## Tests

Run from the project root on Windows.

```cmd
npm.cmd --prefix server test
npm.cmd --prefix client run build
```

The server suite uses MongoMemoryServer in isolation and may download a compatible MongoDB binary. It covers 12 existing scenarios and 40 workflow cases including legacy records, concurrent writes, authorization, privacy, start times and revision validation.

## AI development experience
The original version was developed with another AI assistant and CodeZero. The following CodeZero activities were completed on the original version and verified by the developer:

| Task | Contribution |
|---|---|
| All set with the repo? | Inspected repository and branch state |
| Reject past dates when creating an event, and update the tests. | API validation and regression test |
| Explain how an RSVP request flows from React to MongoDB, with file names. | Explained atomic registration workflow |
| Move the attendee list from EventCard.jsx into an AttendeeList component without changing behaviour. | Extracted reusable component |
| Add a test for cancelling a registration that doesn't exist. | Added HTTP 404 test |

The approval workflow extends the multi-page staff dashboard. The automated tests cover employee authorization and public event visibility.

## Limitations
Local development configuration; production deployment requires HTTPS, same-origin API hosting or proxy, production rate limiting and security review. Login throttling is in-memory. No participant account or self-service cancellation. No screenshot evidence included yet.
