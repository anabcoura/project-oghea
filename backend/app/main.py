from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, harden_database_security
from app.core.security import is_allowed_origin
from app.models import models  # noqa: F401
from app.routers import aim, auth, xp_accounts
from app.services.seed_service import seed_initial_data

STATE_CHANGING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    harden_database_security()
    with SessionLocal() as db:
        seed_initial_data(db)
    yield


app = FastAPI(
    title="Oghea OS API",
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)


@app.middleware("http")
async def security_and_csrf_middleware(request: Request, call_next):
    # CSRF defense-in-depth: validate Origin / Referer on state-changing browser requests
    if request.method in STATE_CHANGING_METHODS:
        origin = request.headers.get("origin") or request.headers.get("referer") or ""
        if origin:
            if not is_allowed_origin(origin):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Origem da requisicao nao autorizada."},
                )
        elif settings.is_production and request.cookies:
            return JSONResponse(
                status_code=403,
                content={"detail": "Cabecalho Origin obrigatorio para requisicoes autenticadas."},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, max-age=0"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(auth.router)
app.include_router(xp_accounts.router)
app.include_router(aim.router)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "oghea-backend"}
