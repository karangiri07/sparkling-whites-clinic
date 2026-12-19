"""What the WhatsApp assistant knows about the clinic, and how it finds the right answer.

No paid AI is used: every answer is built from the clinic's own details (Clinic tab in /admin, the doctors list and
the treatments below), picked by matching the patient's words (English, Hindi and Hinglish). Nothing is invented:
fees are never quoted because only the dentist can say after an examination."""
import os
import re

import db

TREATMENTS = [
    ("Dental Implants", "Replace missing teeth with a plan your dentist tailors to you.", ["implant", "implants", "missing tooth", "daant lagwana"]),
    ("Root Canal (RCT)", "Save a tooth affected by infection or deep decay.", ["root canal", "rct", "nerve", "infection"]),
    ("Teeth Whitening", "Ask whether professional whitening suits your teeth.", ["whitening", "whiten", "bleaching", "yellow", "peele", "safed"]),
    ("Gum Treatment", "Care for sore, swollen or bleeding gums.", ["gum", "gums", "masude", "masoode", "bleeding"]),
    ("Braces & Aligners", "Straighten teeth and correct your bite after assessment.", ["braces", "brace", "aligner", "aligners", "crooked", "tedhe", "tedhe daant"]),
    ("Kids Dentistry", "Gentle check-ups and care for your child's first teeth.", ["kids", "kid", "child", "children", "bachche", "bacche", "baby"]),
]

MENU_HINT = "\n\nReply 1 to book, 2 for timings and address, 3 for your appointment, or 4 to talk to our team."


def _t(text):
    return " " + re.sub(r"[^\w\s]", " ", (text or "").lower()) + " "


def _has(t, words):
    return any(f" {w} " in t or (len(w) > 4 and w in t) for w in words)


def settings():
    s = db.q("SELECT value FROM settings WHERE key='clinic'", one=True)
    return (s or {}).get("value", {}) or {}


def _site():
    return os.getenv("SITE_URL") or (os.getenv("ALLOWED_ORIGINS", "").split(",")[0].strip() or "")


def facts():
    """Everything we can state about the clinic, from live data."""
    s = settings()
    name = os.getenv("CLINIC_NAME", "Sparkling Whites")
    docs = [r["data"] for r in db.q("SELECT data FROM doctors WHERE active ORDER BY position")]
    return {
        "name": name, "address": s.get("addressFull") or "", "hours": s.get("hours") or "", "phone": s.get("phoneDisplay") or "",
        "email": s.get("email") or os.getenv("CLINIC_EMAIL", ""), "map": s.get("mapUrl") or os.getenv("CLINIC_MAP_URL", ""),
        "site": _site(), "doctors": docs,
    }


def doctor_line(d):
    days = d.get("days") or []
    names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    when = ""
    if days:
        when = f", {', '.join(names[i] for i in days if 0 <= i < 7)} {d.get('start', '')}-{d.get('end', '')}"
    return f"- {d.get('name')}: {d.get('specialty', '')}{' (' + d['qualification'] + ')' if d.get('qualification') else ''}{when}"


def answer(text):
    """Return (reply, photo_caption) for a free-text question, or (None, None) when nothing matches."""
    t = _t(text)
    f = facts()
    out = []

    if _has(t, ["emergency", "urgent", "pain", "dard", "swelling", "sujan", "bleeding", "toot", "broken", "accident"]):
        out.append("Sorry you are in pain. Please call us now" + (f" on {f['phone']}" if f["phone"] else "") + " so we can fit you in as early as possible. Reply 4 and our team will also be alerted." + (f"\nHours: {f['hours']}" if f["hours"] else ""))
    elif _has(t, ["fee", "fees", "cost", "price", "prices", "charges", "charge", "rate", "kitna", "kitne", "paise", "rupees", "rupaye", "expensive"]):
        out.append("The cost depends on your teeth and the treatment, so your dentist can only give an honest figure after an examination. Book a check-up here: " + (f["site"] or "our website") + (f" or call {f['phone']}." if f["phone"] else "."))
    else:
        for title, desc, kws in TREATMENTS:
            if _has(t, kws):
                out.append(f"{title}: {desc}\nYour dentist will advise after a check-up. Reply 1 to book.")
                break
    if not out:
        if _has(t, ["location", "address", "where", "kahan", "kaha", "kidhar", "map", "direction", "directions", "route", "pata", "jagah", "reach"]):
            out.append(f"{f['name']}\n{f['address'] or 'Please see our website for the address.'}" + (f"\nMap: {f['map']}" if f["map"] else ""))
        elif _has(t, ["timing", "timings", "time", "hours", "open", "close", "closed", "khula", "kab", "samay", "baje", "sunday", "schedule"]):
            out.append(f"{f['name']} hours: {f['hours'] or 'please see our website'}" + (f"\nCall: {f['phone']}" if f["phone"] else ""))
        elif _has(t, ["email", "mail", "e mail", "gmail"]):
            out.append((f"You can email us at {f['email']}." if f["email"] else "Please call us or write here and our team will reply.") + (f"\nPhone: {f['phone']}" if f["phone"] else ""))
        elif _has(t, ["phone", "call", "number", "contact", "mobile", "sampark", "baat"]):
            out.append(f"You can call {f['name']} on {f['phone'] or 'the number on our website'}" + (f" ({f['hours']})" if f["hours"] else "") + ".")
        elif _has(t, ["doctor", "doctors", "dentist", "dentists", "dr", "specialist", "who", "kaun", "team"]):
            if f["doctors"]:
                out.append("Our dentists:\n" + "\n".join(doctor_line(d) for d in f["doctors"]) + "\nReply 1 to book.")
        elif _has(t, ["treatment", "treatments", "service", "services", "procedure", "offer", "kya kya", "karte", "karte hain"]):
            out.append("We offer:\n" + "\n".join(f"- {n}" for n, _, _ in TREATMENTS) + "\nAsk about any of them, or reply 1 to book.")
    photo = None
    if _has(t, ["photo", "photos", "pic", "pics", "picture", "pictures", "image", "images", "clinic photo"]):
        photo = (os.getenv("CLINIC_PHOTO_URL", ""), f"{f['name']}" + (f", {f['address']}" if f["address"] else ""))
        if not photo[0]:
            photo = None
            out.append(f"You can see photos of the clinic and our team on {f['site'] or 'our website'}.")
    if not out and not photo:
        return None, None
    return ("\n\n".join(out) + (MENU_HINT if out else "")) if out else None, photo
