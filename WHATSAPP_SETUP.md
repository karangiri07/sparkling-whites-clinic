# Sparkling Whites: appointment + WhatsApp automation guide

## What happens automatically
1. Patient books on the website (ticks the WhatsApp box) -> saved in the database -> "request received" WhatsApp to patient + alert to clinic staff.
2. Staff presses Confirm / Cancel in /admin -> patient gets a confirmed / cancelled WhatsApp.
3. 24 h and 2 h before the visit -> reminder (only 07:00-21:00 IST). Each message is sent only once.
4. Patient replies: 1 book link, 2 timings, 3 my appointments, 4 talk to staff, CANCEL, STOP / START. Anything else -> menu.
5. Staff can download all requests / patients as CSV from /admin -> Requests.
Delivery ticks (sent / delivered / read / failed) show under each request.

## Meta setup (once)
1. developers.facebook.com -> Create app -> type Business -> add product WhatsApp.
2. WhatsApp -> API Setup: you get a test number, Phone number ID, and a temporary token. Add your own phone as recipient and test.
3. Permanent token: business.facebook.com -> Settings -> Users -> System users -> Add (Admin) -> Generate token, app = yours, permissions whatsapp_business_messaging + whatsapp_business_management. Copy the token (shown once).
4. Add the clinic's real number: WhatsApp -> API Setup -> Add phone number (number must not be on the WhatsApp app; verify by OTP). Add payment method in WhatsApp Manager (needed for template messages).
5. Render -> your service -> Environment: WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN (any secret text you invent, or copy from /admin -> WhatsApp), META_APP_SECRET (App settings -> Basic), STAFF_WHATSAPP, CRON_SECRET, CLINIC_NAME, SITE_URL.
6. Webhook: Meta app -> WhatsApp -> Configuration -> Callback URL `https://sparkling-whites-clinic.onrender.com/webhook/whatsapp`, Verify token = same as WHATSAPP_VERIFY_TOKEN -> Verify and save -> Subscribe to field `messages`.

## Templates (WhatsApp Manager -> Message templates -> Create, category Utility, language English)
Variables must be exactly in this order: {{1}} first name, {{2}} clinic, {{3}} date, {{4}} time, {{5}} doctor.

sw_booking_received:
Hi {{1}}, {{2}} has received your appointment request for {{3}} at {{4}} with {{5}}. We will confirm shortly. Reply STOP to stop messages.

sw_booking_confirmed:
Hi {{1}}, your appointment at {{2}} is confirmed for {{3}} at {{4}} with {{5}}. Reply CANCEL if you cannot come.

sw_booking_cancelled:
Hi {{1}}, your appointment at {{2}} on {{3}} at {{4}} with {{5}} could not be kept. Please book another slot on our website.

sw_appointment_reminder:
Reminder: Hi {{1}}, your visit at {{2}} is on {{3}} at {{4}} with {{5}}. Reply CANCEL if you cannot come.

Optional: WA_TPL_THANKS (2 variables: name, clinic), WA_TPL_STAFF (1 variable: text; staff alerts).
Approval usually takes minutes to 24 h. After approval set WA_TPL_* names on Render (already default in .env.example). Without templates, messages are plain text and Meta delivers them only within 24 h after the patient last messaged you.

## Reminders on the free Render plan (server sleeps)
cron-job.org (free) -> new job -> URL `https://sparkling-whites-clinic.onrender.com/api/cron/run?key=YOUR_CRON_SECRET` -> every 5 minutes. This also keeps the server awake.

## Test before real patients
1. Set WA_DRY_RUN=1, book from the website, check /admin: messages appear as "test only".
2. Set WA_DRY_RUN=0 with the Meta test number and your own phone: book, confirm, reply 1/2/3/4.
3. Only then switch to the clinic number and approved templates.

## Rules
Never put the token in the website or GitHub. Set ADMIN_PASSWORD on Render before real patient data. Message only patients who ticked the box; STOP is respected automatically.

## Auto-reply knows the clinic
The assistant answers free-text questions in English / Hindi / Hinglish from /admin -> Clinic (address, hours, phone, email, Google Maps link), the dentists list and the treatments: "kahan hai", "timings", "doctors", "implant", "dard ho raha hai", "email", "photo". It never quotes fees (it says the dentist decides after an examination). Anything it cannot match gets the menu (1 book, 2 timings, 3 my appointment, 4 team). Fill /admin -> Clinic fully, and optionally CLINIC_PHOTO_URL on Render for photos.

## Emails (optional)
Render env: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=your Gmail, SMTP_PASS=Gmail App Password (Google Account -> Security -> 2-Step Verification -> App passwords), STAFF_EMAIL=clinic inbox. Patients who typed an email get: request received, confirmed, cancelled, 24 h and 2 h reminders. The clinic gets one email per new booking. Each email goes once. Test first with EMAIL_DRY_RUN=1.

---

## Instagram messages (optional)

Instagram DMs show in the same **Chats** screen as WhatsApp. The same auto-answer (timings, address, treatments) replies.

1. The clinic's Instagram must be a **Professional** (Business/Creator) account linked to a Facebook Page.
2. In your Meta app, add the **Instagram** product and the permission `instagram_manage_messages`.
3. Generate an access token and note the Instagram account id.
4. On Render add: `IG_ACCESS_TOKEN`, `IG_ACCOUNT_ID` (and `IG_GRAPH_HOST=graph.instagram.com` only if your token is an Instagram-Login token).
5. In Meta → Instagram → Webhooks set Callback URL `https://YOUR-BACKEND/webhook/instagram` and the **same** verify token as WhatsApp. Subscribe to `messages`.
6. Never put tokens in the website or GitHub; only in Render.

Limits: in Development mode only people added as app testers can message the account. Replies are allowed within 24 hours of their last message.
