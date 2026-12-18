"""Per-application dependencies shared by API routes."""
from typing import Annotated

from fastapi import Depends, Request

from .core.config import Settings
from .db.accounts import Accounts


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_accounts(request: Request) -> Accounts:
    return request.app.state.accounts


Config = Annotated[Settings, Depends(get_settings)]
AccountStore = Annotated[Accounts, Depends(get_accounts)]


def session_token(request: Request, settings: Config) -> str:
    return request.cookies.get(settings.cookie, "")


SessionToken = Annotated[str, Depends(session_token)]
