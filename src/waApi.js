// Connection to your own backend, which talks to Meta's WhatsApp Cloud API.
// The Meta ACCESS TOKEN never goes in this website: it lives only in the backend's .env file.
const KEY = 'sw-wa-config-v1';
const ADMIN_KEY = 'sw-wa-admin-key';

export const getWaConfig = () => {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
  const env = import.meta.env?.VITE_API_URL || '';
  return { backendUrl: env, phoneNumberId: '', wabaId: '', displayNumber: '', verifyToken: '', ...c };
};
export const saveWaConfig = (c) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ } };
export const getAdminKey = () => { try { return sessionStorage.getItem(ADMIN_KEY) || ''; } catch { return ''; } };
export const saveAdminKey = (k) => { try { sessionStorage.setItem(ADMIN_KEY, k); } catch { /* ignore */ } };
export const clearAdminKey = () => { try { sessionStorage.removeItem(ADMIN_KEY); } catch { /* ignore */ } };

export const makeToken = () => `sw_${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
export const webhookUrl = (c) => `${(c.backendUrl || 'https://your-backend.example.com').replace(/\/+$/, '')}/webhook/whatsapp`;

async function call(path, opts = {}) {
  const c = getWaConfig();
  if (!c.backendUrl) throw new Error('Add your backend URL first.');
  const res = await fetch(`${c.backendUrl.replace(/\/+$/, '')}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAdminKey()}`, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || `Backend replied ${res.status}`);
  return data;
}

export const waStatus = () => call('/api/whatsapp/status');
export const waConversations = () => call('/api/whatsapp/conversations');
export const waSend = (to, text) => call('/api/whatsapp/send', { method: 'POST', body: JSON.stringify({ to, text }) });
export const waMarkRead = (to) => call('/api/whatsapp/read', { method: 'POST', body: JSON.stringify({ to, text: '' }) });
