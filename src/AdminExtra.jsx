import React, { useEffect, useState } from 'react';
import {
  Plus, Pencil, Trash2, Stethoscope, Clock, Check, Save, MessageCircle, Phone, Send, Inbox, CheckCheck, Bot,
  UserRound, ArrowLeft, ExternalLink, CircleDot, Camera, Copy, RefreshCw, Link2,
} from 'lucide-react';
import { clinic } from './data.js';
import {
  getDoctors, saveDoctors, getSettings, saveSettings, DAY_NAMES, slotsFor, timingText,
} from './clinicStore.js';
import { timeAgo } from './adminData.js';
import { assistantTest } from './api.js';
import { getWaConfig, saveWaConfig, getAdminKey, makeToken, webhookUrl, waStatus, waConversations, waSend, waMarkRead } from './waApi.js';

const initials = (name) => name.replace(/^dr\.?\s*/i, '').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

/* Shrinks a chosen photo so it fits in browser storage. */
function shrinkImage(file, max = 560) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve('');
    img.src = url;
  });
}

/* ───────── Doctors ───────── */

const BLANK = { id: '', photo: '', name: '', specialty: '', qualification: '', experience: '', phone: '', days: [1, 2, 3, 4, 5, 6], start: '10:00', end: '19:30', slotMins: 30, breakStart: '13:00', breakEnd: '14:00', active: true };
const SPECIALITIES = ['General Dentistry', 'Root Canal Specialist', 'Orthodontics', 'Implantology', 'Pediatric Dentistry', 'Periodontics', 'Prosthodontics', 'Oral Surgery'];

function DoctorForm({ initial, onSave, onCancel }) {
  const [d, setD] = useState(initial);
  const [err, setErr] = useState('');
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const toggleDay = (i) => set({ days: d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i].sort() });
  const submit = (e) => {
    e.preventDefault();
    if (!d.name.trim()) return setErr('Enter the doctor’s name.');
    if (!d.specialty.trim()) return setErr('Enter a speciality.');
    if (!d.days.length) return setErr('Pick at least one working day.');
    if (d.start >= d.end) return setErr('Closing time must be after opening time.');
    onSave({ ...d, name: d.name.trim(), specialty: d.specialty.trim(), slotMins: Number(d.slotMins) });
  };
  const count = slotsFor(d).length;
  return (
    <form className="auto adm-form" onSubmit={submit} noValidate>
      <h3 className="adm-h adm-h--sm">{initial.id ? 'Edit doctor' : 'Add a doctor'}</h3>
      <div className="adm-photo">
        <span className="avatar adm-photo__img" aria-hidden="true">{d.photo ? <img src={d.photo} alt="" /> : initials(d.name || 'D')}</span>
        <div>
          <label className="btn btn--ghost adm-photo__btn"><Camera size={17} aria-hidden="true" /> {d.photo ? 'Change photo' : 'Add photo'}
            <input type="file" accept="image/*" className="sr" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ photo: await shrinkImage(f) }); }} />
          </label>
          {d.photo && <button type="button" className="linkbtn" onClick={() => set({ photo: '' })}>Remove photo</button>}
          <p className="hint">Shown on the Our dentists page. Use a clear, front-facing photo the doctor has approved.</p>
        </div>
      </div>
      <div className="adm-grid">
        <label className="adm-field">Name<input value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Dr. Full Name" /></label>
        <label className="adm-field">Speciality
          <input list="spec-list" value={d.specialty} onChange={(e) => set({ specialty: e.target.value })} placeholder="e.g. Orthodontics" />
          <datalist id="spec-list">{SPECIALITIES.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
        <label className="adm-field">Qualification<input value={d.qualification} onChange={(e) => set({ qualification: e.target.value })} placeholder="BDS, MDS" /></label>
        <label className="adm-field">Short line about their care<input value={d.experience} onChange={(e) => set({ experience: e.target.value })} placeholder="Braces and clear aligners" /></label>
        <label className="adm-field">Doctor’s phone (for alerts)<input inputMode="tel" value={d.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="10-digit mobile" /></label>
      </div>

      <fieldset className="adm-days">
        <legend>Working days</legend>
        <div className="chips" role="group" aria-label="Working days">
          {DAY_NAMES.map((n, i) => (
            <button key={n} type="button" className={`chip${d.days.includes(i) ? ' is-on' : ''}`} aria-pressed={d.days.includes(i)} onClick={() => toggleDay(i)}>{n}</button>
          ))}
        </div>
      </fieldset>

      <div className="adm-grid adm-grid--time">
        <label className="adm-field">Starts<input type="time" value={d.start} onChange={(e) => set({ start: e.target.value })} /></label>
        <label className="adm-field">Ends<input type="time" value={d.end} onChange={(e) => set({ end: e.target.value })} /></label>
        <label className="adm-field">Break from<input type="time" value={d.breakStart} onChange={(e) => set({ breakStart: e.target.value })} /></label>
        <label className="adm-field">Break to<input type="time" value={d.breakEnd} onChange={(e) => set({ breakEnd: e.target.value })} /></label>
        <label className="adm-field">Each visit
          <select value={d.slotMins} onChange={(e) => set({ slotMins: e.target.value })}>
            {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
      </div>
      <p className="hint">Patients will see {count} time slot{count === 1 ? '' : 's'} per working day{count ? `: ${slotsFor(d)[0]} to ${slotsFor(d)[count - 1]}` : ''}.</p>

      {err && <p className="adm-err" role="alert">{err}</p>}
      <div className="req__actions">
        <button type="submit" className="btn btn--primary"><Save size={18} aria-hidden="true" /> Save doctor</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function Doctors({ onLog }) {
  const [list, setList] = useState(getDoctors);
  const [editing, setEditing] = useState(null);
  const commit = (next, text) => { setList(next); saveDoctors(next); onLog(text); };

  const save = (d) => {
    if (d.id) commit(list.map((x) => (x.id === d.id ? d : x)), `Doctor details updated: ${d.name}`);
    else commit([...list, { ...d, id: `dr-${Date.now().toString(36)}` }], `Doctor added: ${d.name}`);
    setEditing(null);
  };
  const toggle = (d) => commit(list.map((x) => (x.id === d.id ? { ...x, active: x.active === false } : x)), `${d.name} ${d.active === false ? 'is now bookable' : 'hidden from booking'}`);
  const remove = (d) => { if (window.confirm(`Remove ${d.name}? Existing requests are kept.`)) commit(list.filter((x) => x.id !== d.id), `Doctor removed: ${d.name}`); };

  return (
    <section aria-labelledby="doc-title">
      <h2 id="doc-title" className="adm-h">Doctors &amp; timings</h2>
      <p className="adm-sub">Patients can only book the doctors, days and time slots set here. Changes show on the website straight away.</p>

      {editing ? (
        <DoctorForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <>
          <button type="button" className="btn btn--primary adm-add" onClick={() => setEditing(BLANK)}><Plus size={18} aria-hidden="true" /> Add doctor</button>
          {list.length === 0 && (
            <div className="empty"><Stethoscope size={28} aria-hidden="true" /><p><b>No doctors yet.</b> Add one so patients can book.</p></div>
          )}
          <ul className="autos">
            {list.map((d) => (
              <li key={d.id} className={`auto${d.active === false ? '' : ' is-on'}`}>
                <div className="auto__head">
                  <span className="avatar" aria-hidden="true">{initials(d.name)}</span>
                  <div className="auto__title">
                    <h3>{d.name}</h3>
                    <p>{d.specialty}{d.qualification ? ` · ${d.qualification}` : ''}</p>
                  </div>
                  <button type="button" role="switch" aria-checked={d.active !== false} aria-label={`${d.name}: ${d.active !== false ? 'bookable' : 'hidden'}`} className="switch" onClick={() => toggle(d)}><span /></button>
                </div>
                <dl className="auto__meta">
                  <div><dt>Works</dt><dd>{timingText(d)}</dd></div>
                  <div><dt>Slots</dt><dd>{slotsFor(d).length} per day, {d.slotMins} min each</dd></div>
                  <div><dt>Status</dt><dd>{d.active === false ? 'Hidden from booking' : 'Open for booking'}</dd></div>
                </dl>
                <div className="req__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setEditing(d)}><Pencil size={17} aria-hidden="true" /> Edit</button>
                  <button type="button" className="btn btn--ghost adm-danger" onClick={() => remove(d)}><Trash2 size={17} aria-hidden="true" /> Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/* ───────── Clinic details ───────── */

export function ClinicSettings({ onLog }) {
  const [s, setS] = useState(getSettings);
  const [saved, setSaved] = useState(false);
  const set = (patch) => { setS((x) => ({ ...x, ...patch })); setSaved(false); };
  const submit = (e) => {
    e.preventDefault();
    saveSettings(s);
    onLog('Clinic details updated');
    setSaved(true);
  };
  return (
    <section aria-labelledby="set-title">
      <h2 id="set-title" className="adm-h">Clinic details</h2>
      <p className="adm-sub">The phone number, opening hours and address shown on the website.</p>
      <form className="auto adm-form" onSubmit={submit}>
        <div className="adm-grid">
          <label className="adm-field">Phone number (as shown)<input value={s.phoneDisplay} onChange={(e) => set({ phoneDisplay: e.target.value })} /></label>
          <label className="adm-field">Phone for the Call button<input value={s.phoneTel} onChange={(e) => set({ phoneTel: e.target.value })} placeholder="+919876543210" /></label>
          <label className="adm-field">Clinic WhatsApp number<input inputMode="tel" value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="919876543210 (with country code)" /></label>
          <label className="adm-field">Opening hours<input value={s.hours} onChange={(e) => set({ hours: e.target.value })} /></label>
          <label className="adm-field adm-span">Address<textarea rows="2" value={s.addressFull} onChange={(e) => set({ addressFull: e.target.value })} /></label>
          <label className="adm-field">Clinic email<input type="email" value={s.email || ''} onChange={(e) => set({ email: e.target.value })} placeholder="clinic@example.com" /></label>
          <label className="adm-field">Google Maps link<input value={s.mapUrl || ''} onChange={(e) => set({ mapUrl: e.target.value })} placeholder="https://maps.app.goo.gl/..." /></label>
          <p className="hint adm-span">The WhatsApp assistant uses these details (address, hours, phone, email, map link, dentists) to answer patients' questions, and emails show them too.</p>
        </div>
        <div className="req__actions">
          <button type="submit" className="btn btn--primary"><Save size={18} aria-hidden="true" /> Save details</button>
          {saved && <span className="adm-ok" role="status"><Check size={16} aria-hidden="true" /> Saved. Reload the website to see it.</span>}
        </div>
      </form>
    </section>
  );
}

/* ───────── WhatsApp dashboard (demo) ───────── */

const mins = (m) => Date.now() - m * 60000;
const SAMPLE_CHATS = [
  { id: 'c1', name: 'Riya Sharma', phone: '9876500011', unread: 1, handled: 'bot', at: mins(4), msgs: [
    ['in', 'Hi, I want to book a teeth whitening appointment', 9], ['out', 'Welcome to Sparkling Whites! Reply 1 to book, 2 to check a booking, 3 to speak with our team.', 9],
    ['in', '1', 8], ['out', 'Which treatment do you need?', 8], ['in', 'Teeth whitening, Saturday evening', 4] ] },
  { id: 'c2', name: 'Amit Patil', phone: '9876500022', unread: 2, handled: 'staff', at: mins(18), msgs: [
    ['in', 'I have pain in my lower tooth since two days', 25], ['out', 'Sorry to hear that. A dentist will call you shortly.', 24], ['in', 'Can I come today?', 18] ] },
  { id: 'c3', name: 'Sneha Joshi', phone: '9876500033', unread: 0, handled: 'bot', at: mins(110), msgs: [
    ['in', '3', 120], ['out', 'Connecting you with our clinic team.', 120], ['out', 'Hi Sneha, your child’s check-up is booked for Thursday 11:00 AM.', 110] ] },
  { id: 'c4', name: 'Rahul Mehta', phone: '9876500044', unread: 0, handled: 'bot', at: mins(1300), msgs: [
    ['out', 'Reminder: your appointment is tomorrow at 12:00 PM. Reply here to reschedule.', 1300], ['in', 'Confirmed, thanks', 1290] ] },
];

function MetaConnect({ onLive }) {
  const [c, setC] = useState(() => { const x = getWaConfig(); return x.verifyToken ? x : { ...x, verifyToken: makeToken() }; });
  const [state, setState] = useState({ kind: 'idle', text: '' });
  const [testTo, setTestTo] = useState('');
  const set = (p) => setC((x) => ({ ...x, ...p }));
  const copy = (t) => { try { navigator.clipboard.writeText(t); setState({ kind: 'ok', text: 'Copied.' }); } catch { /* ignore */ } };
  const save = () => { saveWaConfig(c); setState({ kind: 'ok', text: 'Saved in this browser.' }); };
  const check = async () => {
    save(); setState({ kind: 'busy', text: 'Checking…' });
    try {
      const r = await waStatus();
      setState({ kind: r.connected ? 'ok' : 'warn', text: r.connected ? `Connected${r.phone ? ` · ${r.phone}` : ''}${r.quality ? ` · quality ${r.quality}` : ''}` : (r.message || 'Backend is reachable, but Meta is not connected yet. Check the .env values.') });
      if (r.connected) { const chats = await waConversations().catch(() => null); onLive(true, chats?.conversations || null); } else onLive(false, null);
    } catch (e) { setState({ kind: 'err', text: e.message }); onLive(false, null); }
  };
  const sendTest = async () => {
    if (!/^\d{10,13}$/.test(testTo.replace(/\D/g, ''))) return setState({ kind: 'err', text: 'Enter the phone number with country code, e.g. 919876543210.' });
    setState({ kind: 'busy', text: 'Sending…' });
    try { await waSend(testTo.replace(/\D/g, ''), 'Test message from the Sparkling Whites dashboard.'); setState({ kind: 'ok', text: 'Test message sent.' }); }
    catch (e) { setState({ kind: 'err', text: e.message }); }
  };
  return (
    <details className="auto adm-form wa-connect" open>
      <summary><Link2 size={18} aria-hidden="true" /> Connect Meta WhatsApp Cloud API</summary>
      <ol className="wa-steps wa-steps--num">
        <li>In <b>developers.facebook.com</b> create an app, add <b>WhatsApp</b>, and copy the <b>Phone number ID</b> and <b>Business account ID</b> below.</li>
        <li>Deploy the <b>backend</b> folder from this project and put the Meta <b>access token</b> only in its <code>.env</code> file (never on this website).</li>
        <li>In Meta → WhatsApp → Configuration, set <b>Callback URL</b> and <b>Verify token</b> to the values below, and subscribe to <b>messages</b>.</li>
        <li>Press <b>Check connection</b>.</li>
      </ol>
      <div className="adm-grid">
        <label className="adm-field">Backend URL<input value={c.backendUrl} onChange={(e) => set({ backendUrl: e.target.value })} placeholder="https://your-backend.onrender.com" /></label>
        <label className="adm-field">Phone number ID<input inputMode="numeric" value={c.phoneNumberId} onChange={(e) => set({ phoneNumberId: e.target.value })} /></label>
        <label className="adm-field">WhatsApp Business account ID<input inputMode="numeric" value={c.wabaId} onChange={(e) => set({ wabaId: e.target.value })} /></label>
        <label className="adm-field adm-span">Callback URL for Meta
          <span className="adm-copy"><input readOnly value={webhookUrl(c)} /><button type="button" className="btn btn--ghost" onClick={() => copy(webhookUrl(c))}><Copy size={16} aria-hidden="true" /> Copy</button></span>
        </label>
        <label className="adm-field adm-span">Verify token for Meta
          <span className="adm-copy"><input readOnly value={c.verifyToken} /><button type="button" className="btn btn--ghost" onClick={() => copy(c.verifyToken)}><Copy size={16} aria-hidden="true" /> Copy</button><button type="button" className="btn btn--ghost" onClick={() => set({ verifyToken: makeToken() })} aria-label="Make a new token"><RefreshCw size={16} aria-hidden="true" /></button></span>
          <small className="hint">Put the same value in the backend as <code>WHATSAPP_VERIFY_TOKEN</code>.</small>
        </label>
      </div>
      <div className="req__actions">
        <button type="button" className="btn btn--primary" onClick={check}><Check size={18} aria-hidden="true" /> Check connection</button>
        <button type="button" className="btn btn--ghost" onClick={save}><Save size={18} aria-hidden="true" /> Save</button>
      </div>
      <div className="adm-copy">
        <input inputMode="tel" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Send a test to 919876543210" aria-label="Test phone number" />
        <button type="button" className="btn btn--ghost" onClick={sendTest}><Send size={16} aria-hidden="true" /> Send test</button>
      </div>
      {state.text && <p className={`adm-note adm-note--${state.kind}`} role="status">{state.text}</p>}
    </details>
  );
}

export function WhatsAppDash({ autos, log }) {
  const [open, setOpen] = useState(null);
  const [live, setLive] = useState({ on: false, chats: null });
  const settings = getSettings();
  const connected = live.on;
  const CHATS = live.on ? (live.chats || []) : SAMPLE_CHATS;
  const [reply, setReply] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testQ, setTestQ] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [sendMsg, setSendMsg] = useState('');
  const refresh = () => waConversations().then((d) => setLive({ on: true, chats: d.conversations || [] })).catch(() => {});
  useEffect(() => {
    if (!getWaConfig().backendUrl || !getAdminKey()) return undefined;
    waStatus().then((r) => { if (r.connected) refresh(); }).catch(() => {});
    const t = setInterval(() => { if (!document.hidden) refresh(); }, 15000);   // new messages show up by themselves
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (open && live.on) waMarkRead(open).then(refresh).catch(() => {}); }, [open]);
  const waOn = autos.filter((a) => a.channel.toLowerCase().includes('whatsapp') && a.enabled).length;
  const sentToday = log.filter((l) => l.type !== 'staff' && l.at >= Date.now() - 86400000).length;
  const unread = CHATS.reduce((n, c) => n + c.unread, 0);
  const chat = CHATS.find((c) => c.id === open);

  if (chat) {
    return (
      <section aria-labelledby="chat-title">
        <button type="button" className="linkbtn" onClick={() => setOpen(null)}><ArrowLeft size={16} aria-hidden="true" /> All chats</button>
        <div className="wa-head">
          <span className="avatar" aria-hidden="true">{initials(chat.name)}</span>
          <div><h2 id="chat-title">{chat.name}</h2><p>+91 {chat.phone} · {chat.handled === 'bot' ? 'Answered by the assistant' : 'Needs a person from the clinic'}</p></div>
        </div>
        <ol className="wa-thread wa-thread--phone">
          {chat.msgs.map(([dir, text, ago, status, kind], i) => (
            <li key={i} className={`wa-msg wa-msg--${dir}`}>
              <p>{text}</p>
              <small>
                {timeAgo(mins(ago))}
                {dir === 'out' && kind && kind !== 'manual' && ' · automatic'}
                {dir === 'out' && kind === 'manual' && ' · sent by staff'}
                {dir === 'out' && status === 'failed' && <b className="wa-fail"> · not delivered</b>}
                {dir === 'out' && (status === 'delivered' || status === 'read') && <CheckCheck size={13} className={status === 'read' ? 'wa-tick wa-tick--read' : 'wa-tick'} aria-label={status} />}
                {dir === 'out' && status === 'test' && ' · test only'}
              </small>
            </li>
          ))}
        </ol>
        {live.on && (
          <form className="wa-reply" onSubmit={(e) => { e.preventDefault(); if (!reply.trim()) return; setSendMsg('Sending…'); waSend(`91${chat.phone}`, reply.trim()).then(() => { setReply(''); setSendMsg(''); refresh(); }).catch((er) => setSendMsg(er.message)); }}>
            <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Reply" />
            <button className="btn btn--primary" type="submit"><Send size={16} aria-hidden="true" /> Send</button>
            {sendMsg && <small className="wa-note" role="status">{sendMsg}{sendMsg.includes('24') ? '' : ''}</small>}
          </form>
        )}
        <p className="hint">WhatsApp lets you type a free reply only within 24 hours after the patient last wrote to you.</p>
        <div className="req__actions">
          <a className="btn btn--primary" href={`https://wa.me/91${chat.phone}`} target="_blank" rel="noreferrer"><MessageCircle size={18} aria-hidden="true" /> Reply on WhatsApp</a>
          <a className="btn btn--ghost" href={`tel:+91${chat.phone}`}><Phone size={18} aria-hidden="true" /> Call</a>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="wa-title">
      <h2 id="wa-title" className="adm-h">WhatsApp</h2>
      <p className="adm-sub">Chats, automatic messages and connection status for the clinic WhatsApp number.</p>

      <div className={`auto wa-status${connected ? ' is-on' : ''}`}>
        <div className="auto__head">
          <span className="auto__icon" aria-hidden="true"><MessageCircle size={22} /></span>
          <div className="auto__title">
            <h3>{connected ? 'Connected' : 'Not connected yet'}</h3>
            <p>{settings.whatsapp ? `Number: +${settings.whatsapp}` : 'Add the clinic WhatsApp number under Clinic.'} {connected ? 'Showing live chats.' : 'The chats below are sample data until WhatsApp Cloud API is connected.'}</p>
          </div>
        </div>
        <ol className="wa-steps">
          <li className={settings.whatsapp ? 'is-done' : ''}><CircleDot size={15} aria-hidden="true" /> Add the clinic WhatsApp number</li>
          <li><CircleDot size={15} aria-hidden="true" /> Create a Meta WhatsApp Cloud API app and verify the number</li>
          <li><CircleDot size={15} aria-hidden="true" /> Point the webhook to your backend (n8n or FastAPI)</li>
          <li><CircleDot size={15} aria-hidden="true" /> Approve message templates, then turn on the automations</li>
        </ol>
      </div>

      <MetaConnect onLive={(on, chats) => setLive({ on, chats })} />

      <ul className="stats" aria-label="WhatsApp summary">
        <li className="stat stat--warn"><b>{unread}</b><span>Unread chats</span><small>Need a reply</small></li>
        <li className="stat"><b>{sentToday}</b><span>Messages sent</span><small>Last 24 hours</small></li>
        <li className="stat stat--good"><b>{waOn}</b><span>Automations on</span><small>Using WhatsApp</small></li>
        <li className="stat"><b>{CHATS.filter((c) => c.handled === 'bot').length}</b><span>Handled by assistant</span><small>{connected ? 'Live' : 'Sample'}</small></li>
      </ul>

      {connected && (
        <form className="wa-reply wa-test" onSubmit={(e) => { e.preventDefault(); if (!testQ.trim()) return; setTestMsg('Sending…'); assistantTest(testPhone, testQ.trim()).then(() => { setTestMsg('Sent. The answer arrives on that WhatsApp number in a few seconds.'); setTestQ(''); setTimeout(refresh, 3000); }).catch((er) => setTestMsg(er.message || 'Failed')); }}>
          <h3 className="adm-h adm-h--sm">Try the assistant</h3>
          <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} inputMode="numeric" placeholder="10-digit number to answer" aria-label="Phone" />
          <input value={testQ} onChange={(e) => setTestQ(e.target.value)} placeholder="Type what a patient would write, e.g. clinic kahan hai?" aria-label="Question" />
          <button className="btn btn--ghost" type="submit"><Bot size={16} aria-hidden="true" /> Send test</button>
          {testMsg && <small className="wa-note" role="status">{testMsg}</small>}
        </form>
      )}

      <h3 className="adm-h adm-h--sm">Conversations {connected && <button type="button" className="linkbtn" onClick={refresh}><RefreshCw size={14} aria-hidden="true" /> Refresh</button>}</h3>
      {connected && CHATS.length === 0 && <p className="adm-sub">No chats yet. They appear here after the first WhatsApp message is sent or received.</p>}
      <ul className="reqs">
        {CHATS.map((c) => (
          <li key={c.id}>
            <button type="button" className={`req wa-chat${c.unread ? ' req--new' : ''}`} onClick={() => setOpen(c.id)}>
              <span className="req__who">
                <span className="avatar" aria-hidden="true">{initials(c.name)}</span>
                <span><b>{c.name}</b><small><Clock size={13} aria-hidden="true" /> {timeAgo(c.at)}</small></span>
              </span>
              <span className="req__what">
                <b>{c.msgs[c.msgs.length - 1]?.[1] || ''}</b>
                <small>{c.handled === 'bot' ? <><Bot size={13} aria-hidden="true" /> Assistant</> : <><UserRound size={13} aria-hidden="true" /> Clinic team</>}</small>
              </span>
              {c.unread > 0 && <span className="wa-badge" aria-label={`${c.unread} unread`}>{c.unread}</span>}
            </button>
          </li>
        ))}
      </ul>

      <h3 className="adm-h adm-h--sm">Recent WhatsApp activity</h3>
      <ol className="log">
        {log.filter((l) => l.type !== 'staff').slice(0, 6).map((l) => (
          <li key={l.id} className={`log__row log__row--${l.type}`}>
            <span className="log__icon" aria-hidden="true"><Send size={16} /></span>
            <div><p>{l.text}</p><small>{timeAgo(l.at)}</small></div>
          </li>
        ))}
      </ol>
    </section>
  );
}
