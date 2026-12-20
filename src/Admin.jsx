import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Inbox, Zap, Activity, ArrowLeft, Search, Phone, MessageCircle, Clock, CalendarDays, Info,
  Bell, Send, RotateCcw, ChevronDown, UserRound, Stethoscope, Settings2, Crown, LogOut, Download, Check, X, MessagesSquare,
} from 'lucide-react';
import { clinic } from './data.js';
import {
  STATUSES, AUTOMATIONS, seedRequests, seedLog, fillTemplate, timeAgo,
} from './adminData.js';
import Logo from './Logo.jsx';
import { saveAdminKey, clearAdminKey } from './waApi.js';
import { apiOn, hasAdminKey, adminLogin, adminState, patchStatus, putAutomation, addLogRemote, downloadCsv } from './api.js';
import { hydrate } from './clinicStore.js';
import { Doctors, ClinicSettings, WhatsAppDash } from './AdminExtra.jsx';
import Chats from './Chats.jsx';
import { navigate } from './route.js';
import './admin.css';

const goHome = (e) => { e.preventDefault(); navigate('/'); };

const STORE_KEY = 'sw-admin-demo-v1';

/* Saves dashboard changes in this browser only (demo mode). */
function usePersisted(initial) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(STORE_KEY);
      return saved ? { ...initial, ...JSON.parse(saved) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch { /* storage blocked: fine */ }
  }, [value]);
  return [value, setValue];
}

const initials = (name) => name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const prettyDate = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label ?? id;

/* ───────── stat tiles ───────── */

function Stats({ requests, log }) {
  const startOfDay = new Date().setHours(0, 0, 0, 0);
  const today = requests.filter((r) => r.receivedAt >= startOfDay).length;
  const waiting = requests.filter((r) => r.status === 'new').length;
  const confirmed = requests.filter((r) => r.status === 'confirmed').length;
  const autoToday = log.filter((l) => l.type !== 'staff' && l.at >= Date.now() - 24 * 3600 * 1000).length;
  const tiles = [
    { label: 'Waiting for a call', value: waiting, tone: 'warn', hint: 'Status: New' },
    { label: 'Requests today', value: today, hint: 'Since midnight' },
    { label: 'Confirmed visits', value: confirmed, tone: 'good', hint: 'Booked with patient' },
    { label: 'Automatic messages', value: autoToday, hint: 'Last 24 hours' },
  ];
  return (
    <ul className="stats" aria-label="Summary">
      {tiles.map((t) => (
        <li key={t.label} className={`stat${t.tone ? ` stat--${t.tone}` : ''}`}>
          <b>{t.value}</b>
          <span>{t.label}</span>
          <small>{t.hint}</small>
        </li>
      ))}
    </ul>
  );
}

/* ───────── requests ───────── */

const WA_KIND = { ack: 'Received', confirmed: 'Confirmed', cancelled: 'Cancelled', remind: 'Reminder', thanks: 'Thank-you' };
const WA_STATE = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed', test: 'test only' };

/** What WhatsApp has done for this booking (database mode only). */
function WaTrail({ r }) {
  if (r.waConsent === undefined) return null;
  const mails = r.emails || [];
  const mailChips = mails.map((m, i) => (
    <span key={`e${i}`} className={`wa-chip wa-chip--${m.status === 'sent' ? 'delivered' : m.status}`} title={m.error || `Email ${m.kind} ${m.status}`}>
      {m.status === 'failed' ? <X size={11} aria-hidden="true" /> : <Check size={11} aria-hidden="true" />} Email {m.kind === 'ack' ? 'received' : m.kind.replace(/\d+$/, ' reminder')} · {m.status}
    </span>
  ));
  if (!r.waConsent && mails.length) return <p className="wa-trail wa-trail--off"><MessageCircle size={13} aria-hidden="true" /> No WhatsApp (not ticked). {mailChips}</p>;
  if (!r.waConsent) return <p className="wa-trail wa-trail--off"><MessageCircle size={13} aria-hidden="true" /> Did not tick WhatsApp. Call this patient.</p>;
  const msgs = r.messages || [];
  return (
    <p className="wa-trail">
      <MessageCircle size={13} aria-hidden="true" />
      {msgs.length === 0 && <span>WhatsApp allowed. Messages will show here.</span>}
      {mailChips}
      {msgs.map((m, i) => (
        <span key={i} className={`wa-chip wa-chip--${m.status || 'sent'}`} title={m.error || `${WA_KIND[m.kind] || m.kind} message ${WA_STATE[m.status] || m.status}, ${timeAgo(m.at)}`}>
          {m.status === 'failed' ? <X size={11} aria-hidden="true" /> : <Check size={11} aria-hidden="true" />} {WA_KIND[m.kind] || m.kind} · {WA_STATE[m.status] || m.status}
        </span>
      ))}
    </p>
  );
}

function Requests({ requests, setStatus, ackTemplate, onExport }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');

  const counts = useMemo(() => {
    const c = { all: requests.length };
    STATUSES.forEach((s) => { c[s.id] = requests.filter((r) => r.status === s.id).length; });
    return c;
  }, [requests]);

  const shown = requests
    .filter((r) => filter === 'all' || r.status === filter)
    .filter((r) => {
      const q = query.trim().toLowerCase();
      return !q || `${r.name} ${r.phone} ${r.reason}`.toLowerCase().includes(q);
    })
    .sort((a, b) => b.receivedAt - a.receivedAt);

  return (
    <section aria-labelledby="req-title">
      <h2 id="req-title" className="adm-h">Appointment requests</h2>

      <div className="toolbar">
        <label className="search">
          <Search size={18} aria-hidden="true" />
          <span className="sr">Search requests</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone or treatment" />
        </label>
        <div className="chips" role="group" aria-label="Filter by status">
          {[{ id: 'all', label: 'All' }, ...STATUSES].map((s) => (
            <button key={s.id} type="button" className={`chip${filter === s.id ? ' is-on' : ''}`}
              aria-pressed={filter === s.id} onClick={() => setFilter(s.id)}>
              {s.label} <span>{counts[s.id]}</span>
            </button>
          ))}
        </div>
        {onExport && (
          <div className="export">
            <button type="button" className="btn btn--ghost" onClick={() => onExport('appointments')}><Download size={16} aria-hidden="true" /> Download requests (CSV)</button>
            <button type="button" className="btn btn--ghost" onClick={() => onExport('patients')}><Download size={16} aria-hidden="true" /> Download patients (CSV)</button>
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <UserRound size={28} aria-hidden="true" />
          <p><b>No requests match.</b> Clear the search or pick another status.</p>
          <button className="btn btn--ghost" onClick={() => { setQuery(''); setFilter('all'); }}>Show all requests</button>
        </div>
      ) : (
        <ul className="reqs">
          {shown.map((r) => {
            const wa = `https://wa.me/91${r.phone}?text=${encodeURIComponent(fillTemplate(ackTemplate, r, clinic.name))}`;
            return (
              <li key={r.id} className={`req req--${r.status}`}>
                <div className="req__who">
                  <span className="avatar" aria-hidden="true">{initials(r.name)}</span>
                  <div>
                    <b>{r.name}</b>
                    <small><Clock size={13} aria-hidden="true" /> {timeAgo(r.receivedAt)}</small>
                  </div>
                </div>

                <div className="req__what">
                  <b>{r.reason}</b>
                  <small><CalendarDays size={13} aria-hidden="true" /> {prettyDate(r.date)}{r.time ? `, ${r.time}` : ""}{r.doctor ? ` · ${r.doctor}` : ""}</small>
                  {r.message && <p>“{r.message}”</p>}
                  <WaTrail r={r} />
                </div>

                <label className="req__status">
                  <span className="sr">Status for {r.name}</span>
                  <select className={`status status--${r.status}`} value={r.status}
                    onChange={(e) => setStatus(r, e.target.value)}>
                    {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </label>

                <div className="req__actions">
                  <a className="btn btn--primary" href={`tel:+91${r.phone}`} aria-label={`Call ${r.name}`}
                    onClick={() => r.status === 'new' && setStatus(r, 'called')}>
                    <Phone size={18} aria-hidden="true" /> Call
                  </a>
                  <a className="btn btn--ghost" href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.name}`}>
                    <MessageCircle size={18} aria-hidden="true" /> WhatsApp
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ───────── automations ───────── */

const SAMPLE_PATIENT = { name: 'Riya Sharma', phone: '9876500011', reason: 'Teeth Whitening', date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) };

const WA_NOTE = {
  off: 'WhatsApp is not connected yet, so no message is sent. Add the Meta token and phone number ID on the server.',
  test: 'Test mode: messages are saved here but nothing is sent to patients.',
  text: 'WhatsApp is connected and sends the messages below as plain text. Meta only delivers plain text to patients who messaged the clinic in the last 24 hours. For real reminders use approved Meta templates (see the guide).',
  templates: 'WhatsApp is connected and uses your approved Meta templates. For those, the wording approved in Meta is what patients see.',
};

function Automations({ autos, onToggle, onEdit, onReset, wa }) {
  const on = autos.filter((a) => a.enabled).length;
  return (
    <section aria-labelledby="auto-title">
      <h2 id="auto-title" className="adm-h">Automations</h2>
      <p className="adm-sub">{on} of {autos.length} running. Turn each one on or off, and edit what patients and staff receive.</p>
      {wa && (
        <div className={`demo ${wa.mode === 'off' ? '' : 'demo--ok'}`} role="status">
          <Info size={18} aria-hidden="true" />
          <p>
            <b>{wa.mode === 'off' ? 'WhatsApp not connected.' : wa.mode === 'test' ? 'Test mode.' : 'WhatsApp connected.'}</b> {WA_NOTE[wa.mode]}
            {!wa.staffAlerts && ' Staff alerts are off until a staff WhatsApp number is set on the server.'}
            {!wa.cron && ' Reminders run while the server is awake; add the free cron ping so they also run when it sleeps.'}
          </p>
        </div>
      )}

      <ul className="autos">
        {autos.map((a) => (
          <li key={a.id} className={`auto${a.enabled ? ' is-on' : ''}`}>
            <div className="auto__head">
              <span className="auto__icon" aria-hidden="true">
                {a.id === 'team' || a.id === 'nudge' ? <Bell size={22} /> : <Send size={22} />}
              </span>
              <div className="auto__title">
                <h3>{a.title}</h3>
                <p>{a.desc}</p>
              </div>
              <button type="button" role="switch" aria-checked={a.enabled} aria-label={`${a.title}: ${a.enabled ? 'on' : 'off'}`}
                className="switch" onClick={() => onToggle(a)}>
                <span />
              </button>
            </div>

            <dl className="auto__meta">
              <div><dt>Runs</dt><dd>{a.trigger}</dd></div>
              <div><dt>Sent via</dt><dd>{a.channel}</dd></div>
              <div><dt>Last run</dt><dd>{a.lastRun == null ? 'Never' : timeAgo(Date.now() - a.lastRun * 60000)}</dd></div>
            </dl>

            <details className="auto__edit">
              <summary>Edit message</summary>
              <label>
                <span className="sr">Message for {a.title}</span>
                <textarea rows="3" value={a.template} onChange={(e) => onEdit(a, e.target.value)} />
              </label>
              <p className="hint">Placeholders: {'{name}'} {'{date}'} {'{time}'} {'{doctor}'} {'{reason}'} {'{clinic}'} {'{phone}'}</p>
              <div className="preview">
                <small>Preview</small>
                <p>{fillTemplate(a.template, SAMPLE_PATIENT, clinic.name)}</p>
              </div>
              <button type="button" className="linkbtn" onClick={() => onReset(a)}>
                <RotateCcw size={15} aria-hidden="true" /> Restore original message
              </button>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ───────── activity ───────── */

function ActivityLog({ log }) {
  const icon = { auto: <Send size={16} />, alert: <Bell size={16} />, staff: <UserRound size={16} /> };
  const label = { auto: 'Automatic', alert: 'Staff alert', staff: 'Done by staff' };
  return (
    <section aria-labelledby="act-title">
      <h2 id="act-title" className="adm-h">Activity</h2>
      <p className="adm-sub">Everything the automations sent and every change made here, newest first.</p>
      <ol className="log">
        {log.map((l) => (
          <li key={l.id} className={`log__row log__row--${l.type}`}>
            <span className="log__icon" aria-hidden="true">{icon[l.type]}</span>
            <div>
              <p>{l.text}</p>
              <small>{label[l.type]} · {timeAgo(l.at)}{l.sample ? ' · sample' : ''}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ───────── page shell ───────── */

export default function Admin() {
  const [tab, setTab] = useState('requests');
  const [menu, setMenu] = useState(false);
  const meRef = useRef(null);
  useEffect(() => {
    const close = (e) => meRef.current && !meRef.current.contains(e.target) && setMenu(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const [saved, setSaved] = usePersisted({ status: {}, auto: {}, log: [] });
  const base = useMemo(() => {
    const sample = seedRequests();
    try {
      const liveDemo = JSON.parse(localStorage.getItem('sw-appointments-v2') || '[]').map((a) => ({ ...a, receivedAt: a.receivedAt || Date.now(), date: a.date || new Date().toISOString().slice(0, 10), message: [a.patientId ? `Patient ID: ${a.patientId}` : '', a.doctor ? `Doctor: ${a.doctor}` : '', a.time ? `Time: ${a.time}` : '', a.message || ''].filter(Boolean).join(' · ') }));
      return [...liveDemo, ...sample];
    } catch { return sample; }
  }, []);
  const baseLog = useMemo(seedLog, []);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Clinic dashboard | Sparkling Whites';
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex,nofollow';
    document.head.appendChild(meta);
    window.scrollTo(0, 0);
    return () => { document.title = prevTitle; meta.remove(); };
  }, []);

  // ── PostgreSQL mode: used when the website has a backend address (VITE_API_URL). Otherwise demo mode.
  const apiMode = apiOn();
  const [remote, setRemote] = useState(null);
  const [dbMsg, setDbMsg] = useState('');
  const [needLogin, setNeedLogin] = useState(false);
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const s = await adminState();
      setRemote(s); setNeedLogin(false); setDbMsg('');
      hydrate({ doctors: s.doctors, settings: s.settings });
    } catch (e) {
      setRemote(null);
      if (e.status === 401) { const had = hasAdminKey(); clearAdminKey(); setNeedLogin(true); setDbMsg(had ? 'Your session has ended. Please sign in again.' : ''); }
      else { setNeedLogin(false); setDbMsg(`Could not reach the server: ${e.message}`); }
    }
    setChecking(false);
  }, []);
  useEffect(() => {
    if (!apiMode) return undefined;
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, [apiMode, load]);
  useEffect(() => {
    const onErr = (e) => setDbMsg(`Saving to the database failed: ${e.detail}`);
    window.addEventListener('sw-sync-error', onErr);
    return () => window.removeEventListener('sw-sync-error', onErr);
  }, []);

  const requests = remote ? remote.appointments : base.map((r) => ({ ...r, status: saved.status[r.id] || r.status }));
  const autos = AUTOMATIONS.map((a) => ({ ...a, ...((remote ? remote.automations[a.id] : saved.auto[a.id]) || {}) }));
  const log = remote ? remote.log : [...saved.log, ...baseLog].sort((a, b) => b.at - a.at);
  const waiting = requests.filter((r) => r.status === 'new').length;
  const ackTemplate = autos.find((a) => a.id === 'ack').template;

  const addLog = (text) => ({ id: `u${Date.now()}`, type: 'staff', text, at: Date.now() });
  const pushLog = (type, text) => {
    if (remote) addLogRemote(type, text).then(load).catch(() => {});
    else setSaved((s) => ({ ...s, log: [{ id: `w${Date.now()}`, type, text, at: Date.now() }, ...s.log].slice(0, 40) }));
  };

  const setStatus = (r, status) => {
    if (remote) {
      setRemote((s) => ({ ...s, appointments: s.appointments.map((x) => (x.id === r.id ? { ...x, status } : x)) }));
      patchStatus(r.id, status).then(load).catch((e) => { setDbMsg(e.message); load(); });
    } else {
      // demo mode: keep the website's booking demo and this dashboard in sync in this browser
      try {
        const rows = JSON.parse(localStorage.getItem('sw-appointments-v2') || '[]');
        localStorage.setItem('sw-appointments-v2', JSON.stringify(rows.map((item) => (item.id === r.id ? { ...item, status } : item))));
      } catch { /* demo storage unavailable */ }
      setSaved((s) => ({ ...s, status: { ...s.status, [r.id]: status }, log: [addLog(`${r.name} marked ${statusLabel(status)}`), ...s.log].slice(0, 40) }));
    }
    // In database mode the server sends the confirmation / cancellation WhatsApp message itself.
  };

  const exportData = async (kind) => { try { await downloadCsv(kind); } catch (e) { setDbMsg(e.message); } };

  const patchAuto = (a, patch, logText) => {
    if (remote) {
      const merged = { enabled: a.enabled, template: a.template, ...patch };
      setRemote((s) => ({ ...s, automations: { ...s.automations, [a.id]: merged } }));
      putAutomation(a.id, merged).then(() => logText && addLogRemote('staff', logText)).then(load).catch((e) => setDbMsg(e.message));
      return;
    }
    setSaved((s) => ({
      ...s,
      auto: { ...s.auto, [a.id]: { ...(s.auto[a.id] || {}), ...patch } },
      log: logText ? [addLog(logText), ...s.log].slice(0, 40) : s.log,
    }));
  };

  const tabs = [
    { id: 'requests', label: 'Requests', icon: Inbox, badge: waiting },
    { id: 'doctors', label: 'Doctors', icon: Stethoscope },
    { id: 'chats', label: 'Chats', icon: MessagesSquare },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { id: 'automations', label: 'Automations', icon: Zap },
    { id: 'activity', label: 'Activity', icon: Activity },
    { id: 'clinic', label: 'Clinic', icon: Settings2 },
  ];
  const logStaff = (text) => (remote ? pushLog('staff', text) : setSaved((s) => ({ ...s, log: [addLog(text), ...s.log].slice(0, 40) })));
  const signIn = async (e) => {
    e.preventDefault(); setBusy(true); setDbMsg('');
    try { const r = await adminLogin(user.trim(), pass); saveAdminKey(r.token); setPass(''); await load(); }
    catch (err) { setDbMsg(err.status === 0 || err.name === 'TypeError' ? 'Could not reach the server. Check VITE_API_URL and that the backend is running (and allows this website address).' : err.message); }
    setBusy(false);
  };
  const signOut = () => { clearAdminKey(); setRemote(null); setNeedLogin(true); setMenu(false); setPass(''); };

  if (apiMode && !remote) {
    if (!needLogin) {
      return (
        <div className="adm adm--login">
          <div className="login" role="status">
            <Logo href="/" onClick={goHome} />
            <h1 className="adm-h">{checking ? 'Opening dashboard…' : 'Cannot reach the server'}</h1>
            {!checking && <p className="adm-note adm-note--err" role="alert">{dbMsg || 'The server did not answer.'} The free server may be waking up (up to a minute), or the backend address or allowed website address is wrong.</p>}
            {!checking && <button type="button" className="btn btn--primary btn--block" onClick={() => { setChecking(true); load(); }}>Try again</button>}
            <a className="linkbtn" href="/" onClick={goHome}>Back to website</a>
          </div>
        </div>
      );
    }
    return (
      <div className="adm adm--login">
        <form className="login" onSubmit={signIn}>
          <Logo href="/" onClick={goHome} />
          <h1 className="adm-h">Staff sign in</h1>
          <p className="adm-sub">Clinic dashboard for Sparkling Whites.</p>
          {dbMsg && <p className="adm-note adm-note--err" role="alert">{dbMsg}</p>}
          <label className="adm-field">Username<input autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} required /></label>
          <label className="adm-field">Password<input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></label>
          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <a className="linkbtn" href="/" onClick={goHome}>Back to website</a>
        </form>
      </div>
    );
  }

  return (
    <div className="adm">
      <header className="adm__top">
        <div className="container adm__top-in">
          <div className="adm__brand">
            <Logo href="/" onClick={goHome} />
            <span className="adm__title"><b>Clinic Dashboard</b><span className="adm__badge"><Crown size={14} aria-hidden="true" /> Admin</span></span>
          </div>
          <div className="adm__tools">
            <button type="button" className="adm__bell" aria-label={`Notifications: ${waiting} waiting`} onClick={() => { setTab('requests'); window.scrollTo(0, 0); }}>
              <Bell size={22} aria-hidden="true" />{waiting > 0 && <i>{waiting}</i>}
            </button>
            <div className="adm__me" ref={meRef}>
              <button type="button" className="adm__me-btn" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu(!menu)}>
                <span className="adm__avatar" aria-hidden="true"><UserRound size={22} /></span>
                <span className="adm__me-name">Clinic Admin</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              {menu && (
                <ul className="adm__menu">
                  <li><button type="button" onClick={() => { setTab('clinic'); setMenu(false); }}><Settings2 size={17} aria-hidden="true" /> Clinic details</button></li>
                  <li><button type="button" onClick={() => { setTab('doctors'); setMenu(false); }}><Stethoscope size={17} aria-hidden="true" /> Doctors</button></li>
                  <li><a href="/" onClick={goHome}><ArrowLeft size={17} aria-hidden="true" /> Back to website</a></li>
                  {apiMode && remote?.protected && <li><button type="button" onClick={signOut}><LogOut size={17} aria-hidden="true" /> Sign out</button></li>}
                </ul>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="container adm__body">
        <nav className="adm__nav" aria-label="Dashboard sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" className={`navbtn${tab === t.id ? ' is-on' : ''}`}
              aria-current={tab === t.id ? 'page' : undefined} onClick={() => { setTab(t.id); window.scrollTo(0, 0); }}>
              <t.icon size={22} aria-hidden="true" />
              <span>{t.label}</span>
              {t.badge > 0 && <i aria-label={`${t.badge} waiting`}>{t.badge}</i>}
            </button>
          ))}
        </nav>

        <main className="adm__main">
          {!apiMode && (
            <div className="demo" role="note">
              <Info size={18} aria-hidden="true" />
              <p><b>Demo mode:</b> sample patients, saved in this browser only. Nothing is sent.</p>
            </div>
          )}
          {apiMode && remote && (
            <div className="demo demo--ok" role="status"><Info size={18} aria-hidden="true" /><p><b>Connected to the PostgreSQL database.</b> Changes are saved for everyone and update the website.{!remote.protected && ' Demo mode: this dashboard has no password yet.'}</p></div>
          )}
          {dbMsg && <p className="adm-note adm-note--err" role="alert">{dbMsg}</p>}

          {(!apiMode || remote) && <>
          {tab === 'requests' && <Stats requests={requests} log={log} />}

          {tab === 'requests' && <Requests requests={requests} setStatus={setStatus} ackTemplate={ackTemplate} onExport={remote ? exportData : null} />}
          {tab === 'doctors' && <Doctors onLog={logStaff} />}
          {tab === 'chats' && <Chats />}
          {tab === 'whatsapp' && <WhatsAppDash autos={autos} log={log} onOpenChats={() => { setTab('chats'); window.scrollTo(0, 0); }} />}
          {tab === 'clinic' && <ClinicSettings onLog={logStaff} />}
          {tab === 'automations' && (
            <Automations autos={autos} wa={remote?.whatsapp}
              onToggle={(a) => patchAuto(a, { enabled: !a.enabled }, `Automation “${a.title}” turned ${a.enabled ? 'off' : 'on'}`)}
              onEdit={(a, template) => patchAuto(a, { template })}
              onReset={(a) => patchAuto(a, { template: AUTOMATIONS.find((x) => x.id === a.id).template }, `Message restored for “${a.title}”`)} />
          )}
          {tab === 'activity' && <ActivityLog log={log} />}
          </>}
        </main>
      </div>
    </div>
  );
}
