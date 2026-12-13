# Event RSVP Manager V2 — RSVP Studio

A MERN full-stack application for public event discovery, attendee registration and secure staff-led event management. Developed by **Neeli Mahaboob Peera** for the Frigga Cloud Software Developer Intern assessment.

**Repository:** https://github.com/Mahaboob0224/event-rsvp-manager-v2  
**Verified checkpoint:** `96e1982` (`master`)  
**Automated verification:** 94 passed, 0 failed, 0 skipped; production frontend build passed.

## Features

- Public event browsing and RSVP without a participant account.
- Capacity tracking and atomic registration updates to prevent duplicate registrations and overbooking.
- Admin and employee dashboards, employee account management and event assignment.
- Employee-created events require administrator approval; pending and rejected events are not publicly listed. Employees can revise and resubmit rejected events.
- Staff authentication with signed JWTs, salted scrypt password hashes, role checks and scoped event access.
- Server-side logout, session-specific revocation and account-wide invalidation after password resets or deactivation.
- Attendee management and CSV export with masked attendee information in staff responses.
- Responsive light/dark themes, persisted preference, system-theme detection and accessible password visibility controls.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, CSS, JavaScript |
| Backend | Node.js, Express |
| Database | MongoDB / MongoDB Atlas, Mongoose |
| Security | Node crypto, scrypt, HS256 JWT, MongoDB session revocation |
| Testing | Node test runner, Supertest, mongodb-memory-server |
| Development | VS Code, Git, GitHub, CodeZero |

## Architecture

```text
Public visitors / Admin / Employee
              |
       React + Vite UI
              |
       API client (api.js)
              |
       Express REST API
       /             \\
 Events routes    Staff routes + auth middleware
       \\             /
         Mongoose models
              |
 MongoDB: Events, Users, RevokedSessions
```

Events contain embedded attendee records. The registration operation checks eligibility, capacity and email uniqueness in an atomic database update. Staff routes enforce authentication and authorization on the server, independently of UI controls. JWTs have an eight-hour lifetime; session identifiers support individual revocation, and account token versions invalidate older sessions. Revocation records expire using a TTL index. Database revocation failures fail closed.

### Repository structure

```text
client/
  src/
    App.jsx, api.js, main.jsx, styles.css, theme.js
    components/   # EventForm, AttendeeList, ThemeToggle, PasswordInput
server/
  app.js, server.js
  middleware/auth.js
  models/         # Event, User, RevokedSession
  routes/         # events, staff
  services/security.js
  test/           # events, sessions, auth, auth-client, ui-client
  .env.example
```

## Getting started

Prerequisites: Node.js 22.12+ (a supported current LTS release is recommended), npm, Git, and MongoDB Atlas or a local MongoDB instance.

Clone and install dependencies from Windows CMD:

```cmd
git clone https://github.com/Mahaboob0224/event-rsvp-manager-v2.git
cd event-rsvp-manager-v2
npm ci --prefix server
npm ci --prefix client
copy server\.env.example server\.env
```

On macOS/Linux, replace the copy command with `cp server/.env.example server/.env`.

Edit `server/.env` using your own values:

```dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/event_rsvp
JWT_SECRET=<unique-random-secret>
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<unique-strong-password>
```

For Atlas, use your own connection URI, create a database user and configure network access. Generate a secret locally with:

```cmd
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use a unique admin password of at least 12 characters. Never commit `.env`, real credentials or JWTs. The initial startup creates an admin if none exists; changing the environment password does not reset an existing account.

### Run locally

Terminal 1, from the repository root:

```cmd
npm run start --prefix server
```

Terminal 2:

```cmd
npm run dev --prefix client
```

Open the URL printed by Vite (normally `http://localhost:5173`). Staff login uses the configured admin account. The development frontend proxies API requests to the backend.

## Demonstration workflow

1. Sign in as admin and create a test employee.
2. Sign in as the employee and create a future event; verify it is pending.
3. Sign in as admin and approve the event.
4. Open the public event listing and register an attendee.
5. Review attendee management and CSV export using an authorized staff account.
6. Test light/dark mode, refresh persistence and password visibility.
7. Use separate browser profiles to demonstrate individual logout and account-wide invalidation after a password reset.

This walkthrough is the local demo. A hosted demo URL has not been supplied or verified. Local application screenshots are included below.

## Application screenshots

The following screenshots show the locally running application in dark mode.

### Public homepage

![Public homepage](docs/screenshots/homepage.webp)

Public landing page with the dark theme and event discovery.

### Staff sign-in

![Staff sign-in](docs/screenshots/staff-login.webp)

Staff login with a masked password and visibility control.

### Administrator dashboard

![Administrator dashboard](docs/screenshots/admin-dashboard.webp)

Administrative navigation, approval queue count and event capacity metrics.

### Employee dashboard

![Employee dashboard](docs/screenshots/employee-dashboard.webp)

Employee workspace with event and registration metrics.

### Event exploration

![Event exploration](docs/screenshots/event-exploration.webp)

Searchable event listings with availability and registration status.

## Testing

```cmd
npm test --prefix server
npm run build --prefix client
git diff --check
```

Tests use isolated MongoDB Memory Server instances; a compatible MongoDB binary may be downloaded on first run. Do not point tests at production data.

| Test group | Passed |
|---|---:|
| Upgraded baseline | 12 |
| Event approval additions | 40 |
| Authentication additions | 36 |
| UI additions | 6 |
| **Total** | **94** |

Final reported result: 94 passed, zero failures or skips; Vite build completed in 157 ms. The developer confirmed local manual browser verification. Client regression tests cover markup and state logic rather than live browser automation.

## AI-assisted development experience

CodeZero was used for repository analysis, formal implementation plans, security review, code changes, regression tests and verification. The developer approved plans, resolved permission checkpoints, performed local manual testing and committed changes.

| CodeZero task | Outcome |
|---|---|
| Event approval workflow | Pending/approved/rejected lifecycle, public filtering and concurrency checks; 52 tests passed |
| Authentication security audit | Identified session invalidation, logout and JWT validation gaps; scoped remediation |
| Session security implementation and testing | Persistent revocation, token versions, strict claims and stale-response handling; 88 tests passed |
| Global theme support | Persisted light/dark mode and shared navigation toggle |
| Password visibility | Reusable accessible control across login and employee forms; UI work brought total to 94 tests |

The separate CodeZero development activity report contains evidence, limitations and Git checkpoints.

### CodeZero Development Activity Report

| Document | Access |
|---|---|
| PDF report | [View PDF report](docs/CodeZero_Development_Activity_Report.pdf) |
| Word document | [View or download Word report](docs/CodeZero_Development_Activity_Report.docx) |

## Limitations and deployment notes

The final checkpoint was verified locally, not in a hosted production environment. Production deployment requires HTTPS, a same-origin API proxy or equivalent configuration, protected environment variables and a review of rate limiting and operational security. Login throttling is in-memory in the inspected upgrade baseline; distributed throttling was deferred. A separate comprehensive authorization audit, additional edge-case phase and component-refactoring phase were not performed. Passing tests do not establish that the application is vulnerability-free.
