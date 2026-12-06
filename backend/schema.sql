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
