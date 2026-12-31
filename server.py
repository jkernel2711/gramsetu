"""GramSetu - Panchayat grievance & service tracker. FastAPI + SQLite. Run: python server.py"""
import csv, io, json, os, random, secrets, sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE = Path(__file__).parent
DB = BASE / "gramsetu.db"
PIN = os.environ.get("GRAMSETU_PIN", "1234")
PORT = int(os.environ.get("PORT", "7970"))
TOKENS: set[str] = set()

# ---------- reference data (single source of truth, sent to the UI via /api/meta) ----------
VILLAGE = {"en": "Ramapuram Gram Panchayat", "te": "రామాపురం గ్రామ పంచాయతీ"}
CATS = [
    ("water", "Drinking water", "తాగునీరు", "💧", 5),
    ("roads", "Roads & drains", "రోడ్లు & కాలువలు", "🛣️", 15),
    ("power", "Street lights & power", "వీధి దీపాలు & విద్యుత్", "💡", 4),
    ("sanitation", "Sanitation & garbage", "పారిశుద్ధ్యం", "🗑️", 5),
    ("health", "Health", "ఆరోగ్యం", "🏥", 7),
    ("school", "School & anganwadi", "పాఠశాల & అంగన్‌వాడీ", "🏫", 15),
    ("irrigation", "Irrigation", "సాగునీరు", "🌾", 10),
    ("cattle", "Stray cattle", "వీధి పశువులు", "🐄", 7),
    ("other", "Other", "ఇతర", "📌", 10),
]
WARDS = [{"id": i, "en": f"Ward {i}", "te": f"వార్డు {i}"} for i in range(1, 9)]
SERVICES = [
    ("birth", "Birth / death certificate", "జనన / మరణ ధృవీకరణ పత్రం", "👶", 7,
     ["Hospital record / ID proof", "Parent Aadhaar"], ["ఆసుపత్రి రికార్డు / గుర్తింపు", "తల్లిదండ్రుల ఆధార్"]),
    ("income", "Income certificate", "ఆదాయ ధృవీకరణ పత్రం", "💰", 10,
     ["Aadhaar", "Ration card", "Self declaration"], ["ఆధార్", "రేషన్ కార్డు", "స్వీయ ధృవీకరణ"]),
    ("caste", "Caste certificate", "కుల ధృవీకరణ పత్రం", "📜", 15,
     ["Aadhaar", "Father's caste proof", "School TC"], ["ఆధార్", "తండ్రి కుల ధృవీకరణ", "పాఠశాల TC"]),
    ("ration", "Ration card", "రేషన్ కార్డు", "🍚", 20,
     ["Aadhaar of all members", "Address proof", "Photo"], ["కుటుంబ సభ్యుల ఆధార్", "చిరునామా రుజువు", "ఫోటో"]),
    ("jobcard", "MGNREGA job card", "ఉపాధి హామీ జాబ్ కార్డ్", "⛏️", 14,
     ["Aadhaar", "Bank passbook", "2 photos"], ["ఆధార్", "బ్యాంకు పాస్‌బుక్", "2 ఫోటోలు"]),
    ("tap", "Tap water connection", "నల్లా కనెక్షన్", "🚰", 12,
     ["House tax receipt", "Aadhaar"], ["ఇంటి పన్ను రసీదు", "ఆధార్"]),
    ("housetax", "House tax assessment", "ఇంటి పన్ను అంచనా", "🏠", 10,
     ["Ownership document", "Aadhaar"], ["యాజమాన్య పత్రం", "ఆధార్"]),
    ("pension", "Pension (old age / widow)", "పింఛన్ (వృద్ధాప్య / వితంతు)", "👵", 25,
     ["Aadhaar", "Age / widow proof", "Bank passbook"], ["ఆధార్", "వయసు / వితంతు రుజువు", "బ్యాంకు పాస్‌బుక్"]),
]
STAGES = ["applied", "verified", "approved", "ready"]
SLA = {c[0]: c[4] for c in CATS}
SVC_DAYS = {s[0]: s[4] for s in SERVICES}
OFFICIALS = ["Sarpanch", "Panchayat Secretary", "Ward Member", "Water Works Staff", "Electrician (APSPDCL)",
             "ANM / ASHA worker", "Sanitation Team", "Village Revenue Officer"]


def now():
    return datetime.now(timezone.utc)


def iso(d):
    return d.isoformat(timespec="seconds")


def parse(s):
    return datetime.fromisoformat(s)


# ---------- database ----------
def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    c = db()
    c.executescript("""
    CREATE TABLE IF NOT EXISTS grievances(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, title_te TEXT, cat TEXT, ward INTEGER, description TEXT,
      priority TEXT DEFAULT 'normal', name TEXT, phone TEXT, anon INTEGER DEFAULT 0, status TEXT DEFAULT 'submitted',
      assigned TEXT DEFAULT '', created TEXT, resolved TEXT, upvotes INTEGER DEFAULT 0, rating INTEGER, timeline TEXT);
    CREATE TABLE IF NOT EXISTS applications(
      id INTEGER PRIMARY KEY AUTOINCREMENT, service TEXT, name TEXT, phone TEXT, ward INTEGER, note TEXT,
      stage INTEGER DEFAULT 0, rejected INTEGER DEFAULT 0, created TEXT, timeline TEXT);
    CREATE TABLE IF NOT EXISTS complaints(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, category TEXT, message TEXT, name TEXT, phone TEXT,
      anon INTEGER DEFAULT 0, status TEXT DEFAULT 'new', reply TEXT DEFAULT '', created TEXT);
    CREATE TABLE IF NOT EXISTS volunteers(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, ward INTEGER, skill TEXT, availability TEXT,
      status TEXT DEFAULT 'pending', created TEXT);
    CREATE TABLE IF NOT EXISTS notices(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, title_te TEXT, body TEXT, body_te TEXT, created TEXT);
    """)
    if c.execute("SELECT COUNT(*) FROM grievances").fetchone()[0] == 0:
        seed(c)
    c.commit()
    c.close()


SEED_ISSUES = [
    ("water", "No water supply in the street for 3 days", "మూడు రోజులుగా వీధిలో తాగునీరు రావడం లేదు"),
    ("water", "Hand pump near temple is broken", "గుడి దగ్గర చేతి పంపు పాడైంది"),
    ("water", "Overhead tank overflowing daily", "ఓవర్‌హెడ్ ట్యాంక్ రోజూ పొంగిపోతోంది"),
    ("roads", "Big potholes on the main road to the bus stand", "బస్టాండ్ వెళ్ళే ప్రధాన రోడ్డుపై పెద్ద గుంతలు"),
    ("roads", "Drain blocked, water on the street", "కాలువ మూసుకుపోయి వీధిలో నీరు నిలిచింది"),
    ("roads", "Cement road needed near the school", "పాఠశాల దగ్గర సిమెంట్ రోడ్డు కావాలి"),
    ("power", "Street light not working for two weeks", "రెండు వారాలుగా వీధి దీపం వెలగడం లేదు"),
    ("power", "Loose electric wire hanging near the lane", "సందులో విద్యుత్ తీగ వేలాడుతోంది"),
    ("sanitation", "Garbage not collected for a week", "వారం రోజులుగా చెత్త తీసుకెళ్ళడం లేదు"),
    ("sanitation", "Open dumping behind the community hall", "కమ్యూనిటీ హాల్ వెనుక చెత్త పడేస్తున్నారు"),
    ("health", "ANM visit needed for pregnant women", "గర్భిణీలకు ANM సందర్శన అవసరం"),
    ("health", "Mosquito problem, fogging needed", "దోమల బెడద, ఫాగింగ్ చేయాలి"),
    ("school", "School toilet has no water", "పాఠశాల మరుగుదొడ్డిలో నీరు లేదు"),
    ("school", "Anganwadi roof leaking", "అంగన్‌వాడీ పైకప్పు కారుతోంది"),
    ("irrigation", "Canal silted, water not reaching tail-end fields", "కాలువలో పూడిక, చివరి పొలాలకు నీరు రావడం లేదు"),
    ("irrigation", "Borewell motor repair for common farm", "ఉమ్మడి పొలం బోరు మోటార్ రిపేర్"),
    ("cattle", "Stray cattle blocking the market road", "మార్కెట్ రోడ్డులో వీధి పశువులు"),
    ("other", "Request for a library room in the Panchayat building", "పంచాయతీ భవనంలో గ్రంథాలయ గది కావాలి"),
]
SEED_NAMES = ["Ravi Kumar", "Lakshmi", "Srinivas", "Padma", "Venkatesh", "Sujatha", "Ramesh", "Anitha", "Mahesh", "Saraswathi"]


def new_tl(status, note, by="System", when=None):
    return {"t": iso(when or now()), "status": status, "note": note, "by": by}


def seed(c):
    r = random.Random(7)
    n = now()
    for i in range(46):
        cat, en, te = r.choice(SEED_ISSUES)
        st = r.choices(["submitted", "acknowledged", "in_progress", "resolved", "rejected"], [18, 14, 18, 46, 4])[0]
        age = r.randint(0, 70) if st in ("resolved", "rejected") else r.randint(0, 16)
        created = n - timedelta(days=age, hours=r.randint(0, 20))
        if age < 3 and st == "resolved":
            st = "in_progress"
        tl = [new_tl("submitted", "Grievance received", "Citizen", created)]
        resolved = None
        assigned = ""
        if st != "submitted":
            assigned = r.choice(OFFICIALS)
            tl.append(new_tl("acknowledged", "Seen by Panchayat office", "Secretary", created + timedelta(hours=r.randint(3, 40))))
        if st in ("in_progress", "resolved"):
            tl.append(new_tl("in_progress", "Work started", assigned, created + timedelta(days=1)))
        if st == "resolved":
            resolved = created + timedelta(days=r.randint(1, max(2, min(age, SLA[cat] + 6))))
            tl.append(new_tl("resolved", "Issue fixed and verified", assigned, resolved))
        if st == "rejected":
            tl.append(new_tl("rejected", "Not under Panchayat jurisdiction", "Secretary", created + timedelta(days=2)))
        c.execute("""INSERT INTO grievances(title,title_te,cat,ward,description,priority,name,phone,anon,status,assigned,created,resolved,upvotes,rating,timeline)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                  (en, te, cat, r.randint(1, 8), en + ".", r.choice(["normal", "normal", "high", "urgent"]),
                   r.choice(SEED_NAMES), f"9000{r.randint(100000, 999999)}", r.choice([0, 0, 0, 1]), st, assigned,
                   iso(created), iso(resolved) if resolved else None, r.randint(0, 38),
                   r.randint(3, 5) if st == "resolved" and r.random() < .6 else None, json.dumps(tl)))
    vols = [("Ravi Teja", "9000010001", 1, "Electrician", "Evenings"), ("Lakshmi Devi", "9000010002", 2, "First aid / ASHA", "All day"),
            ("Srinivas Reddy", "9000010003", 3, "Plumber / water works", "Weekends"), ("Padmavathi", "9000010004", 4, "Teaching / tuition", "Evenings"),
            ("Venkata Rao", "9000010005", 5, "Farming help", "Mornings"), ("Sujatha", "9000010006", 6, "Blood donor (O+)", "On call"),
            ("Mahesh Babu", "9000010007", 7, "Ambulance / driver", "On call"), ("Anitha Kumari", "9000010008", 8, "Digital help (forms, Aadhaar)", "Daytime"),
            ("Ramesh Naidu", "9000010009", 2, "Cleanliness drives", "Weekends"), ("Saraswathi", "9000010010", 5, "Women's self-help group", "Daytime"),
            ("Kiran Kumar", "9000010011", 3, "Blood donor (B+)", "On call"), ("Prasad", "9000010012", 6, "Mason / construction", "Daytime")]
    for v in vols:
        c.execute("INSERT INTO volunteers(name,phone,ward,skill,availability,status,created) VALUES(?,?,?,?,?,'approved',?)", (*v, iso(n)))
    c.execute("INSERT INTO volunteers(name,phone,ward,skill,availability,status,created) VALUES('Naveen','9000010099',4,'Tractor / transport','Weekends','pending',?)", (iso(n),))
    notices = [
        ("Gram Sabha on the 1st Sunday, 10 AM at the Panchayat office", "గ్రామ సభ మొదటి ఆదివారం ఉదయం 10 గంటలకు పంచాయతీ కార్యాలయంలో",
         "All villagers are invited. Agenda: water supply, roads, MGNREGA works.", "గ్రామస్తులందరూ ఆహ్వానితులు. అంశాలు: తాగునీరు, రోడ్లు, ఉపాధి హామీ పనులు."),
        ("House tax rebate till month end", "ఇంటి పన్ను రాయితీ నెలాఖరు వరకు",
         "Pay house tax before month end and get 5% rebate.", "నెలాఖరులోపు ఇంటి పన్ను చెల్లిస్తే 5% రాయితీ."),
        ("Free health camp at the PHC", "PHC లో ఉచిత వైద్య శిబిరం",
         "BP, sugar and eye check-up for all. Bring Aadhaar.", "అందరికీ BP, షుగర్, కంటి పరీక్షలు. ఆధార్ తీసుకురండి."),
    ]
    for t in notices:
        c.execute("INSERT INTO notices(title,title_te,body,body_te,created) VALUES(?,?,?,?,?)", (*t, iso(n)))
    c.execute("INSERT INTO complaints(kind,category,message,anon,status,created) VALUES('general','other','Please keep the Panchayat office open on Saturdays.',1,'read',?)", (iso(n - timedelta(days=4)),))


# ---------- models ----------
class GrievanceIn(BaseModel):
    title: str = Field(min_length=4, max_length=140)
    cat: str
    ward: int = Field(ge=1, le=8)
    description: str = Field(default="", max_length=2000)
    priority: str = "normal"
    name: str = ""
    phone: str = ""
    anon: bool = False


class ApplicationIn(BaseModel):
    service: str
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=10, max_length=15)
    ward: int = Field(ge=1, le=8)
    note: str = ""


class ComplaintIn(BaseModel):
    kind: str = "general"
    category: str = "other"
    message: str = Field(min_length=5, max_length=2000)
    name: str = ""
    phone: str = ""
    anon: bool = False


class VolunteerIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=10, max_length=15)
    ward: int = Field(ge=1, le=8)
    skill: str = Field(min_length=2, max_length=80)
    availability: str = "Anytime"


class RatingIn(BaseModel):
    rating: int = Field(ge=1, le=5)


class UpdateIn(BaseModel):
    status: str | None = None
    assigned: str | None = None
    note: str = ""


class StageIn(BaseModel):
    action: str  # advance | reject
    note: str = ""


class ReplyIn(BaseModel):
    status: str = "read"
    reply: str = ""


class NoticeIn(BaseModel):
    title: str
    title_te: str = ""
    body: str = ""
    body_te: str = ""


class LoginIn(BaseModel):
    pin: str


STATUSES = ["submitted", "acknowledged", "in_progress", "resolved", "rejected"]


def gid(n): return f"GS-{n:04d}"
def sid(n): return f"SV-{n:04d}"
def cid(n): return f"CM-{n:04d}"


def num(code: str, prefix: str) -> int:
    code = code.strip().upper()
    if not code.startswith(prefix + "-"):
        raise HTTPException(404, "Not found")
    try:
        return int(code.split("-", 1)[1])
    except ValueError:
        raise HTTPException(404, "Not found")


def g_out(r, admin=False):
    due = parse(r["created"]) + timedelta(days=SLA.get(r["cat"], 10))
    open_ = r["status"] not in ("resolved", "rejected")
    d = {
        "id": gid(r["id"]), "title": r["title"], "title_te": r["title_te"], "cat": r["cat"], "ward": r["ward"],
        "description": r["description"], "priority": r["priority"], "status": r["status"], "assigned": r["assigned"],
        "created": r["created"], "resolved": r["resolved"], "upvotes": r["upvotes"], "rating": r["rating"],
        "due": iso(due), "overdue": open_ and now() > due,
        "days_open": (now() - parse(r["created"])).days if open_ else None,
        "name": "" if r["anon"] else r["name"], "anon": bool(r["anon"]), "timeline": json.loads(r["timeline"] or "[]"),
    }
    if admin:
        d["phone"] = r["phone"]
        d["name"] = r["name"]
    return d


def a_out(r, admin=False):
    days = SVC_DAYS.get(r["service"], 10)
    d = {"id": sid(r["id"]), "service": r["service"], "ward": r["ward"], "stage": r["stage"], "rejected": bool(r["rejected"]),
         "created": r["created"], "due": iso(parse(r["created"]) + timedelta(days=days)), "timeline": json.loads(r["timeline"] or "[]"),
         "name": r["name"], "note": r["note"]}
    if admin:
        d["phone"] = r["phone"]
    return d


def need_admin(x_token: str = Header(default="")):
    if x_token not in TOKENS:
        raise HTTPException(401, "Admin login required")


app = FastAPI(title="GramSetu")


# ---------- public API ----------
@app.get("/api/meta")
def meta():
    return {
        "village": VILLAGE, "wards": WARDS,
        "cats": [{"id": c[0], "en": c[1], "te": c[2], "icon": c[3], "sla": c[4]} for c in CATS],
        "services": [{"id": s[0], "en": s[1], "te": s[2], "icon": s[3], "days": s[4], "docs_en": s[5], "docs_te": s[6]} for s in SERVICES],
        "stages": STAGES, "officials": OFFICIALS,
        "emergency": [
            {"en": "Ambulance", "te": "అంబులెన్స్", "num": "108"}, {"en": "Police", "te": "పోలీస్", "num": "100"},
            {"en": "Emergency", "te": "అత్యవసరం", "num": "112"}, {"en": "Fire", "te": "అగ్నిమాపక", "num": "101"},
            {"en": "Women helpline", "te": "మహిళా హెల్ప్‌లైన్", "num": "181"}, {"en": "Childline", "te": "చైల్డ్‌లైన్", "num": "1098"},
            {"en": "Electricity complaints", "te": "విద్యుత్ ఫిర్యాదులు", "num": "1912"},
        ],
    }


@app.get("/api/stats")
def stats():
    c = db()
    rows = c.execute("SELECT * FROM grievances").fetchall()
    total = len(rows)
    res = [r for r in rows if r["status"] == "resolved"]
    openr = [r for r in rows if r["status"] not in ("resolved", "rejected")]
    overdue = sum(1 for r in openr if now() > parse(r["created"]) + timedelta(days=SLA.get(r["cat"], 10)))
    avg = round(sum((parse(r["resolved"]) - parse(r["created"])).total_seconds() for r in res) / 86400 / len(res), 1) if res else 0
    vols = c.execute("SELECT COUNT(*) FROM volunteers WHERE status='approved'").fetchone()[0]
    rated = [r["rating"] for r in rows if r["rating"]]
    return {"total": total, "resolved": len(res), "pending": len(openr), "overdue": overdue, "avg_days": avg,
            "rate": round(100 * len(res) / total) if total else 0, "volunteers": vols,
            "rating": round(sum(rated) / len(rated), 1) if rated else None}


@app.get("/api/problems")
def problems():
    c = db()
    rows = c.execute("SELECT * FROM grievances").fetchall()
    cats = {k[0]: {"cat": k[0], "total": 0, "pending": 0, "in_progress": 0, "resolved": 0, "overdue": 0} for k in CATS}
    wards = {w["id"]: {"ward": w["id"], "total": 0, "pending": 0, "resolved": 0} for w in WARDS}
    trend: dict[str, dict] = {}
    for r in rows:
        k, w = cats[r["cat"]] if r["cat"] in cats else cats["other"], wards[r["ward"]]
        k["total"] += 1; w["total"] += 1
        m = parse(r["created"]).strftime("%Y-%m")
        t = trend.setdefault(m, {"month": m, "raised": 0, "resolved": 0})
        t["raised"] += 1
        if r["status"] == "resolved":
            k["resolved"] += 1; w["resolved"] += 1; t["resolved"] += 1
        elif r["status"] != "rejected":
            w["pending"] += 1
            if r["status"] == "in_progress":
                k["in_progress"] += 1
            else:
                k["pending"] += 1
            if now() > parse(r["created"]) + timedelta(days=SLA.get(r["cat"], 10)):
                k["overdue"] += 1
    top = sorted((g_out(r) for r in rows if r["status"] not in ("resolved", "rejected")), key=lambda g: -g["upvotes"])[:6]
    return {"cats": list(cats.values()), "wards": list(wards.values()), "top": top,
            "trend": sorted(trend.values(), key=lambda x: x["month"])[-6:]}


@app.get("/api/grievances")
def list_grievances(cat: str = "", ward: int = 0, status: str = "", q: str = "", sort: str = "new"):
    rows = [g_out(r) for r in db().execute("SELECT * FROM grievances").fetchall()]
    if cat: rows = [g for g in rows if g["cat"] == cat]
    if ward: rows = [g for g in rows if g["ward"] == ward]
    if status == "pending": rows = [g for g in rows if g["status"] in ("submitted", "acknowledged", "in_progress")]
    elif status: rows = [g for g in rows if g["status"] == status]
    if q:
        ql = q.lower()
        rows = [g for g in rows if ql in (g["title"] + g["title_te"] + g["description"] + g["id"]).lower()]
    rows.sort(key=(lambda g: -g["upvotes"]) if sort == "votes" else (lambda g: g["created"]), reverse=sort != "votes")
    for g in rows: g.pop("timeline")
    return rows[:200]


@app.post("/api/grievances")
def create_grievance(b: GrievanceIn):
    if b.cat not in SLA: raise HTTPException(400, "Bad category")
    tl = [new_tl("submitted", "Grievance received", "Citizen")]
    c = db()
    cur = c.execute("""INSERT INTO grievances(title,title_te,cat,ward,description,priority,name,phone,anon,status,created,upvotes,timeline)
                       VALUES(?,?,?,?,?,?,?,?,?,'submitted',?,0,?)""",
                    (b.title.strip(), "", b.cat, b.ward, b.description.strip(), b.priority if b.priority in ("normal", "high", "urgent") else "normal",
                     b.name.strip(), b.phone.strip(), int(b.anon), iso(now()), json.dumps(tl)))
    c.commit()
    return {"id": gid(cur.lastrowid)}


@app.get("/api/track/{code}")
def track(code: str):
    code = code.strip().upper()
    c = db()
    if code.startswith("SV-"):
        r = c.execute("SELECT * FROM applications WHERE id=?", (num(code, "SV"),)).fetchone()
        if not r: raise HTTPException(404, "Not found")
        return {"type": "service", "item": a_out(r)}
    if code.startswith("CM-"):
        r = c.execute("SELECT * FROM complaints WHERE id=?", (num(code, "CM"),)).fetchone()
        if not r: raise HTTPException(404, "Not found")
        return {"type": "complaint", "item": {"id": cid(r["id"]), "status": r["status"], "reply": r["reply"], "created": r["created"], "kind": r["kind"]}}
    r = c.execute("SELECT * FROM grievances WHERE id=?", (num(code, "GS"),)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    return {"type": "grievance", "item": g_out(r)}


@app.post("/api/grievances/{code}/upvote")
def upvote(code: str):
    c = db(); n = num(code, "GS")
    c.execute("UPDATE grievances SET upvotes=upvotes+1 WHERE id=?", (n,)); c.commit()
    r = c.execute("SELECT upvotes FROM grievances WHERE id=?", (n,)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    return {"upvotes": r["upvotes"]}


@app.post("/api/grievances/{code}/rate")
def rate(code: str, b: RatingIn):
    c = db(); n = num(code, "GS")
    r = c.execute("SELECT status FROM grievances WHERE id=?", (n,)).fetchone()
    if not r or r["status"] != "resolved": raise HTTPException(400, "Only resolved issues can be rated")
    c.execute("UPDATE grievances SET rating=? WHERE id=?", (b.rating, n)); c.commit()
    return {"ok": True}


@app.post("/api/applications")
def apply(b: ApplicationIn):
    if b.service not in SVC_DAYS: raise HTTPException(400, "Bad service")
    c = db()
    cur = c.execute("INSERT INTO applications(service,name,phone,ward,note,stage,created,timeline) VALUES(?,?,?,?,?,0,?,?)",
                    (b.service, b.name.strip(), b.phone.strip(), b.ward, b.note.strip(), iso(now()),
                     json.dumps([new_tl("applied", "Application received", "Citizen")])))
    c.commit()
    return {"id": sid(cur.lastrowid)}


@app.post("/api/complaints")
def complain(b: ComplaintIn):
    c = db()
    cur = c.execute("INSERT INTO complaints(kind,category,message,name,phone,anon,created) VALUES(?,?,?,?,?,?,?)",
                    ("official" if b.kind == "official" else "general", b.category, b.message.strip(),
                     "" if b.anon else b.name.strip(), "" if b.anon else b.phone.strip(), int(b.anon), iso(now())))
    c.commit()
    return {"id": cid(cur.lastrowid)}


@app.get("/api/volunteers")
def volunteers():
    return [dict(r) for r in db().execute("SELECT id,name,phone,ward,skill,availability FROM volunteers WHERE status='approved' ORDER BY ward,name")]


@app.post("/api/volunteers")
def join(b: VolunteerIn):
    c = db()
    c.execute("INSERT INTO volunteers(name,phone,ward,skill,availability,status,created) VALUES(?,?,?,?,?,'pending',?)",
              (b.name.strip(), b.phone.strip(), b.ward, b.skill.strip(), b.availability.strip(), iso(now())))
    c.commit()
    return {"ok": True}


@app.get("/api/notices")
def notices():
    return [dict(r) for r in db().execute("SELECT * FROM notices ORDER BY id DESC LIMIT 10")]


# ---------- admin API ----------
@app.post("/api/admin/login")
def login(b: LoginIn):
    if not secrets.compare_digest(b.pin, PIN): raise HTTPException(401, "Wrong PIN")
    t = secrets.token_urlsafe(24); TOKENS.add(t)
    return {"token": t}


@app.get("/api/admin/grievances", dependencies=[Depends(need_admin)])
def a_grievances():
    return [g_out(r, True) for r in db().execute("SELECT * FROM grievances ORDER BY id DESC")]


@app.patch("/api/admin/grievances/{code}", dependencies=[Depends(need_admin)])
def a_update_g(code: str, b: UpdateIn):
    c = db(); n = num(code, "GS")
    r = c.execute("SELECT * FROM grievances WHERE id=?", (n,)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    tl = json.loads(r["timeline"]); st = b.status or r["status"]; asg = r["assigned"] if b.assigned is None else b.assigned
    if st not in STATUSES: raise HTTPException(400, "Bad status")
    note = b.note.strip() or ("Status updated" if st != r["status"] else "Assigned to " + asg)
    tl.append(new_tl(st, note, asg or "Panchayat"))
    resolved = iso(now()) if st == "resolved" and r["status"] != "resolved" else (r["resolved"] if st == "resolved" else None)
    c.execute("UPDATE grievances SET status=?,assigned=?,timeline=?,resolved=? WHERE id=?", (st, asg, json.dumps(tl), resolved, n))
    c.commit()
    return {"ok": True}


@app.get("/api/admin/applications", dependencies=[Depends(need_admin)])
def a_apps():
    return [a_out(r, True) for r in db().execute("SELECT * FROM applications ORDER BY id DESC")]


@app.patch("/api/admin/applications/{code}", dependencies=[Depends(need_admin)])
def a_update_app(code: str, b: StageIn):
    c = db(); n = num(code, "SV")
    r = c.execute("SELECT * FROM applications WHERE id=?", (n,)).fetchone()
    if not r: raise HTTPException(404, "Not found")
    tl = json.loads(r["timeline"]); stage, rej = r["stage"], r["rejected"]
    if b.action == "advance" and stage < len(STAGES) - 1 and not rej:
        stage += 1; tl.append(new_tl(STAGES[stage], b.note or "Moved to next stage", "Panchayat"))
    elif b.action == "reject":
        rej = 1; tl.append(new_tl("rejected", b.note or "Application rejected", "Panchayat"))
    c.execute("UPDATE applications SET stage=?,rejected=?,timeline=? WHERE id=?", (stage, rej, json.dumps(tl), n)); c.commit()
    return {"ok": True}


@app.get("/api/admin/complaints", dependencies=[Depends(need_admin)])
def a_complaints():
    return [{**dict(r), "id": cid(r["id"])} for r in db().execute("SELECT * FROM complaints ORDER BY id DESC")]


@app.patch("/api/admin/complaints/{code}", dependencies=[Depends(need_admin)])
def a_reply(code: str, b: ReplyIn):
    c = db()
    c.execute("UPDATE complaints SET status=?, reply=? WHERE id=?", (b.status, b.reply.strip(), num(code, "CM"))); c.commit()
    return {"ok": True}


@app.get("/api/admin/volunteers", dependencies=[Depends(need_admin)])
def a_vols():
    return [dict(r) for r in db().execute("SELECT * FROM volunteers ORDER BY status DESC, id DESC")]


@app.post("/api/admin/volunteers/{vid}/{action}", dependencies=[Depends(need_admin)])
def a_vol_action(vid: int, action: str):
    c = db()
    if action == "approve": c.execute("UPDATE volunteers SET status='approved' WHERE id=?", (vid,))
    elif action == "delete": c.execute("DELETE FROM volunteers WHERE id=?", (vid,))
    else: raise HTTPException(400, "Bad action")
    c.commit()
    return {"ok": True}


@app.post("/api/admin/notices", dependencies=[Depends(need_admin)])
def a_notice(b: NoticeIn):
    c = db()
    c.execute("INSERT INTO notices(title,title_te,body,body_te,created) VALUES(?,?,?,?,?)", (b.title, b.title_te, b.body, b.body_te, iso(now())))
    c.commit()
    return {"ok": True}


@app.delete("/api/admin/notices/{nid}", dependencies=[Depends(need_admin)])
def a_notice_del(nid: int):
    c = db(); c.execute("DELETE FROM notices WHERE id=?", (nid,)); c.commit()
    return {"ok": True}


@app.get("/api/admin/export.csv", dependencies=[Depends(need_admin)])
def export():
    out = io.StringIO(); w = csv.writer(out)
    w.writerow(["ID", "Title", "Category", "Ward", "Priority", "Status", "Assigned", "Created", "Resolved", "Upvotes", "Overdue", "Name", "Phone"])
    for r in db().execute("SELECT * FROM grievances ORDER BY id"):
        g = g_out(r, True)
        w.writerow([g["id"], g["title"], g["cat"], g["ward"], g["priority"], g["status"], g["assigned"], g["created"], g["resolved"] or "", g["upvotes"], g["overdue"], g["name"], g["phone"]])
    return PlainTextResponse(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=gramsetu-grievances.csv"})


app.mount("/", StaticFiles(directory=BASE / "web", html=True), name="web")

if __name__ == "__main__":
    import uvicorn
    init_db()
    print(f"GramSetu running at http://localhost:{PORT}   (admin PIN: {PIN})")
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")
