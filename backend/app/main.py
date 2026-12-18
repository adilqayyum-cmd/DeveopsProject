"""FastAPI application entrypoint."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.database import Base, SessionLocal, engine
from app.routers import (
    auth,
    categories,
    dashboard,
    products,
    reports,
    stock,
    suppliers,
    transactions,
)
from app.seed import seed_admin, seed_demo_data

logger = logging.getLogger("warehouse")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s - %(message)s")

APP_VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_runtime()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_admin(db)
        if settings.seed_demo_data:
            seed_demo_data(db)
            logger.info("Demo data check completed (seed_demo_data=%s).", settings.seed_demo_data)
    yield


app = FastAPI(
    title=settings.app_name,
    version=APP_VERSION,
    description="Inventory and warehouse management API with JWT authentication.",
    lifespan=lifespan,
    docs_url=None if settings.environment.lower() == "production" else "/docs",
    redoc_url=None if settings.environment.lower() == "production" else "/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for api_router in (
    auth.router,
    categories.router,
    suppliers.router,
    products.router,
    stock.router,
    transactions.router,
    dashboard.router,
    reports.router,
):
    app.include_router(api_router, prefix=settings.api_v1_prefix)


def _health_payload() -> dict:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": "ok",
        "service": settings.app_name,
        "version": APP_VERSION,
        "environment": settings.environment,
    }


@app.get("/health", tags=["Health"])
def health() -> dict:
    try:
        return _health_payload()
    except Exception:  # pragma: no cover - defensive
        logger.exception("Health check failed")
        return JSONResponse(
            status_code=503, content={"status": "error", "database": "unavailable"}
        )


@app.get(f"{settings.api_v1_prefix}/health", tags=["Health"])
def api_health() -> dict:
    try:
        return _health_payload()
    except Exception:  # pragma: no cover - defensive
        logger.exception("Health check failed")
        return JSONResponse(
            status_code=503, content={"status": "error", "database": "unavailable"}
        )
