import aboutSpec from './assets/about/specialities.webp';
import aboutExplain from './assets/about/explanations.webp';
import aboutEquip from './assets/about/equipment.webp';
import aboutFamily from './assets/about/family.webp';
import imgImplants from './assets/treatments/implants.webp';
import imgRootCanal from './assets/treatments/root-canal.webp';
import imgWhitening from './assets/treatments/whitening.webp';
import imgGum from './assets/treatments/gum.webp';
import imgBraces from './assets/treatments/braces.webp';
import imgKids from './assets/treatments/kids.webp';
import imgCrowns from './assets/treatments/crowns.webp';
import imgGeneral from './assets/treatments/general.webp';
// ─────────────────────────────────────────────────────────────
//  Sparkling Whites — all editable clinic content lives here.
//  Change text here; you should not need to touch App.jsx.
// ─────────────────────────────────────────────────────────────

export const clinic = {
  name: 'Sparkling Whites',
  tagline: 'Multispecialty Dental Clinic & Implant Centre',
  area: 'Global City, Virar West, Maharashtra 401303',
  addressFull:
    'Shop No. 26, Sparkling Whites, Rustomjee Global City, Dongarpada, Virar West, Vasai-Virar, Maharashtra 401303',

  // ⚠ PLACEHOLDERS taken from the design mockup. Replace with the clinic's real details.
  hours: 'Mon – Sat, 10:00 AM – 8:00 PM',
  phoneDisplay: '+91 98765 43210',
  phoneTel: '+919876543210',

  mapUrl: 'https://maps.app.goo.gl/cvjf9F5Bg7Z6CbvXA',
  mapEmbedUrl:
    'https://www.google.com/maps?q=Shop%20No.%2026%2C%20Sparkling%20Whites%2C%20Global%20City%2C%20Dongarpada%2C%20Virar%20West%2C%20Maharashtra%20401303&z=17&output=embed',

  // Add the clinic's real profile links. Icons only appear when a link is filled in.
  social: {
    instagram: '',
    facebook: '',
    youtube: '',
  },
};

// Optional hero photo. Swap for a clinic-owned photo (put it in /public/images/ and use '/images/hero.jpg').
export const heroPhoto =
  'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=1000&q=80';

export const nav = [
  { label: 'Home', href: '#home', id: 'home' },
  { label: 'About us', href: '#about', id: 'about' },
  { label: 'Treatments', href: '#treatments', id: 'treatments', dropdown: true },
  { label: 'Our dentists', href: '/dentists', id: 'dentists', dropdown: 'dentists' },
  { label: 'Patient info', href: '#patient-info', id: 'patient-info' },
  { label: 'Contact', href: '#contact', id: 'contact' },
];

// `icon` is a key resolved in App.jsx
export const treatments = [
  { photo: imgImplants, icon: 'tooth', title: 'Dental Implants', desc: 'Replace missing teeth with a plan your dentist tailors to you.', tag: 'Restorative' },
  { photo: imgRootCanal, icon: 'syringe', title: 'Root Canal (RCT)', desc: 'Save a tooth affected by infection or deep decay.', tag: 'Tooth saving' },
  { photo: imgWhitening, icon: 'sparkles', title: 'Teeth Whitening', desc: 'Ask whether professional whitening suits your teeth.', tag: 'Cosmetic' },
  { photo: imgGum, icon: 'droplet', title: 'Gum Treatment', desc: 'Care for sore, swollen or bleeding gums.', tag: 'Gum health' },
  { photo: imgBraces, icon: 'align', title: 'Braces & Aligners', desc: 'Straighten teeth and correct your bite after assessment.', tag: 'Orthodontics' },
  { photo: imgKids, icon: 'baby', title: 'Kids Dentistry', desc: 'Gentle check-ups and care for your child’s first teeth.', tag: 'Children' },
  { photo: imgCrowns, icon: 'crown', title: 'Crowns & Bridges', desc: 'Rebuild damaged or missing teeth for chewing and looks.', tag: 'Restorative' },
  { photo: imgGeneral, icon: 'steth', title: 'General Dentistry', desc: 'Check-ups, cleaning and fillings for everyday oral health.', tag: 'Preventive' },
];

export const trust = [
  { icon: 'shield', title: 'Safe & hygienic', text: 'Treatment' },
  { icon: 'gem', title: 'Modern', text: 'Equipment' },
  { icon: 'users', title: 'Experienced', text: 'Dental team' },
];

export const aboutPoints = [
  { icon: 'steth', photo: aboutSpec, title: 'Many specialities, one clinic', text: 'Implants, root canals, braces and children’s care under one roof, so you do not need to travel between clinics.' },
  { icon: 'hand', photo: aboutExplain, title: 'Clear, unhurried explanations', text: 'Your dentist explains the problem and your options before any treatment begins.' },
  { icon: 'micro', photo: aboutEquip, title: 'Modern equipment', text: 'Digital X-rays and up-to-date tools help your dentist plan precise, comfortable treatment.' },
  { icon: 'users', photo: aboutFamily, title: 'Care for the whole family', text: 'From a child’s first visit to grandparents’ dentures, everyone is welcome.' },
];

// Add real dentists here once the clinic approves their details.
// Example: { name: 'Dr. Full Name', role: 'Implantologist', qualification: 'BDS, MDS', photo: '/images/team/dr-name.jpg' }
export const dentists = [];

export const steps = [
  { title: 'Send a request', text: 'Share your name, number and what you need help with.' },
  { title: 'The clinic calls you back', text: 'The team discusses available times and what to bring.' },
  { title: 'Your visit is confirmed', text: 'A slot is only booked once the clinic confirms it with you.' },
];

export const reasons = [
  'Check-up / consultation',
  'Tooth pain / urgent concern',
  ...treatments.map((t) => t.title),
  'Other',
];
