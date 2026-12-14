export default function AttendeeList({ attendees, busy, onCancel }) {
  return (
    <details>
      <summary>Attendees ({attendees.length})</summary>
      <ul>
        {attendees.map((a) => (
          <li key={a._id}>
            {a.name} ({a.email})
            <button
              className="link"
              disabled={busy}
              onClick={() => window.confirm(`Cancel ${a.name}'s registration?`) && onCancel(a._id)}
            >
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
