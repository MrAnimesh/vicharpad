"""Google Drive authorization for signed-in users."""
from fastapi import APIRouter, HTTPException

from ..dependencies import AccountStore, Config, SessionToken
from ..schemas.accounts import DriveAccess, Grant
from ..services import google_auth

router = APIRouter(tags=["Drive"])


@router.post("/drive")
def connect(
    grant: Grant, settings: Config, accounts: AccountStore, token: SessionToken,
) -> DriveAccess:
    user = accounts.current(token) if settings.enabled else None
    if not user:
        raise HTTPException(401, "Sign in again before connecting Drive.")
    return google_auth.drive_access(grant.code, settings, user["sub"])
