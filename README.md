# Sparkling Whites — Clinic Website

React + Vite website for Sparkling Whites Multispecialty Dental Clinic & Implant Centre, Global City, Virar West.
Fully responsive: phone, tablet, laptop and desktop.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in /dist
```

## Edit content (no code changes needed)

Everything the clinic may want to change is in **`src/data.js`**:
phone, hours, address, treatments, trust badges, "about" points, dentist profiles, booking steps, social links.

- **Phone number and hours are placeholders** (taken from the design mockup). Replace `phoneDisplay`, `phoneTel` and `hours`.
- **Dentists:** add objects to the `dentists` array and the "coming soon" card is replaced by profile cards.
- **Social icons** appear in the top bar only once you fill in a URL in `clinic.social`.
- **Photos:** drop clinic photos in `public/images/` and set `heroPhoto` in `data.js` (e.g. `'/images/hero.jpg'`). The current hero photo is stock; if it cannot load, a drawn tooth illustration shows instead.

## Appointment form

By default the form is a **preview only** and says so after submit; nothing is sent.
To go live, set an endpoint that accepts a JSON POST (`name, phone, date, reason, message`):

```
# .env
VITE_FORM_ENDPOINT=https://your-api.example.com/appointments
```

Add server-side validation and spam protection on that endpoint before accepting real bookings.

## What changed in this redesign

- New design system: deep enamel teal + mint + warm gold accent, Fraunces headings and Figtree body (fonts are bundled, no Google Fonts request).
- Body text is now 16px+ (was 9–11px). All tap targets are 44px+.
- Desktop: top info bar, sticky header with scroll-aware active link, hover/click Treatments dropdown (8 treatments).
- Mobile: full-height menu with Treatments accordion, sticky Call + Book bar.
- 8 treatments (matching the mockup menu); "Ask about this" pre-selects the treatment in the form.
- Accessibility: skip link, visible focus, keyboard-friendly menu (Esc closes), reduced-motion respected.


## Visual refinement update

This refresh keeps the existing React/Vite sections and interactions while refining the presentation:
- Glossy teal-to-blue tooth mark and two-tone Sparkling Whites wordmark.
- Brighter enamel teal, mint and subtle gold palette.
- Updated Figtree typography for stronger, cleaner headings; Fraunces remains on the brand wordmark.
- Gradient primary buttons, softer shadows, rounded hero photo frame and refined cards.
- Improved desktop navigation and responsive mobile spacing.

## Before publishing

The phone number, clinic hours, exact address, map destination and hero stock image should be checked/replaced with clinic-approved details. The booking form remains in preview mode until `VITE_FORM_ENDPOINT` is configured. Patient counts, ratings and dentist profiles are not fabricated in this project.

## Mobile-first pass (latest)

Most patients open this on a phone, so phones have their own layout (CSS block "Mobile-first pass" at the end of `src/styles.css`):

- Hero fits headline, buttons, trust badges and clinic photo in the first scroll.
- Treatments are full-width tappable rows (whole row is one tap target) instead of narrow cards.
- "About" points are a swipe carousel.
- Sticky bottom bar: Call, Map, Book appointment. It hides while the booking form is on screen.
- Menu drawer also shows phone, hours and address.
- Two-column footer, tighter spacing, hero image served in two sizes for faster loading on mobile data.

## Staff dashboard (/admin)

Open `http://localhost:5173/admin`. Three screens, usable on a phone:

- **Requests:** inbox with search, status filters, one-tap Call and WhatsApp, and a status dropdown per patient.
- **Automations:** on/off switches and editable messages (acknowledgment, team alert, call-back reminder, appointment reminder, post-visit thank-you).
- **Activity:** what was sent and what staff changed.

**It runs in demo mode:** sample patients, changes saved in the browser only, nothing is sent.
To go live, replace the sample data in `src/adminData.js` with calls to your backend (n8n webhooks or FastAPI); the screens stay the same.

**Before real use you must add a login.** `/admin` is a public address, and patient names and phone numbers must not be reachable by anyone who guesses it. Put the real data behind a server-side login.

**Hosting note:** `/admin` is a clean URL, so the host must send every path to `index.html`.
`public/_redirects` (Netlify) and `vercel.json` (Vercel) already do this. On Render static sites add a Rewrite rule: source `/*`, destination `/index.html`.


## Treatments section refresh

- Replaced the plain icon-only treatment tiles with photo-led cards based on the supplied visual reference.
- Added a mint/teal banner with a decorative 3D tooth visual and a care badge.
- Each treatment card now has a photo, category, title, description and Book Appointment action.
- Added responsive tablet and mobile layouts.
- Treatment image assets are in `public/images/treatments/`.

Note: the treatment thumbnails and decorative tooth visual are crops from the supplied design reference image, not verified photographs of this clinic. Replace them with clinic-approved treatment photos before public handover. The appointment buttons continue to preselect the treatment in the existing booking form.

## Guided appointment portal (UI demo)

The old inline appointment form has been removed. Header, hero, treatment and mobile booking actions open a guided appointment modal:
- Welcome screen: Existing Patient or Register Now.
- New registration: Patient, Client / Guardian, or Doctor profile request. Patient registration creates an `SWP-YYYY-XXXXX` demo Patient ID.
- Existing patients can look up their profile by Patient ID in the same browser where they registered.
- Appointment request: select treatment, speciality, sample dentist, date and available time slot.
- Requests are stored in browser localStorage and appear in `/admin` → Requests. Staff can mark them New, Called, Confirmed, Completed, Cancelled or Rejected.
- The welcome screen includes a WhatsApp chat handoff. The Admin → Automations tab includes a WhatsApp booking assistant and patient/dentist approval notification templates.

**Demo limitations / production work required:** this is a front-end prototype only. Patient profiles, IDs, slot availability and requests are stored in that browser's localStorage, not a secure shared database. Doctor profiles are sample placeholders and must be replaced with clinic-approved doctors and specialities. Admin status changes do not send real notifications. To go live, implement authenticated patient/admin APIs, server-side unique ID generation, transactional slot locking, doctor schedules/holidays, consent and privacy controls, and WhatsApp Cloud API webhooks/templates (or n8n connected to a secured backend). The clinic phone number and WhatsApp number in `src/data.js` are placeholders and must be replaced before publishing.


## Treatments update
Treatments section now uses swipe cards on phones. Photos live in `src/assets/treatments/` (bundled, with icon fallback). Appointment portal unchanged.

## Admin panel additions
- **Doctors:** add, edit, remove or hide doctors; set speciality, qualification, working days, start/end time, break and visit length. The booking form on the website only offers these doctors, days and slots.
- **WhatsApp:** connection status, conversations with a chat view, WhatsApp automation counts and recent activity. Chats are sample data until WhatsApp Cloud API is connected.
- **Clinic:** phone, WhatsApp number, opening hours and address shown on the site.
All of this is saved in the browser only (demo). Move `src/clinicStore.js` to API calls to go live.

## Our dentists page + hero (latest)
- Hero matches the supplied design (photo in `src/assets/hero-clinic.webp`, cropped from it; replace with the clinic's own photo, same name).
- **Our dentists** in the menu opens a dropdown with every doctor's name; each name and "View all dentists" go to the clean URL `/dentists` (swipe cards, 01/05 counter, "Book appointment" preselects that doctor).
- Doctors, photos, specialities and timings are edited in `/admin` → Doctors. Hosting must rewrite every path to `index.html` (already in `vercel.json` and `public/_redirects`).

## Connect Meta WhatsApp Cloud API
1. `backend/` is a small FastAPI service: `cd backend && pip install -r requirements.txt && cp .env.example .env` (fill it) `&& uvicorn main:app --port 8000`.
2. Deploy it (Render, Railway…) and set `VITE_API_URL` (or type the URL in `/admin` → WhatsApp).
3. In Meta developers → WhatsApp → Configuration: Callback URL `https://YOUR-BACKEND/webhook/whatsapp` and the Verify token shown in the dashboard; subscribe to `messages`.
4. In `/admin` → WhatsApp enter backend URL + admin key, press **Check connection**, then **Send test**.
The Meta access token lives only in `backend/.env`. Free-form messages work only within 24 hours of a patient's message; otherwise use Meta-approved templates. Before real use, protect `/admin` with a real login.

## Opening the dashboard (hidden entry)
There is no link to the dashboard and typing `/admin` in the address bar just shows the home page. Staff open it by clicking the **©** at the bottom of the website. This hides it from casual visitors but is NOT security: before using real patient data, add a server-side login.


## PostgreSQL database (real data)
Without a backend the site runs in **demo mode** (everything stays in the browser). With `VITE_API_URL` set, all data lives in **PostgreSQL**:
patients and Patient IDs, appointments, doctors and timings, clinic details, automations, activity log and WhatsApp messages.

1. Start PostgreSQL: `cd backend && docker compose up -d` (or use Neon / Supabase / Render Postgres and copy its URL).
2. `cp .env.example .env` in `backend/`: set `DATABASE_URL`, a long random `ADMIN_API_KEY`, and `ALLOWED_ORIGINS` (your website address).
3. `pip install -r requirements.txt && uvicorn main:app --port 8000`. Tables are created and the 5 sample doctors are added automatically (`schema.sql`).
4. In the website folder: `cp .env.example .env` (set `VITE_API_URL=http://localhost:8000`), then `npm run dev`.
5. Open the dashboard with the © in the footer and type the admin key once (kept for that browser tab only).

What the database does: the website loads doctors/timings/clinic details from it, new bookings are checked on the server (valid doctor, working day and slot), and a unique index makes **double-booking impossible**. Cancelled/completed/rejected bookings free the slot. Doctors, photos, timings, clinic details, statuses and automations edited in the dashboard are saved for everyone.

Security notes: the dashboard has no login (by request); the **admin key** is what protects the data, so keep it secret and use HTTPS. Anyone who knows the key can read patient data. Add real staff login before storing real patient information, and back up the database.

## Dashboard login (on/off)

- **Demo / showing the project:** leave `ADMIN_PASSWORD` (and `ADMIN_API_KEY`) empty on Render. `/admin` (via the © in the footer) opens straight away, with a note "Demo mode".
- **Professional launch:** in Render → Environment add `ADMIN_USERNAME` (e.g. `admin`) and a long `ADMIN_PASSWORD`, then redeploy. The staff sign-in page appears automatically and all admin data is locked.

## Appointment booking + WhatsApp automation
See WHATSAPP_SETUP.md. Tests: `cd backend && DATABASE_URL=... pytest test_automation.py`. CSV export in /admin -> Requests.
