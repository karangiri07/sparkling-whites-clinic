// ─────────────────────────────────────────────────────────────
//  Dashboard data layer (DEMO MODE)
//
//  Everything here is SAMPLE data so the dashboard works today.
//  To go live, replace seedRequests() / the AUTOMATIONS defaults with
//  calls to your backend (e.g. n8n webhooks or a FastAPI service):
//
//    requests   → GET  {API}/requests            (from the website form)
//    status     → PATCH {API}/requests/:id       { status }
//    automation → POST {N8N_WEBHOOK}/automation  { id, enabled, template }
//
//  The screens in Admin.jsx do not need to change.
// ─────────────────────────────────────────────────────────────

export const STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'called', label: 'Called' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'rejected', label: 'Rejected' },
];

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const isoDay = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

/** Sample patients. Times are relative to "now" so the demo always looks fresh. */
export function seedRequests() {
  const now = Date.now();
  const rows = [
    ['r1', 'Riya Sharma', '9876500011', 'Teeth Whitening', 12, 'new', 2, 'Would like to know the price range.'],
    ['r2', 'Amit Patil', '9876500022', 'Tooth pain / urgent concern', 35, 'new', 0, 'Pain in a lower molar for two days.'],
    ['r3', 'Sneha Joshi', '9876500033', 'Kids Dentistry', 95, 'new', 3, 'Check-up for my 6 year old.'],
    ['r4', 'Rahul Mehta', '9876500044', 'Dental Implants', 240, 'called', 4, ''],
    ['r5', 'Pooja Nair', '9876500055', 'Braces & Aligners', 600, 'called', 5, 'Asked about aligners for adults.'],
    ['r6', 'Karan Desai', '9876500066', 'Root Canal (RCT)', 1500, 'confirmed', 1, ''],
    ['r7', 'Meera Iyer', '9876500077', 'Check-up / consultation', 1700, 'confirmed', 2, ''],
    ['r8', 'Suresh Gupta', '9876500088', 'Crowns & Bridges', 3000, 'completed', -1, ''],
    ['r9', 'Anita Kulkarni', '9876500099', 'Gum Treatment', 4300, 'cancelled', 6, 'Will reschedule next month.'],
  ];
  return rows.map(([id, name, phone, reason, mins, status, dayOffset, message]) => ({
    id, name, phone, reason, status, message,
    date: isoDay(dayOffset),
    receivedAt: now - mins * MIN,
  }));
}

export const AUTOMATIONS = [
  {
    id: 'ack', title: 'Instant WhatsApp acknowledgment', channel: 'WhatsApp to patient',
    trigger: 'Right after a patient requests an appointment (only if they ticked the WhatsApp box)', enabled: true, lastRun: 12,
    desc: 'Patients get a reply within seconds, so they know the clinic has their request.',
    template: 'Hi {name}, thank you for contacting {clinic}. We received your request for {reason} on {date} at {time} with {doctor}. Our team will confirm your slot shortly. Reply STOP to stop messages.',
  },
  {
    id: 'team', title: 'Alert the clinic team', channel: 'WhatsApp to staff',
    trigger: 'When a new request arrives', enabled: true, lastRun: 12,
    desc: 'The front desk is told about every new request, even when nobody is watching this page. Needs the staff WhatsApp number on the server.',
    template: 'New appointment request: {name} ({phone}) for {reason} on {date} at {time} with {doctor}.',
  },
  {
    id: 'confirmed', title: 'Booking confirmed message', channel: 'WhatsApp to patient',
    trigger: 'When staff mark a request Confirmed', enabled: true, lastRun: null,
    desc: 'The patient gets the final date, time and doctor. They can reply CANCEL if they cannot come.',
    template: 'Hi {name}, your appointment at {clinic} is confirmed for {date} at {time} with {doctor}. Please arrive 10 minutes early. To cancel, reply CANCEL.',
  },
  {
    id: 'cancelled', title: 'Cancellation or rejection notice', channel: 'WhatsApp to patient',
    trigger: 'When staff mark a request Cancelled or Rejected', enabled: true, lastRun: null,
    desc: 'Tells the patient politely and points them to the booking page.',
    template: 'Hi {name}, your appointment request at {clinic} for {date} at {time} is not going ahead. Please book another time at {site} or call {clinic_phone}.',
  },
  {
    id: 'remind', title: 'Reminder: 24 hours before', channel: 'WhatsApp to patient',
    trigger: '24 hours before a Confirmed appointment (sent between 7 am and 9 pm)', enabled: true, lastRun: 1200,
    desc: 'Fewer missed appointments. Patients can reply CANCEL to free the slot.',
    template: 'Hi {name}, a reminder of your appointment at {clinic} on {date} at {time} with {doctor}. Reply CANCEL if you cannot come.',
  },
  {
    id: 'remind2h', title: 'Reminder: 2 hours before', channel: 'WhatsApp to patient',
    trigger: '2 hours before a Confirmed appointment', enabled: true, lastRun: null,
    desc: 'A last nudge on the day of the visit.',
    template: 'Hi {name}, your appointment at {clinic} is today at {time} with {doctor}. See you soon! Reply CANCEL if you cannot come.',
  },
  {
    id: 'nudge', title: 'Call-back reminder for staff', channel: 'WhatsApp to staff',
    trigger: 'If a request is still New after 2 hours', enabled: true, lastRun: 125,
    desc: 'Stops requests from being forgotten. Staff get a nudge when nobody has called back.',
    template: 'Reminder: {name} ({phone}) is still waiting for a call-back about {reason}.',
  },
  {
    id: 'thanks', title: 'Post-visit thank-you', channel: 'WhatsApp to patient',
    trigger: 'The day after a visit is marked Completed', enabled: false, lastRun: null,
    desc: 'A short follow-up that checks how the patient is feeling.',
    template: 'Hi {name}, thank you for visiting {clinic}. We hope you are comfortable. Reply here if you have any questions about your care.',
  },
  {
    id: 'autoreply', title: 'Auto-reply to patient messages', channel: 'WhatsApp reply',
    trigger: 'When a patient messages the clinic WhatsApp number', enabled: true, lastRun: null,
    desc: 'Answers 1 to book, 2 for timings and address, 3 for their appointment, 4 to reach the team, CANCEL to cancel, and STOP to stop messages.',
    template: 'Hello! This is {clinic}.\nReply with a number:\n1 - Book an appointment\n2 - Clinic timings and address\n3 - My appointment\n4 - Talk to our team\nReply STOP to stop automatic messages.',
  },
];

/** Sample history for the Activity tab (minutes ago). */
export function seedLog() {
  const now = Date.now();
  const rows = [
    [12, 'auto', 'Acknowledgment sent to Riya Sharma'],
    [12, 'auto', 'Team alert sent: new request from Riya Sharma'],
    [35, 'auto', 'Acknowledgment sent to Amit Patil'],
    [35, 'auto', 'Team alert sent: new request from Amit Patil'],
    [95, 'auto', 'Acknowledgment sent to Sneha Joshi'],
    [95, 'auto', 'Team alert sent: new request from Sneha Joshi'],
    [125, 'alert', 'Call-back reminder sent to staff for Rahul Mehta'],
    [1200, 'auto', 'Appointment reminder sent to Karan Desai'],
    [1200, 'auto', 'Appointment reminder sent to Meera Iyer'],
  ];
  return rows.map(([mins, type, text], i) => ({ id: `s${i}`, type, text, at: now - mins * MIN, sample: true }));
}

/** Replace {placeholders} in a message template. */
export function fillTemplate(template, r, clinicName) {
  const date = r.date
    ? new Date(r.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
    : 'a date that suits you';
  return template
    .replaceAll('{name}', r.name.split(' ')[0])
    .replaceAll('{clinic}', clinicName)
    .replaceAll('{reason}', r.reason)
    .replaceAll('{phone}', r.phone)
    .replaceAll('{time}', r.time || '10:30 AM')
    .replaceAll('{doctor}', r.doctor || 'Dr. A. Sharma')
    .replaceAll('{site}', 'our website')
    .replaceAll('{clinic_phone}', 'the clinic')
    .replaceAll('{date}', date);
}

export function timeAgo(ts) {
  const mins = Math.max(0, Math.round((Date.now() - ts) / MIN));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}
