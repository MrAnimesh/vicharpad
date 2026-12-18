"""Compatibility entry point for existing Uvicorn deployments."""
from .app.main import app, create_app

__all__ = ["app", "create_app"]
