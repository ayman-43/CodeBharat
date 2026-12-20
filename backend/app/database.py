import logging
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

BACKEND_DIR = Path(__file__).resolve().parent.parent
LOCAL_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'skillbridge.db').as_posix()}"

ACTIVE_DB_BACKEND = "sqlite_local"
DB_FALLBACK_REASON = ""


def _build_engine():
    global ACTIVE_DB_BACKEND, DB_FALLBACK_REASON
    url = settings.DATABASE_URL.strip()
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)

    if url.startswith("postgresql"):
        try:
            pg_engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 5})
            with pg_engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            ACTIVE_DB_BACKEND = "supabase_postgresql"
            DB_FALLBACK_REASON = ""
            logger.info("Connected to remote PostgreSQL database.")
            return pg_engine
        except Exception as exc:
            DB_FALLBACK_REASON = (
                f"Configured PostgreSQL endpoint unreachable from this host ({type(exc).__name__}: {str(exc)[:180]}). "
                "Using local SQLite fallback. On Supabase, copy the IPv4 Session Pooler URI "
                "(aws-0-<region>.pooler.supabase.com:5432/postgres) into backend/.env DATABASE_URL to connect directly."
            )
            logger.warning(DB_FALLBACK_REASON)

    ACTIVE_DB_BACKEND = "sqlite_local"
    sqlite_url = url if url.startswith("sqlite") else LOCAL_SQLITE_URL
    eng = create_engine(sqlite_url, connect_args={"check_same_thread": False})

    @event.listens_for(eng, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    return eng


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema_columns():
    """Lightweight safe column additions for existing local SQLite DBs."""
    alter_stmts = [
        ("student_profiles", "career_goal", "TEXT DEFAULT ''"),
        ("student_profiles", "declared_skills", "JSON DEFAULT '[]'"),
        ("student_profiles", "github_connected", "BOOLEAN DEFAULT 0"),
        ("student_profiles", "github_login", "VARCHAR(120) DEFAULT ''"),
        ("student_profiles", "github_avatar_url", "VARCHAR(500) DEFAULT ''"),
        ("student_profiles", "github_token_enc", "TEXT DEFAULT ''"),
        ("student_profiles", "github_last_sync", "DATETIME"),
        ("student_profiles", "github_sync_summary", "JSON DEFAULT '{}'"),
        ("repositories", "default_branch", "VARCHAR(80) DEFAULT 'main'"),
        ("repositories", "visibility", "VARCHAR(24) DEFAULT 'public'"),
        ("repositories", "topics", "JSON DEFAULT '[]'"),
        ("repositories", "latest_commit_sha", "VARCHAR(80) DEFAULT ''"),
        ("repositories", "analysis_status", "VARCHAR(32) DEFAULT 'analyzed'"),
        ("repositories", "skip_reason", "TEXT DEFAULT ''"),
        ("repositories", "knowledge_index", "JSON DEFAULT '{}'"),
        ("repositories", "updated_remote_at", "VARCHAR(60) DEFAULT ''"),
        ("viva_sessions", "overall_score", "FLOAT DEFAULT 0"),
        ("viva_sessions", "difficulty_level", "INTEGER DEFAULT 1"),
        ("viva_sessions", "total_questions", "INTEGER DEFAULT 6"),
        ("viva_sessions", "dimension_scores", "JSON DEFAULT '{}'"),
        ("viva_sessions", "previous_score", "FLOAT"),
        ("viva_sessions", "improvement_pct", "FLOAT"),
        ("viva_sessions", "recommendations", "JSON DEFAULT '{}'"),
        ("resumes", "is_resume_verified", "BOOLEAN DEFAULT 1"),
        ("resumes", "doc_verification", "JSON DEFAULT '{}'"),
        ("interviews", "blind_mode", "BOOLEAN DEFAULT 1"),
        ("interviews", "exam_type", "VARCHAR(40) DEFAULT 'blind_exam'"),
        ("interviews", "started_at", "DATETIME"),
        ("interviews", "ai_auto_score", "FLOAT"),
        ("interviews", "time_taken_seconds", "INTEGER DEFAULT 0"),
        ("interviews", "tab_switch_count", "INTEGER DEFAULT 0"),
        ("interviews", "paste_count", "INTEGER DEFAULT 0"),
        ("interviews", "fullscreen_exit_count", "INTEGER DEFAULT 0"),
        ("coding_submissions", "time_taken_seconds", "INTEGER DEFAULT 0"),
        ("coding_submissions", "tab_switch_count", "INTEGER DEFAULT 0"),
        ("coding_submissions", "paste_count", "INTEGER DEFAULT 0"),
        ("coding_submissions", "fullscreen_exit_count", "INTEGER DEFAULT 0"),
        ("coding_submissions", "ai_auto_score", "FLOAT"),
        ("coding_submissions", "ai_evaluation", "JSON DEFAULT '{}'"),
        ("notifications", "action_url", "VARCHAR(300) DEFAULT ''"),
    ]
    for table, col, ddl in alter_stmts:
        # One transaction per column: on PostgreSQL a failed ALTER aborts the whole
        # transaction, which used to silently skip every patch after the first failure.
        try:
            with engine.begin() as conn:
                if ACTIVE_DB_BACKEND == "sqlite_local":
                    cols = [r[1] for r in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                    if col not in cols:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
                else:
                    # Don't hang a cold start if another instance holds the table lock.
                    conn.execute(text("SET LOCAL lock_timeout = '5s'"))
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} {_postgres_ddl(ddl)}"))
        except Exception as exc:
            logger.warning("Schema patch skip for %s.%s: %s", table, col, exc)


def _postgres_ddl(ddl: str) -> str:
    """Translate the SQLite-flavoured column definitions above to PostgreSQL."""
    return (
        ddl.replace("BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE")
        .replace("BOOLEAN DEFAULT 1", "BOOLEAN DEFAULT TRUE")
        .replace("DATETIME", "TIMESTAMP")
    )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
