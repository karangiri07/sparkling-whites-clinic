"""Appointment emails (plain SMTP: works with Gmail app passwords, Brevo, Zoho, any mail host).

Env: SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS, EMAIL_FROM (defaults to SMTP_USER), STAFF_EMAIL (comma separated),
EMAIL_DRY_RUN=1 saves the emails without sending. Without SMTP_HOST nothing is sent and nothing is claimed."""
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

import db


def ready(): return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_USER") and os.getenv("SMTP_PASS"))
def dry_run(): return os.getenv("EMAIL_DRY_RUN", "") == "1"
def can_send(): return ready() or dry_run()
def staff_emails(): return [e.strip() for e in os.getenv("STAFF_EMAIL", "").split(",") if "@" in e]


def deliver(to, subject, text, html=None):
    """One SMTP call. Returns an error text or None. Kept separate so tests can replace it."""
    msg = EmailMessage()
    sender = os.getenv("EMAIL_FROM") or os.getenv("SMTP_USER")
    msg["From"] = formataddr((os.getenv("CLINIC_NAME", "Sparkling Whites"), sender))
    msg["To"], msg["Subject"] = to, subject
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    try:
        port = int(os.getenv("SMTP_PORT", "587"))
        if port == 465:
            with smtplib.SMTP_SSL(os.getenv("SMTP_HOST"), port, timeout=20, context=ssl.create_default_context()) as s:
                s.login(os.getenv("SMTP_USER"), os.getenv("SMTP_PASS")); s.send_message(msg)
        else:
            with smtplib.SMTP(os.getenv("SMTP_HOST"), port, timeout=20) as s:
                s.starttls(context=ssl.create_default_context()); s.login(os.getenv("SMTP_USER"), os.getenv("SMTP_PASS")); s.send_message(msg)
    except (smtplib.SMTPException, OSError) as e:
        return f"Email failed: {e}"
    return None


def send_once(appt_id, kind, to, subject, text, html=None):
    """Send an email at most once per (appointment, kind). Returns True if sent now."""
    if not can_send() or not to or "@" not in to:
        return False
    row = db.q("INSERT INTO email_log (appointment_id, kind, to_addr, status) VALUES (%s,%s,%s,'sending') ON CONFLICT DO NOTHING RETURNING id",
               (appt_id, kind, to), one=True)
    if not row:
        return False
    err = None if dry_run() else deliver(to, subject, text, html)
    db.q("UPDATE email_log SET status=%s, error=%s WHERE id=%s", ("test" if (dry_run() and not err) else ("failed" if err else "sent"), err, row["id"]))
    return err is None


def emails_for(ids):
    if not ids:
        return {}
    out = {}
    for r in db.q("SELECT appointment_id, kind, status, error FROM email_log WHERE appointment_id = ANY(%s) ORDER BY id", (list(ids),)):
        out.setdefault(r["appointment_id"], []).append({"kind": r["kind"], "status": r["status"], "error": r["error"]})
    return out
