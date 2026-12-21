from datetime import datetime, timezone
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Repository, StudentProfile, User, VivaSession
from app.security import log_audit, require_roles
from app.services.adaptive_viva_engine import (
    DIMENSION_WEIGHTS,
    DIFFICULTY_LABELS,
    _collect_evidence_pool,
    evaluate_viva_answer_strict,
    finalize_adaptive_viva,
    generate_grounded_question,
)
from app.services.github_oauth_sync import (
    create_oauth_state,
    encrypt_github_token,
    fetch_github_user,
    sync_all_github_repositories,
    verify_oauth_state,
)

router = APIRouter(prefix="/api/github", tags=["github-viva"])
settings = get_settings()

TOTAL_VIVA_QUESTIONS = 6


class TokenConnectRequest(BaseModel):
    access_token: str = Field(min_length=10, max_length=300)


class VivaAnswerBody(BaseModel):
    question_id: str
    answer_text: str
    input_mode: str = "text"  # text | voice


def _get_or_create_prof(db: Session, user_id: str) -> StudentProfile:
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user_id).first()
    if not prof:
        prof = StudentProfile(user_id=user_id)
        db.add(prof)
        db.flush()
    return prof


def _serialize_session(v: VivaSession) -> dict:
    return {
        "id": v.id,
        "project_name": v.project_name,
        "status": v.status,
        "difficulty_level": getattr(v, "difficulty_level", 1) or 1,
        "difficulty_label": DIFFICULTY_LABELS.get(getattr(v, "difficulty_level", 1) or 1, "Beginner"),
        "total_questions": getattr(v, "total_questions", TOTAL_VIVA_QUESTIONS) or TOTAL_VIVA_QUESTIONS,
        "questions": v.questions or [],
        "answers": v.answers or [],
        "overall_score": getattr(v, "overall_score", 0.0) or v.technical_score or 0.0,
        "dimension_scores": getattr(v, "dimension_scores", {}) or {},
        "dimension_weights": DIMENSION_WEIGHTS,
        "previous_score": getattr(v, "previous_score", None),
        "improvement_pct": getattr(v, "improvement_pct", None),
        "recommendations": getattr(v, "recommendations", {}) or {},
        "understanding_report": v.understanding_report or {},
        "created_at": v.created_at.isoformat() if v.created_at else "",
        "completed_at": v.completed_at.isoformat() if v.completed_at else None,
    }


@router.get("/status")
def github_status(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = _get_or_create_prof(db, user.id)
    summary = prof.github_sync_summary or {}
    # Metadata only — NEVER expose raw source code or access token!
    repos = (
        db.query(Repository)
        .filter(Repository.student_id == user.id, Repository.source_type == "github_oauth")
        .order_by(Repository.created_at.desc())
        .all()
    )
    return {
        "connected": bool(prof.github_connected),
        "github_login": prof.github_login or "",
        "github_avatar_url": prof.github_avatar_url or "",
        "oauth_configured": bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET),
        "oauth_redirect_uri": settings.GITHUB_OAUTH_REDIRECT_URI,
        "last_sync": prof.github_last_sync.isoformat() if prof.github_last_sync else None,
        "discovered": summary.get("discovered", len(repos)),
        "analyzed": summary.get("analyzed", sum(1 for r in repos if r.analysis_status == "analyzed")),
        "cached": summary.get("cached", sum(1 for r in repos if r.analysis_status == "cached")),
        "skipped": summary.get("skipped", sum(1 for r in repos if r.analysis_status == "skipped")),
        "unavailable": summary.get("unavailable", sum(1 for r in repos if r.analysis_status == "unavailable")),
        "languages": summary.get("languages", []),
        "technologies": summary.get("technologies", []),
        "ai_overview": summary.get("ai_overview", ""),
        "errors": summary.get("errors", []),
    }


@router.get("/oauth/start")
def oauth_start(user: User = Depends(require_roles("student"))):
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
        return {
            "oauth_configured": False,
            "authorize_url": None,
            "setup_instructions": (
                "Create a GitHub OAuth App (Settings → Developer Settings → OAuth Apps) with callback URL "
                f"`{settings.GITHUB_OAUTH_REDIRECT_URI}`, then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `backend/.env`."
            ),
        }
    state = create_oauth_state(user.id)
    params = {
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": settings.GITHUB_OAUTH_REDIRECT_URI,
        "scope": "repo read:user",
        "state": state,
    }
    return {
        "oauth_configured": True,
        "authorize_url": f"https://github.com/login/oauth/authorize?{urlencode(params)}",
    }


@router.get("/oauth/callback")
def oauth_callback(code: str = "", state: str = "", db: Session = Depends(get_db)):
    base_redirect = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/student/projects"
    user_id = verify_oauth_state(state)
    if not code or not user_id:
        return RedirectResponse(url=f"{base_redirect}?github=error_state")

    try:
        resp = httpx.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            json={
                "client_id": settings.GITHUB_CLIENT_ID,
                "client_secret": settings.GITHUB_CLIENT_SECRET,
                "code": code,
                "redirect_uri": settings.GITHUB_OAUTH_REDIRECT_URI,
            },
            timeout=15.0,
        )
        token_data = resp.json()
        access_token = token_data.get("access_token", "")
        if not access_token:
            return RedirectResponse(url=f"{base_redirect}?github=error_token")
    except Exception:
        return RedirectResponse(url=f"{base_redirect}?github=error_exchange")

    gh_user, err = fetch_github_user(access_token)
    if not gh_user:
        return RedirectResponse(url=f"{base_redirect}?github=error_profile")

    prof = _get_or_create_prof(db, user_id)
    prof.github_connected = True
    prof.github_login = gh_user.get("login", "")
    prof.github_avatar_url = gh_user.get("avatar_url", "")
    prof.github_url = gh_user.get("html_url", "")
    prof.github_token_enc = encrypt_github_token(access_token)
    db.commit()
    log_audit(db, action="github.oauth_connected", actor_id=user_id, actor_role="student", resource_type="github", resource_id=prof.github_login)
    return RedirectResponse(url=f"{base_redirect}?github=connected")


@router.post("/connect-token")
def connect_with_token(payload: TokenConnectRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    """Optional dev/testing path to connect a real GitHub account via read-only PAT before OAuth App keys are created."""
    raw_token = payload.access_token.strip()
    gh_user, err = fetch_github_user(raw_token)
    if not gh_user:
        raise HTTPException(status_code=400, detail=f"GitHub rejected this token: {err}")

    prof = _get_or_create_prof(db, user.id)
    prof.github_connected = True
    prof.github_login = gh_user.get("login", "")
    prof.github_avatar_url = gh_user.get("avatar_url", "")
    prof.github_url = gh_user.get("html_url", "")
    prof.github_token_enc = encrypt_github_token(raw_token)
    db.commit()
    log_audit(db, action="github.token_connected", actor_id=user.id, actor_role="student", resource_type="github", resource_id=prof.github_login)
    # Automatically trigger initial full-pagination sync!
    summary = sync_all_github_repositories(db, user, force_refresh=False)
    return {"connected": True, "github_login": prof.github_login, "sync": summary}


@router.post("/disconnect")
def disconnect_github(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = _get_or_create_prof(db, user.id)
    prof.github_connected = False
    prof.github_token_enc = ""
    db.commit()
    return {"disconnected": True}


@router.post("/sync")
def sync_repos(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    try:
        return sync_all_github_repositories(db, user, force_refresh=False)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@router.post("/viva/start")
def start_auto_viva(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    """
    ONE-ACTION Student Orchestrator:
    1) Verifies GitHub authorization.
    2) Automatically synchronizes ALL accessible repositories (incremental cache).
    3) Generates the first evidence-grounded Groq viva question directly from real code.
    4) Starts the adaptive viva session immediately.
    """
    prof = _get_or_create_prof(db, user.id)
    if not prof.github_connected or not prof.github_token_enc:
        raise HTTPException(status_code=400, detail="Please connect your GitHub account first to start your automatic AI Viva Quiz.")

    sync_summary = sync_all_github_repositories(db, user, force_refresh=False)
    evidence_pool = _collect_evidence_pool(db, user.id)
    if not evidence_pool:
        raise HTTPException(
            status_code=400,
            detail="No analyzable source code files were found in your accessible GitHub repositories. Check repository permissions or push source files and retry.",
        )

    first_q = generate_grounded_question(evidence_pool, difficulty=2, already_asked_keys=[], q_index=0)
    session = VivaSession(
        student_id=user.id,
        project_name="GitHub Automatic AI Viva",
        status="in_progress",
        difficulty_level=2,
        total_questions=TOTAL_VIVA_QUESTIONS,
        questions=[first_q],
        answers=[],
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    log_audit(db, action="github_viva.started", actor_id=user.id, actor_role="student", resource_type="viva", resource_id=session.id, details={"discovered": sync_summary.get("discovered", 0)})
    return {"session": _serialize_session(session), "sync": sync_summary}


@router.post("/viva/{session_id}/answer")
def submit_auto_viva_answer(
    session_id: str,
    payload: VivaAnswerBody,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    session = db.query(VivaSession).filter(VivaSession.id == session_id, VivaSession.student_id == user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Viva session not found.")
    if session.status == "completed":
        raise HTTPException(status_code=400, detail="This viva session is already completed.")

    questions = list(session.questions or [])
    current_q = next((q for q in questions if q.get("id") == payload.question_id), None)
    if not current_q:
        raise HTTPException(status_code=404, detail="Question not found in session.")

    ev = evaluate_viva_answer_strict(current_q, payload.answer_text, input_mode=payload.input_mode)
    answers = [a for a in (session.answers or []) if a.get("question_id") != payload.question_id]
    answers.append({
        "question_id": payload.question_id,
        "repo_name": current_q.get("repo_name", ""),
        "file_path": current_q.get("file_path", ""),
        "question": current_q.get("question", ""),
        "difficulty_label": current_q.get("difficulty_label", ""),
        "answer_text": payload.answer_text,
        "input_mode": payload.input_mode,
        **ev,
    })
    session.answers = answers

    # Adaptive difficulty progression (1..4)
    w_score = ev.get("weighted_score", 0.0)
    curr_diff = getattr(session, "difficulty_level", 2) or 2
    if w_score >= 75:
        next_diff = min(4, curr_diff + 1)
    elif w_score < 50:
        next_diff = max(1, curr_diff - 1)
    else:
        next_diff = curr_diff
    session.difficulty_level = next_diff

    total_q = getattr(session, "total_questions", TOTAL_VIVA_QUESTIONS) or TOTAL_VIVA_QUESTIONS
    if len(answers) >= total_q:
        finalize_adaptive_viva(db, user, session)
        return {"completed": True, "last_evaluation": ev, "session": _serialize_session(session)}

    evidence_pool = _collect_evidence_pool(db, user.id)
    asked_keys = [f"{q.get('repo_name')}::{q.get('file_path')}" for q in questions]
    next_q = generate_grounded_question(
        evidence_pool,
        difficulty=next_diff,
        already_asked_keys=asked_keys,
        q_index=len(questions),
        previous_weak_hint=ev.get("recommended_followup_hint", ""),
    )
    questions.append(next_q)
    session.questions = questions
    db.commit()
    db.refresh(session)
    return {"completed": False, "last_evaluation": ev, "session": _serialize_session(session)}


@router.get("/viva/history")
def viva_history(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = (
        db.query(VivaSession)
        .filter(VivaSession.student_id == user.id, VivaSession.project_name == "GitHub Automatic AI Viva")
        .order_by(VivaSession.created_at.desc())
        .limit(15)
        .all()
    )
    return [_serialize_session(v) for v in rows]


@router.get("/viva/{session_id}")
def get_auto_viva(session_id: str, user: User = Depends(require_roles("student", "admin")), db: Session = Depends(get_db)):
    v = db.query(VivaSession).filter(VivaSession.id == session_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Viva session not found.")
    if user.role == "student" and v.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    return _serialize_session(v)
