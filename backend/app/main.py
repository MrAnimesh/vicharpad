"""Pagekind FastAPI entry point."""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response

from .core.config import Settings
from .db.accounts import Accounts
from .routes import auth, drive


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    accounts = Accounts(settings.db_path)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if settings.enabled:
            accounts.initialize()
        yield

    app = FastAPI(
        title="Pagekind accounts", docs_url=None, redoc_url=None, lifespan=lifespan
    )

    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.method == "POST" and (
            request.headers.get("origin") != settings.origin
            or request.headers.get("x-requested-with") != "XMLHttpRequest"
        ):
            return Response(status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    app.state.settings = settings
    app.state.accounts = accounts
    app.include_router(auth.router, prefix="/api")
    app.include_router(drive.router, prefix="/api")
    return app


app = create_app()
