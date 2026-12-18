"""Exchange single-use Google codes and verify the resulting identity."""
import requests
from fastapi import HTTPException
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_oauth2_token

from ..core.config import Settings
from ..schemas.accounts import DriveAccess, workspace_id

DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"


def exchange(code: str, settings: Settings) -> tuple[dict, dict]:
    if not settings.enabled:
        raise HTTPException(503, "Google authorization is unavailable.")
    try:
        result = requests.post(
            "https://oauth2.googleapis.com/token",
            timeout=10,
            data={
                "client_id": settings.client_id,
                "client_secret": settings.client_secret,
                "code": code,
                "redirect_uri": settings.origin,
                "grant_type": "authorization_code",
            },
        )
        if result.status_code != 200:
            raise HTTPException(401, "Google authorization failed. Please retry.")
        tokens = result.json()
        claims = verify_oauth2_token(tokens["id_token"], GoogleRequest(), settings.client_id)
        if not claims.get("sub") or not claims.get("email") or claims.get("email_verified") is not True:
            raise HTTPException(401, "Use a verified Google account.")
        return claims, tokens
    except (GoogleAuthError, ValueError, KeyError, requests.RequestException):
        raise HTTPException(401, "Could not verify your Google account.") from None


def drive_access(code: str, settings: Settings, subject: str) -> DriveAccess:
    claims, tokens = exchange(code, settings)
    if claims["sub"] != subject:
        raise HTTPException(403, "Choose the same Google account you used for Pagekind.")
    if DRIVE_SCOPE not in tokens.get("scope", "").split():
        raise HTTPException(403, "Drive permission was not granted.")
    return DriveAccess(workspaceId=workspace_id(subject), token=tokens["access_token"], expiresIn=tokens["expires_in"])
