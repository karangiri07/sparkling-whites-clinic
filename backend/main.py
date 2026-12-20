"""
Sparkling Whites backend: FastAPI + PostgreSQL + Meta WhatsApp Cloud API.

  pip install -r requirements.txt
  cp .env.example .env          # fill in DATABASE_URL, ADMIN_API_KEY, (WhatsApp values later)
  uvicorn main:app --reload --port 8000

Tables are created automatically on startup (schema.sql). Secrets live only in .env.
Public endpoints (used by the website): /api/public/*       Staff endpoints (x-admin-key): /api/admin/*
"""
import asyncio, base64, csv, hashlib, hmac, io, json, os, random, re, string, time
from collections import defaultdict, deque
from datetime import date as Date, datetime, timezone
from typing import List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, Response
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

load_dotenv()
import automation  # noqa: E402
import emailer  # noqa: E402
import instagram  # noqa: E402
import db  # noqa: E402  (after load_dotenv so DATABASE_URL is read)

TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN", "")
PHONE_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
VERIFY = os.getenv("WHATSAPP_VERIFY_TOKEN", "")
APP_SECRET = os.getenv("META_APP_SECRET", "")
ADMIN_KEY = os.getenv("ADMIN_API_KEY", "")            # optional service key (n8n / scripts)
ADMIN_USER = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")      # the dashboard password: set a long one in Render
PROTECTED = bool(ADMIN_PASSWORD or ADMIN_KEY)          # no password set -> open dashboard (for demos)
SESSION_SECRET = os.getenv("SESSION_SECRET") or hashlib.sha256(f"sw|{ADMIN_PASSWORD}|{ADMIN_KEY}".encode()).hexdigest()
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "12"))
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
N8N_URL = os.getenv("N8N_WEBHOOK_URL", "")
GRAPH = f"https://graph.facebook.com/{os.getenv('GRAPH_VERSION', 'v21.0')}"
LIVE = ("new", "called", "confirmed")  # statuses that hold a time slot

app = FastAPI(title="Sparkling Whites API")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["*"], allow_headers=["*"])


async def _automation_loop():
    """Every minute: send the reminders that are due (24 h and 2 h before, thank-yous, staff nudges)."""
    while True:
        await asyncio.sleep(60)
        try:
            await run_in_threadpool(automation.run_automations)
        except Exception as e:  # never let the loop die
            print("automation loop error:", e)


@app.on_event("startup")
async def startup():
    await run_in_threadpool(db.init)
    if os.getenv("AUTOMATION_LOOP", "1") != "0":
        app.state.loop = asyncio.create_task(_automation_loop())


@app.on_event("shutdown")
async def shutdown():
    t = getattr(app.state, "loop", None)
    if t:
        t.cancel()
    db.pool.close()


# ───────── helpers ─────────
def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def make_token(user: str) -> str:
    body = _b64(json.dumps({"u": user, "exp": int(time.time()) + SESSION_HOURS * 3600}).encode())
    sig = _b64(hmac.new(SESSION_SECRET.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def check_token(token: str) -> bool:
    try:
        body, sig = token.split(".", 1)
        want = _b64(hmac.new(SESSION_SECRET.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, want):
            return False
        pad = "=" * (-len(body) % 4)
        return json.loads(base64.urlsafe_b64decode(body + pad))["exp"] > time.time()
    except Exception:
        return False


def admin(authorization: Optional[str] = Header(None), x_admin_key: Optional[str] = Header(None)):
    """Staff only: a signed login token (Authorization: Bearer …) or the optional service key (x-admin-key).
    If neither ADMIN_PASSWORD nor ADMIN_API_KEY is set, the dashboard is OPEN (demo / showing the project)."""
    if not PROTECTED:
        return
    if authorization and authorization.lower().startswith("bearer ") and check_token(authorization[7:].strip()):
        return
    if ADMIN_KEY and x_admin_key and hmac.compare_digest(x_admin_key, ADMIN_KEY):
        return
    raise HTTPException(401, "Please sign in again.")


_hits = defaultdict(deque)


def limit(request: Request, bucket: str, n: int = 12, per: int = 60):
    """Tiny per-IP rate limit for public forms (use a proxy/WAF limiter in production)."""
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()
    dq = _hits[(bucket, ip)]
    now = time.time()
    while dq and now - dq[0] > per:
        dq.popleft()
    if len(dq) >= n:
        raise HTTPException(429, "Too many requests. Please wait a minute and try again.")
    dq.append(now)


def rid(prefix: str, n: int = 5):
    return f"{prefix}-{''.join(random.choices(string.ascii_uppercase + string.digits, k=n))}"


def ms(dt):
    return int(dt.timestamp() * 1000) if dt else None


def appt_out(r):
    return {"id": r["id"], "patientId": r["patient_id"], "name": r["name"], "phone": r["phone"], "email": r["email"] or "",
            "role": r["role"] or "", "doctorId": r["doctor_id"], "doctor": r["doctor"] or "", "specialty": r["specialty"] or "",
            "reason": r["reason"] or "", "date": r["date"].isoformat(), "time": r["time"], "message": r["message"] or "",
            "status": r["status"], "waConsent": r.get("wa_consent", False), "receivedAt": ms(r["created_at"]), "createdAt": ms(r["created_at"])}


def doctor_out(r):
    return {**r["data"], "id": r["id"], "active": r["active"]}


def clean_phone(p: str):
    d = re.sub(r"\D", "", p or "")[-10:]
    if not re.fullmatch(r"[6-9]\d{9}", d):
        raise HTTPException(422, "Enter a valid 10-digit Indian mobile number.")
    return d


def to_min(t):
    h, m = (t or "0:0").split(":")
    return int(h) * 60 + int(m)


def slot_list(d):
    step = max(10, int(d.get("slotMins") or 30))
    out = []
    m = to_min(d.get("start", "10:00"))
    while m + step <= to_min(d.get("end", "19:30")):
        skip = d.get("breakStart") and d.get("breakEnd") and m < to_min(d["breakEnd"]) and m + step > to_min(d["breakStart"])
        if not skip:
            h = m // 60
            out.append(f"{((h + 11) % 12) + 1:02d}:{m % 60:02d} {'PM' if h >= 12 else 'AM'}")
        m += step
    return out


# ───────── public (website) ─────────
@app.get("/api/public/bootstrap")
def bootstrap():
    """Doctors, timings and clinic details the website shows."""
    docs = [doctor_out(r) for r in db.q("SELECT * FROM doctors WHERE active ORDER BY position, id")]
    s = db.q("SELECT value FROM settings WHERE key='clinic'", one=True)
    return {"doctors": docs, "settings": (s or {}).get("value", {})}


@app.get("/api/public/taken")
def taken(doctor_id: str, date: Date):
    rows = db.q("SELECT time FROM appointments WHERE doctor_id=%s AND date=%s AND status = ANY(%s)", (doctor_id, date, list(LIVE)))
    return {"taken": [r["time"] for r in rows]}


class PatientIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    guardianName: str = ""
    phone: str
    email: str = ""
    dob: str = ""
    gender: str = ""
    address: str = ""
    role: str = "Patient"


@app.post("/api/public/patients")
def create_patient(p: PatientIn, request: Request):
    limit(request, "patients")
    phone = clean_phone(p.phone)
    for _ in range(8):
        pid = f"SWP-{datetime.now().year}-{rid('', 5)[1:]}"
        try:
            db.q("""INSERT INTO patients (id,name,guardian_name,phone,email,dob,gender,address,role) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                 (pid, p.name.strip(), p.guardianName.strip(), phone, p.email, p.dob, p.gender, p.address, p.role))
            return {"id": pid, "name": p.name.strip(), "phone": phone, "email": p.email, "dob": p.dob, "gender": p.gender,
                    "address": p.address, "role": p.role, "guardianName": p.guardianName}
        except UniqueViolation:
            continue
    raise HTTPException(500, "Could not create a Patient ID. Try again.")


@app.get("/api/public/patients/{pid}")
def get_patient(pid: str, request: Request):
    limit(request, "lookup", n=20)  # the Patient ID acts like a password: slow down guessing
    r = db.q("SELECT * FROM patients WHERE lower(id)=lower(%s)", (pid.strip(),), one=True)
    if not r:
        raise HTTPException(404, "Patient ID not found.")
    return {"id": r["id"], "name": r["name"], "phone": r["phone"], "email": r["email"] or "", "dob": r["dob"] or "",
            "gender": r["gender"] or "", "address": r["address"] or "", "role": r["role"] or "", "guardianName": r["guardian_name"] or ""}


class AppointmentIn(BaseModel):
    patientId: Optional[str] = None
    name: str = Field(min_length=1, max_length=120)
    phone: str
    email: str = ""
    role: str = "Patient"
    doctorId: str
    reason: str = ""
    date: Date
    time: str
    message: str = Field("", max_length=1000)
    waConsent: bool = False   # the patient ticked "send me appointment updates on WhatsApp"


@app.post("/api/public/appointments")
def create_appointment(a: AppointmentIn, request: Request, tasks: BackgroundTasks):
    limit(request, "appointments", n=8)
    phone = clean_phone(a.phone)
    d = db.q("SELECT * FROM doctors WHERE id=%s AND active", (a.doctorId,), one=True)
    if not d:
        raise HTTPException(422, "This dentist is not available for booking.")
    dd = d["data"]
    if a.date < automation.now_ist().date():
        raise HTTPException(422, "Choose a date from today onwards.")
    if int(a.date.strftime("%w")) not in dd.get("days", []):
        raise HTTPException(422, "The selected dentist is not available on this day.")
    if a.time not in slot_list(dd):
        raise HTTPException(422, "That time is not one of this dentist's slots.")
    aid = rid("APT", 8)
    try:
        r = db.q("""INSERT INTO appointments (id,patient_id,doctor_id,doctor,specialty,name,phone,email,role,reason,date,time,message,wa_consent)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
                 (aid, a.patientId or None, d["id"], dd.get("name"), dd.get("specialty"), a.name.strip(), phone, a.email, a.role,
                  a.reason, a.date, a.time, a.message, a.waConsent), one=True)
    except UniqueViolation:
        raise HTTPException(409, "This slot was just taken. Please choose another time.")
    db.q("INSERT INTO activity_log (type,text) VALUES ('auto',%s)", (f"New request from {a.name.strip()}",))
    tasks.add_task(automation.on_created, aid)      # acknowledgment to the patient + alert to the team
    return appt_out(r)


class DoctorRequestIn(BaseModel):
    name: str
    phone: str = ""
    email: str = ""
    specialty: str = ""
    qualification: str = ""


@app.post("/api/public/doctor-requests")
def doctor_request(p: DoctorRequestIn, request: Request):
    limit(request, "docreq", n=4)
    i = rid("DR", 6)
    db.q("INSERT INTO doctor_requests (id,name,phone,email,specialty,qualification) VALUES (%s,%s,%s,%s,%s,%s)",
         (i, p.name.strip(), p.phone, p.email, p.specialty, p.qualification))
    return {"id": i}


# ───────── staff dashboard ─────────
class LoginIn(BaseModel):
    username: str = Field(max_length=80)
    password: str = Field(max_length=200)


@app.post("/api/admin/login")
async def login(body: LoginIn, request: Request):
    limit(request, "login", n=6, per=300)  # 6 tries per 5 minutes per address
    if not ADMIN_PASSWORD:
        raise HTTPException(503, "The server has no ADMIN_PASSWORD set yet.")
    ok_user = hmac.compare_digest(body.username.strip().lower().encode(), ADMIN_USER.lower().encode())
    ok_pass = hmac.compare_digest(body.password.encode(), ADMIN_PASSWORD.encode())
    if not (ok_user and ok_pass):
        await asyncio.sleep(0.6)
        raise HTTPException(401, "Wrong username or password.")
    return {"token": make_token(ADMIN_USER), "expiresInHours": SESSION_HOURS}


@app.get("/api/admin/state")
def admin_state(_: None = Depends(admin)):
    appts = [appt_out(r) for r in db.q("SELECT * FROM appointments ORDER BY created_at DESC LIMIT 500")]
    docs = [doctor_out(r) for r in db.q("SELECT * FROM doctors ORDER BY position, id")]
    s = db.q("SELECT value FROM settings WHERE key='clinic'", one=True)
    autos = automation.all_autos()
    msgs = automation.messages_for([a["id"] for a in appts])
    mails = emailer.emails_for([a["id"] for a in appts])
    for a in appts:
        a["messages"] = msgs.get(a["id"], [])
        a["emails"] = [m for m in mails.get(a["id"], []) if m["kind"] != "team"]
    log = [{"id": f"l{r['id']}", "type": r["type"], "text": r["text"], "at": ms(r["at"])} for r in db.q("SELECT * FROM activity_log ORDER BY at DESC LIMIT 60")]
    reqs = [{**r, "createdAt": ms(r["created_at"])} for r in db.q("SELECT * FROM doctor_requests ORDER BY created_at DESC LIMIT 50")]
    return {"appointments": appts, "doctors": docs, "settings": (s or {}).get("value", {}), "automations": autos, "log": log, "doctorRequests": reqs, "protected": PROTECTED,
            "whatsapp": {"mode": automation.mode(), "staffAlerts": bool(automation.staff_numbers()), "cron": bool(os.getenv("CRON_SECRET")),
                         "email": "test" if emailer.dry_run() else ("on" if emailer.ready() else "off"), "staffEmail": bool(emailer.staff_emails()), "instagram": "test" if instagram.dry_run() else ("on" if instagram.ready() else "off")}}


class StatusIn(BaseModel):
    status: str = Field(pattern="^(new|called|confirmed|completed|cancelled|rejected)$")


@app.patch("/api/admin/appointments/{aid}")
def set_status(aid: str, body: StatusIn, tasks: BackgroundTasks, _: None = Depends(admin)):
    try:
        r = db.q("""UPDATE appointments SET status=%s, updated_at=now(),
                    confirmed_at = CASE WHEN %s='confirmed' AND confirmed_at IS NULL THEN now() ELSE confirmed_at END
                    WHERE id=%s RETURNING *""", (body.status, body.status, aid), one=True)
    except UniqueViolation:
        raise HTTPException(409, "Another live booking already holds this slot.")
    if not r:
        raise HTTPException(404, "Appointment not found.")
    db.q("INSERT INTO activity_log (type,text) VALUES ('staff',%s)", (f"{r['name']} marked {body.status}",))
    tasks.add_task(automation.on_status, aid, body.status)   # confirmation / cancellation message to the patient
    return appt_out(r)


class DoctorIn(BaseModel):
    id: str
    active: bool = True
    name: str
    specialty: str = ""
    qualification: str = ""
    experience: str = ""
    phone: str = ""
    photo: str = ""
    days: List[int] = []
    start: str = "10:00"
    end: str = "19:30"
    slotMins: int = 30
    breakStart: str = ""
    breakEnd: str = ""


@app.put("/api/admin/doctors")
def put_doctors(items: List[DoctorIn], _: None = Depends(admin)):
    """Replace the doctor list (add / edit / remove in one call). Existing appointments are kept."""
    ids = [d.id for d in items]
    with db.pool.connection() as con:
        con.execute("DELETE FROM doctors WHERE NOT (id = ANY(%s))", (ids,))
        for i, d in enumerate(items):
            con.execute("""INSERT INTO doctors (id,position,active,data,updated_at) VALUES (%s,%s,%s,%s,now())
                           ON CONFLICT (id) DO UPDATE SET position=EXCLUDED.position, active=EXCLUDED.active, data=EXCLUDED.data, updated_at=now()""",
                        (d.id, i, d.active, Jsonb(d.model_dump())))
    return {"ok": True, "count": len(items)}


class SettingsIn(BaseModel):
    phoneDisplay: str = ""
    phoneTel: str = ""
    hours: str = ""
    whatsapp: str = ""
    addressFull: str = ""
    email: str = ""
    mapUrl: str = ""


@app.put("/api/admin/settings")
def put_settings(s: SettingsIn, _: None = Depends(admin)):
    db.q("INSERT INTO settings (key,value) VALUES ('clinic',%s) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", (Jsonb(s.model_dump()),))
    return {"ok": True}


class AutoIn(BaseModel):
    enabled: bool
    template: str = ""


@app.put("/api/admin/automations/{aid}")
def put_automation(aid: str, a: AutoIn, _: None = Depends(admin)):
    db.q("""INSERT INTO automations (id,enabled,template) VALUES (%s,%s,%s)
            ON CONFLICT (id) DO UPDATE SET enabled=EXCLUDED.enabled, template=EXCLUDED.template""", (aid, a.enabled, a.template))
    return {"ok": True}


class LogIn(BaseModel):
    type: str = "staff"
    text: str = Field(max_length=300)


@app.post("/api/admin/log")
def add_log(l: LogIn, _: None = Depends(admin)):
    db.q("INSERT INTO activity_log (type,text) VALUES (%s,%s)", (l.type if l.type in ("staff", "auto", "alert") else "staff", l.text))
    return {"ok": True}


# ───────── WhatsApp (Meta Cloud API) ─────────
@app.get("/webhook/instagram", response_class=PlainTextResponse)
@app.get("/webhook/whatsapp", response_class=PlainTextResponse)
def verify(mode: str = Query(None, alias="hub.mode"), token: str = Query(None, alias="hub.verify_token"),
           challenge: str = Query(None, alias="hub.challenge")):
    if mode == "subscribe" and VERIFY and hmac.compare_digest(token or "", VERIFY):
        return challenge or ""
    raise HTTPException(403, "Verify token mismatch.")


@app.post("/webhook/instagram")
@app.post("/webhook/whatsapp")
async def incoming(request: Request, x_hub_signature_256: Optional[str] = Header(None)):
    raw = await request.body()
    if APP_SECRET:
        want = "sha256=" + hmac.new(APP_SECRET.encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(want, x_hub_signature_256 or ""):
            raise HTTPException(403, "Bad signature.")
    body = await request.json()

    def store():
        if body.get("object") == "instagram":
            instagram.handle_payload(body)
            return
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                v = change.get("value", {})
                names = {c.get("wa_id"): c.get("profile", {}).get("name") for c in v.get("contacts", [])}
                for st in v.get("statuses", []):                    # delivery receipts for messages we sent
                    err = ((st.get("errors") or [{}])[0]).get("title")
                    automation.on_status_update(st.get("id"), st.get("status"), err)
                for m in v.get("messages", []):                     # messages from patients
                    text = (m.get("text") or {}).get("body") or f"[{m.get('type')}]"
                    name = names.get(m["from"]) or m["from"]
                    db.q("INSERT INTO wa_messages (phone,name,direction,text,ts,unread,kind,wamid) VALUES (%s,%s,'in',%s,%s,1,'in',%s)",
                         (m["from"], name, text, int(m.get("timestamp", time.time())), m.get("id")))
                    if m.get("type") == "text":
                        try:
                            automation.on_inbound(m["from"], name, text)    # menu, timings, CANCEL, STOP ...
                        except Exception as e:
                            print("auto-reply error:", e)
    await run_in_threadpool(store)
    if N8N_URL:
        try:
            async with httpx.AsyncClient(timeout=8) as c:
                await c.post(N8N_URL, json=body)
        except httpx.HTTPError:
            pass
    return {"ok": True}  # always reply 200 quickly or Meta retries


class Outgoing(BaseModel):
    to: str
    text: str


@app.post("/api/whatsapp/send")
async def send(msg: Outgoing, _: None = Depends(admin)):
    if msg.to.startswith(instagram.PREFIX):
        if not instagram.can_send():
            raise HTTPException(400, "Set IG_ACCESS_TOKEN and IG_ACCOUNT_ID on the server.")
        ok, err = await run_in_threadpool(instagram.send, msg.to, msg.text, "manual")
        if not ok:
            raise HTTPException(502, err or "Meta rejected the message.")
        return {"ok": True}
    if not automation.can_send():
        raise HTTPException(400, "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.")
    ok, err = await run_in_threadpool(lambda: automation.send(msg.to, "manual", msg.text, None, None, msg.to, respect_optout=False))
    if not ok:
        raise HTTPException(502, err or "Meta rejected the message.")
    return {"ok": True}


@app.get("/api/whatsapp/status")
async def wa_status(_: None = Depends(admin)):
    ig = "test" if instagram.dry_run() else ("on" if instagram.ready() else "off")
    if not (TOKEN and PHONE_ID):
        return {"connected": False, "instagram": ig, "message": "Backend is running, but WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID are missing in .env."}
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.get(f"{GRAPH}/{PHONE_ID}", params={"fields": "display_phone_number,quality_rating,verified_name"}, headers={"Authorization": f"Bearer {TOKEN}"})
    if r.status_code >= 400:
        return {"connected": False, "instagram": ig, "message": r.json().get("error", {}).get("message", "Meta rejected the token.")}
    d = r.json()
    return {"connected": True, "instagram": ig, "phone": d.get("display_phone_number"), "quality": d.get("quality_rating"), "name": d.get("verified_name")}


@app.get("/api/whatsapp/conversations")
def conversations(_: None = Depends(admin)):
    now = time.time()
    out = []
    for p in db.q("SELECT phone, MAX(ts) last FROM wa_messages GROUP BY phone ORDER BY last DESC LIMIT 50"):
        rows = db.q("SELECT * FROM (SELECT * FROM wa_messages WHERE phone=%s ORDER BY ts DESC, id DESC LIMIT 40) s ORDER BY ts, id", (p["phone"],))
        name = next((r["name"] for r in rows if r["direction"] == "in" and r["name"]), None) \
            or next((r["name"] for r in rows if r["name"] and r["name"] != p["phone"]), None) or ("+" + p["phone"])
        last = rows[-1]
        unread = sum(r["unread"] or 0 for r in rows)
        # "bot" = the system answered; "staff" = the patient wrote last and a person should look
        handled = "staff" if (last["direction"] == "in" or unread) else "bot"
        ig = p["phone"].startswith(instagram.PREFIX)
        out.append({"id": p["phone"], "channel": "ig" if ig else "wa", "name": name, "phone": "" if ig else p["phone"][-10:], "unread": unread, "handled": handled,
                    "at": int(p["last"] * 1000),
                    "msgs": [[r["direction"], r["text"], max(0, int((now - r["ts"]) / 60)), r.get("status"), r.get("kind")] for r in rows]})
    return {"conversations": out}


class AssistantTest(BaseModel):
    phone: str
    text: str = Field(min_length=1, max_length=500)


@app.post("/api/admin/assistant-test")
async def assistant_test(t: AssistantTest, _: None = Depends(admin)):
    """Pretend this patient just wrote this message: the assistant answers for real on WhatsApp (works even before Meta
    forwards incoming messages, so staff can check the answers)."""
    phone = clean_phone(t.phone)
    wa = "91" + phone
    now = time.time()
    db.q("INSERT INTO wa_messages (phone,name,direction,text,ts,unread,kind) VALUES (%s,%s,'in',%s,%s,0,'in')", (wa, "Test patient", t.text, int(now)))
    db.q("DELETE FROM wa_messages WHERE phone=%s AND kind='reply' AND ts > %s", (wa, int(now) - 30))   # allow back-to-back tests
    await run_in_threadpool(automation.on_inbound, wa, "Test patient", t.text)
    return {"ok": True}


@app.post("/api/whatsapp/read")
def mark_read(msg: Outgoing, _: None = Depends(admin)):
    """Staff opened this chat: clear its unread count. (Reuses the {to,text} body; only `to` is used.)"""
    key = msg.to if msg.to.startswith(instagram.PREFIX) else "91" + "".join(c for c in msg.to if c.isdigit())[-10:]
    db.q("UPDATE wa_messages SET unread=0 WHERE phone=%s AND unread>0", (key,))
    return {"ok": True}


# ───────── reminders from outside (for hosts that sleep, e.g. Render free plan) ─────────
@app.api_route("/api/cron/run", methods=["GET", "POST"])
async def cron(key: str = Query(""), x_cron_key: Optional[str] = Header(None)):
    """Call this every 5 minutes from a free cron service. It also keeps the server awake.
    Needs CRON_SECRET in the environment; the same value goes in ?key=... or the x-cron-key header."""
    secret = os.getenv("CRON_SECRET", "")
    if not secret:
        raise HTTPException(404, "Not found.")
    if not hmac.compare_digest((x_cron_key or key).encode(), secret.encode()):
        raise HTTPException(403, "Wrong key.")
    return {"ok": True, "result": await run_in_threadpool(automation.run_automations)}


# ───────── download the saved data (CSV opens in Excel / Google Sheets) ─────────
def _safe(v):
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s   # stops spreadsheet formula tricks


def _ist(dt):
    return dt.astimezone(automation.IST).strftime("%Y-%m-%d %H:%M") if dt else ""


def _csv(name, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        w.writerow([_safe(x) for x in r])
    return Response(buf.getvalue().encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}-{automation.now_ist():%Y-%m-%d}.csv"'})


@app.get("/api/admin/export/appointments.csv")
def export_appointments(_: None = Depends(admin)):
    rows = db.q("SELECT * FROM appointments ORDER BY created_at DESC")
    return _csv("appointments",
                ["Request ID", "Patient ID", "Name", "Phone", "Email", "Doctor", "Treatment", "Date", "Time", "Status", "WhatsApp consent",
                 "Note", "Requested at (IST)", "Confirmed at (IST)", "Acknowledgment sent", "Confirmation sent", "24h reminder sent", "2h reminder sent"],
                [[r["id"], r["patient_id"], r["name"], r["phone"], r["email"], r["doctor"], r["reason"], r["date"], r["time"], r["status"],
                  "Yes" if r["wa_consent"] else "No", r["message"], _ist(r["created_at"]), _ist(r["confirmed_at"]), _ist(r["ack_sent_at"]),
                  _ist(r["confirm_sent_at"]), _ist(r["remind24_sent_at"]), _ist(r["remind2_sent_at"])] for r in rows])


@app.get("/api/admin/export/patients.csv")
def export_patients(_: None = Depends(admin)):
    rows = db.q("SELECT * FROM patients ORDER BY created_at DESC")
    return _csv("patients", ["Patient ID", "Name", "Guardian", "Phone", "Email", "Date of birth", "Gender", "Address", "Registered as", "Registered at (IST)"],
                [[r["id"], r["name"], r["guardian_name"], r["phone"], r["email"], r["dob"], r["gender"], r["address"], r["role"], _ist(r["created_at"])] for r in rows])


@app.get("/health")
def health():
    db.q("SELECT 1")
    return {"ok": True, "database": "up", "whatsapp": automation.mode()}
