import { useState } from 'react';

const empty = { title: '', description: '', location: '', date: '', capacity: 30, category: "General", banner: "", assignedEmployee: "" };

// datetime-local inputs need local time as YYYY-MM-DDTHH:mm
function toLocalInput(iso) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function EventForm({ event, onSave, onCancel, employees, admin }) {
  const [form, setForm] = useState(() => event
    ? { ...event, date: toLocalInput(event.date) }
    : empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = e => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (!form.title.trim() || !form.location.trim()) return setError('Title and location are required');
    if (!event && new Date(form.date) <= new Date()) return setError('Choose a future date and time');
    setBusy(true);
    setError('');
    try {
      await onSave({ ...form, date: new Date(form.date).toISOString(), capacity: Number(form.capacity) });
      if (!event) setForm(empty);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{event ? 'Edit event' : 'Create event'}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <label>Title<input name="title" value={form.title} onChange={change} maxLength={100} required /></label>
      <label>Location<input name="location" value={form.location} onChange={change} maxLength={100} required /></label>
      <label>Date and time<input type="datetime-local" name="date" value={form.date} onChange={change} required /></label>
      <label>Capacity<input type="number" name="capacity" value={form.capacity} onChange={change} min="1" max="10000" required /></label>
      <label>Description<textarea name="description" value={form.description} onChange={change} maxLength={500} /></label>
      <label>Category<input name="category" value={form.category || "General"} onChange={change} maxLength={60}/></label>
      <label>Banner image URL<input name="banner" type="url" value={form.banner || ""} onChange={change}/></label>
      {admin && <label>Assigned employee<select name="assignedEmployee" value={form.assignedEmployee || ""} onChange={change}><option value="">Unassigned</option>{employees.filter(u=>u.active || u._id===form.assignedEmployee).map(u=><option key={u._id} value={u._id}>{u.name}</option>)}</select></label>}
      <button disabled={busy}>{event ? 'Save changes' : 'Create event'}</button>
      {event && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
    </form>
  );
}
