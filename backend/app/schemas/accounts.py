"""Public API contracts. Google subject IDs stay on the server."""
import hashlib
from typing import Literal

from pydantic import BaseModel, Field


class Grant(BaseModel):
    code: str = Field(min_length=1, max_length=4096)


def workspace_id(subject: str) -> str:
    return hashlib.sha256(("pagekind.workspace:" + subject).encode()).hexdigest()


class PublicUser(BaseModel):
    workspaceId: str
    name: str
    email: str
    plan: Literal["free", "plus"]


class Session(BaseModel):
    clientId: str | None
    user: PublicUser | None


class DriveAccess(BaseModel):
    workspaceId: str
    token: str
    expiresIn: int
