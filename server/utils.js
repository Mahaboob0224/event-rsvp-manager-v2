class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Hide most of each email, because the app has no login
const maskEmail = email => email.replace(/^(.).*(@.*)$/, '$1***$2');

function toResponse(event, staff=false) {
  const data = event.toObject();
  data.attendees = data.attendees.map(a => ({ _id: a._id, name: a.name, email: maskEmail(a.email) }));
  data.seatsLeft = Math.max(data.capacity - data.attendees.length, 0);
  data.attendeeCount=data.attendees.length;
  if(!staff){delete data.attendees;delete data.createdBy;delete data.assignedEmployee;}
  return data;
}

module.exports = { HttpError, toResponse };
