"""WAID is a public demo. An email selects a shared list without verifying identity."""
from contextlib import closing
import json
import os
import re
import sqlite3

from flask import Blueprint, abort, render_template, request, session

waid = Blueprint("waid", __name__, url_prefix="/waid", template_folder="templates",
                 static_folder="assets")
database = os.getenv("WAID_DATABASE", "waid.sqlite")


@waid.before_request
def check_request():
    if request.method in {"POST", "PUT"}:
        # Only the same-origin app should change the selected list.
        if not request.is_json or request.headers.get("X-WAID") != "1":
            abort(403)


@waid.after_request
def private_response(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


@waid.get("/")
def index():
    return render_template("waid.html")


@waid.post("/open")
def open_list():
    data = request.get_json()
    email = data.get("email") if isinstance(data, dict) else None
    if not isinstance(email, str):
        abort(400)
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        abort(400)
    session.clear()
    session["email"] = email
    return "", 204


@waid.post("/close")
def close_list():
    session.clear()
    return "", 204


def valid_task(task):
    if not isinstance(task, dict) or type(task.get("done")) is not bool:
        return False
    name, detail, days = task.get("name"), task.get("detail"), task.get("days")
    if not isinstance(name, str) or not name.strip() or len(name) > 100:
        return False
    if not isinstance(detail, str) or len(detail) > 180 or not isinstance(days, dict):
        return False
    return all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) and
               type(seconds) is int and 0 <= seconds <= 86400
               for date, seconds in days.items())


@waid.route("/tasks", methods=["GET", "PUT"])
def tasks():
    email = session.get("email")
    if not email:
        abort(401)
    with closing(sqlite3.connect(database)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS users (
            email TEXT PRIMARY KEY, version INTEGER DEFAULT 0, tasks TEXT DEFAULT '[]'
        )""")
        if request.method == "GET":
            row = db.execute("SELECT version, tasks FROM users WHERE email = ?", (email,)).fetchone()
            if not row:
                return {"version": 0, "tasks": []}
            return {"version": row[0], "tasks": json.loads(row[1])}

        board = request.get_json()
        if not isinstance(board, dict) or board.get("email") != email:
            abort(409)
        items = board.get("tasks")
        if not isinstance(items, list) or not all(valid_task(item) for item in items):
            abort(400)
        version = board.get("version")
        if type(version) is not int or not 0 <= version < 2**63 - 1:
            abort(400)
        db.execute("INSERT OR IGNORE INTO users (email) VALUES (?)", (email,))
        # A stale tab must never overwrite another visitor's newer edits.
        result = db.execute("""UPDATE users SET tasks = ?, version = version + 1
                               WHERE email = ? AND version = ?""",
                            (json.dumps(items), email, version))
        if not result.rowcount:
            abort(409)
        return {"version": version + 1}
