class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Hide most of each email, because the app has no login
const maskEmail = (email) => email.replace(/^(.).*(@.*)$/, '$1***$2');

function toResponse(event, user) {
  const data = event.toObject();
  data.attendees = data.attendees.map((a) => ({
    _id: a._id,
    name: a.name,
    email: maskEmail(a.email),
  }));
  data.seatsLeft = Math.max(data.capacity - data.attendees.length, 0);
  data.attendeeCount = data.attendees.length;
  if (user) {
    data.approvalStatus ??= 'APPROVED';
    data.revision ??= 0;
    if (user.role !== 'admin') delete data.reviewedBy;
  } else {
    for (const field of [
      'attendees',
      'createdBy',
      'assignedEmployee',
      'approvalStatus',
      'revision',
      'rejectionReason',
      'reviewedBy',
      'reviewedAt',
    ])
      delete data[field];
  }
  return data;
}

module.exports = { HttpError, toResponse };
