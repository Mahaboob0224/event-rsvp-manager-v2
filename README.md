# RSVP Studio

**Event RSVP Manager V2** · Frigga Cloud Software Developer Intern assessment · Neeli Mahaboob Peera

[GitHub repository](https://github.com/Mahaboob0224/event-rsvp-manager-v2) · [Live application](https://rsvpstudio.up.railway.app) · [Activity report (PDF)](docs/CodeZero_Development_Activity_Report.pdf) · [Editable report (DOCX)](docs/CodeZero_Development_Activity_Report.docx)

RSVP Studio lets visitors reserve seats without an account. Employees prepare events and manage registrations. Administrators decide which employee submissions go public and oversee capacity across the team.

**Version note.** The screenshots and verification results describe the local assessment build on `feature/premium-visual-enhancement`. The Railway link points to the hosted application, which may show an earlier design.

![Dark homepage with the venue photograph, Explore events button and event cards](docs/screenshots/homepage.webp)

## From submission to registration

1. **Administrator** — Create an employee account, assign events and monitor registrations, upcoming events and seat utilization. Events created by an administrator are approved immediately.
2. **Employee** — Create a future event with a location, date, capacity, category and optional banner. Employee submissions enter the pending queue. Employees manage the events available to their account.
3. **Review** — An administrator approves the current revision or rejects it with feedback. Employees can revise and resubmit. The API checks the revision to prevent a stale decision from overwriting newer work. Pending and rejected events stay out of public search.
4. **Visitor** — Search by title, category or location, filter by availability and submit a name and email. An atomic database update checks eligibility, remaining seats and duplicate email addresses.
5. **Staff** — Review attendee lists, cancel registrations and export CSV data within the account's permissions. Administrators can also edit or deactivate employees.

## Interface and accessibility

The cinematic homepage uses a dark gradient over local venue photography. The theme switch follows the system setting on first use and remembers a saved preference. Reduced-motion settings disable the title animation and scroll effect. Keyboard focus, labelled controls and a reusable show/hide password button support form navigation.

The public grid keeps a consistent cover area. A valid organizer banner takes priority. An absent or broken banner uses the Music, Business, Sports, Arts or Technology photo, with General for other categories. If the local photo fails, the card keeps a static gradient and stops retrying. The eight local WebPs total **1,047,938 bytes**. See [photo sources and licensing](client/IMAGE-CREDITS.md).

### Local screenshots

The screenshots use synthetic records. The solid teal City run banner demonstrates organizer image priority. The business card demonstrates recovery from a broken URL. Open any image for a closer look.

| Light homepage | Explore events |
| --- | --- |
| ![Light homepage with venue photography](docs/screenshots/homepage-light.webp) | ![Search, availability filter and six sample events](docs/screenshots/event-exploration.webp) |

| Administrator dashboard | Employee dashboard |
| --- | --- |
| ![Administrator approval count and capacity charts](docs/screenshots/admin-dashboard.webp) | ![Employee overview and assigned event capacity](docs/screenshots/employee-dashboard.webp) |

### Staff sign-in and mobile layout

The split-screen sign-in pairs an empty form with a venue photograph. On narrow screens the photograph stacks above the form. The public event grid collapses to one column.

![Staff sign-in with email and password fields](docs/screenshots/staff-login.webp)

<img src="docs/screenshots/mobile-homepage.webp" alt="Mobile homepage with stacked navigation and a single event column" width="320">

## Architecture

RSVP Studio uses the **MERN** stack. React renders the public and staff views. Vite builds the client. A shared API client sends relative requests to Express on Node.js. Express enforces role and event access before Mongoose reads or updates MongoDB. Event documents embed registrations. User and revoked-session records support staff authentication.

```text
client/
  public/images/rsvp/   Local WebP photography
  src/
    App.jsx             Routes, forms and dashboards
    api.js              Requests and session handling
    components/         Approval, attendee, event, password and theme controls
    styles.css          Layout and theme rules
    theme.js            Theme selection and storage
server/
  app.js, server.js     Express application and startup
  middleware/           Authentication and access checks
  models/               Event, User and RevokedSession
  routes/               Event and staff endpoints
  services/             Security helpers
  test/                 Regression suite
scripts/                Production smoke checks
docs/                   Activity reports and screenshots
railway.json            Build, start and health settings
```

### Authentication and sessions

Staff passwords use salted scrypt hashes. The browser keeps the signed JWT in session storage. Protected requests use a bearer token. Public event requests and login omit it. The server validates claims and checks account state, token version and session revocation. Tokens expire after eight hours.

Signing out revokes one session. Password resets and account deactivation invalidate older sessions across devices. A TTL index expires revocation records. A current-session 401 clears the client session, while an obsolete response cannot sign out a replacement session. Login throttling is process-local, which matters when scaling across instances.

## Run locally

Use Node.js 24.x, npm 11, Git and a dedicated local MongoDB database or Atlas development database. Run these commands from the parent directory of a new checkout, or skip cloning if you already have the assessment source.

```sh
git clone https://github.com/Mahaboob0224/event-rsvp-manager-v2.git
cd event-rsvp-manager-v2
npm ci
npm run install:deps
```

Copy `server/.env.example` to `server/.env`. Use `copy server\.env.example server\.env` in Windows CMD or `cp server/.env.example server/.env` on macOS/Linux. Replace all placeholders locally.

| Variable | Local configuration |
| --- | --- |
| `PORT` | Use `5000` to match the Vite proxy. |
| `MONGO_URI` | Use a development connection string including the database name. |
| `JWT_SECRET` | Generate a private random value of at least 32 characters. |
| `ADMIN_EMAIL` | Supply a private bootstrap administrator address. |
| `ADMIN_PASSWORD` | Supply a unique 12–128 character bootstrap password. |

Never commit environment files or place secrets in client variables. Startup creates an initial administrator if needed. Changing the bootstrap password does not reset an existing account.

Start the API with `npm run start --prefix server`. In a second terminal at the repository root, run `npm run dev --prefix client`. Open the address Vite prints, normally `http://localhost:5173`. Use your locally configured administrator account for the staff workflow. On Windows, use `npm.cmd` if PowerShell blocks the npm script.

## Verification

The final local run used Node.js 24.24.0 and npm 11.21.3. The automated suite uses the Node test runner, Supertest and temporary MongoDB instances. The first run may download a MongoDB binary.

| Check | Recorded result |
| --- | --- |
| `npm run lint` | ESLint passed with zero warnings or errors. |
| `npm run format:check` | Prettier passed. Use `npm run format` only when intentionally rewriting files. |
| `npm test` | **108 automated regression tests passed** with zero failures, cancellations or skips. |
| Separate cover exercise | **27 additional image fallback checks passed** across nine category inputs and three banner inputs. These are outside the automated suite. |
| Browser verification | Home, Explore and login at 390, 768 and 1440 px in both themes. Keyboard focus, motion, overflow, search, RSVP, login and both staff roles passed with synthetic data. |
| `npm run build` | Vite production build passed. |
| `git diff --check` | No whitespace errors. |

### Railway and production checks

[Railway configuration](railway.json) uses Railpack to build one service from the repository root. Express serves the compiled client and API on the same origin. Configure the private server variables above in Railway, set `NODE_ENV=production` and use Railway's injected `PORT`. Allow database access and index creation. The service starts with `npm start` and checks `/api/health` with a 300-second timeout and up to three retries on failure.

To reproduce the **local** production checks, stop Vite and use a disposable copy outside hidden directories. The Railway build omits server development packages. Restore them only in the test copy for the temporary database fixture.

```sh
npm run build:railway
npm ci --prefix server --include=dev
npm run smoke:production
```

The isolated build passed. The smoke test verified health, static assets, route refresh, event listing, JSON 404 handling and administrator login. It used a disposable database. These checks do not establish which revision is live.

## Working with CodeZero

I reviewed plans and checked changes against the application. CodeZero helped implement approval and session rules, reuse theme and password controls, review API failures and prepare the visual update. When browser automation was blocked, I ran the local verification scripts and supplied the results. Separating component checks from browser evidence made it clear which behavior each test actually covered.

The [development activity report](docs/CodeZero_Development_Activity_Report.pdf) describes five activities, their verification and the engineering lessons behind them. The [Word version](docs/CodeZero_Development_Activity_Report.docx) contains the same material.
