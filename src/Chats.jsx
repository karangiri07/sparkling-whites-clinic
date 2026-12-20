import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Instagram, Search, Send, ArrowLeft, Phone, Bot, UserRound, Check, CheckCheck, RefreshCw, Info } from 'lucide-react';
import { getSettings } from './clinicStore.js';
import { getWaConfig, getAdminKey, waConversations, waSend, waMarkRead } from './waApi.js';

const ago = (m) => Date.now() - m * 60000;
const SAMPLE = [
  { id: 's1', channel: 'wa', name: 'Riya Sharma', phone: '9876500011', unread: 1, handled: 'bot', at: ago(4), msgs: [
    ['in', 'Hi, I want to book a teeth whitening appointment', 9], ['out', 'Welcome to Sparkling Whites! Reply 1 to book, 2 for timings and address, 3 for your appointment, or 4 to talk to our team.', 9, 'read', 'reply'],
    ['in', '2', 8], ['out', 'Sparkling Whites hours: Mon-Sat 10:00 AM - 8:00 PM', 8, 'read', 'reply'], ['in', 'Whitening on Saturday evening?', 4] ] },
  { id: 's2', channel: 'ig', name: 'asha.patil', phone: '', unread: 2, handled: 'staff', at: ago(18), msgs: [
    ['in', 'Hi! Do you do braces for kids?', 25], ['out', 'Braces & Aligners: straighten teeth and correct your bite after assessment. Your dentist will advise after a check-up.', 24, 'delivered', 'reply'], ['in', 'Can I come today?', 18] ] },
  { id: 's3', channel: 'wa', name: 'Sneha Joshi', phone: '9876500033', unread: 0, handled: 'bot', at: ago(110), msgs: [
    ['out', 'Hi Sneha, your appointment at Sparkling Whites is confirmed for Thu, 24 Dec at 11:00 AM.', 110, 'delivered', 'confirmed'] ] },
];

const initials = (n) => (n || '?').replace(/^@/, '').split(/[\s._]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const clock = (m) => new Date(ago(m)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const when = (t) => {
  const d = Math.floor((Date.now() - t) / 60000);
  if (d < 1) return 'now';
  if (d < 60) return `${d} min`;
  if (d < 1440) return clock(d);
  return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
};

function Ticks({ status }) {
  if (status === 'failed') return <b className="cx-fail">not delivered</b>;
  if (status === 'test') return <i>test</i>;
  if (status === 'read') return <CheckCheck size={14} className="cx-read" aria-label="read" />;
  if (status === 'delivered') return <CheckCheck size={14} aria-label="delivered" />;
  if (status === 'sent') return <Check size={14} aria-label="sent" />;
  return null;
}

export default function Chats() {
  const canLive = Boolean(getWaConfig().backendUrl && getAdminKey());
  const [chats, setChats] = useState(canLive ? null : SAMPLE);
  const [live, setLive] = useState(false);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const endRef = useRef(null);
  const set = getSettings();

  const refresh = useCallback(() => waConversations()
    .then((d) => { setChats(d.conversations || []); setLive(true); setErr(''); })
    .catch((e) => { setErr(e.message || 'Could not load chats'); setChats((c) => c || SAMPLE); }), []);
  useEffect(() => {
    if (!canLive) return undefined;
    refresh();
    const t = setInterval(() => { if (!document.hidden) refresh(); }, 8000);
    return () => clearInterval(t);
  }, [canLive, refresh]);

  const list = useMemo(() => (chats || []).filter((c) => (filter === 'all' || c.channel === filter)
    && (!q.trim() || `${c.name} ${c.phone} ${c.msgs.map((m) => m[1]).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))), [chats, filter, q]);
  const count = (ch) => (chats || []).filter((c) => ch === 'all' || c.channel === ch).reduce((n, c) => n + (c.unread || 0), 0);
  const chat = (chats || []).find((c) => c.id === open);

  useEffect(() => { if (open && live && chat?.unread) waMarkRead(open).then(refresh).catch(() => {}); }, [open, live, chat?.unread, refresh]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [open, chat?.msgs.length]);

  const lastIn = chat ? [...chat.msgs].reverse().find((m) => m[0] === 'in') : null;
  const windowClosed = chat && (!lastIn || lastIn[2] > 1440);
  const to = chat ? (chat.channel === 'ig' ? chat.id : `91${chat.phone}`) : '';

  const send = (e) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t || !chat) return;
    if (!live) { setNote('This is sample data. Connect WhatsApp to send real messages.'); return; }
    setNote('Sending…');
    waSend(to, t).then(() => { setText(''); setNote(''); refresh(); }).catch((er) => setNote(er.message || 'Could not send'));
  };
  const quick = [
    ['Greeting', `Thank you for contacting ${set.clinicName || 'Sparkling Whites'}. How can we help you?`],
    set.hours && ['Timings', `Our timings: ${set.hours}`],
    set.addressFull && ['Address', `Our address: ${set.addressFull}${set.mapUrl ? `\n${set.mapUrl}` : ''}`],
    set.phoneDisplay && ['Call us', `You can call us on ${set.phoneDisplay}.`],
  ].filter(Boolean);

  return (
    <section aria-labelledby="chats-title" className="cx-wrap">
      <div className="cx-top">
        <div><h2 id="chats-title" className="adm-h">Chats</h2><p className="adm-sub">WhatsApp and Instagram messages in one place.</p></div>
        {canLive && <button type="button" className="linkbtn" onClick={refresh}><RefreshCw size={14} aria-hidden="true" /> Refresh</button>}
      </div>
      {!canLive && <p className="cx-banner"><Info size={16} aria-hidden="true" /> Sample chats. Sign in to the live dashboard to see real conversations.</p>}
      {err && <p className="cx-banner cx-banner--warn" role="alert"><Info size={16} aria-hidden="true" /> {err}</p>}

      <div className="cx" data-open={open ? 'true' : 'false'}>
        <aside className="cx-list" aria-label="Conversations">
          <div className="cx-search"><Search size={16} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" aria-label="Search chats" /></div>
          <div className="cx-tabs" role="tablist">
            {[['all', 'All', null], ['wa', 'WhatsApp', MessageCircle], ['ig', 'Instagram', Instagram]].map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? 'is-on' : ''} onClick={() => setFilter(id)}>
                {Icon && <Icon size={14} aria-hidden="true" />} {label}{count(id) > 0 && <span className="cx-count">{count(id)}</span>}
              </button>
            ))}
          </div>
          <ul>
            {chats === null && <li className="cx-empty">Loading chats…</li>}
            {chats && list.length === 0 && <li className="cx-empty">{(chats || []).length ? 'No chats match.' : 'No chats yet. They appear here after the first message is sent or received.'}</li>}
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" className={`cx-item${open === c.id ? ' is-on' : ''}${c.unread ? ' is-new' : ''}`} onClick={() => { setOpen(c.id); setNote(''); }}>
                  <span className={`cx-av cx-av--${c.channel}`} aria-hidden="true">{initials(c.name)}<i>{c.channel === 'ig' ? <Instagram size={11} /> : <MessageCircle size={11} />}</i></span>
                  <span className="cx-mid"><b>{c.name}</b><small>{c.msgs[c.msgs.length - 1]?.[0] === 'out' && <Check size={12} aria-hidden="true" />}{c.msgs[c.msgs.length - 1]?.[1]}</small></span>
                  <span className="cx-meta"><small>{when(c.at)}</small>{c.unread > 0 && <span className="cx-badge" aria-label={`${c.unread} unread`}>{c.unread}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <div className="cx-pane">
          {!chat ? (
            <div className="cx-blank"><MessageCircle size={40} aria-hidden="true" /><p>Select a chat to read and reply.</p></div>
          ) : (
            <>
              <header className="cx-head">
                <button type="button" className="cx-back" onClick={() => setOpen(null)} aria-label="Back to chats"><ArrowLeft size={20} /></button>
                <span className={`cx-av cx-av--${chat.channel}`} aria-hidden="true">{initials(chat.name)}</span>
                <div className="cx-who"><b>{chat.name}</b><small>{chat.channel === 'ig' ? 'Instagram' : `+91 ${chat.phone}`} · {chat.handled === 'bot' ? <><Bot size={12} aria-hidden="true" /> assistant</> : <><UserRound size={12} aria-hidden="true" /> needs a person</>}</small></div>
                {chat.channel === 'wa' && chat.phone && <a className="cx-call" href={`tel:+91${chat.phone}`} aria-label="Call"><Phone size={18} /></a>}
              </header>
              <ol className="cx-msgs">
                {chat.msgs.map(([dir, t, m, status, kind], i) => (
                  <li key={i} className={`cx-msg cx-msg--${dir}`}>
                    <p>{t}</p>
                    <small>{dir === 'out' && kind && kind !== 'manual' && <em>auto</em>} {clock(m)} {dir === 'out' && <Ticks status={status} />}</small>
                  </li>
                ))}
                <li ref={endRef} aria-hidden="true" />
              </ol>
              {windowClosed && <p className="cx-window"><Info size={14} aria-hidden="true" /> It has been over 24 hours since they wrote. {chat.channel === 'ig' ? 'Instagram' : 'WhatsApp'} may reject a free-text reply now.</p>}
              <div className="cx-quick" aria-label="Quick replies">{quick.map(([l, v]) => <button key={l} type="button" onClick={() => setText(v)}>{l}</button>)}</div>
              <form className="cx-compose" onSubmit={send}>
                <textarea rows="1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} />
                <button type="submit" className="cx-send" aria-label="Send" disabled={!text.trim()}><Send size={20} /></button>
              </form>
              {note && <p className="cx-note" role="status">{note}</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
