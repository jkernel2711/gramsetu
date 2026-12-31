<div align="center">

# GramSetu

**Villagers report a problem and follow it until the panchayat fixes it. English and Telugu.**

![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white) ![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)

<img src="docs/screenshot.jpg" width="860" alt="GramSetu">

</div>

In many villages, reporting a broken street light means visiting an office and hoping. GramSetu gives every request a number that anyone can follow until the work is done.

## For villagers
- **Report a problem** or **apply for a service** and get a tracking ID.
- **Track it** from the first request to the day it is fixed, then rate the result.
- **Public board:** upvote the issues that matter to you.
- **Village problems:** what is pending, ward by ward.
- **Complaint box:** private or anonymous.
- **Volunteers and notices** in one place.
- **English and Telugu**, switched with one tap.

## For the panchayat office
A PIN-protected desk to update requests, applications and complaints, approve volunteers, post notices and export everything as CSV.

## Quick start
```bash
git clone https://github.com/jkernel2711/gramsetu.git
cd gramsetu
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python server.py
```
Open http://localhost:7970. Phones on the same Wi-Fi can use it too.

On a Mac you can double-click **`OPEN.command`** instead. Needs Python 3.10 or newer.

> **Before real use,** set your own office PIN: `GRAMSETU_PIN=your-pin python server.py`. The default is 1234.

## Inside
`server.py` is the whole backend (FastAPI and SQLite). `web/` is the site, with every translated line in `web/js/i18n.js`. It starts with made-up sample reports, and saves to `gramsetu.db` on your computer.
