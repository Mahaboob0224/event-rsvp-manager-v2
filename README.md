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

## Demonstration
Sign in as admin, create an employee, create a future event and assign it. Sign out, browse events and register. Sign in as employee to manage the assigned event and cancel an attendee. Verify another employee cannot access it. Capture actual screenshots for submission.

## Tests
`cd server` then `npm test`. The nine original scenarios were adapted for staff authorization and privacy, with three additional access/privacy scenarios. MongoDB Memory Server needs a compatible MongoDB binary and may download it. The original version's 9/9 result was user-confirmed; the upgraded suite has not passed verification in this environment. Run `npm run build` in client after installing dependencies on your machine.

## AI development experience
The original version was developed with another AI assistant and CodeZero. The following CodeZero activities were completed on the original version and verified by the developer:

| Task | Contribution |
|---|---|
| All set with the repo? | Inspected repository and branch state |
| Reject past dates when creating an event, and update the tests. | API validation and regression test |
| Explain how an RSVP request flows from React to MongoDB, with file names. | Explained atomic registration workflow |
| Move the attendee list from EventCard.jsx into an AttendeeList component without changing behaviour. | Extracted reusable component |
| Add a test for cancelling a registration that doesn't exist. | Added HTTP 404 test |

The multi-page staff upgrade was prepared by another AI assistant. New CodeZero tasks are planned, not yet performed: review authentication, test employee authorization, review public data exposure, and run regression tests. Record actual outcomes after performing them.

## Limitations
Local development configuration; production deployment requires HTTPS, same-origin API hosting or proxy, production rate limiting and security review. Login throttling is in-memory. No participant account or self-service cancellation. No screenshot evidence included yet.
