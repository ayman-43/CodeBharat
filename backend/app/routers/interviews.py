import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal, get_db
from app.models import CodingQuestion, CodingSubmission, Interview, InterviewEvent, Notification, User
from app.security import decode_token, get_current_user, log_audit, require_roles
from app.services.assessment_engine import record_skill_evidence
from app.services.gamification import award_xp
from app.services.interview_ws import ws_manager
from app.services.llm_provider import llm_provider
from app.services.sandbox_runner import evaluate_against_tests, execute_code, get_sandbox_capabilities

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/interviews", tags=["interviews"])


class CodeExecuteRequest(BaseModel):
    language: str = "python"
    code: str
    stdin: str = ""
    question_id: Optional[str] = None


class CodingQuestionCreate(BaseModel):
    title: str
    domain_slug: str = "programming-dsa"
    skill_slug: str = "python"
    difficulty: str = "medium"
    prompt: str
    starter_code: Dict[str, str] = {}
    test_cases: List[Dict] = []


class InterviewCreate(BaseModel):
    student_id: str
    job_id: Optional[str] = None
    coding_question_id: Optional[str] = None
    title: str
    duration_minutes: int = 45
    scheduled_at: Optional[str] = None
    blind_mode: bool = True
    exam_type: str = "blind_exam"  # blind_exam | live_coding_interview
    evaluation_criteria: List[str] = ["Problem Solving", "Code Quality", "Edge Cases", "Technical Explanation"]


class ScheduleUpdateRequest(BaseModel):
    scheduled_at: str
    duration_minutes: Optional[int] = None
    note: str = ""


class BulkExamRequest(BaseModel):
    job_id: str
    title: str
    scheduled_at: Optional[str] = None
    duration_minutes: int = 45
    blind_mode: bool = True
    start_immediately: bool = False


class CustomExamRequest(BaseModel):
    job_id: Optional[str] = None
    title: str
    student_ids: List[str]
    existing_question_id: Optional[str] = None
    question_title: str = ""
    question_prompt: str = ""
    difficulty: str = "medium"
    skill_slug: str = "python"
    test_cases: List[Dict] = []
    duration_minutes: int = 30
    scheduled_at: Optional[str] = None
    blind_mode: bool = True
    start_immediately: bool = False


class CodeSubmitRequest(BaseModel):
    language: str = "python"
    code: str
    time_taken_seconds: int = 0
    tab_switch_count: int = 0
    paste_count: int = 0
    fullscreen_exit_count: int = 0


class InterviewEventCreate(BaseModel):
    event_type: str
    severity: str = "advisory"
    payload: Dict = {}


class TerminateExamRequest(BaseModel):
    reason: str = "tab_switch"
    detail: str = "Candidate switched browser tab or left the exam window."
    time_taken_seconds: int = 0
    tab_switch_count: int = 1
    paste_count: int = 0
    fullscreen_exit_count: int = 0


class AiFollowupRequest(BaseModel):
    code: str = ""
    context: str = ""


class InterviewEvaluateRequest(BaseModel):
    technical_score: float
    communication_score: float
    summary: str
    recommendation: str = "strong_hire"  # strong_hire | hire | hold | needs_more_evidence


@router.get("/rtc-config")
def rtc_config(user: User = Depends(get_current_user)):
    """ICE servers for the exam's WebRTC screen share and webcam.

    Public STUN only works when at least one side has a reachable address; TURN
    relays are needed for students behind symmetric NAT (campus Wi-Fi, mobile data).
    Configure TURN_URLS / TURN_USERNAME / TURN_CREDENTIAL to enable them.
    """
    settings = get_settings()
    servers: List[Dict] = [
        {"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]},
    ]
    turn_urls = [u.strip() for u in settings.TURN_URLS.split(",") if u.strip()]
    if turn_urls:
        servers.append({"urls": turn_urls, "username": settings.TURN_USERNAME, "credential": settings.TURN_CREDENTIAL})
    return {"ice_servers": servers, "turn_enabled": bool(turn_urls)}


@router.get("/sandbox-capabilities")
def sandbox_capabilities():
    return get_sandbox_capabilities()


@router.post("/compiler/execute")
def run_compiler(payload: CodeExecuteRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.question_id:
        q = db.query(CodingQuestion).filter(CodingQuestion.id == payload.question_id).first()
        if q and q.test_cases:
            return evaluate_against_tests(payload.language, payload.code, q.test_cases)
    return execute_code(payload.language, payload.code, payload.stdin)


@router.get("/questions")
def list_questions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(CodingQuestion).all()
    return [
        {
            "id": q.id,
            "title": q.title,
            "domain_slug": q.domain_slug,
            "skill_slug": q.skill_slug,
            "difficulty": q.difficulty,
            "prompt": q.prompt,
            "starter_code": q.starter_code,
            "public_test_cases": [tc for tc in (q.test_cases or []) if not tc.get("is_hidden")],
        }
        for q in rows
    ]


@router.post("/questions")
def create_question(payload: CodingQuestionCreate, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    q = CodingQuestion(created_by=user.id, **payload.model_dump())
    db.add(q)
    db.commit()
    db.refresh(q)
    return {"id": q.id, "title": q.title}


@router.get("")
def list_interviews(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "student":
        rows = db.query(Interview).filter(Interview.student_id == user.id).order_by(Interview.created_at.desc()).all()
    elif user.role == "recruiter":
        rows = db.query(Interview).filter(Interview.recruiter_id == user.id).order_by(Interview.created_at.desc()).all()
    else:
        rows = db.query(Interview).order_by(Interview.created_at.desc()).all()

    out = []
    for iv in rows:
        st = db.query(User).filter(User.id == iv.student_id).first()
        rc = db.query(User).filter(User.id == iv.recruiter_id).first() if iv.recruiter_id else None
        q = db.query(CodingQuestion).filter(CodingQuestion.id == iv.coding_question_id).first() if iv.coding_question_id else None
        subs = db.query(CodingSubmission).filter(CodingSubmission.interview_id == iv.id).order_by(CodingSubmission.created_at.desc()).all()
        out.append({
            "id": iv.id,
            "title": iv.title,
            "job_id": iv.job_id,
            "student_id": iv.student_id,
            "student_name": f"Candidate SB-{iv.student_id[:6].upper()}" if (user.role == "recruiter" and getattr(iv, "blind_mode", False) and iv.status != "completed") else (st.full_name if st else "Student"),
            "blind_mode": bool(getattr(iv, "blind_mode", False)),
            "exam_type": getattr(iv, "exam_type", "live_coding_interview") or "live_coding_interview",
            "recruiter_name": rc.full_name if rc else "Interviewer",
            "question_title": q.title if q else "Open Coding Session",
            "status": iv.status,
            "duration_minutes": iv.duration_minutes,
            "scheduled_at": iv.scheduled_at.isoformat() if iv.scheduled_at else "",
            "started_at": iv.started_at.isoformat() if getattr(iv, "started_at", None) else "",
            "consent_accepted": iv.consent_accepted,
            "technical_score": iv.technical_score,
            "communication_score": iv.communication_score,
            "ai_auto_score": getattr(iv, "ai_auto_score", None),
            "time_taken_seconds": getattr(iv, "time_taken_seconds", 0) or 0,
            "tab_switch_count": getattr(iv, "tab_switch_count", 0) or 0,
            "paste_count": getattr(iv, "paste_count", 0) or 0,
            "fullscreen_exit_count": getattr(iv, "fullscreen_exit_count", 0) or 0,
            "evaluation_report": iv.evaluation_report,
            "latest_submission_score": subs[0].score if subs else None,
            "live_room": ws_manager.room_snapshot(iv.id),
        })
    return out


def _fmt_dt(dt: datetime) -> str:
    try:
        return dt.strftime("%d %b %Y, %I:%M %p")
    except Exception:
        return str(dt)


@router.post("")
def create_interview(payload: InterviewCreate, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    from app.models import Application
    q_id = payload.coding_question_id
    if not q_id:
        default_q = db.query(CodingQuestion).first()
        q_id = default_q.id if default_q else None

    sched = datetime.now(timezone.utc)
    if payload.scheduled_at:
        try:
            sched = datetime.fromisoformat(payload.scheduled_at.replace("Z", "+00:00"))
        except Exception:
            pass

    iv = Interview(
        job_id=payload.job_id,
        student_id=payload.student_id,
        recruiter_id=user.id,
        coding_question_id=q_id,
        title=payload.title,
        duration_minutes=payload.duration_minutes,
        scheduled_at=sched,
        blind_mode=payload.blind_mode,
        exam_type=payload.exam_type,
        evaluation_criteria=payload.evaluation_criteria,
    )
    db.add(iv)
    db.flush()

    if payload.job_id:
        app_row = db.query(Application).filter(Application.job_id == payload.job_id, Application.student_id == payload.student_id).first()
        if app_row:
            app_row.stage = "exam_scheduled"

    mode_label = "Blind Technical Exam & Live Interview" if payload.blind_mode else "Live Coding Interview"
    db.add(Notification(
        user_id=payload.student_id,
        title=f"📅 {mode_label} Scheduled: {payload.title}",
        message=f"Date & Time: {_fmt_dt(sched)} · Duration: {payload.duration_minutes} min. You'll receive an instant alert the moment the recruiter starts the exam.",
        kind="interview_scheduled",
        action_url=f"/interview/{iv.id}",
    ))
    db.commit()
    db.refresh(iv)
    log_audit(db, action="interview.scheduled", actor_id=user.id, actor_role=user.role, resource_type="interview", resource_id=iv.id, details={"scheduled_at": _fmt_dt(sched), "blind_mode": payload.blind_mode})
    return {"id": iv.id, "title": iv.title, "status": iv.status, "scheduled_at": iv.scheduled_at.isoformat(), "blind_mode": iv.blind_mode}


@router.patch("/{interview_id}/schedule")
def update_schedule(interview_id: str, payload: ScheduleUpdateRequest, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    try:
        iv.scheduled_at = datetime.fromisoformat(payload.scheduled_at.replace("Z", "+00:00"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid date/time format.")
    if payload.duration_minutes:
        iv.duration_minutes = payload.duration_minutes
    db.add(Notification(
        user_id=iv.student_id,
        title=f"📅 Schedule Updated: {iv.title}",
        message=f"New Date & Time: {_fmt_dt(iv.scheduled_at)} ({iv.duration_minutes} min). {payload.note}",
        kind="interview_scheduled",
        action_url=f"/interview/{iv.id}",
    ))
    db.commit()
    return {"id": iv.id, "scheduled_at": iv.scheduled_at.isoformat()}


@router.post("/{interview_id}/start")
async def start_exam_live(interview_id: str, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview / exam not found")
    iv.status = "live"
    iv.started_at = datetime.now(timezone.utc)
    db.add(InterviewEvent(interview_id=iv.id, user_id=user.id, event_type="exam_started", severity="info", payload={"started_by": user.full_name}))
    db.add(Notification(
        user_id=iv.student_id,
        title=f"🔴 EXAM STARTED: {iv.title}",
        message=f"The recruiter has started your {'blind coding exam' if iv.blind_mode else 'live coding interview'}! Click now to enter the room.",
        kind="exam_started",
        action_url=f"/interview/{iv.id}",
    ))
    db.commit()
    await ws_manager.broadcast(iv.id, {"type": "exam_started", "interview_id": iv.id, "title": iv.title, "started_at": iv.started_at.isoformat()})
    log_audit(db, action="interview.exam_started", actor_id=user.id, actor_role=user.role, resource_type="interview", resource_id=iv.id)
    return {"id": iv.id, "status": "live", "started_at": iv.started_at.isoformat(), "student_notified": True}


@router.post("/bulk-exam")
async def schedule_bulk_blind_exam(payload: BulkExamRequest, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    from app.models import Application
    apps = db.query(Application).filter(Application.job_id == payload.job_id).all()
    if not apps:
        raise HTTPException(status_code=404, detail="No applicants found for this role yet.")
    default_q = db.query(CodingQuestion).first()
    sched = datetime.now(timezone.utc)
    if payload.scheduled_at:
        try:
            sched = datetime.fromisoformat(payload.scheduled_at.replace("Z", "+00:00"))
        except Exception:
            pass
    created_ids = []
    for a in apps:
        existing = db.query(Interview).filter(Interview.job_id == payload.job_id, Interview.student_id == a.student_id, Interview.status.in_(["scheduled", "live"])).first()
        if existing:
            iv = existing
        else:
            iv = Interview(
                job_id=payload.job_id,
                student_id=a.student_id,
                recruiter_id=user.id,
                coding_question_id=default_q.id if default_q else None,
                title=payload.title,
                duration_minutes=payload.duration_minutes,
                scheduled_at=sched,
                blind_mode=payload.blind_mode,
                exam_type="blind_exam",
                status="live" if payload.start_immediately else "scheduled",
                started_at=datetime.now(timezone.utc) if payload.start_immediately else None,
            )
            db.add(iv)
            db.flush()
        if payload.start_immediately:
            iv.status = "live"
            iv.started_at = datetime.now(timezone.utc)
        a.stage = "exam_scheduled"
        db.add(Notification(
            user_id=a.student_id,
            title=(f"🔴 EXAM STARTED: {payload.title}" if payload.start_immediately else f"📅 Blind Exam Scheduled: {payload.title}"),
            message=(
                f"Your blind coding exam has started NOW! Click to join."
                if payload.start_immediately
                else f"Date & Time: {_fmt_dt(sched)} · Duration: {payload.duration_minutes} min (Blind Talent Mode)."
            ),
            kind=("exam_started" if payload.start_immediately else "interview_scheduled"),
            action_url=f"/interview/{iv.id}",
        ))
        created_ids.append(iv.id)
    db.commit()
    return {"count": len(created_ids), "interview_ids": created_ids, "started": payload.start_immediately}


@router.post("/create-custom-exam")
async def create_custom_exam(payload: CustomExamRequest, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    from app.models import Application
    if not payload.student_ids:
        raise HTTPException(status_code=400, detail="Select at least one applied student to add to the exam.")

    # Either reuse an existing coding question or create the recruiter's custom question
    q_id = payload.existing_question_id
    if not q_id and payload.question_title.strip() and payload.question_prompt.strip():
        clean_tests = [
            {"stdin": str(tc.get("stdin", "")), "expected_stdout": str(tc.get("expected_stdout", "")).strip(), "is_hidden": bool(tc.get("is_hidden", False))}
            for tc in (payload.test_cases or [])
            if str(tc.get("expected_stdout", "")).strip() != ""
        ]
        if not clean_tests:
            clean_tests = [{"stdin": "", "expected_stdout": "", "is_hidden": False}]
        new_q = CodingQuestion(
            created_by=user.id,
            title=payload.question_title.strip(),
            domain_slug="programming-dsa",
            skill_slug=payload.skill_slug or "python",
            difficulty=payload.difficulty or "medium",
            prompt=payload.question_prompt.strip(),
            starter_code={"python": "# Write your Python solution here\n# Read inputs using input() and print() the answer\n"},
            test_cases=clean_tests,
        )
        db.add(new_q)
        db.flush()
        q_id = new_q.id
    elif not q_id:
        first_q = db.query(CodingQuestion).first()
        q_id = first_q.id if first_q else None

    sched = datetime.now(timezone.utc)
    if payload.scheduled_at:
        try:
            sched = datetime.fromisoformat(payload.scheduled_at.replace("Z", "+00:00"))
        except Exception:
            pass

    created_ids = []
    for sid in set(payload.student_ids):
        iv = Interview(
            job_id=payload.job_id,
            student_id=sid,
            recruiter_id=user.id,
            coding_question_id=q_id,
            title=payload.title.strip() or "Live Coding Exam",
            duration_minutes=max(5, min(180, payload.duration_minutes)),
            scheduled_at=sched,
            blind_mode=payload.blind_mode,
            exam_type="blind_exam",
            status="live" if payload.start_immediately else "scheduled",
            started_at=datetime.now(timezone.utc) if payload.start_immediately else None,
        )
        db.add(iv)
        db.flush()

        if payload.job_id:
            app_row = db.query(Application).filter(Application.job_id == payload.job_id, Application.student_id == sid).first()
            if app_row:
                app_row.stage = "exam_scheduled"

        db.add(Notification(
            user_id=sid,
            title=(f"🔴 EXAM STARTED: {iv.title}" if payload.start_immediately else f"📅 Coding Exam Scheduled: {iv.title}"),
            message=(
                f"Your timed coding exam ({iv.duration_minutes} min, tab detection active) has started NOW! Click to join."
                if payload.start_immediately
                else f"Date & Time: {_fmt_dt(sched)} · Duration: {iv.duration_minutes} min. You'll get an instant alert when it starts."
            ),
            kind=("exam_started" if payload.start_immediately else "interview_scheduled"),
            action_url=f"/interview/{iv.id}",
        ))
        created_ids.append(iv.id)

    db.commit()
    log_audit(db, action="interview.custom_exam_created", actor_id=user.id, actor_role=user.role, resource_type="exam", resource_id=str(q_id), details={"students": len(created_ids), "started": payload.start_immediately})
    return {"count": len(created_ids), "interview_ids": created_ids, "question_id": q_id, "started": payload.start_immediately}


@router.delete("/{interview_id}")
def delete_interview(interview_id: str, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Exam/interview not found")
    if user.role == "recruiter" and iv.recruiter_id and iv.recruiter_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    db.query(CodingSubmission).filter(CodingSubmission.interview_id == iv.id).delete()
    db.query(InterviewEvent).filter(InterviewEvent.interview_id == iv.id).delete()
    db.delete(iv)
    db.commit()
    log_audit(db, action="interview.deleted", actor_id=user.id, actor_role=user.role, resource_type="interview", resource_id=interview_id, severity="warning")
    return {"deleted": True, "id": interview_id}


@router.get("/{interview_id}")
def get_interview(interview_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if user.role == "student" and iv.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    q = db.query(CodingQuestion).filter(CodingQuestion.id == iv.coding_question_id).first() if iv.coding_question_id else None
    subs = db.query(CodingSubmission).filter(CodingSubmission.interview_id == iv.id).order_by(CodingSubmission.created_at.desc()).all()
    events = db.query(InterviewEvent).filter(InterviewEvent.interview_id == iv.id).order_by(InterviewEvent.created_at.desc()).limit(50).all()
    return {
        "id": iv.id,
        "title": iv.title,
        "status": iv.status,
        "student_id": iv.student_id,
        "recruiter_id": iv.recruiter_id,
        "duration_minutes": iv.duration_minutes,
        "consent_accepted": iv.consent_accepted,
        "evaluation_criteria": iv.evaluation_criteria,
        "technical_score": iv.technical_score,
        "communication_score": iv.communication_score,
        "ai_auto_score": getattr(iv, "ai_auto_score", None),
        "time_taken_seconds": getattr(iv, "time_taken_seconds", 0) or 0,
        "tab_switch_count": getattr(iv, "tab_switch_count", 0) or 0,
        "paste_count": getattr(iv, "paste_count", 0) or 0,
        "fullscreen_exit_count": getattr(iv, "fullscreen_exit_count", 0) or 0,
        "evaluation_report": iv.evaluation_report,
        "live_room": ws_manager.room_snapshot(iv.id),
        "sandbox_capabilities": get_sandbox_capabilities(),
        "question": {
            "id": q.id,
            "title": q.title,
            "skill_slug": q.skill_slug,
            "difficulty": q.difficulty,
            "prompt": q.prompt,
            "starter_code": q.starter_code,
            "public_test_cases": [tc for tc in (q.test_cases or []) if not tc.get("is_hidden")],
        } if q else None,
        "submissions": [
            {
                "id": s.id,
                "language": s.language,
                "source_code": s.source_code if (user.role in ("recruiter", "admin") or s.student_id == user.id) else "",
                "passed_tests": s.passed_tests,
                "total_tests": s.total_tests,
                "score": s.score,
                "execution_time_ms": s.execution_time_ms,
                "time_taken_seconds": getattr(s, "time_taken_seconds", 0) or 0,
                "tab_switch_count": getattr(s, "tab_switch_count", 0) or 0,
                "paste_count": getattr(s, "paste_count", 0) or 0,
                "fullscreen_exit_count": getattr(s, "fullscreen_exit_count", 0) or 0,
                "ai_auto_score": getattr(s, "ai_auto_score", None),
                "ai_evaluation": getattr(s, "ai_evaluation", {}) or {},
                "sandbox_backend": s.sandbox_backend,
                "test_results": s.test_results,
                "created_at": s.created_at.isoformat(),
            }
            for s in subs
        ],
        "events": [
            {"id": e.id, "event_type": e.event_type, "severity": e.severity, "payload": e.payload, "created_at": e.created_at.isoformat()}
            for e in events
        ],
    }


@router.post("/{interview_id}/consent")
def accept_consent(interview_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if iv.status == "terminated":
        raise HTTPException(status_code=403, detail="This exam has already been terminated and marked FAILED.")
    iv.consent_accepted = True
    iv.status = "live"
    if not iv.started_at:
        iv.started_at = datetime.now(timezone.utc)
    db.add(InterviewEvent(interview_id=iv.id, user_id=user.id, event_type="consent", severity="info", payload={"notice": "Candidate consented to live webcam, screen share monitoring, and strict tab-switch auto-termination."}))
    db.commit()
    return {"consent_accepted": True, "status": iv.status}


@router.post("/{interview_id}/submit-code")
def submit_code(interview_id: str, payload: CodeSubmitRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if iv.status == "terminated":
        raise HTTPException(status_code=403, detail="Exam terminated due to tab switch / proctoring violation. Further submissions are locked (FAILED — 0/100).")
    q = db.query(CodingQuestion).filter(CodingQuestion.id == iv.coding_question_id).first() if iv.coding_question_id else None
    tests = q.test_cases if q and q.test_cases else [{"stdin": "", "expected_stdout": "", "is_hidden": False}]
    res = evaluate_against_tests(payload.language, payload.code, tests)

    # Server-side time & proctoring aggregation (never rely solely on client counts)
    tab_db = db.query(InterviewEvent).filter(InterviewEvent.interview_id == iv.id, InterviewEvent.event_type.in_(["tab_switch", "tab_blur"])).count()
    paste_db = db.query(InterviewEvent).filter(InterviewEvent.interview_id == iv.id, InterviewEvent.event_type == "paste_attempt").count()
    fs_db = db.query(InterviewEvent).filter(InterviewEvent.interview_id == iv.id, InterviewEvent.event_type == "fullscreen_exit").count()
    tab_count = max(payload.tab_switch_count, tab_db)
    paste_count = max(payload.paste_count, paste_db)
    fs_count = max(payload.fullscreen_exit_count, fs_db)

    time_sec = max(1, int(payload.time_taken_seconds))
    if getattr(iv, "started_at", None):
        started = iv.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        elapsed_srv = int((datetime.now(timezone.utc) - started).total_seconds())
        if elapsed_srv > 0:
            time_sec = max(time_sec, min(elapsed_srv, iv.duration_minutes * 60 + 600))

    # --- AI Automatic Grading (Correctness 55% + Timing 15% + Code Quality 30%) ---
    alloc_sec = max(60, (iv.duration_minutes or 45) * 60)
    correctness = float(res["score"])
    if correctness >= 60:
        # Reward timely completion within allocated exam window
        ratio = time_sec / alloc_sec
        timing_score = 98.0 if ratio <= 0.35 else (90.0 if ratio <= 0.6 else (78.0 if ratio <= 1.0 else 58.0))
    else:
        timing_score = max(25.0, correctness * 0.6)

    code_quality = 72.0 if len(payload.code.strip()) >= 30 else 35.0
    ai_feedback = f"Passed {res['passed_tests']}/{res['total_tests']} automated tests in {time_sec // 60}m {time_sec % 60}s."
    provider_used = "deterministic_evidence_engine"

    if llm_provider.is_live_llm():
        grade = llm_provider.generate_json(
            (
                "You are a fair senior technical interviewer grading a coding exam submission. "
                "Evaluate ONLY code quality, readability, time/space complexity, and edge-case handling (0-100). "
                "Do NOT penalize minor style quirks. Return JSON strictly: "
                '{"code_quality_score": float 0..100, "complexity": string, "feedback": string, "strengths": [string], "improvements": [string]}'
            ),
            (
                f"Problem: {q.title if q else 'Coding Task'}\nPrompt: {q.prompt if q else ''}\n"
                f"Language: {payload.language}\nTests passed: {res['passed_tests']}/{res['total_tests']}\n"
                f"Time taken: {time_sec}s / {alloc_sec}s\nTab switches (advisory): {tab_count}\nCode:\n{payload.code[:4000]}"
            ),
        )
        if grade and "code_quality_score" in grade:
            code_quality = float(max(0, min(100, grade["code_quality_score"])))
            ai_feedback = str(grade.get("feedback", ai_feedback))[:450]
            provider_used = llm_provider.active_provider_name()
            ai_extra = {
                "complexity": str(grade.get("complexity", "")),
                "strengths": [str(x) for x in (grade.get("strengths") or [])][:3],
                "improvements": [str(x) for x in (grade.get("improvements") or [])][:3],
            }
        else:
            ai_extra = {"complexity": "", "strengths": [], "improvements": []}
    else:
        ai_extra = {"complexity": "", "strengths": [], "improvements": []}

    ai_auto_score = round(min(100.0, correctness * 0.55 + timing_score * 0.15 + code_quality * 0.30), 1)
    proctoring_status = (
        "Clean session (0 tab switches logged)"
        if (tab_count == 0 and paste_count == 0 and fs_count == 0)
        else f"Advisory review flag: {tab_count} tab switch(es), {paste_count} paste attempt(s), {fs_count} fullscreen exit(s). Human recruiter review required — never auto-disqualified."
    )
    ai_eval = {
        "ai_auto_score": ai_auto_score,
        "breakdown": {
            "test_correctness": round(correctness, 1),
            "timing_efficiency": round(timing_score, 1),
            "code_quality": round(code_quality, 1),
        },
        "weights": {"test_correctness": 0.55, "timing_efficiency": 0.15, "code_quality": 0.30},
        "time_taken_seconds": time_sec,
        "proctoring_summary": proctoring_status,
        "feedback": ai_feedback,
        "provider_used": provider_used,
        **ai_extra,
    }

    sub = CodingSubmission(
        interview_id=iv.id,
        question_id=q.id if q else None,
        student_id=iv.student_id,
        language=payload.language,
        source_code=payload.code,
        passed_tests=res["passed_tests"],
        total_tests=res["total_tests"],
        score=res["score"],
        execution_time_ms=res["execution_time_ms"],
        memory_kb=res["memory_kb"],
        time_taken_seconds=time_sec,
        tab_switch_count=tab_count,
        paste_count=paste_count,
        fullscreen_exit_count=fs_count,
        ai_auto_score=ai_auto_score,
        ai_evaluation=ai_eval,
        status="completed" if res["passed_tests"] == res["total_tests"] else "partial",
        stderr=res.get("stderr", ""),
        test_results=res["test_results"],
        sandbox_backend=res["sandbox_backend"],
    )
    db.add(sub)
    db.flush()

    # Persist preliminary AI grade on Interview (Recruiter can keep OR override!)
    iv.ai_auto_score = ai_auto_score
    iv.technical_score = ai_auto_score
    iv.time_taken_seconds = time_sec
    iv.tab_switch_count = tab_count
    iv.paste_count = paste_count
    iv.fullscreen_exit_count = fs_count
    iv.status = "submitted"
    iv.evaluation_report = {
        **(iv.evaluation_report or {}),
        "ai_auto_evaluation": ai_eval,
        "summary": ai_feedback,
        "recruiter_override": False,
    }

    if q and res["sandbox_backend"] != "none":
        record_skill_evidence(
            db, iv.student_id, q.skill_slug, "interview", f"coding:{sub.id}",
            ai_auto_score, 0.85,
            f"Coding exam '{q.title}': AI Auto-Score {ai_auto_score}/100 ({res['passed_tests']}/{res['total_tests']} tests, {time_sec // 60}m {time_sec % 60}s).",
            verified=True,
        )

    # Notify RECRUITER immediately so they can inspect code, proctoring & keep/change marks!
    if iv.recruiter_id:
        cand_label = f"Candidate SB-{iv.student_id[:6].upper()}" if getattr(iv, "blind_mode", False) else user.full_name
        db.add(Notification(
            user_id=iv.recruiter_id,
            title=f"Exam Submitted: {iv.title}",
            message=f"{cand_label} submitted code in {time_sec // 60}m {time_sec % 60}s · AI Score: {ai_auto_score}/100 · Tabs: {tab_count}. Click to review or adjust marks.",
            kind="exam_submitted",
            action_url=f"/interview/{iv.id}",
        ))
    db.add(Notification(
        user_id=iv.student_id,
        title=f"Exam Submitted: {iv.title}",
        message=f"Preliminary AI Auto-Score: {ai_auto_score}/100 (Time: {time_sec // 60}m {time_sec % 60}s). Recruiter may review and adjust final marks.",
        kind="exam_evaluated",
        action_url=f"/interview/{iv.id}",
    ))
    award_xp(db, iv.student_id, "coding_interview", 100, f"Submitted coding exam for {iv.title}")
    db.commit()
    return {"submission_id": sub.id, "ai_auto_score": ai_auto_score, "ai_evaluation": ai_eval, **res}


@router.post("/{interview_id}/event")
async def log_interview_event(interview_id: str, payload: InterviewEventCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if payload.event_type == "paste_attempt":
        iv.paste_count = (iv.paste_count or 0) + 1
    elif payload.event_type == "fullscreen_exit":
        iv.fullscreen_exit_count = (iv.fullscreen_exit_count or 0) + 1
    elif payload.event_type in ("tab_switch", "tab_blur"):
        iv.tab_switch_count = (iv.tab_switch_count or 0) + 1
    db.add(InterviewEvent(
        interview_id=iv.id,
        user_id=user.id,
        event_type=payload.event_type,
        severity=payload.severity,
        payload=payload.payload,
    ))
    db.commit()
    await ws_manager.broadcast(iv.id, {
        "type": "proctor_event",
        "event_type": payload.event_type,
        "severity": payload.severity,
        "payload": payload.payload,
        "tab_switch_count": iv.tab_switch_count or 0,
        "paste_count": iv.paste_count or 0,
        "fullscreen_exit_count": iv.fullscreen_exit_count or 0,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return {"logged": True}


async def _perform_termination(
    db: Session,
    iv: Interview,
    actor_id: str,
    actor_role: str,
    actor_name: str,
    reason: str,
    detail: str,
    time_taken_seconds: int = 0,
    tab_switch_count: int = 0,
    paste_count: int = 0,
    fullscreen_exit_count: int = 0,
) -> Dict:
    if iv.status == "terminated":
        return {
            "status": "terminated",
            "result": "FAILED",
            "technical_score": iv.technical_score,
            "evaluation_report": iv.evaluation_report,
            "already_terminated": True,
        }
    if iv.status in ("submitted", "completed") and actor_role == "student":
        return {"status": iv.status, "already_finished": True}

    now_iso = datetime.now(timezone.utc).isoformat()
    time_sec = max(0, int(time_taken_seconds))
    if getattr(iv, "started_at", None):
        started = iv.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        elapsed_srv = int((datetime.now(timezone.utc) - started).total_seconds())
        if elapsed_srv > 0:
            time_sec = max(time_sec, min(elapsed_srv, (iv.duration_minutes or 45) * 60 + 600))

    is_tab_violation = ("tab" in reason) or ("blur" in reason) or ("focus" in reason)
    iv.status = "terminated"
    iv.technical_score = 0.0
    iv.communication_score = 0.0
    iv.ai_auto_score = 0.0
    iv.time_taken_seconds = time_sec
    iv.tab_switch_count = max(iv.tab_switch_count or 0, int(tab_switch_count), 1 if is_tab_violation else 0)
    iv.paste_count = max(iv.paste_count or 0, int(paste_count))
    iv.fullscreen_exit_count = max(iv.fullscreen_exit_count or 0, int(fullscreen_exit_count))

    terminated_by = "Examiner" if actor_role in ("recruiter", "admin") else "Auto-Proctor"
    summary = f"Exam TERMINATED and marked FAILED (0/100) by {terminated_by}. Reason: {detail}"
    iv.evaluation_report = {
        **(iv.evaluation_report or {}),
        "terminated": True,
        "result": "FAILED",
        "termination_reason": reason,
        "termination_detail": detail,
        "terminated_at": now_iso,
        "terminated_by": actor_name if actor_role in ("recruiter", "admin") else "Strict AI Auto-Proctor",
        "recruiter_override": False,
        "recommendation": "terminated_failed",
        "summary": summary,
    }
    db.add(InterviewEvent(
        interview_id=iv.id,
        user_id=actor_id,
        event_type="exam_terminated",
        severity="critical",
        payload={"reason": reason, "detail": detail, "result": "FAILED", "time_taken_seconds": time_sec},
    ))

    if iv.recruiter_id:
        st_user = db.query(User).filter(User.id == iv.student_id).first()
        cand_label = f"Candidate SB-{iv.student_id[:6].upper()}" if getattr(iv, "blind_mode", False) else (st_user.full_name if st_user else "Student")
        db.add(Notification(
            user_id=iv.recruiter_id,
            title=f"EXAM TERMINATED (FAILED): {iv.title}",
            message=f"{cand_label} failed — {detail}",
            kind="exam_terminated",
            action_url=f"/interview/{iv.id}",
        ))
    db.add(Notification(
        user_id=iv.student_id,
        title=f"Exam Terminated — FAILED: {iv.title}",
        message=f"{detail} Final score recorded as 0/100 (FAILED). Contact your examiner if this was accidental.",
        kind="exam_terminated",
        action_url=f"/interview/{iv.id}",
    ))
    log_audit(
        db,
        action="interview.terminated",
        actor_id=actor_id,
        actor_role=actor_role,
        resource_type="interview",
        resource_id=iv.id,
        severity="critical",
        details={"reason": reason, "detail": detail, "result": "FAILED"},
    )
    db.commit()

    await ws_manager.broadcast(iv.id, {
        "type": "exam_terminated",
        "interview_id": iv.id,
        "status": "terminated",
        "result": "FAILED",
        "reason": reason,
        "detail": detail,
        "technical_score": 0.0,
        "tab_switch_count": iv.tab_switch_count,
        "terminated_at": now_iso,
        "summary": summary,
    })
    return {
        "status": "terminated",
        "result": "FAILED",
        "technical_score": 0.0,
        "reason": reason,
        "detail": detail,
        "evaluation_report": iv.evaluation_report,
    }


@router.post("/{interview_id}/terminate")
async def terminate_exam(interview_id: str, payload: TerminateExamRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if user.role == "student" and iv.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if user.role == "recruiter" and iv.recruiter_id and iv.recruiter_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    return await _perform_termination(
        db=db,
        iv=iv,
        actor_id=user.id,
        actor_role=user.role,
        actor_name=user.full_name,
        reason=payload.reason,
        detail=payload.detail,
        time_taken_seconds=payload.time_taken_seconds,
        tab_switch_count=payload.tab_switch_count,
        paste_count=payload.paste_count,
        fullscreen_exit_count=payload.fullscreen_exit_count,
    )


@router.post("/{interview_id}/ai-followup")
def ai_followup(interview_id: str, payload: AiFollowupRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    code = payload.code.lower()
    questions = []
    if "for " in code and "for " in code[code.find("for ") + 4:]:
        questions.append("Your solution appears to use nested loops — what is the current time complexity, and can you reduce it with a hash map or sorting?")
    if "try:" not in code:
        questions.append("How would your code behave on empty input, duplicate keys, or unexpected types?")
    questions.append("Walk through the trickiest edge case you considered while implementing this.")

    if llm_provider.is_live_llm():
        ans = llm_provider.generate_text(
            "Generate 2 concise technical interview follow-up questions based strictly on the candidate's code.",
            f"Code:\n{payload.code[:2500]}\nContext: {payload.context}",
        )
        if ans:
            questions = [ln.strip("- ").strip() for ln in ans.splitlines() if ln.strip()][:3]

    db.add(InterviewEvent(interview_id=interview_id, user_id=user.id, event_type="ai_followup", severity="info", payload={"questions": questions}))
    db.commit()
    return {"questions": questions, "provider_used": llm_provider.active_provider_name()}


@router.post("/{interview_id}/evaluate")
def evaluate_interview(interview_id: str, payload: InterviewEvaluateRequest, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    iv.technical_score = round(max(0.0, min(100.0, payload.technical_score)), 1)
    iv.communication_score = round(max(0.0, min(100.0, payload.communication_score)), 1)
    iv.status = "completed"
    prev_report = iv.evaluation_report or {}
    was_override = getattr(iv, "ai_auto_score", None) is not None and abs(iv.technical_score - iv.ai_auto_score) >= 0.1
    iv.evaluation_report = {
        **prev_report,
        "summary": payload.summary,
        "recommendation": payload.recommendation,
        "evaluated_by": user.full_name,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "recruiter_override": was_override,
        "ai_auto_score_original": getattr(iv, "ai_auto_score", None),
        "fairness_note": "Technical score recorded independently of communication style or accent.",
    }
    q = db.query(CodingQuestion).filter(CodingQuestion.id == iv.coding_question_id).first() if iv.coding_question_id else None
    skill_slug = q.skill_slug if q else "python"
    record_skill_evidence(
        db, iv.student_id, skill_slug, "interview", f"interview:{iv.id}",
        iv.technical_score, 0.90,
        f"Recruiter-finalized exam '{iv.title}': {iv.technical_score}/100 ({payload.recommendation}{' — adjusted from AI score' if was_override else ''}).",
        verified=True,
    )
    db.add(Notification(
        user_id=iv.student_id,
        title=f"Final Exam Marks Published: {iv.title}",
        message=f"Final Score: {iv.technical_score}/100 (Comm: {iv.communication_score}/100). {'Adjusted by recruiter.' if was_override else 'Confirmed by recruiter.'}",
        kind="interview",
        action_url=f"/interview/{iv.id}",
    ))
    db.commit()
    return {"status": "completed", "evaluation_report": iv.evaluation_report}


@router.websocket("/ws/interview/{interview_id}")
async def interview_websocket(websocket: WebSocket, interview_id: str, token: str = ""):
    if not token:
        await websocket.close(code=4001)
        return
    try:
        payload = decode_token(token)
        user_id = payload.get("sub")
    except Exception:
        await websocket.close(code=4001)
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            await websocket.close(code=4003)
            return
        iv = db.query(Interview).filter(Interview.id == interview_id).first()
        if not iv:
            await websocket.close(code=4004)
            return
        if user.role == "student" and iv.student_id != user.id:
            await websocket.close(code=4003)
            return
        if user.role == "recruiter" and iv.recruiter_id and iv.recruiter_id != user.id:
            await websocket.close(code=4003)
            return
        full_name, role = user.full_name, user.role
    finally:
        db.close()

    conn_id = await ws_manager.connect(interview_id, websocket, user_id, full_name, role)
    # Tell the newly joined socket its own conn_id + current participants
    try:
        await websocket.send_json({
            "type": "welcome",
            "conn_id": conn_id,
            "user_id": user_id,
            "role": role,
            "participants": ws_manager.list_participants(interview_id),
        })
    except Exception:
        ws_manager.disconnect(interview_id, websocket)
        return

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue
            msg_type = data.get("type", "chat")

            # Keep-alive from the client; never relay it to the room
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "media_state":
                updated = ws_manager.update_media_state(interview_id, websocket, data)
                await ws_manager.broadcast(interview_id, {
                    "type": "media_state",
                    "conn_id": conn_id,
                    "sender_id": user_id,
                    "sender_name": full_name,
                    "sender_role": role,
                    "media_state": updated,
                    "participants": ws_manager.list_participants(interview_id),
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                })
                continue

            if msg_type == "face_status":
                updated = ws_manager.update_media_state(interview_id, websocket, {
                    "face_count": data.get("face_count", 0),
                    "face_state": data.get("face_state", "ok"),
                })
                await ws_manager.broadcast(interview_id, {
                    "type": "face_status",
                    "conn_id": conn_id,
                    "sender_role": role,
                    "face_count": updated.get("face_count", 0),
                    "face_state": updated.get("face_state", "ok"),
                    "warning": str(data.get("warning", ""))[:200],
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }, exclude=websocket)
                continue

            if msg_type == "terminate_exam":
                tdb = SessionLocal()
                try:
                    tiv = tdb.query(Interview).filter(Interview.id == interview_id).first()
                    if tiv:
                        await _perform_termination(
                            db=tdb,
                            iv=tiv,
                            actor_id=user_id,
                            actor_role=role,
                            actor_name=full_name,
                            reason=str(data.get("reason", "tab_switch")),
                            detail=str(data.get("detail", "Candidate switched tab or violated proctoring policy.")),
                            time_taken_seconds=int(data.get("time_taken_seconds", 0) or 0),
                            tab_switch_count=int(data.get("tab_switch_count", 0) or 0),
                            paste_count=int(data.get("paste_count", 0) or 0),
                            fullscreen_exit_count=int(data.get("fullscreen_exit_count", 0) or 0),
                        )
                finally:
                    tdb.close()
                continue

            # Relay live screen/webcam fallback frames only to examiners (never back to student)
            if msg_type in ("screen_frame", "cam_frame"):
                frame_data = data.get("data", "")
                if isinstance(frame_data, str) and len(frame_data) < 400_000:
                    await ws_manager.broadcast(interview_id, {
                        "type": msg_type,
                        "sender_conn_id": conn_id,
                        "sender_role": role,
                        "data": frame_data,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    }, exclude=websocket)
                continue

            outbound = {
                **data,
                "sender_conn_id": conn_id,
                "sender_id": user_id,
                "sender_name": full_name,
                "sender_role": role,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            target_conn_id = data.get("target_conn_id")
            if target_conn_id and msg_type in ("webrtc_offer", "webrtc_answer", "webrtc_ice", "webrtc_request_stream"):
                await ws_manager.send_to_connection_id(interview_id, str(target_conn_id), outbound, exclude=websocket)
            else:
                exclude = websocket if msg_type in ("webrtc_offer", "webrtc_answer", "webrtc_ice", "webrtc_request_stream", "code_update") else None
                await ws_manager.broadcast(interview_id, outbound, exclude=exclude)
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # malformed frame, abrupt network drop, platform recycling the socket
        logger.info("Interview socket %s for %s closed: %s", conn_id, interview_id, exc)
    finally:
        # Always leave the room, otherwise examiners keep seeing a "ghost" student
        # who is online but never sends video.
        ws_manager.disconnect(interview_id, websocket)
        try:
            await ws_manager.broadcast(interview_id, {
                "type": "presence",
                "event": "left",
                "conn_id": conn_id,
                "user_id": user_id,
                "full_name": full_name,
                "role": role,
                "participants": ws_manager.list_participants(interview_id),
            })
        except Exception:
            pass
