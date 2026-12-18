import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from ..app.core.config import Settings
from ..app.db.accounts import Accounts
from ..app.services.google_auth import DRIVE_SCOPE
from ..app.main import create_app
from ..app.schemas.accounts import workspace_id


class AccountsTest(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.settings = Settings(
            origin="http://localhost:5173",
            db_path=Path(tmp) / "test.sqlite3",
            client_id="client",
            client_secret="secret",
        )
        self.accounts = Accounts(self.settings.db_path)
        self.client = self.enterContext(self.make_client(self.settings))
        self.claims = dict(sub="abc", email="one@example.com", name="One", email_verified=True)
        self.tokens = dict(id_token="jwt", access_token="access", expires_in=3600, scope="openid email")
        post = self.enterContext(patch("backend.app.services.google_auth.requests.post"))
        post.return_value.status_code = 200
        post.return_value.json.return_value = self.tokens
        self.verify = self.enterContext(
            patch("backend.app.services.google_auth.verify_oauth2_token", return_value=self.claims)
        )

    def make_client(self, settings):
        return TestClient(
            create_app(settings),
            base_url=settings.origin,
            headers={"Origin": settings.origin, "X-Requested-With": "XMLHttpRequest"},
        )

    def post(self, path):
        return self.client.post("/api/" + path, json={"code": "single-use", "plan": "plus"})

    def test_signup_return_and_logout(self):
        self.assertIsNone(self.client.get("/api/session").json()["user"])
        signed = self.post("sign-in")
        self.assertEqual(signed.json(), {"workspaceId": workspace_id("abc"), "plan": "free", "name": "One", "email": "one@example.com"})
        self.assertIn("HttpOnly", signed.headers["set-cookie"])
        self.assertEqual(self.verify.call_args.args[2], "client")
        old_cookie = self.client.cookies.get(self.settings.cookie)
        with self.accounts.connection() as db:
            db.execute("UPDATE accounts SET plan='plus'")
        self.claims["email"] = "updated@example.com"
        self.assertEqual(self.post("sign-in").json()["plan"], "plus")
        self.assertNotEqual(self.client.cookies.get(self.settings.cookie), old_cookie)
        current = self.client.get("/api/session").json()["user"]
        self.assertEqual(current["email"], self.claims["email"])
        self.post("sign-out")
        self.assertIsNone(self.client.get("/api/session").json()["user"])
        with self.accounts.connection() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM sessions").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT count(*) FROM accounts").fetchone()[0], 1)

    def test_drive_is_separate(self):
        self.assertEqual(self.post("drive").status_code, 401)
        self.post("sign-in")
        self.assertEqual(self.post("drive").status_code, 403)
        self.tokens["scope"] = DRIVE_SCOPE
        self.claims["sub"] = "wrong"
        self.assertEqual(self.post("drive").status_code, 403)
        self.claims["sub"] = "abc"
        self.assertEqual(self.post("drive").json(), {"workspaceId": workspace_id("abc"), "token": "access", "expiresIn": 3600})
        self.assertNotIn("access", self.client.get("/api/session").text)

    def test_origin_invalid_token_and_expiry(self):
        rejected = self.client.post(
            "/api/sign-in", headers={"Origin": "https://other.example"}, json={"code": "x"}
        )
        self.assertEqual(rejected.status_code, 403)
        self.verify.side_effect = ValueError("invalid")
        self.assertEqual(self.post("sign-in").status_code, 401)
        self.verify.side_effect = None
        self.post("sign-in")
        with self.accounts.connection() as db:
            db.execute("UPDATE sessions SET expires=0")
        self.assertIsNone(self.client.get("/api/session").json()["user"])

    def test_session_survives_new_app_instance(self):
        signed = self.post("sign-in")
        with self.make_client(self.settings) as restarted:
            restarted.cookies.update(self.client.cookies)
            result = restarted.get("/api/session")
            self.assertEqual(result.json(), {"clientId": "client", "user": signed.json()})
            self.assertEqual(result.headers["cache-control"], "no-store")

    def test_guest_mode_needs_no_database(self):
        guest = replace(self.settings, client_secret=None, db_path=self.settings.db_path.with_name("guest.db"))
        with self.make_client(guest) as client:
            self.assertEqual(client.get("/api/session").json(), {"clientId": None, "user": None})
            self.assertEqual(client.post("/api/sign-in", json={"code": "x"}).status_code, 503)
        self.assertFalse(guest.db_path.exists())
