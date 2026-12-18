"""Server-only configuration, loaded once per application instance."""
import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Settings:
    origin: str
    db_path: Path
    client_id: str | None = None
    client_secret: str | None = field(default=None, repr=False)
    session_ttl: int = 30 * 86400

    def __post_init__(self):
        url = urlsplit(self.origin)
        local = url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")
        if not self.secure and not local:
            raise ValueError("HTTPS is required outside local development")
        if not url.hostname or url.username or url.path or url.query or url.fragment:
            raise ValueError("PAGEKIND_ORIGIN must be an origin without a path")

    @property
    def secure(self) -> bool:
        return self.origin.startswith("https://")

    @property
    def cookie(self) -> str:
        return "__Host-pagekind" if self.secure else "pagekind_dev"

    @property
    def enabled(self) -> bool:
        return bool(self.client_id and self.client_secret)

    @classmethod
    def from_env(cls):
        default_db = Path.home() / ".pagekind" / "accounts.sqlite3"
        return cls(
            origin=os.getenv("PAGEKIND_ORIGIN", "http://localhost:5173").rstrip("/"),
            db_path=Path(os.getenv("PAGEKIND_DB", str(default_db))),
            client_id=os.getenv("GOOGLE_CLIENT_ID"),
            client_secret=os.getenv("GOOGLE_CLIENT_SECRET"),
        )
