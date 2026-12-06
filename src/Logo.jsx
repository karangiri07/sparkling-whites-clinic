import React from 'react';
import { clinic } from './data.js';

/* The Sparkling Whites tooth logo. Used on the website and the staff dashboard.
   `sub` = small line under the name (defaults to the clinic tagline). */
export default function Logo({ light = false, href = '#home', onClick, sub = clinic.tagline }) {
  return (
    <a className={`brand${light ? ' brand--light' : ''}`} href={href} onClick={onClick} aria-label={`${clinic.name} – home`}>
      <span className="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 52 52" role="img">
          <defs>
            <linearGradient id="toothGlow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#48e4d0" />
              <stop offset=".52" stopColor="#16b8b0" />
              <stop offset="1" stopColor="#1676bd" />
            </linearGradient>
          </defs>
          <path d="M15 8.5c-5.8 0-9.2 4.4-9.2 10.2 0 5.4 2.7 9.3 4.2 14.3 1.4 4.9 2 12 5.2 12 3.1 0 3.1-9.2 6.8-9.2h7.8c3.7 0 3.7 9.2 6.8 9.2 3.2 0 3.8-7.1 5.2-12 1.5-5 4.2-8.9 4.2-14.3 0-5.8-3.4-10.2-9.2-10.2-3.4 0-5.4 1.8-10.9 1.8S18.4 8.5 15 8.5Z" fill="none" stroke="url(#toothGlow)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M7 30.5c7.4 10.2 21.2 13.4 34.6 3.4" fill="none" stroke="url(#toothGlow)" strokeWidth="2.6" strokeLinecap="round"/>
          <path d="m39 3 1.8 4.3L45 9l-4.2 1.8L39 15l-1.8-4.2L33 9l4.2-1.7L39 3Z" fill="#f4c65e"/>
          <circle cx="10" cy="10" r="2" fill="#fff"/>
        </svg>
      </span>
      <span className="brand__text">
        <b><span>Sparkling</span> <em>Whites</em><i aria-hidden="true">✦</i></b>
        <small>{sub}</small>
      </span>
    </a>
  );
}
