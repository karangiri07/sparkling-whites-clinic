// Talks to the FastAPI + PostgreSQL backend (backend/main.py).
// Set the address with VITE_API_URL in .env (or in /admin → WhatsApp → Backend URL).
// With no address the site runs in DEMO MODE and keeps everything in this browser.
import { getWaConfig, getAdminKey } from './waApi.js';

export const apiBase = () => (getWaConfig().backendUrl || '').replace(/\/+$/, '');
export const apiOn = () => !!apiBase();
export const hasAdminKey = () => !!getAdminKey();

async function req(path, { admin = false, body, method } = {}) {
  const res = await fetch(`${apiBase()}${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(admin && getAdminKey() ? { Authorization: `Bearer ${getAdminKey()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail) ? data.detail.map((d) => d.msg).join(' ') : data.detail;
    const err = new Error(detail || `The server replied ${res.status}.`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// website
export const fetchBootstrap = () => req('/api/public/bootstrap');
export const fetchTaken = (doctorId, date) => req(`/api/public/taken?doctor_id=${encodeURIComponent(doctorId)}&date=${date}`);
export const createPatient = (p) => req('/api/public/patients', { body: p });
export const lookupPatient = (id) => req(`/api/public/patients/${encodeURIComponent(id)}`);
export const createAppointment = (a) => req('/api/public/appointments', { body: a });
export const sendDoctorRequest = (r) => req('/api/public/doctor-requests', { body: r });

// dashboard (needs a signed-in session)
export const adminLogin = (username, password) => req('/api/admin/login', { body: { username, password } });
export const adminState = () => req('/api/admin/state', { admin: true });
export const putDoctors = (list) => req('/api/admin/doctors', { admin: true, method: 'PUT', body: list });
export const putSettings = (s) => req('/api/admin/settings', { admin: true, method: 'PUT', body: s });
export const patchStatus = (id, status) => req(`/api/admin/appointments/${id}`, { admin: true, method: 'PATCH', body: { status } });
export const putAutomation = (id, a) => req(`/api/admin/automations/${id}`, { admin: true, method: 'PUT', body: a });
export const addLogRemote = (type, text) => req('/api/admin/log', { admin: true, body: { type, text } });

// Download the saved data as a CSV file (opens in Excel / Google Sheets). kind: 'appointments' | 'patients'
export async function downloadCsv(kind) {
  const res = await fetch(`${apiBase()}/api/admin/export/${kind}.csv`, { headers: getAdminKey() ? { Authorization: `Bearer ${getAdminKey()}` } : {} });
  if (!res.ok) throw new Error(res.status === 401 ? 'Please sign in again.' : `The server replied ${res.status}.`);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: `${kind}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const assistantTest = (phone, text) => req('/api/admin/assistant-test', { admin: true, method: 'POST', body: { phone, text } });
