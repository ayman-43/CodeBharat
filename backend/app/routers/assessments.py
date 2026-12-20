from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Assessment, AssessmentQuestion, AssessmentResponse, ScoreAppeal, User
from app.security import log_audit, require_roles
from app.services.assessment_engine import (
    SUPPORTED_LANGUAGES,
    adjust_difficulty,
    evaluate_response,
    finalize_assessment,
    pick_next_adaptive_question,
    serialize_question,
)
from app.services.gamification import award_xp

router = APIRouter(prefix="/api/assessments", tags=["assessments"])


class StartAssessmentRequest(BaseModel):
    domain_slug: str = "data-science"
    target_skills: List[str] = ["python", "sql", "machine-learning"]
    language: str = "en"


class AutosaveRequest(BaseModel):
    question_id: str
    draft_text: str = ""
    selected_option: Optional[int] = None


class SubmitAnswerRequest(BaseModel):
    question_id: str
    selected_option: Optional[int] = None
    answer_text: str = ""
    input_mode: str = "text"


class AppealRequest(BaseModel):
    source_type: str
    source_id: str
    reason: str


@router.get("/languages")
def list_languages():
    return SUPPORTED_LANGUAGES


@router.post("/start")
def start_assessment(payload: StartAssessmentRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    lang = payload.language if payload.language in ("en", "hi", "kn") else "en"
    first_q = pick_next_adaptive_question(db, payload.domain_slug, payload.target_skills, difficulty=2, already_used_ids=[])
    if not first_q:
        raise HTTPException(status_code=404, detail="No assessment questions available yet.")
    assess = Assessment(
        student_id=user.id,
        domain_slug=payload.domain_slug,
        target_skills=payload.target_skills,
        language=lang,
        status="in_progress",
        current_difficulty=2,
        question_ids=[first_q.id],
        draft_answers={},
    )
    db.add(assess)
    db.commit()
    db.refresh(assess)
    return {
        "assessment_id": assess.id,
        "language": lang,
        "current_difficulty": assess.current_difficulty,
        "max_questions": 5,
        "answered_count": 0,
        "current_question": serialize_question(first_q, lang),
    }


@router.get("/history/me")
def my_history(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = db.query(Assessment).filter(Assessment.student_id == user.id).order_by(Assessment.created_at.desc()).all()
    return [
        {
            "id": a.id,
            "domain_slug": a.domain_slug,
            "language": a.language,
            "status": a.status,
            "overall_score": a.overall_score,
            "skill_scores": a.skill_scores,
            "explanation": a.explanation,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.get("/{assessment_id}")
def get_assessment(assessment_id: str, user: User = Depends(require_roles("student", "admin")), db: Session = Depends(get_db)):
    assess = db.query(Assessment).filter(Assessment.id == assessment_id).first()
    if not assess:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if user.role == "student" and assess.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    responses = db.query(AssessmentResponse).filter(AssessmentResponse.assessment_id == assess.id).all()
    answered_ids = {r.question_id for r in responses}
    next_q = None
    if assess.status == "in_progress":
        pending_id = next((qid for qid in (assess.question_ids or []) if qid not in answered_ids), None)
        if pending_id:
            q_obj = db.query(AssessmentQuestion).filter(AssessmentQuestion.id == pending_id).first()
            if q_obj:
                next_q = serialize_question(q_obj, assess.language)
    return {
        "assessment_id": assess.id,
        "status": assess.status,
        "language": assess.language,
        "current_difficulty": assess.current_difficulty,
        "answered_count": len(responses),
        "max_questions": 5,
        "overall_score": assess.overall_score,
        "skill_scores": assess.skill_scores,
        "explanation": assess.explanation,
        "draft_answers": assess.draft_answers,
        "current_question": next_q,
        "responses": [
            {
                "question_id": r.question_id,
                "technical_score": r.technical_score,
                "clarity_score": r.clarity_score,
                "difficulty_at_time": r.difficulty_at_time,
                "evaluation_notes": r.evaluation_notes,
            }
            for r in responses
        ],
    }


@router.post("/{assessment_id}/autosave")
def autosave(assessment_id: str, payload: AutosaveRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    assess = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.student_id == user.id).first()
    if not assess:
        raise HTTPException(status_code=404, detail="Assessment not found")
    drafts = dict(assess.draft_answers or {})
    drafts[payload.question_id] = {"draft_text": payload.draft_text, "selected_option": payload.selected_option}
    assess.draft_answers = drafts
    db.commit()
    return {"saved": True}


@router.post("/{assessment_id}/answer")
def submit_answer(assessment_id: str, payload: SubmitAnswerRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    assess = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.student_id == user.id).first()
    if not assess:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if assess.status == "completed":
        raise HTTPException(status_code=400, detail="Assessment already completed")
    q = db.query(AssessmentQuestion).filter(AssessmentQuestion.id == payload.question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")

    ev = evaluate_response(q, payload.selected_option, payload.answer_text, payload.input_mode)
    db.add(AssessmentResponse(
        assessment_id=assess.id,
        question_id=q.id,
        answer_text=payload.answer_text,
        selected_option=payload.selected_option,
        input_mode=payload.input_mode,
        technical_score=ev["technical_score"],
        clarity_score=ev["clarity_score"],
        difficulty_at_time=assess.current_difficulty,
        evaluation_notes=ev["notes"],
    ))
    db.flush()

    new_diff = adjust_difficulty(assess.current_difficulty, ev["technical_score"])
    assess.current_difficulty = new_diff

    answered_count = db.query(AssessmentResponse).filter(AssessmentResponse.assessment_id == assess.id).count()
    used_ids = list(assess.question_ids or [])

    if answered_count >= 5:
        summary = finalize_assessment(db, assess)
        award_xp(db, user.id, "assessment_completed", 120, f"Completed adaptive {assess.language.upper()} assessment", badge_name="Skill Verified")
        return {"completed": True, "last_evaluation": ev, "summary": summary, "next_question": None}

    next_q = pick_next_adaptive_question(db, assess.domain_slug, assess.target_skills or [], new_diff, used_ids)
    if not next_q:
        summary = finalize_assessment(db, assess)
        award_xp(db, user.id, "assessment_completed", 120, f"Completed adaptive {assess.language.upper()} assessment")
        return {"completed": True, "last_evaluation": ev, "summary": summary, "next_question": None}

    used_ids.append(next_q.id)
    assess.question_ids = used_ids
    db.commit()
    return {
        "completed": False,
        "last_evaluation": ev,
        "new_difficulty": new_diff,
        "answered_count": answered_count,
        "max_questions": 5,
        "next_question": serialize_question(next_q, assess.language),
    }


@router.post("/{assessment_id}/complete")
def complete_early(assessment_id: str, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    assess = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.student_id == user.id).first()
    if not assess:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return finalize_assessment(db, assess)


@router.post("/appeals")
def submit_appeal(payload: AppealRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    appeal = ScoreAppeal(
        student_id=user.id,
        source_type=payload.source_type,
        source_id=payload.source_id,
        reason=payload.reason[:2000],
    )
    db.add(appeal)
    db.commit()
    db.refresh(appeal)
    log_audit(db, action="appeal.submitted", actor_id=user.id, actor_role=user.role, resource_type="appeal", resource_id=appeal.id, severity="warning")
    return {"id": appeal.id, "status": appeal.status, "message": "Appeal logged for human administrator review."}
