import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Menu, X, MapPin, Clock, Phone, CalendarCheck, ArrowRight, ArrowUpRight, ShieldCheck, Users, Sparkles,
  Stethoscope, CheckCircle2, ChevronDown, Instagram, Facebook, Youtube, Crown, Syringe, Droplet,
  AlignCenterHorizontal, Baby, Gem, HandHeart, Microscope, MessageCircle, UserRound,
} from 'lucide-react';
import Logo from './Logo.jsx';
import Treatments from './Treatments.jsx';
import { Privacy, Terms, DataDeletion } from './Legal.jsx';
import { isAdminPath, isDentistsPath, legalPage, navigate, focusCard, hideTypedAdmin, openAdmin } from './route.js';
import { DoctorsSection, useDoctors } from './Dentists.jsx';
import heroImg from './assets/hero-clinic.webp';
import { apiOn, fetchTaken, createPatient, lookupPatient, createAppointment, sendDoctorRequest } from './api.js';
import { getDoctors, slotsFor, worksOn, timingText, applyClinicOverrides } from './clinicStore.js';
applyClinicOverrides();
import { clinic, heroPhoto, nav, treatments, trust, aboutPoints, dentists, steps, reasons } from './data.js';

/* ───────── icons ───────── */

function ToothIcon({ size = 24, strokeWidth = 1.8, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M8 3.5C5.5 3.5 3.5 5.5 3.5 8.5c0 2 .9 3.4 1.5 5.4.6 2.2.9 6.6 2.6 6.6 1.7 0 1.5-4 2.9-4h3c1.4 0 1.2 4 2.9 4 1.7 0 2-4.4 2.6-6.6.6-2 1.5-3.4 1.5-5.4 0-3-2-5-4.5-5-1.3 0-2 .6-3.5.6S9.3 3.5 8 3.5z" />
    </svg>
  );
}

const iconMap = {
  tooth: ToothIcon, syringe: Syringe, sparkles: Sparkles, droplet: Droplet, align: AlignCenterHorizontal,
  baby: Baby, crown: Crown, steth: Stethoscope, shield: ShieldCheck, gem: Gem, users: Users,
  hand: HandHeart, micro: Microscope,
};
const Icon = ({ name, size = 24, ...rest }) => {
  const C = iconMap[name] || ToothIcon;
  return <C size={size} strokeWidth={1.8} aria-hidden="true" {...rest} />;
};

/* ───────── hooks ───────── */

function useScrollSpy(ids) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!('IntersectionObserver' in window) || !els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-35% 0px -55% 0px', threshold: [0, 0.2, 0.5] }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);
  return active;
}

/* ───────── header ───────── */

const socialIcons = { instagram: Instagram, facebook: Facebook, youtube: Youtube };

function TopBar() {
  const links = Object.entries(clinic.social).filter(([, url]) => url);
  return (
    <div className="topbar">
      <div className="container topbar__inner">
        <span><MapPin size={15} aria-hidden="true" /> {clinic.area}</span>
        <span><Clock size={15} aria-hidden="true" /> Clinic hours: {clinic.hours}</span>
        <span className="topbar__right">
          <a href={`tel:${clinic.phoneTel}`}><Phone size={15} aria-hidden="true" /> {clinic.phoneDisplay}</a>
          {links.map(([key, url]) => {
            const S = socialIcons[key];
            return <a key={key} href={url} target="_blank" rel="noreferrer" aria-label={key} className="topbar__social"><S size={16} /></a>;
          })}
        </span>
      </div>
    </div>
  );
}

const sectionIds = ['home', 'about', 'treatments', 'dentists', 'patient-info', 'book', 'contact'];

function Header({ onEnquire, page = 'home' }) {
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState(null);
  const spy = useScrollSpy(sectionIds);
  const active = page === 'dentists' ? 'dentists' : spy;
  const doctors = useDoctors();
  const href = (h) => (page === 'home' || !h.startsWith('#') ? h : `/${h}`);
  const go = (e, path) => { e.preventDefault(); closeAll(); navigate(path); };

  const closeAll = () => { setOpen(false); setDrop(null); };

  useEffect(() => {
    document.body.classList.toggle('no-scroll', open);
    return () => document.body.classList.remove('no-scroll');
  }, [open]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && closeAll();
    const onClick = (e) => !e.target.closest?.('.nav__drop-wrap') && setDrop(null);
    const onResize = () => window.innerWidth >= 1024 && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <header className="header">
      <div className="container header__inner">
        <Logo href="/" onClick={(e) => { if (page !== 'home') go(e, '/'); }} />
        <button className="menu-btn" aria-expanded={open} aria-controls="primary-nav"
          aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          {open ? <X size={26} /> : <Menu size={26} />}
        </button>

        <nav id="primary-nav" className={`nav${open ? ' is-open' : ''}`} aria-label="Main">
          {nav.map((item) =>
            item.dropdown === true ? (
              <div className="nav__drop-wrap" key={item.id}>
                <button type="button" className={`nav__link nav__drop-btn${active === item.id ? ' is-active' : ''}`}
                  aria-expanded={drop === 'treat'} aria-haspopup="true" onClick={() => setDrop(drop === 'treat' ? null : 'treat')}>
                  {item.label} <ChevronDown size={16} className="chev" aria-hidden="true" />
                </button>
                <div className={`drop${drop === 'treat' ? ' is-open' : ''}`}>
                  <ul className="drop__list">
                    {treatments.map((t) => (
                      <li key={t.title}>
                        <a href={href('#treatments')} onClick={closeAll}>
                          <span className="drop__icon"><Icon name={t.icon} size={20} /></span>
                          {t.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                  <a className="drop__all" href={href('#treatments')} onClick={closeAll}>See all treatments <ArrowRight size={16} /></a>
                </div>
              </div>
            ) : item.dropdown === 'dentists' ? (
              <div className="nav__drop-wrap" key={item.id}>
                <button type="button" className={`nav__link nav__drop-btn${active === item.id ? ' is-active' : ''}`}
                  aria-expanded={drop === 'dent'} aria-haspopup="true" onClick={() => setDrop(drop === 'dent' ? null : 'dent')}>
                  {item.label} <ChevronDown size={16} className="chev" aria-hidden="true" />
                </button>
                <div className={`drop drop--narrow${drop === 'dent' ? ' is-open' : ''}`}>
                  <ul className="drop__list drop__list--one">
                    {doctors.map((d) => (
                      <li key={d.id}>
                        <a href={`/dentists#${d.id}`} onClick={(e) => go(e, `/dentists#${d.id}`)}>
                          <span className="drop__icon drop__icon--txt">{d.name.replace(/^dr\.?\s*/i, '').split(/\s+/).map((p) => p[0]).slice(0, 2).join('')}</span>
                          <span className="drop__name">{d.name}<small>{d.specialty}</small></span>
                        </a>
                      </li>
                    ))}
                  </ul>
                  <a className="drop__all" href="/dentists" onClick={(e) => go(e, '/dentists')}>View all dentists <ArrowRight size={16} /></a>
                </div>
              </div>
            ) : (
              <a key={item.id} href={href(item.href)} className={`nav__link${active === item.id ? ' is-active' : ''}`}
                aria-current={active === item.id ? 'true' : undefined} onClick={closeAll}>
                {item.label}
              </a>
            )
          )}
          <button type="button" className="btn btn--primary nav__cta" onClick={() => { closeAll(); onEnquire(); }}>
            <CalendarCheck size={18} aria-hidden="true" /> Book appointment
          </button>
          <div className="nav__contact">
            <a href={`tel:${clinic.phoneTel}`}><Phone size={18} aria-hidden="true" /> {clinic.phoneDisplay}</a>
            <p><Clock size={16} aria-hidden="true" /> {clinic.hours}</p>
            <p><MapPin size={16} aria-hidden="true" /> {clinic.area}</p>
          </div>
        </nav>
      </div>
    </header>
  );
}

/* ───────── hero ───────── */

function HeroVisual({ onEnquire }) {
  const [photoOk, setPhotoOk] = useState(true);
  return (
    <div className="hero__visual">
      <div className="arch">
        {/* drawn backdrop: always visible, so the arch never looks empty */}
        <svg className="arch__art" viewBox="0 0 400 480" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="archBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#d3ece6" /><stop offset="1" stopColor="#9fd6cc" />
            </linearGradient>
          </defs>
          <rect width="400" height="480" fill="url(#archBg)" />
          <circle cx="330" cy="90" r="120" fill="#ffffff" opacity=".28" />
          <circle cx="40" cy="430" r="150" fill="#0b7d74" opacity=".14" />
          <g transform="translate(200 250) scale(7.6) translate(-12 -12)">
            <path d="M8 3.5C5.5 3.5 3.5 5.5 3.5 8.5c0 2 .9 3.4 1.5 5.4.6 2.2.9 6.6 2.6 6.6 1.7 0 1.5-4 2.9-4h3c1.4 0 1.2 4 2.9 4 1.7 0 2-4.4 2.6-6.6.6-2 1.5-3.4 1.5-5.4 0-3-2-5-4.5-5-1.3 0-2 .6-3.5.6S9.3 3.5 8 3.5z"
              fill="#fff" stroke="#0b7d74" strokeWidth=".35" strokeLinejoin="round" />
          </g>
          <path d="M255 120l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" fill="#e7a93b" />
          <path d="M120 150l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff" />
        </svg>
        {photoOk && (
          <img className="arch__photo" src={heroImg} alt="Treatment room at a modern dental clinic"
            sizes="(max-width: 720px) 100vw, 640px" width="1340" height="830"
            loading="eager" fetchPriority="high" onError={() => setPhotoOk(false)} />
        )}
      </div>

      <button type="button" className="hero__card" onClick={() => onEnquire()}>
        <span className="hero__card-icon"><CalendarCheck size={22} aria-hidden="true" /></span>
        <span>
          <b>Book a visit</b>
          <small>{clinic.hours}</small>
        </span>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
      <div className="hero__badge" aria-hidden="true"><Sparkles size={16} /> Gentle, modern care</div>
    </div>
  );
}

function Hero({ onEnquire }) {
  return (
    <section className="hero" id="home" aria-labelledby="hero-title">
      <div className="container hero__grid">
        <div className="hero__copy">
          <p className="pill"><ToothIcon size={16} strokeWidth={2} /> Multispeciality dental care in Virar West</p>
          <h1 id="hero-title">
            Confident Smiles Start with <span className="teal">Expert</span> <span className="hl">Dental Care.</span>
          </h1>
          <p className="hero__lead">
            Dental and implant services for individuals and families in Virar West. Modern care, advanced technology and a comfortable experience.
          </p>
          <div className="hero__actions">
            <a className="btn btn--primary btn--lg" href="#book" onClick={() => onEnquire()}>
              <CalendarCheck size={20} aria-hidden="true" /> Book an Appointment <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a className="btn btn--ghost btn--lg" href="#treatments">Explore Treatments <ArrowRight size={18} aria-hidden="true" /></a>
          </div>
          <ul className="trust" aria-label="Why patients choose us">
            {trust.map((t) => (
              <li key={t.title}>
                <span className="trust__icon"><Icon name={t.icon} size={22} /></span>
                <span><b>{t.title}</b> {t.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <HeroVisual onEnquire={onEnquire} />
      </div>
    </section>
  );
}

/* ───────── sections ───────── */

function SectionHead({ title, children, action }) {
  return (
    <div className="head">
      <div>
        <h2>{title}</h2>
        {children && <p className="head__sub">{children}</p>}
      </div>
      {action}
    </div>
  );
}

function About() {
  return (
    <section className="section section--mist" id="about" aria-labelledby="about-title">
      <div className="container about">
        <div className="about__intro">
          <h2 id="about-title">A calm, clear dental clinic close to home.</h2>
          <p>
            Sparkling Whites is a multispecialty dental clinic and implant centre inside Rustomjee Global City, Virar West.
            We explain what we find, talk through your options and let you decide at your own pace.
          </p>
          <a className="btn btn--ghost" href="#contact"><MapPin size={18} aria-hidden="true" /> Find the clinic</a>
        </div>
        <ul className="about__grid">
          {aboutPoints.map((p) => (
            <li key={p.title}>
              <div className="about__photo"><img src={p.photo} alt="" loading="lazy" decoding="async" /></div>
              <span className="icon-tile"><Icon name={p.icon} size={24} /></span>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function PatientInfo({ onEnquire }) {
  return (
    <section className="section" id="patient-info" aria-labelledby="visit-title">
      <div className="container visit">
        <div>
          <h2 id="visit-title">What happens when you book</h2>
          <p className="head__sub">Three simple steps from request to visit.</p>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={s.title}>
                <span className="steps__n" aria-hidden="true">{i + 1}</span>
                <div><h3>{s.title}</h3><p>{s.text}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <aside className="help">
          <span className="icon-tile icon-tile--light"><MessageCircle size={24} aria-hidden="true" /></span>
          <h3>Not sure which treatment you need?</h3>
          <p>Send a general request and the team will help you book a consultation. Only a dentist can recommend a treatment.</p>
          <a className="btn btn--light" href="#book" onClick={() => onEnquire('Check-up / consultation')}>Request a consultation</a>
        </aside>
      </div>
    </section>
  );
}

const PATIENTS_KEY = 'sw-patients-v2';
const APPOINTMENTS_KEY = 'sw-appointments-v2';
const readStore = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
const saveStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };
const makePatientId = () => `SWP-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

function AppointmentFlow({ open, onClose, reason, doctorId }) {
  const [step, setStep] = useState('welcome');
  const [role, setRole] = useState('Patient');
  const [patientId, setPatientId] = useState('');
  const [patient, setPatient] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', dob: '', gender: '', address: '', patientName: '', specialty: (getDoctors().find((d) => d.active !== false) || {}).specialty || 'All specialities', doctorId: (getDoctors().find((d) => d.active !== false) || {}).id || '', treatment: reason || 'Check-up / consultation', date: '', time: '', notes: '', waConsent: false, email: '' });
  const [createdId, setCreatedId] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [roleMessage, setRoleMessage] = useState('');
  const today = new Date();
  const minDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const DEMO_DOCTORS = getDoctors().filter((d) => d.active !== false);
  const selectedDoctor = DEMO_DOCTORS.find((d) => d.id === form.doctorId) || DEMO_DOCTORS[0] || { id: '', name: 'No doctor available', specialty: '', qualification: '', experience: '', days: [], start: '10:00', end: '10:00' };
  const BOOKING_SLOTS = slotsFor(selectedDoctor);
  const dayOff = !!form.date && !worksOn(selectedDoctor, form.date);
  const doctors = DEMO_DOCTORS.filter((d) => form.specialty === 'All specialities' || d.specialty === form.specialty);
  const [serverTaken, setServerTaken] = useState([]);
  useEffect(() => {
    if (!open || !apiOn() || !form.date || !selectedDoctor.id) { setServerTaken([]); return; }
    let live = true;
    fetchTaken(selectedDoctor.id, form.date).then((r) => live && setServerTaken(r.taken)).catch(() => live && setServerTaken([]));
    return () => { live = false; };
  }, [open, form.date, selectedDoctor.id]);
  const taken = apiOn() ? serverTaken : readStore(APPOINTMENTS_KEY).filter((a) => a.date === form.date && a.doctorId === selectedDoctor.id && ['new', 'pending', 'confirmed'].includes(a.status)).map((a) => a.time);
  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  useEffect(() => { if (open) { setStep('welcome'); setLookupError(''); setRoleMessage(''); setForm((f) => { const pick = doctorId && getDoctors().find((x) => x.id === doctorId && x.active !== false); return { ...f, treatment: reason || 'Check-up / consultation', ...(pick ? { doctorId: pick.id, specialty: pick.specialty } : {}), time: '' }; }); } }, [open, reason, doctorId]);
  useEffect(() => { if (!open) return; const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; const key = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', key); return () => { document.body.style.overflow = old; window.removeEventListener('keydown', key); }; }, [open, onClose]);
  if (!open) return null;

  const lookup = async (e) => {
    e.preventDefault();
    let found;
    if (apiOn()) {
      try { found = await lookupPatient(patientId.trim()); } catch (err) { if (err.status !== 404) { setLookupError(err.message); return; } }
    } else found = readStore(PATIENTS_KEY).find((p) => p.id.toLowerCase() === patientId.trim().toLowerCase());
    if (!found) { setLookupError('We could not find this Patient ID. Check the ID or register as a new patient.'); return; }
    setPatient(found); setForm((f) => ({ ...f, name: found.name, phone: found.phone, email: found.email || '', dob: found.dob || '', gender: found.gender || '', address: found.address || '' })); setLookupError(''); setStep('booking');
  };
  const register = async (e) => {
    e.preventDefault();
    if (role === 'Doctor') { const request = { id: `DR-${Date.now().toString(36).toUpperCase()}`, name: form.name.trim(), phone: form.phone.replace(/\D/g, '').slice(-10), email: form.email, specialty: form.specialty, qualification: form.gender, status: 'pending', createdAt: Date.now() }; if (apiOn()) { try { await sendDoctorRequest({ name: request.name, phone: request.phone, email: request.email, specialty: request.specialty, qualification: request.qualification }); } catch (err) { setLookupError(err.message); return; } } else saveStore('sw-doctor-requests-v1', [...readStore('sw-doctor-requests-v1'), request]); setRoleMessage('Your doctor profile request has been received. The clinic admin must verify your qualifications and details before your profile is activated.'); setStep('doctor-request'); return; }
    const phone = form.phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) { setLookupError('Enter a valid 10-digit Indian mobile number.'); return; }
    const id = makePatientId();
    let next = { id, name: role === 'Client / Guardian' ? form.patientName.trim() : form.name.trim(), guardianName: role === 'Client / Guardian' ? form.name.trim() : '', phone, email: form.email, dob: form.dob, gender: form.gender, address: form.address, role, createdAt: Date.now() };
    if (!next.name) { setLookupError('Enter the patient name.'); return; }
    if (apiOn()) {
      try { next = { ...next, ...(await createPatient({ name: next.name, guardianName: next.guardianName, phone, email: form.email, dob: form.dob, gender: form.gender, address: form.address, role })) }; }
      catch (err) { setLookupError(err.message); return; }
    } else saveStore(PATIENTS_KEY, [...readStore(PATIENTS_KEY), next]);
    setPatient(next); setCreatedId(next.id); setForm((f) => ({ ...f, phone, name: next.name })); setStep('booking');
  };
  const submitBooking = async (e) => {
    e.preventDefault();
    if (!patient && !form.name.trim()) return;
    if (dayOff) { setLookupError('The selected dentist is not available on this day.'); return; }
    if (!form.date || !form.time) { setLookupError('Please choose an available date and time.'); return; }
    const latest = apiOn() ? [] : readStore(APPOINTMENTS_KEY);
    if (latest.some((a) => a.date === form.date && a.time === form.time && a.doctorId === selectedDoctor.id && ['new', 'pending', 'confirmed'].includes(a.status))) { setLookupError('This slot was just taken. Please choose another time.'); return; }
    const record = { id: `APT-${Date.now().toString(36).toUpperCase()}`, patientId: patient?.id || createdId, name: form.name, phone: form.phone, email: form.email, role, doctorId: selectedDoctor.id, doctor: selectedDoctor.name, specialty: selectedDoctor.specialty, reason: form.treatment, date: form.date, time: form.time, message: form.notes, status: 'new', receivedAt: Date.now(), source: 'Website', waConsent: form.waConsent };
    let saved = record;
    if (apiOn()) {
      try {
        saved = { ...record, ...(await createAppointment({ patientId: record.patientId || null, name: record.name, phone: record.phone, email: record.email, role, doctorId: record.doctorId, reason: record.reason, date: record.date, time: record.time, message: record.message, waConsent: form.waConsent })) };
      } catch (err) { setLookupError(err.message); if (err.status === 409) fetchTaken(record.doctorId, record.date).then((r) => setServerTaken(r.taken)).catch(() => {}); return; }
    } else saveStore(APPOINTMENTS_KEY, [...latest, record]);
    setConfirmation(saved); setStep('complete'); setLookupError('');
  };
  const closeAndReset = () => { onClose(); setTimeout(() => { setStep('welcome'); setPatient(null); setCreatedId(''); setPatientId(''); setConfirmation(null); }, 200); };

  return <div className="appt-overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && closeAndReset()}>
    <section className="appt-modal" role="dialog" aria-modal="true" aria-labelledby="appt-title">
      <button className="appt-close" onClick={closeAndReset} aria-label="Close booking"><X size={22}/></button>
      <div className="appt-brand"><span><CalendarCheck size={19}/></span><b>SPARKLING WHITES</b><small>Appointment portal</small></div>
      {step === 'welcome' && <div className="appt-content appt-welcome">
        <div className="appt-tooth"><Stethoscope size={32}/></div><p className="appt-eyebrow">WELCOME TO YOUR SMILE JOURNEY</p>
        <h2 id="appt-title">How can we help you today?</h2><p className="appt-muted">Choose an option to continue with your appointment.</p>
        <button className="appt-choice" onClick={() => setStep('existing')}><span className="appt-choice-icon"><UserRound/></span><span><b>Existing Patient</b><small>Continue using your unique Patient ID</small></span><ArrowRight/></button>
        <button className="appt-choice" onClick={() => setStep('register')}><span className="appt-choice-icon"><Users/></span><span><b>Register Now</b><small>New to Sparkling Whites? Create your patient profile</small></span><ArrowRight/></button>
        <p className="appt-footnote">Your appointment request will be reviewed by the clinic team.</p>
        <a className="appt-whatsapp" href={`https://wa.me/${clinic.phoneTel.replace(/\D/g, '')}?text=${encodeURIComponent('Hello Sparkling Whites, I would like to book an appointment. Please guide me.')}`} target="_blank" rel="noreferrer"><MessageCircle size={18}/> Continue on WhatsApp <small>Chat with the clinic team</small></a>
      </div>}
      {step === 'existing' && <div className="appt-content"><button className="appt-back" onClick={() => setStep('welcome')}>← Back</button><p className="appt-eyebrow">PATIENT LOGIN</p><h2 id="appt-title">Welcome back</h2><p className="appt-muted">Enter the unique Patient ID shared with you after registration.</p><form onSubmit={lookup} className="appt-form"><label>Patient ID<input value={patientId} onChange={(e) => setPatientId(e.target.value.toUpperCase())} placeholder="e.g. SWP-2026-ABCDE" required/></label>{lookupError && <p className="appt-error">{lookupError}</p>}<button className="btn btn--primary btn--block" type="submit">Find my profile <ArrowRight size={17}/></button></form><p className="appt-footnote">Can't find your ID? Register as a new patient or contact the clinic.</p></div>}
      {step === 'register' && <div className="appt-content appt-content--wide"><button className="appt-back" onClick={() => setStep('welcome')}>← Back</button><p className="appt-eyebrow">NEW REGISTRATION</p><h2 id="appt-title">Create your profile</h2><p className="appt-muted">Select who is registering and enter the required details.</p><div className="appt-role">{['Patient', 'Client / Guardian', 'Doctor'].map((r) => <button type="button" key={r} className={role === r ? 'is-selected' : ''} onClick={() => { setRole(r); setLookupError(''); }}>{r}</button>)}</div><form onSubmit={register} className="appt-form"><div className="appt-grid"><label>{role === 'Doctor' ? 'Doctor full name' : role === 'Client / Guardian' ? 'Parent / Guardian name' : 'Patient full name'}<input value={form.name} onChange={(e) => update('name', e.target.value)} required placeholder="Enter full name"/></label>{role === 'Client / Guardian' && <label>Patient full name<input value={form.patientName} onChange={(e) => update('patientName', e.target.value)} required placeholder="Person who will visit the clinic"/></label>}<label>Mobile number<input value={form.phone} onChange={(e) => update('phone', e.target.value)} required inputMode="numeric" placeholder="10-digit mobile number"/></label><label>Email address <small>(optional)</small><input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="name@example.com"/></label>{role !== 'Doctor' ? <><label>Date of birth<input type="date" value={form.dob} onChange={(e) => update('dob', e.target.value)}/></label><label>Gender <select value={form.gender} onChange={(e) => update('gender', e.target.value)}><option value="">Select</option><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select></label><label className="appt-span">Address<input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="Area, city"/></label></> : <><label>Speciality<input value={form.specialty} onChange={(e) => update('specialty', e.target.value)} placeholder="e.g. Orthodontics" required/></label><label>Qualification<input value={form.gender} onChange={(e) => update('gender', e.target.value)} placeholder="e.g. BDS, MDS" required/></label></>}</div>{lookupError && <p className="appt-error">{lookupError}</p>}<button className="btn btn--primary btn--block" type="submit">{role === 'Doctor' ? 'Submit doctor profile request' : 'Create Patient ID & continue'} <ArrowRight size={17}/></button></form></div>}
      {step === 'booking' && <div className="appt-content appt-content--wide"><button className="appt-back" onClick={() => setStep(patient ? 'existing' : 'register')}>← Back</button><p className="appt-eyebrow">BOOK YOUR VISIT</p><h2 id="appt-title">Choose your appointment</h2>{createdId && <div className="appt-id"><CheckCircle2 size={18}/><span>Your Patient ID: <b>{createdId}</b> — save this for future bookings.</span></div>}{patient && <div className="appt-id"><UserRound size={18}/><span>Patient profile: <b>{patient.id}</b> · {patient.name}</span></div>}<form onSubmit={submitBooking} className="appt-form"><div className="appt-grid"><label>Patient name<input value={form.name} onChange={(e) => update('name', e.target.value)} required/></label><label>Mobile number<input value={form.phone} onChange={(e) => update('phone', e.target.value)} required inputMode="numeric"/></label><label className="appt-span">Treatment / reason<select value={form.treatment} onChange={(e) => update('treatment', e.target.value)}>{reasons.map((r) => <option key={r}>{r}</option>)}</select></label><label>Speciality<select value={form.specialty} onChange={(e) => { update('specialty', e.target.value); const first = DEMO_DOCTORS.find((d) => d.specialty === e.target.value); if (first) update('doctorId', first.id); }}>{['All specialities', ...new Set(DEMO_DOCTORS.map((d) => d.specialty))].map((x) => <option key={x}>{x}</option>)}</select></label><label>Choose dentist<select value={selectedDoctor.id} onChange={(e) => update('doctorId', e.target.value)}>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name} — {d.specialty}</option>)}</select></label></div><div className="appt-doctor"><div className="appt-doctor-avatar"><Stethoscope/></div><div><b>{selectedDoctor.name}</b><span>{selectedDoctor.qualification} · {selectedDoctor.specialty}</span><small>{selectedDoctor.experience}{selectedDoctor.days?.length ? ` · ${timingText(selectedDoctor)}` : ''}</small></div><span className="appt-demo-tag">Sample profile</span></div><div className="appt-date-time"><label>Choose date<input type="date" min={minDate} value={form.date} onChange={(e) => { update('date', e.target.value); update('time', ''); }} required/></label><div><b>Available time slots</b><div className="appt-slots">{BOOKING_SLOTS.map((slot) => <button type="button" key={slot} disabled={!form.date || dayOff || taken.includes(slot)} className={form.time === slot ? 'is-selected' : ''} onClick={() => update('time', slot)}>{slot}</button>)}</div><small>{!form.date ? 'Select a date to view slots.' : dayOff ? `${selectedDoctor.name} is not available on this day (${timingText(selectedDoctor)}). Please pick another date.` : 'Unavailable slots are disabled. Final availability is subject to clinic approval.'}</small></div></div><label>Additional note <small>(optional)</small><textarea rows="2" value={form.notes} onChange={(e) => update('notes', e.target.value)} placeholder="Anything the clinic team should know?"/></label><label>Email <small>(optional, for a confirmation email)</small><input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="you@example.com"/></label><label className="appt-consent"><input type="checkbox" checked={form.waConsent} onChange={(e) => update('waConsent', e.target.checked)}/><span>Send my appointment updates and reminders on WhatsApp. Reply STOP anytime to stop.</span></label>{lookupError && <p className="appt-error">{lookupError}</p>}<button className="btn btn--primary btn--block" type="submit">Request appointment <ArrowRight size={17}/></button><p className="appt-footnote">Your slot is requested, not confirmed, until the clinic admin accepts it.</p></form></div>}
      {step === 'complete' && <div className="appt-content appt-welcome"><div className="appt-success"><CheckCircle2 size={34}/></div><p className="appt-eyebrow">REQUEST RECEIVED</p><h2 id="appt-title">Thank you, {confirmation?.name?.split(' ')[0]}!</h2><p className="appt-muted">Your appointment request has been added. The clinic team will review it and confirm your slot.</p><div className="appt-summary"><span>Request ID <b>{confirmation?.id}</b></span><span>Patient ID <b>{confirmation?.patientId || 'Existing profile'}</b></span><span>Doctor <b>{confirmation?.doctor}</b></span><span>Date & time <b>{confirmation?.date} · {confirmation?.time}</b></span><span>Status <b>Pending admin approval</b></span></div><button className="btn btn--primary btn--block" onClick={closeAndReset}>Done</button></div>}
      {step === 'doctor-request' && <div className="appt-content appt-welcome"><div className="appt-success"><CheckCircle2 size={34}/></div><p className="appt-eyebrow">DOCTOR REGISTRATION</p><h2 id="appt-title">Request submitted</h2><p className="appt-muted">{roleMessage}</p><button className="btn btn--primary btn--block" onClick={closeAndReset}>Close</button></div>}
    </section>
  </div>;
}

function Contact() {
  return (
    <section className="section" id="contact" aria-labelledby="contact-title">
      <div className="container contact">
        <div className="contact__copy">
          <h2 id="contact-title">Visit us in Virar West</h2>
          <p className="head__sub">Inside Rustomjee Global City. Use the map for turn-by-turn directions.</p>
          <ul className="contact__list">
            <li><span className="icon-tile"><MapPin size={22} aria-hidden="true" /></span><div><b>Address</b><p>{clinic.addressFull}</p></div></li>
            <li><span className="icon-tile"><Phone size={22} aria-hidden="true" /></span><div><b>Phone</b><p><a href={`tel:${clinic.phoneTel}`}>{clinic.phoneDisplay}</a></p></div></li>
            <li><span className="icon-tile"><Clock size={22} aria-hidden="true" /></span><div><b>Clinic hours</b><p>{clinic.hours}</p></div></li>
          </ul>
          <div className="contact__actions">
            <a className="btn btn--primary" href={clinic.mapUrl} target="_blank" rel="noreferrer">
              Get directions <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <a className="btn btn--ghost" href={`tel:${clinic.phoneTel}`}>
              <Phone size={18} aria-hidden="true" /> Call clinic
            </a>
          </div>
        </div>
        <div className="map">
          <iframe title="Map showing Sparkling Whites in Global City, Virar West" src={clinic.mapEmbedUrl}
            loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        </div>
      </div>
    </section>
  );
}

function Footer({ onEnquire, page = 'home' }) {
  const h = (x) => (page === 'home' ? x : `/${x}`);
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div>
            <Logo light />
            <p className="footer__about">Multispecialty dental care and implant services in Global City, Virar West.</p>
          </div>
          <nav aria-label="Explore">
            <h4>Explore</h4>
            <a href={h('#about')}>About us</a>
            <a href={h('#treatments')}>Treatments</a>
            <a href="/dentists" onClick={(e) => { e.preventDefault(); navigate('/dentists'); }}>Our dentists</a>
            <a href={h('#patient-info')}>Patient info</a>
          </nav>
          <nav aria-label="Patient support">
            <h4>Patient support</h4>
            <a href="#contact" onClick={(e) => { e.preventDefault(); onEnquire(); }}>Request appointment</a>
            <a href="#contact">Location & contact</a>
            <a href={`tel:${clinic.phoneTel}`}>Call the clinic</a>
          </nav>
          <div>
            <h4>Clinic</h4>
            <p>{clinic.area}</p>
            <p>{clinic.hours}</p>
            <p><a href={`tel:${clinic.phoneTel}`}>{clinic.phoneDisplay}</a></p>
          </div>
        </div>
        <div className="footer__bottom">
          <span><button type="button" className="footer__staff" onClick={openAdmin} aria-label="Staff">©</button> {new Date().getFullYear()} {clinic.name}. All rights reserved.</span>
          <span><a href="/privacy" onClick={(e) => { e.preventDefault(); navigate('/privacy'); }}>Privacy</a> · <a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }}>Terms</a> · <a href="/data-deletion" onClick={(e) => { e.preventDefault(); navigate('/data-deletion'); }}>Delete data</a></span>
        </div>
      </div>
    </footer>
  );
}

function MobileBar({ onBook }) {
  return <div className="mbar"><a className="btn btn--ghost" href={`tel:${clinic.phoneTel}`}><Phone size={20} aria-hidden="true" /> Call</a><a className="btn btn--ghost" href={clinic.mapUrl} target="_blank" rel="noreferrer"><MapPin size={20} aria-hidden="true" /> Map</a><button className="btn btn--primary" onClick={onBook}><CalendarCheck size={18} aria-hidden="true" /> Book appointment</button></div>;
}

/* ───────── app ───────── */

const LEGAL_TITLES = { privacy: 'Privacy Policy', terms: 'Terms of Service', 'data-deletion': 'Delete your data' };

function Site({ page = 'home' }) {
  const [reason, setReason] = useState(reasons[0]);
  const [doctorId, setDoctorId] = useState('');
  const [bookingOpen, setBookingOpen] = useState(false);
  const onEnquire = (title, doc) => { if (title && reasons.includes(title)) setReason(title); setDoctorId(doc || ''); setBookingOpen(true); };
  useEffect(() => {
    document.title = LEGAL_TITLES[page] ? `${LEGAL_TITLES[page]} | Sparkling Whites` : page === 'dentists' ? 'Our dentists | Sparkling Whites, Virar West' : 'Sparkling Whites | Dental Clinic in Global City, Virar West';
    const h = window.location.hash.slice(1);
    if (page === 'dentists' && h) setTimeout(() => focusCard(h), 120);
  }, [page]);
  return <>
    <a className="skip" href="#main">Skip to content</a><TopBar/><Header onEnquire={onEnquire} page={page}/>
    <main id="main">
      {page === 'privacy' ? <Privacy />
        : page === 'terms' ? <Terms />
        : page === 'data-deletion' ? <DataDeletion />
        : page === 'dentists'
        ? <DoctorsSection onEnquire={onEnquire} page />
        : <><Hero onEnquire={onEnquire}/><About/><Treatments onEnquire={onEnquire}/><DoctorsSection onEnquire={onEnquire}/><PatientInfo onEnquire={onEnquire}/><Contact/></>}
      {page === 'dentists' && <Contact/>}
    </main>
    <Footer onEnquire={onEnquire} page={page}/><MobileBar onBook={() => onEnquire()}/><AppointmentFlow open={bookingOpen} onClose={() => setBookingOpen(false)} reason={reason} doctorId={doctorId}/>
  </>;
}

/* Staff dashboard lives at the clean address /admin and is loaded only when opened,
   so it adds nothing to the public site's download size. */
const Admin = lazy(() => import('./Admin.jsx'));

// a typed /admin or an old /#/admin link is sent to the home page
const tidyOldAdminLink = () => {
  if (window.location.hash.startsWith('#/admin')) window.history.replaceState({}, '', '/');
  hideTypedAdmin();
};

export default function App() {
  const read = () => { tidyOldAdminLink(); return isAdminPath() ? 'admin' : isDentistsPath() ? 'dentists' : (legalPage() || 'home'); };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onNav = () => setRoute(read());
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => { window.removeEventListener('popstate', onNav); window.removeEventListener('hashchange', onNav); };
  }, []);
  return route === 'admin' ? (
    <Suspense fallback={<p style={{ padding: 24 }}>Loading dashboard…</p>}>
      <Admin />
    </Suspense>
  ) : (
    <Site page={route} />
  );
}
