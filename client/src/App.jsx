import { useCallback, useEffect, useRef, useState } from 'react';
import PasswordInput from './components/PasswordInput.js';
import ThemeToggle from './components/ThemeToggle.js';
import * as api from './api';
import EventApprovals, { ApprovalBadge } from './components/EventApprovals';
import EventForm from './components/EventForm';
import AttendeeList from './components/AttendeeList';
const go = (p) => (location.hash = p);
const link = (p, t) => <a href={'#' + p}>{t}</a>;
const date = (e) =>
  new Date(e.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const open = (e) => e.seatsLeft > 0 && new Date(e.date) > new Date();
const categories = new Set(['music', 'business', 'sports', 'arts', 'technology']);

function EventCover({ banner, category }) {
  const name = category?.trim().toLowerCase();
  const fallback = `/images/rsvp/${categories.has(name) ? name : 'general'}.webp`;
  const [source, setSource] = useState(banner?.trim() || fallback);
  return (
    <div className="event-cover">
      {source && (
        <img
          key={source}
          src={source}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setSource(source === fallback ? null : fallback)}
        />
      )}
    </div>
  );
}

function Card({ e, children, publicView = false }) {
  return (
    <article className={publicView ? 'card event-tile public-event' : 'card event-tile'}>
      {publicView ? (
        <EventCover
          key={JSON.stringify([e._id, e.banner, e.category])}
          banner={e.banner}
          category={e.category}
        />
      ) : (
        e.banner && <img className="banner" src={e.banner} alt="" referrerPolicy="no-referrer" />
      )}
      <div className="eyebrow">
        {e.category || 'General'} ·{' '}
        {e.approvalStatus && e.approvalStatus !== 'APPROVED'
          ? 'Registration paused'
          : open(e)
            ? 'Open'
            : e.seatsLeft === 0
              ? 'Full'
              : 'Started'}
      </div>
      {e.approvalStatus && <ApprovalBadge status={e.approvalStatus} />}
      {e.rejectionReason && <p>Changes requested — {e.rejectionReason}</p>}
      <h2>{e.title}</h2>
      <p>
        {date(e)} · {e.location}
      </p>
      <p>{e.description}</p>
      <div className="bar">
        <div
          className="green"
          style={{ width: `${(100 * (e.capacity - e.seatsLeft)) / e.capacity}%` }}
        />
      </div>
      <p className="seats">
        {e.seatsLeft} / {e.capacity} seats available
      </p>
      {children}
    </article>
  );
}
function Registration({ e, refresh }) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function handleRegistration(ev) {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(ev.currentTarget));
    setBusy(true);
    try {
      await api.addRsvp(e._id, data);
      setMessage('Registration confirmed!');
      await refresh();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card e={e}>
      {open(e) && (
        <form onSubmit={handleRegistration}>
          <label>
            Name
            <input name="name" required maxLength={60} />
          </label>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <button disabled={busy}>Confirm registration</button>
        </form>
      )}
      <p role="status">{message}</p>
    </Card>
  );
}
function Employees({ users, refresh, run }) {
  const [editing, setEditing] = useState(null);
  const [creation, resetCreation] = useState(0);
  return (
    <>
      <form
        key={editing?._id || 'new-' + creation}
        className="card"
        onSubmit={(ev) => {
          ev.preventDefault();
          const data = Object.fromEntries(new FormData(ev.currentTarget));
          if (!data.password) delete data.password;
          run(async () => {
            await api.request(
              '/staff/employees' + (editing ? '/' + editing._id : ''),
              editing ? 'PATCH' : 'POST',
              data,
            );
            if (!editing) resetCreation((n) => n + 1);
            setEditing(null);
            await refresh();
          });
        }}
      >
        <h2>{editing ? 'Edit employee' : 'Add employee'}</h2>
        <label>
          Name
          <input name="name" defaultValue={editing?.name} required />
        </label>
        <label>
          Email
          <input name="email" type="email" defaultValue={editing?.email} required />
        </label>
        <PasswordInput
          label={editing ? 'New password (optional)' : 'Initial password'}
          minLength={12}
          required={!editing}
          autoComplete="new-password"
        />
        <button>Save employee</button>
        {editing && (
          <button type="button" onClick={() => setEditing(null)}>
            Cancel
          </button>
        )}
      </form>
      <div className="grid">
        {users.map((u) => (
          <article className="card" key={u._id}>
            <h2>{u.name}</h2>
            <p>{u.email}</p>
            <p>{u.active ? 'Active' : 'Inactive'}</p>
            <button onClick={() => setEditing(u)}>Edit</button>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  await api.request('/staff/employees/' + u._id, 'PATCH', { active: !u.active });
                  await refresh();
                })
              }
            >
              {u.active ? 'Deactivate' : 'Activate'}
            </button>
          </article>
        ))}
      </div>
    </>
  );
}
export default function App() {
  const [path, setPath] = useState(location.hash.slice(1) || '/'),
    [user, setUser] = useState(null),
    [ready, setReady] = useState(false),
    [events, setEvents] = useState([]),
    [managed, setManaged] = useState([]),
    [employees, setEmployees] = useState([]),
    [error, setError] = useState(''),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState(false),
    [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = managed.filter((e) => e.approvalStatus === 'PENDING');
  const session = api.sessionId();
  const current = useCallback(() => session === api.sessionId(), [session]);
  const [warning, setWarning] = useState('');
  const revision = useRef(0);
  const clearStaff = useCallback(() => {
    revision.current++;
    setWarning('');
    setSearch('');
    setFilter(false);
    setUser(null);
    setManaged([]);
    setEmployees([]);
    setReady(true);
    setBusy(false);
    setError('');
    setNotice('');
  }, []);
  useEffect(() => {
    const fn = () => {
      setPath(location.hash.slice(1) || '/');
      if (location.hash !== '#/staff/events') setNotice('');
      setError('');
    };
    window.addEventListener('hashchange', fn);
    window.addEventListener('session-expired', clearStaff);
    const initialSession = api.sessionId();
    let mounted = true;
    const isCurrent = () => mounted && initialSession === api.sessionId();
    if (sessionStorage.getItem('token')) {
      api
        .request('/staff/me')
        .then((u) => {
          if (isCurrent()) setUser(u);
        })
        .catch((error) => {
          if (isCurrent() && error.name !== 'AbortError') setError(error.message);
        })
        .finally(() => {
          if (isCurrent()) setReady(true);
        });
    } else setReady(true);
    return () => {
      mounted = false;
      window.removeEventListener('hashchange', fn);
      window.removeEventListener('session-expired', clearStaff);
    };
  }, [clearStaff]);
  const report = useCallback(
    (e) => {
      if (current() && e.name !== 'AbortError') setError(e.message);
    },
    [current],
  );
  function signOut() {
    const pending = api.logout();
    const signedOut = api.sessionId();
    pending.then((ok) => {
      if (ok === false && signedOut === api.sessionId())
        setWarning('Signed out locally. Server logout could not be confirmed.');
    });
    clearStaff();
    go('/');
  }
  const refresh = useCallback(async () => {
    if (!current()) return;
    const id = ++revision.current;
    const [events, managed, employees] = await Promise.all([
      api.getEvents(),
      user ? api.request('/events/manage') : [],
      user?.role === 'admin' ? api.request('/staff/employees') : [],
    ]);
    if (!current() || id !== revision.current) return;
    setEvents(events);
    setManaged(managed);
    setEmployees(employees);
  }, [current, user]);
  useEffect(() => {
    refresh().catch(report);
  }, [refresh, report, path]);
  async function run(fn) {
    if (!current()) return;
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function signIn(data) {
    setError('');
    try {
      const account = await api.login(data);
      if (!account || api.sessionId() !== session + 1) return;
      clearStaff();
      setUser(account);
      go('/staff');
    } catch (e) {
      report(e);
    }
  }
  const admin = user?.role === 'admin',
    staff = path.startsWith('/staff'),
    selected = events.find((e) => e._id === path.split('/')[2]),
    editing = managed.find((e) => e._id === path.split('/')[3]);
  const count = managed.reduce((n, e) => n + e.attendeeCount, 0),
    capacity = managed.reduce((n, e) => n + e.capacity, 0);
  function csv() {
    const rows = [
      ['Event', 'Name', 'Email'],
      ...managed.flatMap((e) => e.attendees.map((a) => [e.title, a.name, a.email])),
    ];
    const blob = new Blob(
      [
        rows
          .map((r) =>
            r
              .map(
                (v) =>
                  '"' +
                  String(v)
                    .replace(/^[=+\-@\t\r]/, "'$&")
                    .replaceAll('"', '""') +
                  '"',
              )
              .join(','),
          )
          .join('\n'),
      ],
      { type: 'text/csv' },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = 'attendees.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <nav className="top">
        <a className="brand" href="#/">
          ◈ RSVP <small>STUDIO</small>
        </a>
        {link('/events', 'Explore events')}
        {link(user ? '/staff' : '/login', user ? 'Staff workspace' : 'Staff login')}
        {user && <button onClick={signOut}>Sign out</button>}
        <ThemeToggle />
      </nav>
      <main key={session}>
        {warning && (
          <p className="error" role="alert">
            {warning}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {path === '/login' || (staff && ready && !user) ? (
          <div className="card staff-login">
            <div className="login-venue" aria-hidden="true" />
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                const data = Object.fromEntries(new FormData(ev.currentTarget));
                signIn(data);
              }}
            >
              <div className="eyebrow">Secure workspace</div>
              <h1>Staff sign in</h1>
              <label>
                Email
                <input name="email" type="email" required />
              </label>
              <PasswordInput label="Password" required autoComplete="current-password" />
              <button disabled={busy}>Sign in</button>
            </form>
          </div>
        ) : staff ? (
          !ready || !user ? (
            <p>Loading workspace…</p>
          ) : (
            <div className="workspace">
              <aside className="sidebar">
                <div className="eyebrow">{user.role} workspace</div>
                <h2>{user.name}</h2>
                {link('/staff', 'Overview')}
                {link('/staff/create', 'Create event')}
                {link('/staff/events', 'Manage events')}
                {link('/staff/registrations', 'Registrations')}
                {admin && link('/staff/approvals', 'Approvals (' + pending.length + ')')}
                {admin && link('/staff/employees', 'Employees')}
                {link('/staff/profile', 'Profile')}
              </aside>
              <section className="content">
                {notice && path === '/staff/events' && (
                  <p role="status" className="notice">
                    {notice}
                  </p>
                )}
                {path === '/staff/approvals' ? (
                  admin ? (
                    <EventApprovals pending={pending} employees={employees} refresh={refresh} />
                  ) : (
                    <p role="alert">Admin access required.</p>
                  )
                ) : path.startsWith('/staff/edit/') && !editing ? (
                  <p>Event unavailable. {link('/staff/events', 'Manage events')}</p>
                ) : path === '/staff/create' || path.startsWith('/staff/edit/') ? (
                  <EventForm
                    key={path}
                    event={editing}
                    employees={employees}
                    admin={admin}
                    onCancel={() => go('/staff/events')}
                    onSave={async (data) => {
                      const saved = editing
                        ? await api.updateEvent(editing._id, data)
                        : await api.createEvent(data);
                      if (!current()) return;
                      revision.current++;
                      const unchanged = editing && saved.revision === data.expectedRevision;
                      if (unchanged && !admin && saved.approvalStatus === 'REJECTED')
                        throw new Error('Change the event details before resubmitting.');
                      setNotice(
                        unchanged
                          ? 'No changes to save.'
                          : !admin && saved.approvalStatus === 'PENDING'
                            ? 'Submitted for admin approval.'
                            : 'Event saved.',
                      );
                      setManaged((list) =>
                        list.some((e) => e._id === saved._id)
                          ? list.map((e) => (e._id === saved._id ? saved : e))
                          : [...list, saved],
                      );
                      go('/staff/events');
                    }}
                  />
                ) : path === '/staff/employees' && admin ? (
                  <Employees users={employees} refresh={refresh} run={run} />
                ) : path === '/staff/profile' ? (
                  <article className="card">
                    <h1>Profile</h1>
                    <p>{user.name}</p>
                    <p>{user.email}</p>
                    <p>{user.role}</p>
                  </article>
                ) : path === '/staff/events' || path === '/staff/registrations' ? (
                  <>
                    <h1>{path.endsWith('registrations') ? 'Registrations' : 'Manage events'}</h1>
                    {path.endsWith('registrations') && (
                      <button onClick={csv}>Export masked attendee CSV</button>
                    )}
                    <div className="grid">
                      {managed.map((e) => (
                        <Card key={e._id} e={e}>
                          <AttendeeList
                            attendees={e.attendees}
                            busy={busy}
                            onCancel={(id) =>
                              run(async () => {
                                await api.cancelRsvp(e._id, id);
                                await refresh();
                              })
                            }
                          />
                          {link('/staff/edit/' + e._id, 'Edit event')}
                          {admin && (
                            <button
                              className="danger"
                              disabled={busy}
                              onClick={() =>
                                confirm('Delete this event?') &&
                                run(async () => {
                                  await api.deleteEvent(e._id);
                                  await refresh();
                                })
                              }
                            >
                              Delete
                            </button>
                          )}
                        </Card>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <header className="hero">
                      <div className="eyebrow">Operations overview</div>
                      <h1>Welcome, {user.name}</h1>
                      <p>Manage every detail, from the first invitation to the last seat.</p>
                    </header>
                    <div className="metrics">
                      {admin && (
                        <a className="card pending-count" href="#/staff/approvals">
                          <small>Pending approvals</small>
                          <h1>{pending.length}</h1>
                        </a>
                      )}
                      {[
                        ['Events', managed.length],
                        ['Upcoming', managed.filter((e) => new Date(e.date) > new Date()).length],
                        ['Registrations', count],
                        [
                          'Utilization',
                          capacity ? Math.round((count / capacity) * 100) + '%' : '0%',
                        ],
                        ...(admin ? [['Employees', employees.length]] : []),
                      ].map(([k, v]) => (
                        <div className="card" key={k}>
                          <small>{k}</small>
                          <h1>{v}</h1>
                        </div>
                      ))}
                    </div>
                    <h2>Event capacity</h2>
                    {managed.map((e) => (
                      <div className="card chart" key={e._id}>
                        {e.title}
                        <div className="bar">
                          <div
                            className="green"
                            style={{ width: `${(100 * e.attendeeCount) / e.capacity}%` }}
                          />
                        </div>
                        {e.attendeeCount} / {e.capacity}
                      </div>
                    ))}
                  </>
                )}
              </section>
            </div>
          )
        ) : path.startsWith('/register/') ? (
          <div className="narrow">
            <h1>Reserve your place</h1>
            {selected ? (
              <Registration key={selected._id} e={selected} refresh={refresh} />
            ) : (
              <p>Event unavailable.</p>
            )}
            {link('/events', 'Back to events')}
          </div>
        ) : (
          <>
            {path === '/' && (
              <header className="hero landing">
                <div className="eyebrow">Curated experiences · Effortless registration</div>
                <h1>
                  Make time for
                  <br />
                  something <em>memorable.</em>
                </h1>
                <p>Discover events, reserve your seat and be part of the experience.</p>
                <a className="cta" href="#/events">
                  Explore events →
                </a>
              </header>
            )}
            <h1>{path === '/' ? 'Discover events' : 'Explore events'}</h1>
            <div className="filters">
              <input
                placeholder="Search events, categories or locations"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="inline">
                <input
                  type="checkbox"
                  checked={filter}
                  onChange={(e) => setFilter(e.target.checked)}
                />
                Available only
              </label>
            </div>
            <div className="grid">
              {events
                .filter(
                  (e) =>
                    `${e.title} ${e.location} ${e.category}`
                      .toLowerCase()
                      .includes(search.toLowerCase()) &&
                    (!filter || open(e)),
                )
                .map((e) => (
                  <Card key={e._id} e={e} publicView>
                    {open(e) ? (
                      link('/register/' + e._id, 'Register now →')
                    ) : (
                      <span>Registration closed</span>
                    )}
                  </Card>
                ))}
            </div>
            {!events.length && <p className="empty">No events yet. Check back soon.</p>}
          </>
        )}
      </main>
      <footer>RSVP Studio · Event RSVP Manager</footer>
    </>
  );
}
