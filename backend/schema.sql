-- Sparkling Whites schema. Applied automatically on startup (safe to run again).

CREATE TABLE IF NOT EXISTS doctors (
  id          text PRIMARY KEY,
  position    integer NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,
  data        jsonb   NOT NULL,                 -- name, specialty, qualification, days, start, end, slotMins, break…, photo
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key    text PRIMARY KEY,                      -- 'clinic'
  value  jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id             text PRIMARY KEY,              -- SWP-2026-XXXXX
  name           text NOT NULL,
  guardian_name  text,
  phone          text NOT NULL,
  email          text,
  dob            text,
  gender         text,
  address        text,
  role           text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS patients_phone_idx ON patients (phone);

CREATE TABLE IF NOT EXISTS appointments (
  id          text PRIMARY KEY,                 -- APT-XXXXXXXX
  patient_id  text REFERENCES patients(id) ON DELETE SET NULL,
  doctor_id   text,
  doctor      text,
  specialty   text,
  name        text NOT NULL,
  phone       text NOT NULL,
  email       text,
  role        text,
  reason      text,
  date        date NOT NULL,
  time        text NOT NULL,                    -- '10:30 AM'
  message     text,
  status      text NOT NULL DEFAULT 'new',      -- new | called | confirmed | completed | cancelled | rejected
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointments_date_idx ON appointments (date, status);
-- One live booking per doctor, day and time (the database itself stops double-booking).
CREATE UNIQUE INDEX IF NOT EXISTS appointments_slot_uq
  ON appointments (doctor_id, date, time) WHERE status IN ('new', 'called', 'confirmed');

CREATE TABLE IF NOT EXISTS doctor_requests (
  id            text PRIMARY KEY,
  name          text NOT NULL,
  phone         text,
  email         text,
  specialty     text,
  qualification text,
  status        text NOT NULL DEFAULT 'pending',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS automations (
  id        text PRIMARY KEY,
  enabled   boolean NOT NULL,
  template  text,
  last_run  timestamptz
);

CREATE TABLE IF NOT EXISTS activity_log (
  id    bigserial PRIMARY KEY,
  type  text NOT NULL DEFAULT 'staff',           -- staff | auto | alert
  text  text NOT NULL,
  at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wa_messages (
  id         bigserial PRIMARY KEY,
  phone      text NOT NULL,
  name       text,
  direction  text NOT NULL,                      -- in | out
  text       text,
  ts         bigint NOT NULL,
  unread     integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS wa_messages_phone_idx ON wa_messages (phone, ts);


-- ───────── WhatsApp automation (added later; every statement is safe to run again) ─────────
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS wa_consent       boolean NOT NULL DEFAULT false;  -- patient ticked "send me WhatsApp updates"
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS confirmed_at     timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS ack_sent_at      timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS team_sent_at     timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS nudge_sent_at    timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS confirm_sent_at  timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancel_sent_at   timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS remind24_sent_at timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS remind2_sent_at  timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS thanks_sent_at   timestamptz;
CREATE INDEX IF NOT EXISTS appointments_phone_idx ON appointments (phone);

ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS appointment_id text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS kind           text;                       -- ack | confirmed | cancelled | remind | thanks | team | nudge | reply | manual
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS status         text;                       -- sent | delivered | read | failed | test
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS wamid          text;                       -- Meta's message id (used for delivery receipts)
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS error          text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS created_at     timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS wa_messages_wamid_idx ON wa_messages (wamid);
CREATE INDEX IF NOT EXISTS wa_messages_appt_idx  ON wa_messages (appointment_id);

-- Numbers that replied STOP: no automatic message is ever sent to them until they reply START.
CREATE TABLE IF NOT EXISTS wa_optout (
  phone  text PRIMARY KEY,                      -- 91XXXXXXXXXX
  at     timestamptz NOT NULL DEFAULT now()
);

-- ───────── appointment emails (one row per email sent; the unique key makes each one go out only once) ─────────
CREATE TABLE IF NOT EXISTS email_log (
  id             bigserial PRIMARY KEY,
  appointment_id text NOT NULL,
  kind           text NOT NULL,
  to_addr        text NOT NULL,
  status         text NOT NULL DEFAULT 'sending',
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (appointment_id, kind, to_addr)
);

-- Which app a chat belongs to: wa (WhatsApp) or ig (Instagram direct messages)
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'wa';
