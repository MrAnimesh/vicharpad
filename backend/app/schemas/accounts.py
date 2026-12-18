"""Public API contracts. Google subject IDs stay on the server."""
from typing import Literal

from pydantic import BaseModel, Field


class Grant(BaseModel):
    code: str = Field(min_length=1, max_length=4096)


class PublicUser(BaseModel):
    name: str
    email: str
    plan: Literal["free", "plus"]


class Session(BaseModel):
    clientId: str | None
    user: PublicUser | None


class DriveAccess(BaseModel):
    token: str
    expiresIn: int
