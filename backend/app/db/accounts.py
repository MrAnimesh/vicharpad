"""SQLite persistence for accounts and opaque sessions."""
import hashlib
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Accounts:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def initialize(self):
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS accounts (
                    sub TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL,
                    plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','plus')),
                    created INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    digest TEXT PRIMARY KEY, sub TEXT NOT NULL, expires INTEGER NOT NULL
                );
            """)

    def current(self, token: str) -> sqlite3.Row | None:
        with self.connection() as db:
            return db.execute("""
                SELECT a.* FROM accounts a JOIN sessions s USING(sub)
                WHERE digest=? AND expires>?
            """, (_digest(token), int(time.time()))).fetchone()

    def sign_in(self, claims: dict, previous: str, ttl: int) -> tuple[sqlite3.Row, str]:
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        with self.connection() as db:
            db.execute("""
                INSERT INTO accounts(sub,email,name,created) VALUES (?,?,?,?)
                ON CONFLICT(sub) DO UPDATE SET email=excluded.email, name=excluded.name
            """, (claims["sub"], claims["email"], claims.get("name", ""), now))
            db.execute("DELETE FROM sessions WHERE digest=? OR expires<=?",
                       (_digest(previous), now))
            db.execute("INSERT INTO sessions VALUES (?,?,?)",
                       (_digest(token), claims["sub"], now + ttl))
            user = db.execute("SELECT * FROM accounts WHERE sub=?",
                              (claims["sub"],)).fetchone()
        return user, token

    def sign_out(self, token: str):
        with self.connection() as db:
            db.execute("DELETE FROM sessions WHERE digest=?", (_digest(token),))
