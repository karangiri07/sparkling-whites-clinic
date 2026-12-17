// Shared clinic settings edited in /admin and read by the public booking form.
// DEMO MODE: stored in this browser (localStorage). To go live, replace load/save with API calls.
import { clinic } from './data.js';
import { apiOn, hasAdminKey, fetchBootstrap, putDoctors, putSettings } from './api.js';

const DOCTORS_KEY = 'sw-doctors-v1';
const SETTINGS_KEY = 'sw-clinic-settings-v1';

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DEFAULT_DOCTORS = [
  { id: 'dr-1', name: 'Dr. A. Sharma', specialty: 'General Dentistry', qualification: 'BDS', experience: 'General consultations', phone: '', days: [1, 2, 3, 4, 5, 6], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true },
  { id: 'dr-2', name: 'Dr. R. Mehta', specialty: 'Root Canal Specialist', qualification: 'BDS, MDS (Endodontics)', experience: 'Root canal and tooth-saving care', phone: '', days: [1, 3, 5], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true },
  { id: 'dr-3', name: 'Dr. P. Shah', specialty: 'Orthodontics', qualification: 'BDS, MDS (Orthodontics)', experience: 'Braces and clear aligners', phone: '', days: [2, 4, 6], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true },
  { id: 'dr-4', name: 'Dr. S. Patel', specialty: 'Implantology', qualification: 'BDS, MDS', experience: 'Implants and restorative care', phone: '', days: [1, 2, 3, 4, 5, 6], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true },
  { id: 'dr-5', name: 'Dr. N. Joshi', specialty: 'Pediatric Dentistry', qualification: 'BDS, MDS (Pedodontics)', experience: 'Children’s dental care', phone: '', days: [1, 2, 3, 4, 5, 6], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true },
];

export const DEFAULT_SETTINGS = {
  phoneDisplay: clinic.phoneDisplay, phoneTel: clinic.phoneTel, hours: clinic.hours,
  whatsapp: '', addressFull: clinic.addressFull || '', email: '', mapUrl: clinic.mapUrl || '',
};

const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new Event('sw-store')); } catch { /* storage unavailable */ } };

export const getDoctors = () => read(DOCTORS_KEY, DEFAULT_DOCTORS);
const failed = (e) => window.dispatchEvent(new CustomEvent('sw-sync-error', { detail: e.message }));
export const saveDoctors = (list) => { write(DOCTORS_KEY, list); if (apiOn() && hasAdminKey()) putDoctors(list).catch(failed); };
export const getSettings = () => ({ ...DEFAULT_SETTINGS, ...read(SETTINGS_KEY, {}) });
export const saveSettings = (s) => { write(SETTINGS_KEY, s); if (apiOn() && hasAdminKey()) putSettings(s).catch(failed); };

/** Put data from the database into this browser's copy (does not send anything back). */
export function hydrate({ doctors, settings }) {
  if (doctors) write(DOCTORS_KEY, doctors);
  if (settings && Object.keys(settings).length) write(SETTINGS_KEY, settings);
  applyClinicOverrides();
}

/** On every page load: if a database is configured, show its doctors, timings and clinic details. */
export async function syncPublic() {
  if (!apiOn()) return;
  try { hydrate(await fetchBootstrap()); } catch { /* offline: keep the last copy */ }
}

/** Make the public site show the phone/hours the clinic typed in the dashboard. */
export function applyClinicOverrides() {
  const s = getSettings();
  if (s.phoneDisplay) clinic.phoneDisplay = s.phoneDisplay;
  if (s.phoneTel) clinic.phoneTel = s.phoneTel;
  if (s.hours) clinic.hours = s.hours;
  if (s.addressFull) clinic.addressFull = s.addressFull;
}

const toMin = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
export const fmtTime = (min) => {
  const h = Math.floor(min / 60), m = min % 60;
  return `${String(((h + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
export const fmt24 = (t) => fmtTime(toMin(t));

/** Time slots for one doctor, e.g. ['10:00 AM', '10:30 AM', …], skipping the break. */
export function slotsFor(d) {
  const out = [];
  const step = Math.max(10, Number(d.slotMins) || 30);
  for (let m = toMin(d.start); m + step <= toMin(d.end); m += step) {
    if (d.breakStart && d.breakEnd && m < toMin(d.breakEnd) && m + step > toMin(d.breakStart)) continue;
    out.push(fmtTime(m));
  }
  return out;
}

export const worksOn = (d, isoDate) => !isoDate || d.days.includes(new Date(isoDate + 'T00:00:00').getDay());
export const timingText = (d) => `${d.days.map((x) => DAY_NAMES[x]).join(', ')} · ${fmt24(d.start)} – ${fmt24(d.end)}`;
