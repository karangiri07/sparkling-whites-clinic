"""Instagram direct messages (Meta Instagram Messaging API), answered by the same clinic assistant as WhatsApp.

Env: IG_ACCESS_TOKEN (token of the Instagram professional account / its Facebook Page), IG_ACCOUNT_ID (the Instagram account id
or Page id used in /{id}/messages), IG_GRAPH_HOST (graph.facebook.com for Facebook Login tokens, graph.instagram.com for
Instagram Login tokens). Webhook: callback URL /webhook/instagram with the same verify token as WhatsApp.
Replies are allowed by Meta only within 24 hours after the person's last message."""
import os
import time

import httpx

import db
import knowledge

PREFIX = "ig:"


def token(): return os.getenv("IG_ACCESS_TOKEN", "")
def account(): return os.getenv("IG_ACCOUNT_ID", "")
def host(): return os.getenv("IG_GRAPH_HOST", "graph.facebook.com")
def version(): return os.getenv("GRAPH_VERSION", "v21.0")
def dry_run(): return os.getenv("WA_DRY_RUN", "") == "1"
def ready(): return bool(token() and account())
def can_send(): return ready() or dry_run()


def _base(): return f"https://{host()}/{version()}"


def post_meta(payload):
    """One call to Meta. Returns (message id, error). Kept separate so tests can replace it."""
    try:
        with httpx.Client(timeout=15) as c:
            r = c.post(f"{_base()}/{account()}/messages", headers={"Authorization": f"Bearer {token()}"}, json=payload)
        data = r.json() if r.content else {}
    except (httpx.HTTPError, ValueError) as e:
        return None, f"Could not reach Meta: {e}"
    if r.status_code >= 400:
        return None, (data.get("error", {}) or {}).get("message", f"Meta replied {r.status_code}")
    return data.get("message_id"), None


def profile(igsid):
    """Best-effort display name of the person writing to us."""
    if not token():
        return None
    try:
        with httpx.Client(timeout=8) as c:
            r = c.get(f"{_base()}/{igsid}", params={"fields": "name,username"}, headers={"Authorization": f"Bearer {token()}"})
        d = r.json() if r.status_code < 400 else {}
    except (httpx.HTTPError, ValueError):
        return None
    return d.get("name") or (("@" + d["username"]) if d.get("username") else None)


def record(key, name, text, kind, status, mid=None, error=None, direction="out", unread=0):
    db.q("""INSERT INTO wa_messages (phone,name,direction,text,ts,kind,status,wamid,error,unread,channel)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'ig')""", (key, name or key, direction, text, int(time.time()), kind, status, mid, error, unread))


def send(to, text, kind="manual", name=None):
    """Send one Instagram message. `to` is 'ig:<id>' or the bare id. Returns (ok, error)."""
    key = to if to.startswith(PREFIX) else PREFIX + to
    if dry_run():
        record(key, name, text, kind, "test")
        return True, None
    if not ready():
        return False, "Instagram is not connected yet"
    mid, err = post_meta({"recipient": {"id": key[len(PREFIX):]}, "message": {"text": text}})
    record(key, name, text, kind, "failed" if err else "sent", mid, err)
    return (err is None), err


def reply_for(text):
    import automation  # late: avoids a circular import
    answer, _photo = knowledge.answer(text)
    if answer:
        return answer
    f = knowledge.facts()
    return (f"Hello! This is {f['name']}. Ask me about our timings, address, dentists or treatments"
            + (f", or book online: {f['site']}" if f["site"] else "") + ".")


def on_inbound(igsid, name, text, mid=None):
    """Store one message from a person and answer it (at most one automatic answer every 30 seconds)."""
    key = PREFIX + igsid
    known = db.q("SELECT name FROM wa_messages WHERE phone=%s AND direction='in' AND name <> phone ORDER BY id DESC LIMIT 1", (key,), one=True)
    who = name or (known or {}).get("name") or profile(igsid) or "Instagram user"
    record(key, who, text, "in", None, mid, None, direction="in", unread=1)
    import automation
    if not automation.get_auto("autoreply")["enabled"] or not can_send():
        return
    if db.q("SELECT 1 FROM wa_messages WHERE phone=%s AND kind='reply' AND ts > %s", (key, int(time.time()) - 30), one=True):
        return
    ok, err = send(key, reply_for(text), "reply", who)
    if not ok:
        automation.log("alert", f"Instagram auto-reply to {who} failed: {err}")


def handle_payload(body):
    own = {str(e.get("id")) for e in body.get("entry", [])}
    for entry in body.get("entry", []):
        for ev in entry.get("messaging", []):
            m = ev.get("message") or {}
            sender = str((ev.get("sender") or {}).get("id", ""))
            if not sender or m.get("is_echo") or sender in own:
                continue                                     # our own messages come back as echoes
            text = m.get("text") or (f"[{m['attachments'][0].get('type', 'attachment')}]" if m.get("attachments") else "")
            if text:
                try:
                    on_inbound(sender, None, text, m.get("mid"))
                except Exception as e:                       # never let one message break the webhook
                    print("instagram error:", e)
