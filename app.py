import hmac
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, abort, flash, jsonify, redirect, render_template, request, session, url_for

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
DB_PATH = Path(os.getenv("DATABASE_PATH") or ("/tmp/christmas_friend.sqlite3" if os.getenv("VERCEL") else str(BASE_DIR / "instance" / "christmas_friend.sqlite3")))

app = Flask(__name__)
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY") or secrets.token_hex(32)
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")


def db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS participants (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                friend_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
                played_at TEXT
            );
        """)


def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


@app.context_processor
def inject_csrf():
    return {"csrf_token": csrf_token}


def require_csrf():
    sent = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token", "")
    expected = session.get("csrf_token", "")
    if not expected or not hmac.compare_digest(sent, expected):
        abort(400, "Invalid request token. Refresh and try again.")


def admin_required(view):
    from functools import wraps

    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("is_admin"):
            return redirect(url_for("admin_login"))
        return view(*args, **kwargs)
    return wrapped


def game_started(conn):
    return conn.execute(
        "SELECT 1 FROM participants WHERE friend_id IS NOT NULL LIMIT 1"
    ).fetchone() is not None


def make_assignments(conn):
    people = conn.execute("SELECT id FROM participants ORDER BY id").fetchall()
    ids = [row["id"] for row in people]
    if len(ids) < 2:
        raise ValueError("Add at least two participants before starting.")
    # A shuffled derangement: everyone gets exactly one different person.
    recipients = ids[:]
    while True:
        secrets.SystemRandom().shuffle(recipients)
        if all(giver != recipient for giver, recipient in zip(ids, recipients)):
            break
    for giver, recipient in zip(ids, recipients):
        conn.execute(
            "UPDATE participants SET friend_id = ? WHERE id = ?",
            (recipient, giver),
        )


@app.get("/")
def home():
    with db() as conn:
        people = conn.execute(
            "SELECT id, name FROM participants ORDER BY name COLLATE NOCASE"
        ).fetchall()
        available = conn.execute(
            "SELECT id, name FROM participants WHERE played_at IS NULL ORDER BY name COLLATE NOCASE"
        ).fetchall()
        total = conn.execute("SELECT COUNT(*) AS n FROM participants").fetchone()["n"]
    return render_template("index.html", participants=people, available=available, total=total)


@app.get("/api/status")
def status():
    with db() as conn:
        remaining = conn.execute(
            "SELECT COUNT(*) AS n FROM participants WHERE played_at IS NULL"
        ).fetchone()["n"]
        total = conn.execute("SELECT COUNT(*) AS n FROM participants").fetchone()["n"]
    return jsonify({"remaining": remaining, "total": total})


@app.post("/api/pick")
def pick_friend():
    require_csrf()
    participant_id = request.form.get("participant_id", type=int)
    if not participant_id:
        return jsonify({"error": "Choose your name first."}), 400

    try:
        with db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            if not game_started(conn):
                make_assignments(conn)

            person = conn.execute(
                """SELECT p.id, p.name, p.friend_id, p.played_at, f.name AS friend_name
                   FROM participants p LEFT JOIN participants f ON f.id = p.friend_id
                   WHERE p.id = ?""",
                (participant_id,),
            ).fetchone()

            if person is None:
                return jsonify({"error": "That participant is not in this game."}), 404
            if person["played_at"]:
                return jsonify({"error": "This name has already been used. Each player gets one turn."}), 409

            conn.execute(
                "UPDATE participants SET played_at = ? WHERE id = ? AND played_at IS NULL",
                (datetime.now(timezone.utc).isoformat(), participant_id),
            )
            friend_name = person["friend_name"]
            player_name = person["name"]
            remaining = conn.execute(
                "SELECT COUNT(*) AS n FROM participants WHERE played_at IS NULL"
            ).fetchone()["n"]
        return jsonify({
            "player": player_name,
            "friend": friend_name,
            "remaining": remaining,
        })
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/admin", methods=["GET"])
@admin_required
def admin_dashboard():
    with db() as conn:
        rows = conn.execute("""
            SELECT p.id, p.name, p.played_at, f.name AS friend_name
            FROM participants p
            LEFT JOIN participants f ON f.id = p.friend_id
            ORDER BY p.name COLLATE NOCASE
        """).fetchall()
        started = game_started(conn)
    return render_template("admin.html", participants=rows, started=started)


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if request.method == "POST":
        require_csrf()
        password = request.form.get("password", "")
        if not ADMIN_PASSWORD:
            flash("Admin password is not configured. Set ADMIN_PASSWORD in your .env file.", "error")
        elif hmac.compare_digest(password, ADMIN_PASSWORD):
            session.clear()
            session["is_admin"] = True
            flash("Welcome, Shiyas.", "success")
            return redirect(url_for("admin_dashboard"))
        else:
            flash("Incorrect password.", "error")
    return render_template("admin_login.html")


@app.post("/admin/logout")
@admin_required
def admin_logout():
    require_csrf()
    session.clear()
    return redirect(url_for("home"))


@app.post("/admin/add")
@admin_required
def add_participant():
    require_csrf()
    name = request.form.get("name", "").strip()
    if not name or len(name) > 35:
        flash("Enter a name between 1 and 35 characters.", "error")
    else:
        with db() as conn:
            if game_started(conn):
                flash("The game has started. Reset the game before changing the player list.", "error")
            else:
                try:
                    conn.execute("INSERT INTO participants (name) VALUES (?)", (name,))
                    flash(f"{name} added.", "success")
                except sqlite3.IntegrityError:
                    flash("That name is already on the list.", "error")
    return redirect(url_for("admin_dashboard"))


@app.post("/admin/bulk-add")
@admin_required
def bulk_add_participants():
    require_csrf()
    raw_names = request.form.get("names", "")
    names = [line.strip() for line in raw_names.splitlines() if line.strip()]
    added = 0
    duplicates = 0
    invalid = 0
    with db() as conn:
        if game_started(conn):
            flash("The game has started. Reset the game before changing the player list.", "error")
        else:
            for name in names:
                if len(name) > 35:
                    invalid += 1
                    continue
                try:
                    conn.execute("INSERT INTO participants (name) VALUES (?)", (name,))
                    added += 1
                except sqlite3.IntegrityError:
                    duplicates += 1
            summary = f"{added} participant(s) added."
            if duplicates:
                summary += f" {duplicates} duplicate(s) skipped."
            if invalid:
                summary += f" {invalid} name(s) skipped because they exceed 35 characters."
            flash(summary, "success" if added else "error")
    return redirect(url_for("admin_dashboard"))

@app.post("/admin/remove/<int:participant_id>")
@admin_required
def remove_participant(participant_id):
    require_csrf()
    with db() as conn:
        if game_started(conn):
            flash("The game has started. Reset the game before changing the player list.", "error")
        else:
            conn.execute("DELETE FROM participants WHERE id = ?", (participant_id,))
            flash("Participant removed.", "success")
    return redirect(url_for("admin_dashboard"))


@app.post("/admin/reset")
@admin_required
def reset_game():
    require_csrf()
    with db() as conn:
        conn.execute("UPDATE participants SET friend_id = NULL, played_at = NULL")
    flash("Game reset. All participants can play again.", "success")
    return redirect(url_for("admin_dashboard"))


@app.errorhandler(400)
def bad_request(error):
    if request.path.startswith("/api/"):
        return jsonify({"error": str(error.description)}), 400
    return render_template("index.html", participants=[], total=0), 400


init_db()

if __name__ == "__main__":
    # Debug mode stays off because this server is shared on your local Wi-Fi.
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=False)
