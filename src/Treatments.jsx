import React, { useState } from 'react';
import { ArrowRight, CalendarCheck } from 'lucide-react';
import { Icon, ToothIcon } from './icons.jsx';
import { treatments } from './data.js';

function ToothHero() {
  return (
    <svg className="toothhero" viewBox="0 0 320 270" role="img" aria-label="">
      <defs>
        <radialGradient id="th-body" cx="36%" cy="26%" r="85%">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#f3f8fa" /><stop offset="1" stopColor="#c9d9e1" />
        </radialGradient>
        <linearGradient id="th-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c8f3ea" /><stop offset="1" stopColor="#6fcfc1" />
        </linearGradient>
        <linearGradient id="th-ring" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8fe6d9" stopOpacity=".15" /><stop offset=".5" stopColor="#c9f6ee" /><stop offset="1" stopColor="#8fe6d9" stopOpacity=".15" />
        </linearGradient>
        <filter id="th-blur"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>
      {/* platform */}
      <ellipse cx="160" cy="246" rx="120" ry="18" fill="#6fcfc1" opacity=".35" filter="url(#th-blur)" />
      <path d="M44 226v14c0 12 52 20 116 20s116-8 116-20v-14z" fill="url(#th-side)" />
      <ellipse cx="160" cy="226" rx="116" ry="22" fill="#effffc" stroke="#c4efe7" strokeWidth="2" />
      <ellipse cx="160" cy="226" rx="82" ry="13" fill="#d3f6ef" />
      {/* ring (back half) */}
      <g transform="rotate(-14 160 120)"><path d="M28 122A132 38 0 0 1 292 122" fill="none" stroke="url(#th-ring)" strokeWidth="5" strokeLinecap="round" /></g>
      {/* tooth shadow + tooth */}
      <ellipse cx="160" cy="228" rx="50" ry="8" fill="#4faea0" opacity=".3" filter="url(#th-blur)" />
      <g transform="translate(50 8) scale(1.1 .92)">
        <path d="M100 18C78 6 46 12 36 40c-8 22 4 42 8 64 4 26 2 84 18 110 8 12 20 8 24-14 4-24 8-40 14-40s10 16 14 40c4 22 16 26 24 14 16-26 14-84 18-110 4-22 16-42 8-64-10-28-42-34-64-22z"
          fill="url(#th-body)" stroke="#d3e0e6" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M62 34c10-10 26-12 38-6" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".95" />
        <path d="M148 70c4 18 0 34-2 52" fill="none" stroke="#b7c9d3" strokeWidth="6" strokeLinecap="round" opacity=".35" />
      </g>
      {/* ring (front half) */}
      <g transform="rotate(-14 160 120)"><path d="M28 122A132 38 0 0 0 292 122" fill="none" stroke="url(#th-ring)" strokeWidth="5" strokeLinecap="round" /></g>
      {/* sparkles */}
      <path d="m262 40 3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#fff" />
      <path d="m58 70 2.500 7 7 2.500-7 2.500-2.500 7-2.500-7-7-2.500 7-2.500z" fill="#9fe7dc" />
      <path d="m286 168 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff" />
    </svg>
  );
}

function ShieldBadge() {
  return (
    <div className="treat__badge">
      <svg viewBox="0 0 48 54" width="46" height="52" aria-hidden="true">
        <defs>
          <linearGradient id="sb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2fd3bf" /><stop offset="1" stopColor="#0a8a86" /></linearGradient>
        </defs>
        <path d="M24 3 6 10v15c0 12 8 21 18 26 10-5 18-14 18-26V10L24 3z" fill="url(#sb)" stroke="#0a8a86" strokeWidth="2" strokeLinejoin="round" />
        <g transform="translate(12.500 13) scale(.95)">
          <path d="M8 3.500C5.500 3.500 3.500 5.500 3.500 8.500c0 2 .9 3.400 1.500 5.400.6 2.200.9 6.600 2.600 6.600 1.700 0 1.500-4 2.900-4h3c1.400 0 1.200 4 2.900 4 1.700 0 2-4.400 2.600-6.600.6-2 1.500-3.400 1.500-5.400 0-3-2-5-4.500-5-1.300 0-2 .6-3.500.6S9.300 3.500 8 3.500z" fill="#fff" />
        </g>
      </svg>
      <p>Complete <b>Dental Care</b> Under One Roof</p>
    </div>
  );
}

/* Photo with a safe fallback: if the file ever fails to load, show a tinted panel with the icon instead of an empty box. */
function TreatPhoto({ treatment }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`tcard__photo${failed ? ' is-fallback' : ''}`}>
      {failed
        ? <Icon name={treatment.icon} size={72} strokeWidth={1.2} />
        : <img src={treatment.photo} alt="" width="692" height="274" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
    </div>
  );
}

export default function Treatments({ onEnquire }) {
  return (
    <section className="treat" id="treatments" aria-labelledby="treat-title">
      <div className="container">
        <header className="treat__head">
          <div className="treat__intro">
            <p className="pill"><ToothIcon size={16} strokeWidth={2} /> Our Treatments</p>
            <h2 id="treat-title">Treatments for <span className="grn">Every <span className="swoosh">Smile</span></span></h2>
            <p className="treat__sub">Choose a treatment to know more. Our dental team will recommend the right care for you.</p>
          </div>
          <div className="treat__deco">
            <ToothHero />
            <ShieldBadge />
          </div>
        </header>

        <ul className="tcards">
          {treatments.map((t) => (
            <li className="tcard" key={t.title}>
              <TreatPhoto treatment={t} />
              <span className="tcard__icon"><Icon name={t.icon} size={28} /></span>
              {t.tag && <span className="tcard__tag">{t.tag}</span>}
              <h3>{t.title}</h3>
              <p>{t.desc}</p>
              <a className="tcard__btn" href="#book" onClick={(e) => { e.preventDefault(); onEnquire(t.title); }} aria-label={`Book appointment for ${t.title}`}>
                <CalendarCheck size={18} aria-hidden="true" />
                <span>Book Appointment</span>
                <ArrowRight size={18} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <p className="swipe-hint" aria-hidden="true">Swipe to see all {treatments.length} treatments <ArrowRight size={16} /></p>
      </div>
    </section>
  );
}

