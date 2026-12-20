from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Challenge, ChallengeSubmission, CompanyProfile, User
from app.security import require_roles
from app.services.gamification import award_xp
from app.services.github_analyzer import fetch_github_repository, run_static_code_inspection

router = APIRouter(prefix="/api/challenges", tags=["challenges"])


class SubmitChallengeRequest(BaseModel):
    repo_url: str
    summary: str


@router.get("")
def list_challenges(db: Session = Depends(get_db)):
    rows = db.query(Challenge).filter(Challenge.is_active == True).order_by(Challenge.created_at.desc()).all()
    out = []
    for c in rows:
        comp = db.query(CompanyProfile).filter(CompanyProfile.id == c.company_id).first() if c.company_id else None
        out.append({
            "id": c.id,
            "title": c.title,
            "company_name": comp.company_name if comp else "SkillBridge Partner",
            "domain_slug": c.domain_slug,
            "difficulty": c.difficulty,
            "description": c.description,
            "deliverables": c.deliverables,
            "skill_tags": c.skill_tags,
            "reward_xp": c.reward_xp,
            "prize_label": c.prize_label,
            "deadline": c.deadline,
            "submission_count": db.query(ChallengeSubmission).filter(ChallengeSubmission.challenge_id == c.id).count(),
        })
    return out


@router.post("/{challenge_id}/submit")
async def submit_challenge(
    challenge_id: str,
    payload: SubmitChallengeRequest,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    ch = db.query(Challenge).filter(Challenge.id == challenge_id).first()
    if not ch:
        raise HTTPException(status_code=404, detail="Challenge not found")

    repo_data = await fetch_github_repository(payload.repo_url)
    metrics = run_static_code_inspection(repo_data)
    auto_score = min(92.0, 35.0 + (18.0 if metrics["has_readme"] else 0) + (20.0 if metrics["has_tests"] else 0) + (12.0 if metrics["has_modular_dirs"] else 0) + min(7.0, metrics["function_count"]))

    sub = ChallengeSubmission(
        challenge_id=ch.id,
        student_id=user.id,
        repo_url=payload.repo_url,
        summary=payload.summary,
        auto_score=round(auto_score, 1),
        status="auto_evaluated",
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    award_xp(db, user.id, "challenge_submit", ch.reward_xp, f"Submitted solution to challenge: {ch.title}", badge_name="Challenge Contender")
    return {
        "id": sub.id,
        "auto_score": sub.auto_score,
        "source_type": repo_data.get("source_type"),
        "status": sub.status,
    }


@router.get("/my/submissions")
def my_submissions(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = db.query(ChallengeSubmission).filter(ChallengeSubmission.student_id == user.id).order_by(ChallengeSubmission.created_at.desc()).all()
    out = []
    for s in rows:
        ch = db.query(Challenge).filter(Challenge.id == s.challenge_id).first()
        out.append({
            "id": s.id,
            "challenge_title": ch.title if ch else "Challenge",
            "repo_url": s.repo_url,
            "auto_score": s.auto_score,
            "company_score": s.company_score,
            "company_feedback": s.company_feedback,
            "status": s.status,
            "created_at": s.created_at.isoformat(),
        })
    return out
