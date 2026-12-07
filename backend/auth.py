"""Account provisioning, login throttling, and opaque browser sessions."""

import hashlib
import re
import secrets
import time
from contextlib import closing
from urllib.parse import urlsplit

import click
from flask import g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

MANAGER = "manager"
ASSOCIATE = "associate"
ROLES = (MANAGER, ASSOCIATE)
SESSION_COOKIE = "smartstock_session"
SESSION_SECONDS = 8 * 60 * 60
LOCK_SECONDS = 15 * 60
MAX_FAILURES = 5
MANAGER_ACTIONS = {
    "create_product", "update_product", "delete_product", "update_sale_date", "cancel_sale",
}
DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(32))


def username_key(value):
    if isinstance(value, str):
        value = value.strip().lower()
        if re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,63}", value):
            return value
    return None


def session_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def register_auth(app, connect):
    @app.cli.command("create-user")
    @click.option("--username", prompt=True)
    @click.option("--role", type=click.Choice(ROLES), prompt=True)
    @click.password_option()
    def create_user(username, role, password):
        """Create a local account with an interactive password prompt."""
        username = username_key(username)
        if username is None:
            raise click.ClickException("Use 3–64 letters, digits, dots, dashes, or underscores.")
        if not 12 <= len(password) <= 256:
            raise click.ClickException("Passwords must be 12–256 characters.")
        password_hash = generate_password_hash(password)
        with closing(connect()) as db, db:
            created = db.execute(
                "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?) "
                "ON CONFLICT(username) DO NOTHING", (username, password_hash, role),
            ).rowcount
        if not created:
            raise click.ClickException("That username already exists.")
        click.echo("Account created.")

    @app.before_request
    def protect_api():
        if not request.path.startswith("/api/"):
            return None
        if request.endpoint == "login":
            return check_write_request()

        token = request.cookies.get(SESSION_COOKIE, "")
        g.session_key = session_digest(token) if len(token) == 43 else None
        g.user = None
        if g.session_key:
            with closing(connect()) as db:
                g.user = db.execute(
                    "SELECT u.id, u.username, u.role, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id "
                    "WHERE s.token_hash = ? AND s.expires_at > ?",
                    (g.session_key, int(time.time())),
                ).fetchone()
        if g.user is None:
            return jsonify(error="Sign in to continue."), 401
        if request.endpoint in MANAGER_ACTIONS and g.user["role"] != MANAGER:
            return jsonify(error="A Store Manager must perform this action."), 403
        return check_write_request()

    @app.after_request
    def prevent_private_caching(response):
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/auth/session")
    def active_session():
        return jsonify(user=dict(g.user))

    @app.post("/api/auth/login")
    def login():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify(error="Enter a username and password."), 400
        username = username_key(payload.get("username"))
        password = payload.get("password")
        if not username or not isinstance(password, str) or len(password) > 256:
            return jsonify(error="Invalid username or password."), 401

        with closing(connect()) as db:
            user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
            if user and user["locked_until"] > int(time.time()):
                return locked_response(user["locked_until"])
            valid = check_password_hash(user["password_hash"] if user else DUMMY_HASH, password)
            if user is None:
                return jsonify(error="Invalid username or password."), 401

            with db:
                db.execute("BEGIN IMMEDIATE")
                now = int(time.time())
                current = db.execute("SELECT failed_attempts, locked_until FROM users WHERE id = ?", (user["id"],)).fetchone()
                if current["locked_until"] > now:
                    return locked_response(current["locked_until"])
                if not valid:
                    failures = 1 if current["locked_until"] else current["failed_attempts"] + 1
                    locked_until = now + LOCK_SECONDS if failures >= MAX_FAILURES else 0
                    db.execute("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?",
                               (failures, locked_until, user["id"]))
                    if locked_until:
                        return locked_response(locked_until)
                    return jsonify(error="Invalid username or password."), 401

                token = secrets.token_urlsafe(32)
                db.execute("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?", (user["id"],))
                db.execute("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?",
                           (now, session_digest(request.cookies.get(SESSION_COOKIE, ""))))
                db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (session_digest(token), user["id"], now + SESSION_SECONDS))

        response = jsonify(user={"id": user["id"], "username": user["username"],
                                 "role": user["role"], "expires_at": now + SESSION_SECONDS})
        response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                            secure=request.is_secure or app.config["SESSION_COOKIE_SECURE"], samesite="Strict")
        return response

    @app.post("/api/auth/logout")
    def logout():
        with closing(connect()) as db, db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (g.session_key,))
        response = app.response_class(status=204)
        response.delete_cookie(SESSION_COOKIE, httponly=True,
                               secure=request.is_secure or app.config["SESSION_COOKIE_SECURE"], samesite="Strict")
        return response


def check_write_request():
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return None
    origin = request.headers.get("Origin")
    if request.headers.get("X-Smartstock-Request") != "1" or (origin and urlsplit(origin).netloc != request.host):
        return jsonify(error="The request could not be verified."), 403
    return None


def locked_response(locked_until):
    seconds = max(1, locked_until - int(time.time()))
    return jsonify(error="Too many attempts. Try again later."), 429, {"Retry-After": str(seconds)}
