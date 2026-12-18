"""Pagekind sign-in and session management."""
from fastapi import APIRouter, Response

from ..dependencies import AccountStore, Config, SessionToken
from ..schemas.accounts import Grant, PublicUser, Session, workspace_id
from ..services import google_auth

router = APIRouter(tags=["Accounts"])


@router.get("/session")
def current(settings: Config, accounts: AccountStore, token: SessionToken) -> Session:
    if not settings.enabled:
        return Session(clientId=None, user=None)
    row = accounts.current(token)
    return Session(clientId=settings.client_id, user=PublicUser(workspaceId=workspace_id(row["sub"]), **dict(row)) if row else None)


@router.post("/sign-in")
def sign_in(
    grant: Grant, response: Response, settings: Config,
    accounts: AccountStore, token: SessionToken,
) -> PublicUser:
    claims, _ = google_auth.exchange(grant.code, settings)
    row, new_token = accounts.sign_in(claims, token, settings.session_ttl)
    response.set_cookie(
        settings.cookie, new_token, max_age=settings.session_ttl,
        httponly=True, secure=settings.secure, samesite="lax",
    )
    return PublicUser(workspaceId=workspace_id(row["sub"]), **dict(row))


@router.post("/sign-out")
def sign_out(
    response: Response, settings: Config, accounts: AccountStore, token: SessionToken,
):
    if settings.enabled:
        accounts.sign_out(token)
    response.delete_cookie(
        settings.cookie, secure=settings.secure, httponly=True, samesite="lax"
    )
    return {"user": None}
