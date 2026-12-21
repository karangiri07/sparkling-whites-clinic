"""
WhatsApp automation for the clinic (Meta WhatsApp Cloud API).

What runs automatically
  ack        right after a patient requests an appointment       (needs the patient's WhatsApp consent)
  team       tells the clinic team about the new request          (STAFF_WHATSAPP)
  confirmed  when staff mark the appointment Confirmed
  cancelled  when staff mark it Cancelled or Rejected
  remind     24 hours before a Confirmed appointment
  remind2h   2 hours before a Confirmed appointment
  thanks     the day after a visit is marked Completed (off by default)
  nudge      tells staff when a request is still New after 2 hours
  autoreply  answers patients who message the clinic number (menu, timings, cancel, STOP)

Rules built in: only patients who ticked the WhatsApp box are messaged, anyone who replies STOP is never
messaged again, every message is claimed in the database first (so nothing is sent twice), reminders are
only sent between 07:00 and 21:00 IST, and every message and its delivery status is saved.
"""
import os, re, time
from datetime import datetime, timedelta, timezone

import httpx

import db
import emailer
import knowledge

IST = timezone(timedelta(hours=5, minutes=30))
GRAPH = f"https://graph.facebook.com/{os.getenv('GRAPH_VERSION', 'v21.0')}"
WINDOW = (7, 21)  # reminders go out between 07:00 and 21:00 IST
MAX_TRIES = 3

AUTO_DEFAULTS = {
    "ack": {"enabled": True, "template": "Hi {name}, thank you for contacting {clinic}. We received your request for {reason} on {date} at {time} with {doctor}. Our team will confirm your slot shortly. Reply STOP to stop messages."},
    "team": {"enabled": True, "template": "New appointment request: {name} ({phone}) for {reason} on {date} at {time} with {doctor}."},
    "nudge": {"enabled": True, "template": "Reminder: {name} ({phone}) is still waiting for a call-back about {reason}."},
    "confirmed": {"enabled": True, "template": "Hi {name}, your appointment at {clinic} is confirmed for {date} at {time} with {doctor}. Please arrive 10 minutes early. To cancel, reply CANCEL."},
    "cancelled": {"enabled": True, "template": "Hi {name}, your appointment request at {clinic} for {date} at {time} is not going ahead. Please book another time at {site} or call {clinic_phone}."},
    "remind": {"enabled": True, "template": "Hi {name}, a reminder of your appointment at {clinic} on {date} at {time} with {doctor}. Reply CANCEL if you cannot come."},
    "remind2h": {"enabled": True, "template": "Hi {name}, your appointment at {clinic} is today at {time} with {doctor}. See you soon! Reply CANCEL if you cannot come."},
    "thanks": {"enabled": False, "template": "Hi {name}, thank you for visiting {clinic}. We hope you are comfortable. Reply here if you have any questions about your care."},
    "autoreply": {"enabled": True, "template": "Hello! This is {clinic}.\nReply with a number:\n1 - Book an appointment\n2 - Clinic timings and address\n3 - My appointment\n4 - Talk to our team\nReply STOP to stop automatic messages."},
}

# which Meta template (set its name in the environment) is used for each kind; without one, plain text is sent
TEMPLATE_ENV = {"ack": "WA_TPL_ACK", "confirmed": "WA_TPL_CONFIRMED", "cancelled": "WA_TPL_CANCELLED",
                "remind": "WA_TPL_REMINDER", "remind2h": "WA_TPL_REMINDER", "thanks": "WA_TPL_THANKS",
                "team": "WA_TPL_STAFF", "nudge": "WA_TPL_STAFF"}
STAFF_KINDS = ("team", "nudge")


# ───────── settings ─────────
def token(): return os.getenv("WHATSAPP_ACCESS_TOKEN", "")
def phone_id(): return os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
def dry_run(): return os.getenv("WA_DRY_RUN", "") == "1"
def ready(): return bool(token() and phone_id())
def can_send(): return ready() or dry_run()
def clinic_name(): return os.getenv("CLINIC_NAME", "Sparkling Whites")
def site_url(): return os.getenv("SITE_URL") or (os.getenv("ALLOWED_ORIGINS", "").split(",")[0].strip() or "our website")


def mode():
    if dry_run(): return "test"
    if not ready(): return "off"
    return "templates" if any(os.getenv(v) for v in TEMPLATE_ENV.values()) else "text"


def staff_numbers():
    out = []
    for p in os.getenv("STAFF_WHATSAPP", "").split(","):
        d = re.sub(r"\D", "", p)[-10:]
        if re.fullmatch(r"[6-9]\d{9}", d):
            out.append("91" + d)
    return out


def wa_number(phone: str) -> str:
    return "91" + re.sub(r"\D", "", phone or "")[-10:]


def demo_number():
    """WA_DEMO_REDIRECT=10-digit number: send all patient messages there (demo/test number rules)."""
    d = re.sub(r"\D", "", os.getenv("WA_DEMO_REDIRECT", ""))[-10:]
    return "91" + d if re.fullmatch(r"[6-9]\d{9}", d) else ""


def now_ist(): return datetime.now(IST)


def parse_start(d, t):
    """date + '10:30 AM' -> aware datetime in IST (None if unreadable)."""
    try:
        tm = datetime.strptime((t or "").strip(), "%I:%M %p")
        return datetime(d.year, d.month, d.day, tm.hour, tm.minute, tzinfo=IST)
    except Exception:
        return None


# ───────── automations (defaults + what staff changed) ─────────
def get_auto(aid):
    row = db.q("SELECT enabled, template FROM automations WHERE id=%s", (aid,), one=True)
    base = AUTO_DEFAULTS[aid]
    if not row:
        return dict(base)
    return {"enabled": row["enabled"], "template": row["template"] or base["template"]}


def all_autos():
    rows = {r["id"]: r for r in db.q("SELECT * FROM automations")}
    out = {}
    for aid, base in AUTO_DEFAULTS.items():
        r = rows.get(aid)
        last = r["last_run"] if r else None
        out[aid] = {"enabled": r["enabled"] if r else base["enabled"], "template": (r["template"] if r and r["template"] else base["template"]),
                    "lastRun": int((datetime.now(timezone.utc) - last).total_seconds() // 60) if last else None}
    return out


def touch(aid):
    base = AUTO_DEFAULTS[aid]
    db.q("""INSERT INTO automations (id,enabled,template,last_run) VALUES (%s,%s,%s,now())
            ON CONFLICT (id) DO UPDATE SET last_run=now()""", (aid, base["enabled"], base["template"]))


def clinic_settings():
    s = db.q("SELECT value FROM settings WHERE key='clinic'", one=True)
    return (s or {}).get("value", {}) or {}


def context(a):
    s = clinic_settings()
    first = (a["name"] or "").split(" ")[0] or "there"
    return {"name": first, "clinic": clinic_name(), "reason": a["reason"] or "your visit", "phone": a["phone"],
            "date": f"{a['date']:%a, %d %b}", "time": a["time"], "doctor": a["doctor"] or "our dentist",
            "site": site_url(), "clinic_phone": s.get("phoneDisplay") or "the clinic"}


def render(template, ctx):
    out = template
    for k, v in ctx.items():
        out = out.replace("{" + k + "}", str(v))
    return out


# ───────── sending ─────────
def post_meta(payload):
    """One call to Meta. Returns (wamid, error). Kept separate so tests can replace it."""
    try:
        with httpx.Client(timeout=15) as c:
            r = c.post(f"{GRAPH}/{phone_id()}/messages", headers={"Authorization": f"Bearer {token()}"}, json=payload)
        data = r.json() if r.content else {}
    except (httpx.HTTPError, ValueError) as e:
        return None, f"Could not reach Meta: {e}"
    if r.status_code >= 400:
        return None, (data.get("error", {}) or {}).get("message", f"Meta replied {r.status_code}")
    return ((data.get("messages") or [{}])[0].get("id")), None


def is_opted_out(wa):
    return bool(db.q("SELECT 1 FROM wa_optout WHERE phone=%s", (wa,), one=True))


def record(wa, name, text, kind, status, wamid=None, error=None, appt=None):
    db.q("""INSERT INTO wa_messages (phone,name,direction,text,ts,kind,status,wamid,error,appointment_id)
            VALUES (%s,%s,'out',%s,%s,%s,%s,%s,%s,%s)""", (wa, name or wa, text, int(time.time()), kind, status, wamid, error, appt))


def send(to, kind, text, params=None, appt=None, name=None, respect_optout=True):
    """Send one WhatsApp message and save it. Returns (ok, error)."""
    wa = wa_number(to)
    demo = demo_number()
    if demo and kind not in STAFF_KINDS and kind not in ("manual", "reply"):
        wa = demo   # demo mode: every patient message goes to the owner's own phone
    if respect_optout and kind != "manual" and kind not in STAFF_KINDS and is_opted_out(wa):
        return False, "Patient replied STOP"
    if dry_run():
        record(wa, name, text, kind, "test", appt=appt)
        return True, None
    if not ready():
        return False, "WhatsApp is not connected yet"
    tpl = os.getenv(TEMPLATE_ENV.get(kind, ""), "") if kind in TEMPLATE_ENV else ""
    if tpl and params:
        payload = {"messaging_product": "whatsapp", "to": wa, "type": "template",
                   "template": {"name": tpl, "language": {"code": os.getenv("WA_TPL_LANG", "en")},
                                "components": [{"type": "body", "parameters": [{"type": "text", "text": str(p)} for p in params]}]}}
    else:
        payload = {"messaging_product": "whatsapp", "to": wa, "type": "text", "text": {"body": text}}
    wamid, err = post_meta(payload)
    record(wa, name, text, kind, "failed" if err else "sent", wamid, err, appt)
    return (err is None), err


def claim(aid, col):
    """Mark a message as 'being sent' so it can never go out twice. True only for the first caller."""
    return bool(db.q(f"UPDATE appointments SET {col}=now() WHERE id=%s AND {col} IS NULL RETURNING id", (aid,), one=True))


def release(aid, col, kind):
    """A send failed: allow a retry, but give up after MAX_TRIES failures."""
    n = db.q("SELECT count(*) c FROM wa_messages WHERE appointment_id=%s AND kind=%s AND status='failed'", (aid, kind), one=True)["c"]
    if n < MAX_TRIES:
        db.q(f"UPDATE appointments SET {col}=NULL WHERE id=%s", (aid,))


def patient_message(a, auto_id, col, kind, params):
    """Send one automatic message to the patient of appointment `a`. Returns True if sent."""
    au = get_auto(auto_id)
    if not au["enabled"] or not a["wa_consent"] or not can_send():
        return False
    wa = wa_number(a["phone"])
    if is_opted_out(wa) or not claim(a["id"], col):
        return False
    ctx = context(a)
    ok, err = send(a["phone"], kind, render(au["template"], ctx), params, a["id"], a["name"])
    if ok:
        touch(auto_id)
        log("auto", f"WhatsApp {kind_label(auto_id)} sent to {a['name']}")
    else:
        release(a["id"], col, kind)
        log("alert", f"WhatsApp to {a['name']} failed: {err}")
    return ok


def kind_label(auto_id):
    return {"ack": "acknowledgment", "confirmed": "confirmation", "cancelled": "cancellation notice", "remind": "24-hour reminder",
            "remind2h": "2-hour reminder", "thanks": "thank-you"}.get(auto_id, auto_id)


def log(kind, text):
    db.q("INSERT INTO activity_log (type,text) VALUES (%s,%s)", (kind, text[:300]))


def five(ctx): return [ctx["name"], ctx["clinic"], ctx["date"], ctx["time"], ctx["doctor"]]


def get_appt(aid):
    return db.q("SELECT * FROM appointments WHERE id=%s", (aid,), one=True)


# ───────── emails (sent to the patient's email address when they gave one) ─────────
def _mail_body(a, headline, lines):
    s = clinic_settings()
    f = knowledge.facts()
    foot = [x for x in (f["address"], f"Phone: {s.get('phoneDisplay')}" if s.get("phoneDisplay") else "", f"Map: {f['map']}" if f["map"] else "",
                        f"Website: {f['site']}" if f["site"] else "") if x]
    text = "\n".join([f"Hi {(a['name'] or '').split(' ')[0] or 'there'},", "", headline, "", *lines, "", f"Details: {a['reason'] or 'Check-up'} on {a['date']:%A, %d %B %Y} at {a['time']} with {a['doctor'] or 'our dentist'}.",
                      "", clinic_name(), *foot])
    html = "<div style='font-family:Arial,sans-serif;line-height:1.55;color:#173f47'>" + "".join(
        f"<p>{ln}</p>" if ln else "" for ln in text.split("\n")) + "</div>"
    return text, html


def email_patient(a, kind):
    to = (a.get("email") or "").strip()
    if not to or not emailer.can_send():
        return False
    heads = {
        "ack": (f"We received your appointment request - {clinic_name()}", "Thank you for contacting us. We received your appointment request and our team will confirm your slot shortly.", []),
        "confirmed": (f"Your appointment is confirmed - {clinic_name()}", "Your appointment is confirmed.", ["Please arrive 10 minutes early. If you cannot come, reply to this email or call us."]),
        "cancelled": (f"Appointment update - {clinic_name()}", "Your appointment request could not be kept for this time.", [f"Please book another time at {site_url()} or call us."]),
        "remind24": (f"Reminder: your appointment tomorrow - {clinic_name()}", "A reminder of your appointment.", ["If you cannot come, please let us know."]),
        "remind2": (f"Reminder: your appointment today - {clinic_name()}", "Your appointment is in about two hours.", ["See you soon."]),
    }
    subject, head, extra = heads[kind]
    text, html = _mail_body(a, head, extra)
    ok = emailer.send_once(a["id"], kind, to, subject, text, html)
    if ok:
        log("auto", f"Email ({kind}) sent to {a['name']}")
    return ok


def email_staff_new(a):
    to_list = emailer.staff_emails()
    if not to_list or not emailer.can_send():
        return
    body = "\n".join([f"New appointment request at {clinic_name()}", "", f"Name: {a['name']}", f"Phone: {a['phone']}", f"Email: {a['email'] or '-'}",
                      f"Treatment: {a['reason']}", f"Dentist: {a['doctor']}", f"When: {a['date']:%A, %d %B %Y} at {a['time']}",
                      f"Note: {a['message'] or '-'}", f"WhatsApp updates: {'yes' if a['wa_consent'] else 'no, please call'}", "", "Open the dashboard (footer ©) to confirm or call back."])
    for to in to_list:
        emailer.send_once(a["id"], "team", to, f"New appointment request: {a['name']} ({a['date']:%d %b} {a['time']})", body)


def run_email_reminders():
    """Reminder emails for confirmed appointments (same timing rules as WhatsApp, 07:00-21:00 IST)."""
    now = now_ist()
    if not emailer.can_send() or not (WINDOW[0] <= now.hour < WINDOW[1]):
        return 0
    n = 0
    today = now.date()
    for a in db.q("SELECT * FROM appointments WHERE status='confirmed' AND email <> '' AND date BETWEEN %s AND %s", (today, today + timedelta(days=2))):
        start = parse_start(a["date"], a["time"])
        if not start or start <= now:
            continue
        left = start - now
        conf = a["confirmed_at"].astimezone(IST) if a["confirmed_at"] else None
        if timedelta(hours=3) < left <= timedelta(hours=24) and not (conf and conf > start - timedelta(hours=24)):
            n += email_patient(a, "remind24")
        if left <= timedelta(hours=2) and not (conf and conf > start - timedelta(hours=2)):
            n += email_patient(a, "remind2")
    return n


# ───────── events (called right after the website or staff do something) ─────────
def on_created(aid):
    a = get_appt(aid)
    if not a:
        return
    if a["wa_consent"] and get_auto("ack")["enabled"] and not can_send():
        log("alert", f"WhatsApp is not connected: no acknowledgment sent to {a['name']}")
    patient_message(a, "ack", "ack_sent_at", "ack", five(context(a)))
    email_patient(a, "ack")
    email_staff_new(a)
    au = get_auto("team")
    if au["enabled"] and can_send() and staff_numbers() and claim(aid, "team_sent_at"):
        text = render(au["template"], context(a))
        results = [send(n, "team", text, [text], aid, "Clinic team") for n in staff_numbers()]
        if any(ok for ok, _ in results):
            touch("team"); log("auto", f"Team alert sent: new request from {a['name']}")
        else:
            release(aid, "team_sent_at", "team"); log("alert", f"Team alert failed: {results[0][1]}")


def on_status(aid, status):
    a = get_appt(aid)
    if not a:
        return
    if status == "confirmed":
        patient_message(a, "confirmed", "confirm_sent_at", "confirmed", five(context(a)))
        email_patient(a, "confirmed")
    elif status in ("cancelled", "rejected"):
        patient_message(a, "cancelled", "cancel_sent_at", "cancelled", five(context(a)))
        email_patient(a, "cancelled")


# ───────── reminders and follow-ups (run every minute, and from /api/cron/run) ─────────
def run_automations():
    """Send every reminder that is due. Safe to call as often as you like."""
    run_email_reminders()
    if not can_send():
        return {"skipped": "WhatsApp is not connected"}
    now = now_ist()
    today = now.date()
    sent = {"remind": 0, "remind2h": 0, "thanks": 0, "nudge": 0}
    in_window = WINDOW[0] <= now.hour < WINDOW[1]

    if in_window:
        rows = db.q("""SELECT * FROM appointments WHERE status='confirmed' AND wa_consent
                       AND date BETWEEN %s AND %s AND (remind24_sent_at IS NULL OR remind2_sent_at IS NULL)""",
                    (today, today + timedelta(days=2)))
        for a in rows:
            start = parse_start(a["date"], a["time"])
            if not start:
                continue
            left = start - now
            confirmed_at = a["confirmed_at"].astimezone(IST) if a["confirmed_at"] else None
            if left <= timedelta(0):
                continue
            ctx = context(a)
            # 24 hours before (skipped when the booking was confirmed less than 24 hours ahead)
            if a["remind24_sent_at"] is None and left <= timedelta(hours=24):
                if left <= timedelta(hours=3) or (confirmed_at and confirmed_at > start - timedelta(hours=24)):
                    # too close to the visit (the 2-hour reminder covers it) or only just confirmed: no 24-hour reminder
                    db.q("UPDATE appointments SET remind24_sent_at=now() WHERE id=%s", (a["id"],))
                elif patient_message(a, "remind", "remind24_sent_at", "remind", five(ctx)):
                    sent["remind"] += 1
            # 2 hours before (skipped when confirmed less than 2 hours ahead)
            if a["remind2_sent_at"] is None and left <= timedelta(hours=2):
                if confirmed_at and confirmed_at > start - timedelta(hours=2):
                    db.q("UPDATE appointments SET remind2_sent_at=now() WHERE id=%s", (a["id"],))
                elif patient_message(a, "remind2h", "remind2_sent_at", "remind", five(ctx)):
                    sent["remind2h"] += 1

        # thank-you the day after a completed visit
        for a in db.q("""SELECT * FROM appointments WHERE status='completed' AND wa_consent AND thanks_sent_at IS NULL
                         AND date < %s AND date >= %s""", (today, today - timedelta(days=3))):
            ctx = context(a)
            if patient_message(a, "thanks", "thanks_sent_at", "thanks", [ctx["name"], ctx["clinic"]]):
                sent["thanks"] += 1

    # staff nudge: still New after 2 hours
    au = get_auto("nudge")
    if au["enabled"] and staff_numbers():
        for a in db.q("""SELECT * FROM appointments WHERE status='new' AND nudge_sent_at IS NULL
                         AND created_at < now() - interval '2 hours' AND created_at > now() - interval '2 days'"""):
            if claim(a["id"], "nudge_sent_at"):
                text = render(au["template"], context(a))
                if any(ok for ok, _ in [send(n, "nudge", text, [text], a["id"], "Clinic team") for n in staff_numbers()]):
                    sent["nudge"] += 1; touch("nudge"); log("alert", f"Call-back reminder sent to staff for {a['name']}")
                else:
                    release(a["id"], "nudge_sent_at", "nudge")
    return sent


# ───────── messages from patients ─────────
def _norm(text):
    return re.sub(r"[^A-Z0-9 ]", "", (text or "").upper()).strip()


def upcoming(phone10):
    today = now_ist().date()
    rows = db.q("""SELECT * FROM appointments WHERE right(phone,10)=%s AND status IN ('new','called','confirmed') AND date >= %s
                   ORDER BY date""", (phone10, today))
    rows = [r for r in rows if (parse_start(r["date"], r["time"]) or now_ist()) >= now_ist() - timedelta(hours=1)]
    return sorted(rows, key=lambda r: parse_start(r["date"], r["time"]) or now_ist())


def auto_reply(wa, name, text):
    """Work out the answer to a patient's message. Returns text or None."""
    t = _norm(text)
    p10 = wa[-10:]
    if t in ("STOP", "STOP ALL", "UNSUBSCRIBE", "OPT OUT", "OPTOUT"):
        db.q("INSERT INTO wa_optout (phone) VALUES (%s) ON CONFLICT DO NOTHING", (wa,))
        log("auto", f"{name or p10} replied STOP: no more automatic messages")
        return "You will not receive automatic messages from us any more. Reply START if you change your mind."
    if t in ("START", "SUBSCRIBE", "UNSTOP"):
        db.q("DELETE FROM wa_optout WHERE phone=%s", (wa,))
        return f"Thank you. You will get appointment updates and reminders from {clinic_name()} again."
    au = get_auto("autoreply")
    if not au["enabled"]:
        return None
    s = clinic_settings()
    if t in ("CANCEL", "CANCEL APPOINTMENT", "CANCEL BOOKING"):
        nxt = upcoming(p10)
        if not nxt:
            return "We could not find an upcoming appointment for this number. Reply 4 to talk to our team."
        a = nxt[0]
        db.q("UPDATE appointments SET status='cancelled', updated_at=now() WHERE id=%s", (a["id"],))
        log("alert", f"{a['name']} cancelled the appointment on {a['date']:%d %b} {a['time']} by WhatsApp")
        return f"Your appointment on {a['date']:%a, %d %b} at {a['time']} is cancelled. You can book a new time at {site_url()} any time."
    if t in ("1", "BOOK", "BOOKING", "APPOINTMENT", "BOOK APPOINTMENT"):
        return f"You can book online in a minute: {site_url()}\nChoose your dentist, date and time, and we will confirm on WhatsApp."
    if t in ("2", "TIMING", "TIMINGS", "HOURS", "ADDRESS", "LOCATION"):
        parts = [x for x in (s.get("hours"), s.get("addressFull"), f"Call: {s['phoneDisplay']}" if s.get("phoneDisplay") else "") if x]
        return f"{clinic_name()}\n" + ("\n".join(parts) if parts else f"Please see {site_url()} for our timings and address.")
    if t in ("3", "STATUS", "MY APPOINTMENT", "MY BOOKING"):
        nxt = upcoming(p10)[:3]
        if not nxt:
            return "We could not find an upcoming appointment for this number. Reply 1 to book."
        label = {"new": "waiting for confirmation", "called": "waiting for confirmation", "confirmed": "confirmed"}
        return "Your upcoming appointments:\n" + "\n".join(f"- {a['date']:%a, %d %b} at {a['time']} with {a['doctor']} ({label[a['status']]})" for a in nxt)
    if t in ("4", "HUMAN", "STAFF", "TEAM", "HELP"):
        log("alert", f"{name or p10} asked to talk to the team on WhatsApp")
        return "Thank you. Our team has been told and will reply here as soon as possible."
    answered, _photo = knowledge.answer(text)
    if answered:
        return answered
    return render(au["template"], {"clinic": clinic_name(), "site": site_url()})


def on_inbound(wa, name, text):
    """Called for every text message a patient sends. Sends the automatic answer (at most one every 30 seconds)."""
    recent = db.q("SELECT 1 FROM wa_messages WHERE phone=%s AND kind='reply' AND ts > %s", (wa, int(time.time()) - 30), one=True)
    if recent:
        return
    reply = auto_reply(wa, name, text)
    if reply and can_send():
        ok, err = send(wa, "reply", reply, None, None, name, respect_optout=False)
        if ok:
            touch("autoreply")
            photo = knowledge.answer(text)[1] if get_auto("autoreply")["enabled"] else None
            if photo and photo[0] and not dry_run():
                wamid, perr = post_meta({"messaging_product": "whatsapp", "to": wa_number(wa), "type": "image", "image": {"link": photo[0], "caption": photo[1]}})
                record(wa_number(wa), name, f"[photo] {photo[1]}", "reply", "failed" if perr else "sent", wamid, perr)
        else:
            log("alert", f"Auto-reply to {name or wa} failed: {err}")


def on_status_update(wamid, status, error=None):
    """Delivery receipts from Meta: sent / delivered / read / failed."""
    if wamid and status in ("sent", "delivered", "read", "failed"):
        db.q("UPDATE wa_messages SET status=%s, error=COALESCE(%s,error) WHERE wamid=%s", (status, error, wamid))


# ───────── what the dashboard shows ─────────
def messages_for(ids):
    if not ids:
        return {}
    out = {}
    for r in db.q("""SELECT appointment_id, kind, status, error, ts FROM wa_messages
                     WHERE appointment_id = ANY(%s) AND direction='out' AND kind NOT IN ('team','nudge') ORDER BY ts, id""", (list(ids),)):
        out.setdefault(r["appointment_id"], []).append({"kind": r["kind"], "status": r["status"], "error": r["error"], "at": r["ts"] * 1000})
    return out
