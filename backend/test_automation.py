"""
End-to-end check of the booking + WhatsApp automation, with a pretend Meta (nothing is really sent).

  createdb sparkling_test
  DATABASE_URL=postgresql://postgres@localhost/sparkling_test python -m pytest -q test_automation.py
"""
import os
import time
from datetime import datetime, timedelta

os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:55432/sparkling_auto")
os.environ.update(WHATSAPP_ACCESS_TOKEN="test-token", WHATSAPP_PHONE_NUMBER_ID="123", AUTOMATION_LOOP="0",
                  CRON_SECRET="cron-secret", STAFF_WHATSAPP="9876500001", CLINIC_NAME="Sparkling Whites",
                  SITE_URL="https://clinic.example", ADMIN_PASSWORD="", ADMIN_API_KEY="")
for k in ("WA_TPL_ACK", "WA_TPL_CONFIRMED", "WA_TPL_CANCELLED", "WA_TPL_REMINDER", "WA_TPL_THANKS", "WA_TPL_STAFF", "WA_DRY_RUN"):
    os.environ.pop(k, None)

import pytest
from fastapi.testclient import TestClient

import automation
import emailer
import instagram
import db
import main

SENT = []          # every payload that "went to Meta"
FAIL = {"on": False}


def fake_meta(payload):
    if FAIL["on"]:
        return None, "Meta said no"
    SENT.append(payload)
    return f"wamid.{len(SENT)}", None


@pytest.fixture(scope="module")
def client():
    automation.post_meta = fake_meta
    with TestClient(main.app) as c:
        yield c


@pytest.fixture(autouse=True)
def clean(client):
    SENT.clear(); FAIL["on"] = False; main._hits.clear()
    for k in ("WA_TPL_ACK", "WA_TPL_CONFIRMED", "WA_TPL_REMINDER"):
        os.environ.pop(k, None)
    for t in ("wa_messages", "wa_optout", "appointments", "automations", "activity_log"):
        db.q(f"DELETE FROM {t}")
    yield


def book(c, consent=True, phone="9876543210", hour="10:00 AM", name="Rahul Sharma", day=None):
    d = day or next(datetime.now() + timedelta(days=i) for i in range(1, 15) if (datetime.now() + timedelta(days=i)).weekday() in (0, 1, 2, 3, 4))
    r = c.post("/api/public/appointments", json={"name": name, "phone": phone, "doctorId": "dr-1", "reason": "Check-up",
                                                  "date": d.strftime("%Y-%m-%d"), "time": hour, "waConsent": consent})
    assert r.status_code == 200, r.text
    return r.json()


def texts(to=None):
    return [m["text"]["body"] if m["type"] == "text" else m["template"] for m in SENT if to is None or m["to"] == to]


def set_when(aid, start_ist, confirmed_at):
    """Move an appointment to `start_ist` (IST) and pretend it was confirmed at `confirmed_at`."""
    db.q("UPDATE appointments SET date=%s, time=%s, status='confirmed', confirmed_at=%s, doctor_id=%s WHERE id=%s",
         (start_ist.date(), start_ist.strftime("%I:%M %p"), confirmed_at, f"dr-x-{aid}", aid))


def freeze(monkeypatch, when):
    monkeypatch.setattr(automation, "now_ist", lambda: when)


# ───────── booking saves data and acknowledges ─────────
def test_booking_is_saved_and_acknowledged(client):
    a = book(client)
    row = db.q("SELECT * FROM appointments WHERE id=%s", (a["id"],), one=True)
    assert row["name"] == "Rahul Sharma" and row["wa_consent"] is True and row["status"] == "new"
    patient = texts("919876543210")
    assert len(patient) == 1 and "received your request" in patient[0] and "Rahul" in patient[0]
    assert len(texts("919876500001")) == 1, "the clinic team is alerted too"
    assert db.q("SELECT ack_sent_at FROM appointments WHERE id=%s", (a["id"],), one=True)["ack_sent_at"]
    msgs = db.q("SELECT kind,status FROM wa_messages WHERE appointment_id=%s ORDER BY id", (a["id"],))
    assert [m["kind"] for m in msgs] == ["ack", "team"] and all(m["status"] == "sent" for m in msgs)


def test_no_whatsapp_without_consent(client):
    book(client, consent=False)
    assert texts("919876543210") == []


def test_double_booking_is_blocked(client):
    a = book(client)
    r = client.post("/api/public/appointments", json={"name": "Other", "phone": "9876543211", "doctorId": "dr-1", "reason": "x",
                                                      "date": a["date"], "time": a["time"], "waConsent": True})
    assert r.status_code == 409


# ───────── staff actions ─────────
def test_confirm_and_cancel_messages_go_out_once(client):
    a = book(client)
    SENT.clear()
    assert client.patch(f"/api/admin/appointments/{a['id']}", json={"status": "confirmed"}).status_code == 200
    out = texts("919876543210")
    assert len(out) == 1 and "is confirmed" in out[0]
    client.patch(f"/api/admin/appointments/{a['id']}", json={"status": "called"})
    client.patch(f"/api/admin/appointments/{a['id']}", json={"status": "confirmed"})
    assert len(texts("919876543210")) == 1, "a second Confirmed must not send a second message"
    client.patch(f"/api/admin/appointments/{a['id']}", json={"status": "cancelled"})
    assert any("not going ahead" in t for t in texts("919876543210"))


def test_switched_off_automation_sends_nothing(client):
    client.put("/api/admin/automations/ack", json={"enabled": False, "template": ""})
    book(client)
    assert texts("919876543210") == []


def test_edited_message_is_used(client):
    client.put("/api/admin/automations/ack", json={"enabled": True, "template": "Namaste {name}, {doctor} will see you on {date} at {time}."})
    book(client, hour="11:00 AM")
    assert texts("919876543210")[0].startswith("Namaste Rahul, Dr.")


# ───────── reminders ─────────
def test_24h_and_2h_reminders(client, monkeypatch):
    a = book(client)
    SENT.clear()
    now = datetime(2030, 1, 8, 12, 0, tzinfo=automation.IST)
    freeze(monkeypatch, now)
    set_when(a["id"], now + timedelta(hours=20), now - timedelta(days=3))   # tomorrow 08:00
    r = automation.run_automations()
    assert r["remind"] == 1 and "reminder of your appointment" in texts("919876543210")[0]
    assert automation.run_automations()["remind"] == 0, "no second 24h reminder"
    freeze(monkeypatch, now + timedelta(hours=18, minutes=30))   # tomorrow 06:30, before the allowed hours
    assert automation.run_automations()["remind2h"] == 0
    freeze(monkeypatch, now + timedelta(hours=19, minutes=30))   # 07:30, 30 minutes before
    assert automation.run_automations()["remind2h"] == 1
    assert "is today at" in texts("919876543210")[-1]
    assert automation.run_automations()["remind2h"] == 0


def test_reminders_are_not_sent_at_night(client, monkeypatch):
    a = book(client)
    SENT.clear()
    now = datetime(2030, 1, 8, 23, 0, tzinfo=automation.IST)
    freeze(monkeypatch, now)
    set_when(a["id"], now + timedelta(hours=14), now - timedelta(days=3))   # 13:00 next day
    assert automation.run_automations()["remind"] == 0
    freeze(monkeypatch, now + timedelta(hours=8))                # 07:00 next day, 6 hours before
    assert automation.run_automations()["remind"] == 1


def test_late_confirmation_skips_the_24h_reminder(client, monkeypatch):
    a = book(client)
    SENT.clear()
    now = datetime(2030, 1, 8, 12, 0, tzinfo=automation.IST)
    freeze(monkeypatch, now)
    set_when(a["id"], now + timedelta(hours=5), now - timedelta(minutes=1))
    assert automation.run_automations() == {"remind": 0, "remind2h": 0, "thanks": 0, "nudge": 0}
    freeze(monkeypatch, now + timedelta(hours=3, minutes=30))
    assert automation.run_automations()["remind2h"] == 1


def test_no_reminder_for_cancelled_or_without_consent(client, monkeypatch):
    a = book(client, consent=False)
    b = book(client, hour="10:30 AM", phone="9876543212")
    SENT.clear()
    now = datetime(2030, 1, 8, 12, 0, tzinfo=automation.IST)
    freeze(monkeypatch, now)
    set_when(a["id"], now + timedelta(hours=20), now - timedelta(days=3)); set_when(b["id"], now + timedelta(hours=20), now - timedelta(days=3))
    db.q("UPDATE appointments SET status='cancelled' WHERE id=%s", (b["id"],))
    assert automation.run_automations()["remind"] == 0


def test_thank_you_is_off_by_default_and_works_when_on(client, monkeypatch):
    a = book(client)
    SENT.clear()
    now = datetime(2030, 1, 8, 12, 0, tzinfo=automation.IST)
    freeze(monkeypatch, now)
    db.q("UPDATE appointments SET status='completed', date=%s WHERE id=%s", (now.date() - timedelta(days=1), a["id"]))
    assert automation.run_automations()["thanks"] == 0
    client.put("/api/admin/automations/thanks", json={"enabled": True, "template": ""})
    assert automation.run_automations()["thanks"] == 1 and "thank you for visiting" in texts("919876543210")[0]


def test_staff_nudge(client, monkeypatch):
    a = book(client)
    SENT.clear()
    db.q("UPDATE appointments SET created_at=now()-interval '3 hours' WHERE id=%s", (a["id"],))
    assert automation.run_automations()["nudge"] == 1
    assert "still waiting for a call-back" in texts("919876500001")[0]
    assert automation.run_automations()["nudge"] == 0


# ───────── failures, retries, templates ─────────
def test_failed_send_is_retried_then_given_up(client, monkeypatch):
    FAIL["on"] = True
    a = book(client)
    assert db.q("SELECT ack_sent_at FROM appointments WHERE id=%s", (a["id"],), one=True)["ack_sent_at"] is None
    FAIL["on"] = False
    assert db.q("SELECT count(*) c FROM wa_messages WHERE status='failed'", one=True)["c"] >= 1
    # three failures in a row: stop trying
    db.q("DELETE FROM wa_messages")
    for _ in range(3):
        FAIL["on"] = True
        automation.on_created(a["id"])
    automation.on_created(a["id"]); FAIL["on"] = False
    assert db.q("SELECT ack_sent_at FROM appointments WHERE id=%s", (a["id"],), one=True)["ack_sent_at"] is not None


def test_meta_templates_are_used_when_configured(client):
    os.environ["WA_TPL_ACK"] = "appointment_received"
    book(client)
    p = next(m for m in SENT if m["to"] == "919876543210")
    assert p["type"] == "template" and p["template"]["name"] == "appointment_received"
    params = [x["text"] for x in p["template"]["components"][0]["parameters"]]
    assert params[0] == "Rahul" and params[1] == "Sparkling Whites" and len(params) == 5


def test_nothing_is_sent_or_claimed_when_whatsapp_is_not_connected(client, monkeypatch):
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "")
    a = book(client)
    assert SENT == []
    assert db.q("SELECT ack_sent_at FROM appointments WHERE id=%s", (a["id"],), one=True)["ack_sent_at"] is None
    assert automation.run_automations() == {"skipped": "WhatsApp is not connected"}


def test_test_mode_saves_messages_without_calling_meta(client, monkeypatch):
    monkeypatch.setenv("WA_DRY_RUN", "1"); monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "")
    a = book(client)
    assert SENT == []
    assert db.q("SELECT status FROM wa_messages WHERE kind='ack'", one=True)["status"] == "test"


# ───────── messages from patients ─────────
def hook(client, text, frm="919876543210", mid="in1"):
    body = {"entry": [{"changes": [{"value": {"contacts": [{"wa_id": frm, "profile": {"name": "Rahul"}}],
            "messages": [{"from": frm, "id": mid, "timestamp": "1900000000", "type": "text", "text": {"body": text}}]}}]}]}
    r = client.post("/webhook/whatsapp", json=body)
    assert r.status_code == 200
    db.q("UPDATE wa_messages SET ts=ts-100 WHERE kind='reply'")      # let the next auto-reply through (30 s guard)


def test_menu_and_keywords(client):
    a = book(client)
    SENT.clear()
    hook(client, "Hi")
    assert "Reply with a number" in texts("919876543210")[-1]
    hook(client, "1", mid="in2")
    assert "https://clinic.example" in texts("919876543210")[-1]
    client.put("/api/admin/settings", json={"hours": "Mon-Sat 10 am - 8 pm", "addressFull": "Virar West", "phoneDisplay": "+91 98765 00000"})
    hook(client, "timings", mid="in3")
    assert "Virar West" in texts("919876543210")[-1] and "Mon-Sat" in texts("919876543210")[-1]
    hook(client, "3", mid="in4")
    assert "Your upcoming appointments" in texts("919876543210")[-1]
    hook(client, "4", mid="in5")
    assert "team has been told" in texts("919876543210")[-1]


def test_cancel_by_whatsapp(client):
    a = book(client)
    SENT.clear()
    hook(client, "CANCEL")
    assert db.q("SELECT status FROM appointments WHERE id=%s", (a["id"],), one=True)["status"] == "cancelled"
    assert "is cancelled" in texts("919876543210")[-1]
    hook(client, "cancel", mid="in2")
    assert "could not find" in texts("919876543210")[-1]


def test_stop_and_start(client, monkeypatch):
    a = book(client)
    hook(client, "STOP")
    assert db.q("SELECT 1 FROM wa_optout WHERE phone='919876543210'", one=True)
    SENT.clear()
    client.patch(f"/api/admin/appointments/{a['id']}", json={"status": "confirmed"})
    assert texts("919876543210") == [], "no automatic message after STOP"
    hook(client, "START", mid="in2")
    assert not db.q("SELECT 1 FROM wa_optout WHERE phone='919876543210'", one=True)


def test_replies_are_rate_limited(client):
    book(client); SENT.clear()
    body = lambda i: {"entry": [{"changes": [{"value": {"messages": [{"from": "919876543210", "id": f"x{i}", "timestamp": "1900000000", "type": "text", "text": {"body": "hi"}}]}}]}]}
    for i in range(3):
        client.post("/webhook/whatsapp", json=body(i))
    assert len([t for t in texts("919876543210") if "Reply with a number" in t]) == 1


def test_delivery_receipts_update_status(client):
    a = book(client)
    wamid = db.q("SELECT wamid FROM wa_messages WHERE kind='ack'", one=True)["wamid"]
    client.post("/webhook/whatsapp", json={"entry": [{"changes": [{"value": {"statuses": [{"id": wamid, "status": "read"}]}}]}]})
    assert db.q("SELECT status FROM wa_messages WHERE wamid=%s", (wamid,), one=True)["status"] == "read"
    st = client.get("/api/admin/state").json()
    me = next(x for x in st["appointments"] if x["id"] == a["id"])
    assert me["waConsent"] is True and me["messages"][0]["status"] == "read"
    assert st["automations"]["remind"]["enabled"] is True and st["whatsapp"]["mode"] == "text"


# ───────── cron, export, security ─────────
def test_cron_endpoint(client, monkeypatch):
    assert client.get("/api/cron/run?key=wrong").status_code == 403
    assert client.get("/api/cron/run?key=cron-secret").json()["ok"] is True
    monkeypatch.delenv("CRON_SECRET")
    assert client.get("/api/cron/run?key=cron-secret").status_code == 404


def test_csv_export_and_formula_safety(client):
    book(client, name="=HYPERLINK(\"http://x\")")
    r = client.get("/api/admin/export/appointments.csv")
    assert r.status_code == 200 and "text/csv" in r.headers["content-type"]
    body = r.content.decode("utf-8-sig")
    assert body.startswith("Request ID,Patient ID,Name") and "'=HYPERLINK" in body and "Yes" in body
    p = client.post("/api/public/patients", json={"name": "Asha", "phone": "9876543299"}).json()
    assert p["id"] in client.get("/api/admin/export/patients.csv").text


def test_exports_need_login_when_a_password_is_set(client, monkeypatch):
    monkeypatch.setattr(main, "PROTECTED", True)
    assert client.get("/api/admin/export/appointments.csv").status_code == 401
    assert client.get("/api/admin/state").status_code == 401
    assert client.post("/api/whatsapp/send", json={"to": "919876543210", "text": "x"}).status_code == 401


def test_chat_list_shows_messages_with_status_and_clears_unread(client):
    a = book(client)
    # the patient writes back
    db.q("INSERT INTO wa_messages (phone,name,direction,text,ts,unread,kind) VALUES ('919876543210','Rahul Sharma','in','Hello',%s,1,'in')", (time.time(),))
    chats = client.get("/api/whatsapp/conversations").json()["conversations"]
    c = next(x for x in chats if x["id"] == "919876543210")
    assert c["name"] == "Rahul Sharma" and c["unread"] == 1 and c["handled"] == "staff"
    kinds = [m[4] for m in c["msgs"]]
    assert kinds[0] == "ack" and kinds[-1] == "in" and c["msgs"][0][3] == "sent"
    assert client.post("/api/whatsapp/read", json={"to": "9876543210", "text": ""}).status_code == 200
    c2 = next(x for x in client.get("/api/whatsapp/conversations").json()["conversations"] if x["id"] == "919876543210")
    assert c2["unread"] == 0


# ───────── email + clinic knowledge ─────────
MAILS = []


@pytest.fixture
def mail(monkeypatch):
    MAILS.clear()
    monkeypatch.setenv("SMTP_HOST", "smtp.test"); monkeypatch.setenv("SMTP_USER", "clinic@test"); monkeypatch.setenv("SMTP_PASS", "x")
    monkeypatch.setenv("STAFF_EMAIL", "doc@test")
    monkeypatch.setattr(emailer, "deliver", lambda to, subject, text, html=None: MAILS.append((to, subject, text)) or None)
    db.q("DELETE FROM email_log")


def book_email(c, **kw):
    d = next(datetime.now() + timedelta(days=i) for i in range(1, 15) if (datetime.now() + timedelta(days=i)).weekday() in (0, 1, 2, 3, 4))
    r = c.post("/api/public/appointments", json={"name": "Rahul Sharma", "phone": "9876543210", "email": "rahul@x.com", "doctorId": "dr-1", "reason": "Check-up",
                                                  "date": d.strftime("%Y-%m-%d"), "time": "10:00 AM", "waConsent": kw.get("consent", True)})
    assert r.status_code == 200, r.text
    return r.json()


def test_emails_go_out_once_even_without_whatsapp_consent(client, mail):
    a = book_email(client, consent=False)
    to_patient = [m for m in MAILS if m[0] == "rahul@x.com"]
    assert len(to_patient) == 1 and "received your appointment request" in to_patient[0][2]
    assert len([m for m in MAILS if m[0] == "doc@test"]) == 1, "clinic is emailed about the new request"
    client.patch(f"/api/admin/appointments/{a["id"]}", json={"status": "confirmed"})
    client.patch(f"/api/admin/appointments/{a["id"]}", json={"status": "confirmed"})
    assert len([m for m in MAILS if m[0] == "rahul@x.com" and "confirmed" in m[1].lower()]) == 1
    st = client.get("/api/admin/state").json()
    assert [e["kind"] for e in next(x for x in st["appointments"] if x["id"] == a["id"])["emails"]] == ["ack", "confirmed"]


def test_no_email_without_smtp(client, monkeypatch):
    for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASS"):
        monkeypatch.delenv(k, raising=False)
    db.q("DELETE FROM email_log")
    book_email(client)
    assert db.q("SELECT count(*) n FROM email_log", one=True)["n"] == 0


def test_assistant_answers_from_clinic_details(client):
    db.q("INSERT INTO settings (key,value) VALUES ('clinic',%s) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",
         (main.Jsonb({"addressFull": "Shop 26, Global City, Virar", "hours": "Mon-Sat 10-8", "phoneDisplay": "+91 99999 00000", "email": "hi@clinic.test", "mapUrl": "https://maps.test/x"}),))
    import knowledge
    assert "Shop 26, Global City" in knowledge.answer("clinic kahan hai? address batao")[0] and "https://maps.test/x" in knowledge.answer("location")[0]
    assert "Mon-Sat 10-8" in knowledge.answer("what are your timings")[0]
    assert "hi@clinic.test" in knowledge.answer("email id?")[0]
    assert "Dr." in knowledge.answer("which doctors do you have")[0]
    assert "examination" in knowledge.answer("implant ka price kitna hai")[0] and "₹" not in knowledge.answer("fees")[0]
    assert "call us now" in knowledge.answer("bahut dard ho raha hai")[0]
    assert knowledge.answer("asdf qwer")[0] is None


def test_assistant_test_endpoint_answers_on_whatsapp(client):
    r = client.post("/api/admin/assistant-test", json={"phone": "9876543210", "text": "timings kya hai?"})
    assert r.status_code == 200
    assert any("hours" in t.lower() or "see our website" in t.lower() for t in texts("919876543210"))
    r = client.post("/api/admin/assistant-test", json={"phone": "12345", "text": "hi"})
    assert r.status_code == 422


# ───────── Instagram ─────────
IGSENT = []


@pytest.fixture
def ig(monkeypatch):
    IGSENT.clear()
    monkeypatch.setenv("IG_ACCESS_TOKEN", "t"); monkeypatch.setenv("IG_ACCOUNT_ID", "555")
    monkeypatch.setattr(instagram, "post_meta", lambda payload: IGSENT.append(payload) or ("m1", None))
    monkeypatch.setattr(instagram, "profile", lambda igsid: "Asha Patil")
    db.q("DELETE FROM wa_messages WHERE channel='ig'")


def ig_event(text, sender="777", echo=False):
    return {"object": "instagram", "entry": [{"id": "555", "messaging": [{"sender": {"id": sender}, "recipient": {"id": "555"},
            "message": {"mid": "mid1", "text": text, **({"is_echo": True} if echo else {})}}]}]}


def test_instagram_dm_is_stored_and_answered(client, ig):
    r = client.post("/webhook/instagram", json=ig_event("clinic ka address kya hai?"))
    assert r.status_code == 200
    assert len(IGSENT) == 1 and IGSENT[0]["recipient"]["id"] == "777"
    chats = client.get("/api/whatsapp/conversations").json()["conversations"]
    c = next(x for x in chats if x["id"] == "ig:777")
    assert c["channel"] == "ig" and c["name"] == "Asha Patil" and c["unread"] == 1
    assert [m[0] for m in c["msgs"]] == ["in", "out"]


def test_instagram_echo_and_own_messages_ignored(client, ig):
    client.post("/webhook/instagram", json=ig_event("hello", echo=True))
    client.post("/webhook/instagram", json=ig_event("hello", sender="555"))
    assert IGSENT == [] and db.q("SELECT count(*) n FROM wa_messages WHERE channel='ig'", one=True)["n"] == 0


def test_staff_can_reply_on_instagram_and_clear_unread(client, ig):
    client.post("/webhook/instagram", json=ig_event("hi"))
    IGSENT.clear()
    assert client.post("/api/whatsapp/send", json={"to": "ig:777", "text": "Thank you!"}).status_code == 200
    assert IGSENT[0]["message"]["text"] == "Thank you!"
    assert client.post("/api/whatsapp/read", json={"to": "ig:777", "text": ""}).status_code == 200
    c = next(x for x in client.get("/api/whatsapp/conversations").json()["conversations"] if x["id"] == "ig:777")
    assert c["unread"] == 0


def test_instagram_webhook_verify(client, monkeypatch):
    monkeypatch.setattr(main, "VERIFY", "tok")
    assert client.get("/webhook/instagram?hub.mode=subscribe&hub.verify_token=tok&hub.challenge=42").text == "42"
    assert client.get("/webhook/instagram?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=42").status_code == 403


def test_demo_redirect_sends_patient_messages_to_owner_number(client, monkeypatch):
    monkeypatch.setenv("WA_DEMO_REDIRECT", "7841942934")
    a = book(client, phone="9000000001")
    assert len(texts("917841942934")) == 1 and "received your request" in texts("917841942934")[0]
    assert texts("919000000001") == []
    assert len(texts("919876500001")) == 1, "team alert still goes to staff"
