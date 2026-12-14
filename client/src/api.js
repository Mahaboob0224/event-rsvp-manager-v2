let generation = 0;
let attempt = 0;
export const sessionId = () => generation;

export async function login(credentials) {
  const id = ++attempt;
  const start = generation;
  try {
    const result = await request('/staff/login', 'POST', credentials);
    if (id !== attempt || generation !== start) return null;
    if (
      typeof result?.token !== 'string' ||
      !result.token.trim() ||
      typeof result.user?.name !== 'string' ||
      !result.user.name.trim()
    )
      throw new Error('Invalid login response');
    setSession(result.token);
    return result.user;
  } catch (error) {
    if (id !== attempt || generation !== start) return null;
    throw error;
  }
}
export function setSession(token) {
  generation++;
  if (token) sessionStorage.setItem('token', token);
  else sessionStorage.removeItem('token');
}

export function logout() {
  const pending = request('/staff/logout', 'POST');
  setSession(null);
  const signedOut = generation;
  return pending.then(
    () => true,
    () => (generation !== signedOut ? null : false),
  );
}

async function decodeResponse(res) {
  if (res.status === 204) return null;
  let data;
  try {
    data = await res.json();
  } catch {
    throw Object.assign(new Error(res.ok ? 'Invalid server response' : 'Request failed'), {
      status: res.status,
    });
  }
  if (!res.ok) {
    const message =
      typeof data?.message === 'string' && data.message.trim() ? data.message : 'Request failed';
    throw Object.assign(new Error(message), { status: res.status });
  }
  return data;
}

async function send(path, options) {
  try {
    return await fetch('/api' + path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Network unavailable. Check your connection or try again if offline.');
  }
}

export async function request(path, method = 'GET', body) {
  const login = path === '/staff/login';
  const signingOut = path === '/staff/logout';
  const isPublic =
    (method === 'GET' && path === '/events') ||
    (method === 'POST' && /^\/events\/[^/]+\/rsvp$/.test(path));
  const token = login || isPublic ? null : sessionStorage.getItem('token');
  const start = generation;
  const stale = () =>
    !signingOut &&
    (generation !== start || (!login && !isPublic && token !== sessionStorage.getItem('token')));
  let data;
  try {
    const res = await send(path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && token && !signingOut && !stale()) {
      setSession(null);
      window.dispatchEvent(new Event('session-expired'));
    }
    data = await decodeResponse(res);
  } catch (error) {
    if (stale()) throw new DOMException('Session changed', 'AbortError');
    throw error;
  }
  if (stale()) throw new DOMException('Session changed', 'AbortError');
  return data;
}
export const getEvents = () => request('/events');
export const createEvent = (e) => request('/events', 'POST', e);
export const updateEvent = (id, e) => request('/events/' + id, 'PUT', e);
export const deleteEvent = (id) => request('/events/' + id, 'DELETE');
export const addRsvp = (id, a) => request('/events/' + id + '/rsvp', 'POST', a);
export const cancelRsvp = (id, a) => request('/events/' + id + '/rsvp/' + a, 'DELETE');

export function reviewEvent(event, action, rejectionReason) {
  return request('/events/' + event._id + '/' + action, 'PATCH', {
    expectedRevision: event.revision,
    rejectionReason,
  });
}
