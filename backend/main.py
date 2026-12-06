"""
Sparkling Whites backend: FastAPI + PostgreSQL + Meta WhatsApp Cloud API.

  pip install -r requirements.txt
  cp .env.example .env          # fill in DATABASE_URL, ADMIN_API_KEY, (WhatsApp values later)
  uvicorn main:app --reload --port 8000

Tables are created automatically on startup (schema.sql). Secrets live only in .env.
Public endpoints (used by the website): /api/public/*       Staff endpoints (x-admin-key): /api/admin/*
"""
import asyncio, hashlib, hmac, os, random, re, string, time
from collections import defaultdict, deque
from datetime import date as Date, datetime, timezone
from typing import List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

load_dotenv()
import db  # noqa: E402  (after load_dotenv so DATABASE_URL is read)

TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN", "")
PHONE_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
VERIFY = os.getenv("WHATSAPP_VERIFY_TOKEN", "")
APP_SECRET = os.getenv("META_APP_SECRET", "")
ADMIN_KEY = os.getenv("ADMIN_API_KEY", "")
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
N8N_URL = os.getenv("N8N_WEBHOOK_URL", "")
GRAPH = f"https://graph.facebook.com/{os.getenv('GRAPH_VERSION', 'v21.0')}"
LIVE = ("new", "called", "confirmed")  # statuses that hold a time slot

app = FastAPI(title="Sparkling Whites API")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
def startup():
    db.init()


@app.on_event("shutdown")
def shutdown():
    db.pool.close()


# ───────── helpers ─────────
def need_admin(key: Optional[str]):
    if not ADMIN_KEY or not hmac.compare_digest(key or "", ADMIN_KEY):
        raise HTTPException(401, "Wrong or missing admin key.")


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
            "status": r["status"], "receivedAt": ms(r["created_at"]), "createdAt": ms(r["created_at"])}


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


@app.post("/api/public/appointments")
def create_appointment(a: AppointmentIn, request: Request):
    limit(request, "appointments", n=8)
    phone = clean_phone(a.phone)
    d = db.q("SELECT * FROM doctors WHERE id=%s AND active", (a.doctorId,), one=True)
    if not d:
        raise HTTPException(422, "This dentist is not available for booking.")
    dd = d["data"]
    if a.date < datetime.now().date():
        raise HTTPException(422, "Choose a date from today onwards.")
    if int(a.date.strftime("%w")) not in dd.get("days", []):
        raise HTTPException(422, "The selected dentist is not available on this day.")
    if a.time not in slot_list(dd):
        raise HTTPException(422, "That time is not one of this dentist's slots.")
    aid = rid("APT", 8)
    try:
        r = db.q("""INSERT INTO appointments (id,patient_id,doctor_id,doctor,specialty,name,phone,email,role,reason,date,time,message)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
                 (aid, a.patientId or None, d["id"], dd.get("name"), dd.get("specialty"), a.name.strip(), phone, a.email, a.role,
                  a.reason, a.date, a.time, a.message), one=True)
    except UniqueViolation:
        raise HTTPException(409, "This slot was just taken. Please choose another time.")
    db.q("INSERT INTO activity_log (type,text) VALUES ('auto',%s)", (f"New request from {a.name.strip()}",))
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
@app.get("/api/admin/state")
def admin_state(x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    appts = [appt_out(r) for r in db.q("SELECT * FROM appointments ORDER BY created_at DESC LIMIT 500")]
    docs = [doctor_out(r) for r in db.q("SELECT * FROM doctors ORDER BY position, id")]
    s = db.q("SELECT value FROM settings WHERE key='clinic'", one=True)
    autos = {r["id"]: {"enabled": r["enabled"], "template": r["template"]} for r in db.q("SELECT * FROM automations")}
    log = [{"id": f"l{r['id']}", "type": r["type"], "text": r["text"], "at": ms(r["at"])} for r in db.q("SELECT * FROM activity_log ORDER BY at DESC LIMIT 60")]
    reqs = [{**r, "createdAt": ms(r["created_at"])} for r in db.q("SELECT * FROM doctor_requests ORDER BY created_at DESC LIMIT 50")]
    return {"appointments": appts, "doctors": docs, "settings": (s or {}).get("value", {}), "automations": autos, "log": log, "doctorRequests": reqs}


class StatusIn(BaseModel):
    status: str = Field(pattern="^(new|called|confirmed|completed|cancelled|rejected)$")


@app.patch("/api/admin/appointments/{aid}")
def set_status(aid: str, body: StatusIn, x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    try:
        r = db.q("UPDATE appointments SET status=%s, updated_at=now() WHERE id=%s RETURNING *", (body.status, aid), one=True)
    except UniqueViolation:
        raise HTTPException(409, "Another live booking already holds this slot.")
    if not r:
        raise HTTPException(404, "Appointment not found.")
    db.q("INSERT INTO activity_log (type,text) VALUES ('staff',%s)", (f"{r['name']} marked {body.status}",))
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
def put_doctors(items: List[DoctorIn], x_admin_key: Optional[str] = Header(None)):
    """Replace the doctor list (add / edit / remove in one call). Existing appointments are kept."""
    need_admin(x_admin_key)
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


@app.put("/api/admin/settings")
def put_settings(s: SettingsIn, x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    db.q("INSERT INTO settings (key,value) VALUES ('clinic',%s) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", (Jsonb(s.model_dump()),))
    return {"ok": True}


class AutoIn(BaseModel):
    enabled: bool
    template: str = ""


@app.put("/api/admin/automations/{aid}")
def put_automation(aid: str, a: AutoIn, x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    db.q("""INSERT INTO automations (id,enabled,template) VALUES (%s,%s,%s)
            ON CONFLICT (id) DO UPDATE SET enabled=EXCLUDED.enabled, template=EXCLUDED.template""", (aid, a.enabled, a.template))
    return {"ok": True}


class LogIn(BaseModel):
    type: str = "staff"
    text: str = Field(max_length=300)


@app.post("/api/admin/log")
def add_log(l: LogIn, x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    db.q("INSERT INTO activity_log (type,text) VALUES (%s,%s)", (l.type if l.type in ("staff", "auto", "alert") else "staff", l.text))
    return {"ok": True}


# ───────── WhatsApp (Meta Cloud API) ─────────
@app.get("/webhook/whatsapp", response_class=PlainTextResponse)
def verify(mode: str = Query(None, alias="hub.mode"), token: str = Query(None, alias="hub.verify_token"),
           challenge: str = Query(None, alias="hub.challenge")):
    if mode == "subscribe" and VERIFY and hmac.compare_digest(token or "", VERIFY):
        return challenge or ""
    raise HTTPException(403, "Verify token mismatch.")


@app.post("/webhook/whatsapp")
async def incoming(request: Request, x_hub_signature_256: Optional[str] = Header(None)):
    raw = await request.body()
    if APP_SECRET:
        want = "sha256=" + hmac.new(APP_SECRET.encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(want, x_hub_signature_256 or ""):
            raise HTTPException(403, "Bad signature.")
    body = await request.json()

    def store():
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                v = change.get("value", {})
                names = {c.get("wa_id"): c.get("profile", {}).get("name") for c in v.get("contacts", [])}
                for m in v.get("messages", []):
                    text = (m.get("text") or {}).get("body") or f"[{m.get('type')}]"
                    db.q("INSERT INTO wa_messages (phone,name,direction,text,ts,unread) VALUES (%s,%s,'in',%s,%s,1)",
                         (m["from"], names.get(m["from"]) or m["from"], text, int(m.get("timestamp", time.time()))))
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
async def send(msg: Outgoing, x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    if not (TOKEN and PHONE_ID):
        raise HTTPException(400, "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.")
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{GRAPH}/{PHONE_ID}/messages", headers={"Authorization": f"Bearer {TOKEN}"},
                         json={"messaging_product": "whatsapp", "to": msg.to, "type": "text", "text": {"body": msg.text}})
    if r.status_code >= 400:
        raise HTTPException(r.status_code, r.json().get("error", {}).get("message", "Meta rejected the message."))
    await run_in_threadpool(lambda: db.q("INSERT INTO wa_messages (phone,name,direction,text,ts) VALUES (%s,%s,'out',%s,%s)", (msg.to, msg.to, msg.text, int(time.time()))))
    return {"ok": True}


@app.get("/api/whatsapp/status")
async def wa_status(x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    if not (TOKEN and PHONE_ID):
        return {"connected": False, "message": "Backend is running, but WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID are missing in .env."}
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.get(f"{GRAPH}/{PHONE_ID}", params={"fields": "display_phone_number,quality_rating,verified_name"}, headers={"Authorization": f"Bearer {TOKEN}"})
    if r.status_code >= 400:
        return {"connected": False, "message": r.json().get("error", {}).get("message", "Meta rejected the token.")}
    d = r.json()
    return {"connected": True, "phone": d.get("display_phone_number"), "quality": d.get("quality_rating"), "name": d.get("verified_name")}


@app.get("/api/whatsapp/conversations")
def conversations(x_admin_key: Optional[str] = Header(None)):
    need_admin(x_admin_key)
    now = time.time()
    out = []
    for p in db.q("SELECT phone, MAX(ts) last FROM wa_messages GROUP BY phone ORDER BY last DESC LIMIT 50"):
        rows = db.q("SELECT * FROM (SELECT * FROM wa_messages WHERE phone=%s ORDER BY ts DESC LIMIT 30) s ORDER BY ts", (p["phone"],))
        name = next((r["name"] for r in rows if r["direction"] == "in"), p["phone"])
        out.append({"id": p["phone"], "name": name, "phone": p["phone"][-10:], "unread": sum(r["unread"] for r in rows), "handled": "staff",
                    "at": int(p["last"] * 1000), "msgs": [[r["direction"], r["text"], max(0, int((now - r["ts"]) / 60))] for r in rows]})
    return {"conversations": out}


@app.get("/health")
def health():
    db.q("SELECT 1")
    return {"ok": True, "database": "up"}
