import { useState } from 'react';
import { reviewEvent } from '../api';

export function ApprovalBadge({ status }) {
  return <span className={'approval ' + status}>{status}</span>;
}

function Review({ event, employees, decide, busy }) {
  const [reason, setReason] = useState('');
  const owner = employees.find((user) => user._id === event.assignedEmployee);
  const started = new Date(event.date) <= new Date();
  return (
    <article className="card event-tile">
      {event.banner && (
        <img className="banner" src={event.banner} alt="" referrerPolicy="no-referrer" />
      )}
      <div className="eyebrow">
        {event.category} · Revision {event.revision}
      </div>
      <h2>{event.title}</h2>
      <p>
        {new Date(event.date).toLocaleString()} · {event.location}
      </p>
      <p>{event.description}</p>
      <p>
        {owner?.name || 'Unassigned'} · {event.attendeeCount} of {event.capacity} seats booked
      </p>
      {started && <p className="error">This event has started. Update its date before approval.</p>}
      <button disabled={busy || started} onClick={() => decide(event, 'approve')}>
        Approve
      </button>
      <a href={'#/staff/edit/' + event._id}>Edit event</a>
      <label>
        Reason for rejection
        <textarea
          maxLength={500}
          value={reason}
          disabled={busy}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What should the employee change?"
        />
      </label>
      <button
        className="danger"
        disabled={busy || !reason.trim()}
        onClick={() => decide(event, 'reject', reason.trim())}
      >
        Reject
      </button>
    </article>
  );
}

export default function EventApprovals({ pending, employees, refresh }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function decide(event, action, reason) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await reviewEvent(event, action, reason);
      setMessage(event.title + (action === 'approve' ? ' approved.' : ' rejected.'));
    } catch (err) {
      setError(
        err.status === 409
          ? 'This event changed. Review the latest version before deciding.'
          : err.message,
      );
    } finally {
      try {
        await refresh();
      } catch {
        setError('Could not refresh the queue. Reload before reviewing another event.');
      }
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Event approvals ({pending.length})</h1>
      <p role="status">{busy ? 'Updating queue…' : message}</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!pending.length && !busy && <p className="empty">No events awaiting review.</p>}
      <div className="grid" aria-busy={busy}>
        {pending.map((event) => (
          <Review
            key={event._id + '-' + event.revision}
            event={event}
            employees={employees}
            decide={decide}
            busy={busy}
          />
        ))}
      </div>
    </>
  );
}
