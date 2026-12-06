import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarCheck } from 'lucide-react';
import { getDoctors } from './clinicStore.js';
import { navigate } from './route.js';
import { ToothIcon } from './icons.jsx';

export const initialsOf = (name) => name.replace(/^dr\.?\s*/i, '').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

export function useDoctors() {
  const [list, setList] = useState(() => getDoctors().filter((d) => d.active !== false));
  useEffect(() => {
    const sync = () => setList(getDoctors().filter((d) => d.active !== false));
    window.addEventListener('sw-store', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('sw-store', sync); window.removeEventListener('storage', sync); };
  }, []);
  return list;
}

function DoctorCard({ d, onEnquire }) {
  return (
    <li className="dcard" id={d.id}>
      <div className="dcard__photo">
        {d.photo
          ? <img src={d.photo} alt={d.name} loading="lazy" />
          : <span className="dcard__ph" aria-hidden="true"><ToothIcon size={64} strokeWidth={1.2} /><b>{initialsOf(d.name)}</b></span>}
        <span className="dcard__tag">{d.specialty}</span>
      </div>
      <h3>{d.name}</h3>
      {d.qualification && <p className="dcard__qual">{d.qualification}</p>}
      {d.experience && <p className="dcard__text">{d.experience}</p>}
      <button type="button" className="dcard__btn" onClick={() => onEnquire(undefined, d.id)}>
        <CalendarCheck size={17} aria-hidden="true" /> Book appointment
      </button>
    </li>
  );
}

/** Heading + paragraph on the left, swipe cards on the right (stacked on phones). */
export function DoctorsSection({ onEnquire, page = false }) {
  const doctors = useDoctors();
  const rail = useRef(null);
  const [i, setI] = useState(0);

  const step = (dir) => {
    const el = rail.current; if (!el) return;
    const card = el.querySelector('.dcard');
    el.scrollBy({ left: dir * ((card?.offsetWidth || 280) + 18), behavior: 'smooth' });
  };
  const onScroll = () => {
    const el = rail.current; const card = el?.querySelector('.dcard'); if (!el || !card) return;
    setI(Math.min(doctors.length - 1, Math.round(el.scrollLeft / (card.offsetWidth + 18))));
  };
  const pad = (n) => String(n).padStart(2, '0');
  const Heading = page ? 'h1' : 'h2';

  return (
    <section className={`section dsec${page ? ' dsec--page' : ''}`} id="dentists" aria-labelledby="dsec-title">
      <div className="container dsec__grid">
        <div className="dsec__copy">
          <Heading id="dsec-title">Meet the minds <span>behind your smile</span></Heading>
          <div className="dsec__avatars" aria-hidden="true">
            {doctors.slice(0, 3).map((d) => <i key={d.id}>{initialsOf(d.name)}</i>)}
            {doctors.length > 3 && <i className="more">+{doctors.length - 3}</i>}
          </div>
          <p>Our team of dedicated dentists brings precision, empathy and care to every treatment. Pick a dentist and request a visit at a time that suits you.</p>
          {!page && <a className="btn btn--ghost" href="/dentists" onClick={(e) => { e.preventDefault(); navigate('/dentists'); }}>View all dentists <ArrowRight size={17} aria-hidden="true" /></a>}
          {page && <button type="button" className="btn btn--primary" onClick={() => onEnquire()}><CalendarCheck size={18} aria-hidden="true" /> Book an appointment</button>}
          <div className="dsec__nav">
            <button type="button" aria-label="Previous dentist" onClick={() => step(-1)} disabled={i === 0}><ArrowLeft size={18} /></button>
            <span aria-live="polite">{pad(i + 1)}/{pad(Math.max(doctors.length, 1))}</span>
            <button type="button" aria-label="Next dentist" onClick={() => step(1)} disabled={i >= doctors.length - 1}><ArrowRight size={18} /></button>
          </div>
        </div>

        {doctors.length ? (
          <ul className="dsec__rail" ref={rail} onScroll={onScroll}>
            {doctors.map((d) => <DoctorCard key={d.id} d={d} onEnquire={onEnquire} />)}
          </ul>
        ) : (
          <div className="team-empty"><div><h3>Dentist profiles are on the way</h3><p>The clinic adds dentists from the dashboard.</p></div></div>
        )}
      </div>
    </section>
  );
}
