import logging
import os
import time
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.pool import NullPool
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

BACKEND_DIR = Path(__file__).resolve().parent.parent
LOCAL_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'skillbridge.db').as_posix()}"

ACTIVE_DB_BACKEND = "sqlite_local"
DB_FALLBACK_REASON = ""
SERVERLESS = os.environ.get("VERCEL") == "1"
IS_PRODUCTION = SERVERLESS or settings.APP_ENV.lower() == "production"


def _build_engine():
    global ACTIVE_DB_BACKEND, DB_FALLBACK_REASON
    url = settings.DATABASE_URL.strip()
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)

    if url.startswith("postgresql"):
        # Serverless (Vercel) runs many short-lived instances: a client-side pool per
        # instance exhausts Supabase's session pooler ("EMAXCONNSESSION max clients
        # reached"). Let the server-side pooler do the pooling instead; use the
        # transaction pooler (port 6543) in DATABASE_URL for production.
        if SERVERLESS:
            engine_kwargs = {"poolclass": NullPool}
        else:
            engine_kwargs = {"pool_size": 5, "max_overflow": 5, "pool_recycle": 300}
        pg_engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 5}, **engine_kwargs)
        last_exc = None
        for attempt in range(3):
            try:
                with pg_engine.connect() as conn:
                    conn.execute(text("SELECT 1"))
                ACTIVE_DB_BACKEND = "supabase_postgresql"
                DB_FALLBACK_REASON = ""
                logger.info("Connected to remote PostgreSQL database.")
                return pg_engine
            except Exception as exc:
                last_exc = exc
                logger.warning("PostgreSQL connect attempt %s failed: %s", attempt + 1, str(exc)[:200])
                time.sleep(1 + attempt)
        if IS_PRODUCTION:
            # Never switch production to a throwaway local SQLite file: it has no users
            # (logins fail) and anything written there is lost. Keep PostgreSQL; the
            # next request reconnects (pool_pre_ping) once the database is reachable.
            ACTIVE_DB_BACKEND = "supabase_postgresql"
            DB_FALLBACK_REASON = f"PostgreSQL was unreachable at startup ({type(last_exc).__name__}); retrying per request."
            logger.error(DB_FALLBACK_REASON + " %s", str(last_exc)[:300])
            return pg_engine
        DB_FALLBACK_REASON = (
            f"Configured PostgreSQL endpoint unreachable from this host ({type(last_exc).__name__}: {str(last_exc)[:180]}). "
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
    if ACTIVE_DB_BACKEND == "sqlite_local":
        for table, col, ddl in alter_stmts:
            try:
                with engine.begin() as conn:
                    cols = [r[1] for r in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                    if col not in cols:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
            except Exception as exc:
                logger.warning("Schema patch skip for %s.%s: %s", table, col, exc)
        return

    # PostgreSQL: this runs on every cold start, so read the existing columns in one
    # query and only ALTER what is missing (normally nothing). One connection; each
    # ALTER in its own savepoint so one failure cannot abort the others.
    try:
        with engine.connect() as conn:
            existing = {
                (r[0], r[1])
                for r in conn.execute(text(
                    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()"
                ))
            }
            conn.commit()  # end the implicit transaction opened by the read
            missing = [(t, c, d) for t, c, d in alter_stmts if (t, c) not in existing]
            for table, col, ddl in missing:
                try:
                    with conn.begin():
                        # Don't hang a cold start if another instance holds the table lock.
                        conn.execute(text("SET LOCAL lock_timeout = '5s'"))
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} {_postgres_ddl(ddl)}"))
                    logger.info("Schema patch added %s.%s", table, col)
                except Exception as exc:
                    logger.warning("Schema patch skip for %s.%s: %s", table, col, exc)
    except Exception as exc:
        logger.warning("Schema patch check failed: %s", exc)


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
