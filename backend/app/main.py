from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import ACTIVE_DB_BACKEND, DB_FALLBACK_REASON, Base, SessionLocal, engine, ensure_schema_columns
from app.routers import admin, analysis, assessments, auth, challenges, credentials, github_viva, interviews, lab, market, rag, recruiter, student
from app.seed import seed_database
from app.services.llm_provider import llm_provider

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema_columns()
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Evidence-based Talent Discovery, Multi-Agent Skill Verification, Adaptive Assessments & Intelligent Recruitment Ecosystem.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "SkillBridge AI API",
        "llm_provider": llm_provider.active_provider_name(),
        "live_llm": llm_provider.is_live_llm(),
        "tavily_enabled": bool(settings.TAVILY_API_KEY),
        "database_backend": ACTIVE_DB_BACKEND,
        "db_fallback_reason": DB_FALLBACK_REASON,
        "supabase_url": settings.SUPABASE_URL,
    }


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "error_type": type(exc).__name__},
    )


app.include_router(auth.router)
app.include_router(student.router)
app.include_router(analysis.router)
app.include_router(github_viva.router)
app.include_router(assessments.router)
app.include_router(rag.router)
app.include_router(recruiter.router)
app.include_router(interviews.router)
app.include_router(challenges.router)
app.include_router(credentials.router)
app.include_router(market.router)
app.include_router(admin.router)
app.include_router(lab.router)
