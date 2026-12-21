from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings

from app.database import get_db
from app.models import (
    Application,
    Assessment,
    CareerRole,
    Domain,
    GamificationProfile,
    Job,
    LearningRoadmap,
    Mentor,
    MentorshipRequest,
    Notification,
    PeerGroup,
    PeerPost,
    ProjectAnalysisReport,
    Resume,
    RoadmapTask,
    Skill,
    StudentProfile,
    StudentSkill,
    User,
    XpEvent,
)
from app.security import get_current_user, log_audit, require_roles
from app.services.assessment_engine import recompute_job_readiness
from app.services.ats_engine import (
    compute_explainable_candidate_match,
    extract_text_from_resume,
    parse_resume_text,
    verify_document_is_resume,
)
from app.services.digital_twin import build_digital_twin, simulate_what_if
from app.services.gamification import award_xp
from app.services.opportunity_matcher import match_opportunities_for_student
from app.services.rag_service import index_student_knowledge
from app.services.roadmap_service import compute_role_gap, generate_adaptive_roadmap
from app.services.skill_graph import build_student_skill_graph
from app.services.tavily_jobs import get_cached_live_jobs
from app.services.youtube_service import fetch_youtube_tutorials

router = APIRouter(prefix="/api/student", tags=["student"])


class OnboardingRequest(BaseModel):
    primary_domain: str
    secondary_domains: List[str] = []
    experience_level: str = "beginner"
    preferred_languages: List[str] = ["Python"]
    career_interests: List[str] = []
    target_job_roles: List[str] = ["Data Scientist"]
    learning_goals: str = ""
    github_url: str = ""
    linkedin_url: str = ""
    kaggle_url: str = ""
    portfolio_url: str = ""
    college: str = ""
    department: str = "Computer Science"


class ProfileUpdateRequest(BaseModel):
    headline: Optional[str] = None
    bio: Optional[str] = None
    college: Optional[str] = None
    department: Optional[str] = None
    cgpa: Optional[float] = None
    location: Optional[str] = None
    primary_domain: Optional[str] = None
    secondary_domains: Optional[List[str]] = None
    experience_level: Optional[str] = None
    preferred_languages: Optional[List[str]] = None
    target_job_roles: Optional[List[str]] = None
    career_goal: Optional[str] = None
    declared_skills: Optional[List[dict]] = None
    learning_goals: Optional[str] = None
    github_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    kaggle_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    preferred_language: Optional[str] = None


class RoadmapGenerateRequest(BaseModel):
    role_slug: str
    duration_weeks: int = 4


class WhatIfRequest(BaseModel):
    target_skills: List[str]
    simulated_level: float = 80.0


class ApplyJobRequest(BaseModel):
    job_id: str


class MentorRequestBody(BaseModel):
    goal: str = "Career & project review guidance"


class PeerPostCreate(BaseModel):
    group_id: Optional[str] = None
    post_type: str = "discussion"
    title: str
    content: str
    tags: List[str] = []


@router.get("/domains")
def list_domains(db: Session = Depends(get_db)):
    return [
        {"slug": d.slug, "name": d.name, "description": d.description, "icon": d.icon}
        for d in db.query(Domain).order_by(Domain.id).all()
    ]


@router.post("/onboarding")
def complete_onboarding(
    payload: OnboardingRequest,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if not prof:
        prof = StudentProfile(user_id=user.id)
        db.add(prof)
    for k, v in payload.model_dump().items():
        setattr(prof, k, v)
    prof.onboarding_completed = True
    db.commit()
    recompute_job_readiness(db, user.id)
    db.commit()
    award_xp(db, user.id, "onboarding", 100, "Completed domain personalization onboarding", badge_name="Pathfinder")
    return {"status": "completed", "primary_domain": prof.primary_domain, "target_job_roles": prof.target_job_roles}


@router.get("/skills-catalog")
def skills_catalog(db: Session = Depends(get_db)):
    return [
        {"slug": s.slug, "name": s.name, "domain_slug": s.domain_slug, "category": s.category}
        for s in db.query(Skill).order_by(Skill.name).all()
    ]


@router.get("/profile")
def get_profile(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    skills = db.query(StudentSkill).filter(StudentSkill.student_id == user.id).order_by(StudentSkill.score.desc()).all()
    resumes = db.query(Resume).filter(Resume.student_id == user.id).order_by(Resume.created_at.desc()).all()
    return {
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email, "preferred_language": user.preferred_language},
        "profile": {
            "headline": prof.headline,
            "bio": prof.bio,
            "college": prof.college,
            "department": prof.department,
            "graduation_year": prof.graduation_year,
            "cgpa": prof.cgpa,
            "location": prof.location,
            "primary_domain": prof.primary_domain,
            "secondary_domains": prof.secondary_domains,
            "experience_level": prof.experience_level,
            "preferred_languages": prof.preferred_languages,
            "career_interests": prof.career_interests,
            "target_job_roles": prof.target_job_roles,
            "career_goal": prof.career_goal or "",
            "declared_skills": prof.declared_skills or [],
            "learning_goals": prof.learning_goals,
            "onboarding_completed": prof.onboarding_completed,
            "github_url": prof.github_url,
            "linkedin_url": prof.linkedin_url,
            "kaggle_url": prof.kaggle_url,
            "portfolio_url": prof.portfolio_url,
            "job_readiness_score": prof.job_readiness_score,
        } if prof else {},
        "verified_skills": [
            {"skill_slug": s.skill_slug, "score": s.score, "confidence": s.confidence, "status": s.status, "evidence_count": s.evidence_count, "summary": s.last_evidence_summary}
            for s in skills
        ],
        "resumes": [
            {
                "id": r.id,
                "filename": r.filename,
                "quality_score": r.quality_score,
                "quality_feedback": r.quality_feedback,
                "parsed_data": r.parsed_data,
                "is_resume_verified": r.is_resume_verified,
                "doc_verification": r.doc_verification or {},
                "created_at": r.created_at.isoformat(),
            }
            for r in resumes
        ],
    }


@router.put("/profile")
def update_profile(payload: ProfileUpdateRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if not prof:
        prof = StudentProfile(user_id=user.id)
        db.add(prof)
    data = payload.model_dump(exclude_unset=True)
    if "preferred_language" in data:
        user.preferred_language = data.pop("preferred_language")
    for k, v in data.items():
        setattr(prof, k, v)
    db.commit()
    recompute_job_readiness(db, user.id)
    db.commit()
    # Immediately sync updated goal & declared skills into RAG Assistant index
    index_student_knowledge(db, user.id)
    return {"status": "updated", "rag_synced": True}


@router.get("/dashboard")
def student_dashboard(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    skills = db.query(StudentSkill).filter(StudentSkill.student_id == user.id).order_by(StudentSkill.score.desc()).all()
    reports = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == user.id).order_by(ProjectAnalysisReport.created_at.desc()).all()
    assessments = db.query(Assessment).filter(Assessment.student_id == user.id, Assessment.status == "completed").order_by(Assessment.completed_at.desc()).all()
    rm = db.query(LearningRoadmap).filter(LearningRoadmap.student_id == user.id, LearningRoadmap.is_active == True).first()
    tasks = db.query(RoadmapTask).filter(RoadmapTask.roadmap_id == rm.id).order_by(RoadmapTask.week_number).all() if rm else []
    gp = db.query(GamificationProfile).filter(GamificationProfile.student_id == user.id).first()
    opps = match_opportunities_for_student(db, user.id)
    skill_names = {s.slug: s.name for s in db.query(Skill).all()}
    xp_events = db.query(XpEvent).filter(XpEvent.student_id == user.id).order_by(XpEvent.created_at.desc()).limit(6).all()

    avg_project = round(sum(r.overall_score for r in reports) / len(reports), 1) if reports else 0.0
    skill_avg = round(sum(s.score for s in skills) / len(skills), 1) if skills else 0.0

    # Growth trend from assessments + reports
    trend = []
    for r in reversed(reports[-5:]):
        trend.append({"label": r.title[:16], "score": r.overall_score, "type": r.analysis_type})
    for a in reversed(assessments[-5:]):
        trend.append({"label": f"{a.language.upper()} Assess", "score": a.overall_score, "type": "assessment"})

    return {
        "profile": {
            "full_name": user.full_name,
            "primary_domain": prof.primary_domain if prof else "",
            "target_roles": prof.target_job_roles if prof else [],
            "job_readiness_score": prof.job_readiness_score if prof else 0.0,
            "onboarding_completed": bool(prof.onboarding_completed) if prof else False,
        },
        "metrics": {
            "overall_skill_score": skill_avg,
            "verified_skill_count": len(skills),
            "avg_project_quality": avg_project,
            "projects_analyzed": len(reports),
            "assessments_completed": len(assessments),
            "xp": gp.xp if gp else 0,
            "level": gp.level if gp else 1,
            "streak_days": gp.streak_days if gp else 1,
        },
        "top_skills": [
            {"slug": s.skill_slug, "name": skill_names.get(s.skill_slug, s.skill_slug), "score": s.score, "confidence": s.confidence, "status": s.status}
            for s in skills[:6]
        ],
        "growth_trend": trend,
        "active_roadmap": {
            "id": rm.id,
            "role_title": rm.role_title,
            "readiness_estimate": rm.readiness_estimate,
            "completed_tasks": sum(1 for t in tasks if t.is_completed),
            "total_tasks": len(tasks),
            "next_task": next(({"week": t.week_number, "title": t.title} for t in tasks if not t.is_completed), None),
        } if rm else None,
        "recommended_opportunities": (opps["apply_now"] + opps["near_ready"])[:4],
        "recent_activity": [
            {"reason": e.reason, "points": e.points, "type": e.event_type, "created_at": e.created_at.isoformat()}
            for e in xp_events
        ],
    }


@router.get("/skill-graph")
def skill_graph(domain: str = "", user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    return build_student_skill_graph(db, user.id, domain_filter=domain)


@router.get("/roles")
def list_roles(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    roles = db.query(CareerRole).all()
    out = []
    for r in roles:
        gap = compute_role_gap(db, user.id, r)
        out.append({
            "slug": r.slug,
            "title": r.title,
            "domain_slug": r.domain_slug,
            "description": r.description,
            "salary_range_inr": r.salary_range_inr,
            "demand_level": r.demand_level,
            "coverage_pct": gap["coverage_pct"],
            "missing_count": len(gap["missing_skills"]),
            "weak_count": len(gap["weak_skills"]),
            "comparison": gap["comparison"],
        })
    return out


@router.get("/roadmap/active")
def get_active_roadmap(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rm = db.query(LearningRoadmap).filter(LearningRoadmap.student_id == user.id, LearningRoadmap.is_active == True).first()
    if not rm:
        return {"roadmap": None}
    tasks = db.query(RoadmapTask).filter(RoadmapTask.roadmap_id == rm.id).order_by(RoadmapTask.week_number).all()
    return {
        "roadmap": {
            "id": rm.id,
            "role_slug": rm.role_slug,
            "role_title": rm.role_title,
            "duration_weeks": rm.duration_weeks,
            "current_coverage": rm.current_coverage,
            "readiness_estimate": rm.readiness_estimate,
            "missing_skills": rm.missing_skills,
            "weak_skills": rm.weak_skills,
            "tasks": [
                {
                    "id": t.id,
                    "week_number": t.week_number,
                    "title": t.title,
                    "objective": t.objective,
                    "skill_slug": t.skill_slug,
                    "resources": t.resources,
                    "practice_task": t.practice_task,
                    "mini_project": t.mini_project,
                    "is_completed": t.is_completed,
                }
                for t in tasks
            ],
        }
    }


@router.post("/roadmap/generate")
def generate_roadmap(payload: RoadmapGenerateRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rm = generate_adaptive_roadmap(db, user.id, payload.role_slug, payload.duration_weeks)
    award_xp(db, user.id, "roadmap", 40, f"Generated personalized roadmap for {rm.role_title}")
    return get_active_roadmap(user=user, db=db)


@router.get("/roadmap/tutorials")
def roadmap_tutorials(skill: str, topic: str = "", max_results: int = 3, user: User = Depends(get_current_user)):
    return fetch_youtube_tutorials(skill=skill, topic=topic, max_results=max_results)


@router.patch("/roadmap/tasks/{task_id}")
def toggle_roadmap_task(task_id: str, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    task = db.query(RoadmapTask).filter(RoadmapTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    rm = db.query(LearningRoadmap).filter(LearningRoadmap.id == task.roadmap_id, LearningRoadmap.student_id == user.id).first()
    if not rm:
        raise HTTPException(status_code=403, detail="Not authorized")
    task.is_completed = not task.is_completed
    task.completed_at = datetime.now(timezone.utc) if task.is_completed else None
    db.commit()
    if task.is_completed:
        award_xp(db, user.id, "roadmap_task", 50, f"Completed roadmap milestone: {task.title}", badge_name="Consistent Builder")
    return {"id": task.id, "is_completed": task.is_completed}


@router.get("/digital-twin")
def get_digital_twin(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    return build_digital_twin(db, user.id)


@router.post("/digital-twin/simulate")
def run_what_if(payload: WhatIfRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    return simulate_what_if(db, user.id, payload.target_skills, payload.simulated_level)


@router.get("/opportunities")
def get_opportunities(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    grouped = match_opportunities_for_student(db, user.id)
    apps = db.query(Application).filter(Application.student_id == user.id).all()
    applied_map = {a.job_id: {"stage": a.stage, "match_score": a.match_score, "id": a.id} for a in apps}
    resumes = db.query(Resume).filter(Resume.student_id == user.id).order_by(Resume.created_at.desc()).all()
    live_jobs = get_cached_live_jobs(db, user.id)
    return {
        "opportunities": grouped,
        "live_jobs": live_jobs,
        "applications": applied_map,
        "resumes": [
            {
                "id": r.id,
                "filename": r.filename,
                "quality_score": r.quality_score,
                "quality_feedback": r.quality_feedback,
                "parsed_data": r.parsed_data,
                "is_resume_verified": r.is_resume_verified,
                "doc_verification": r.doc_verification or {},
                "created_at": r.created_at.isoformat(),
            }
            for r in resumes
        ],
    }


@router.post("/resumes/upload")
async def upload_student_resume(
    file: UploadFile = File(...),
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    if len(raw) > 8_000_000:
        raise HTTPException(status_code=400, detail="Resume exceeds 8 MB limit.")
    filename = file.filename or "resume.txt"
    text = extract_text_from_resume(filename, raw)

    # STRICT LLM GATE: 1) Must be a genuine resume, 2) Candidate name MUST match profile name!
    verification = verify_document_is_resume(text, filename=filename, expected_name=user.full_name)
    if not verification.get("is_resume", False):
        log_audit(
            db,
            action="resume.rejected_not_resume",
            actor_id=user.id,
            actor_role=user.role,
            resource_type="resume",
            resource_id=filename,
            severity="warning",
            details=verification,
        )
        raise HTTPException(
            status_code=400,
            detail={
                "message": f"Uploaded file rejected — not a valid resume (detected: {verification.get('doc_type_detected', 'unknown')}). {verification.get('reason', '')}",
                "verification": verification,
            },
        )
    if not verification.get("name_matches_profile", True):
        log_audit(
            db,
            action="resume.rejected_name_mismatch",
            actor_id=user.id,
            actor_role=user.role,
            resource_type="resume",
            resource_id=filename,
            severity="warning",
            details=verification,
        )
        raise HTTPException(
            status_code=400,
            detail={
                "message": verification.get("name_check_message")
                or f"Resume name '{verification.get('candidate_name')}' does not match your profile name '{user.full_name}'.",
                "verification": verification,
            },
        )

    parsed = parse_resume_text(text)
    res = Resume(
        student_id=user.id,
        uploaded_by=user.id,
        filename=filename,
        extracted_text=text[:25000],
        parsed_data=parsed,
        quality_score=parsed["quality_score"],
        quality_feedback=parsed["quality_feedback"],
        is_resume_verified=True,
        doc_verification=verification,
    )
    db.add(res)
    db.flush()

    # Persist actual file bytes safely under backend/uploads/resumes/ for viewing & download
    settings = get_settings()
    resume_dir = Path(settings.UPLOAD_DIR) / "resumes"
    resume_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(ch for ch in filename if ch.isalnum() or ch in ("_", "-", "."))[:80] or "resume.pdf"
    disk_path = resume_dir / f"{res.id}_{safe_name}"
    disk_path.write_bytes(raw)
    res.file_path = str(disk_path)

    db.commit()
    db.refresh(res)

    # Immediately index verified resume into RAG so Career Assistant & ATS use it
    index_student_knowledge(db, user.id)
    award_xp(db, user.id, "resume_verified", 40, f"Uploaded LLM-verified resume: {filename}")
    log_audit(db, action="resume.uploaded_verified", actor_id=user.id, actor_role=user.role, resource_type="resume", resource_id=res.id, details={"provider": verification.get("provider_used"), "confidence": verification.get("confidence")})
    return {
        "id": res.id,
        "filename": res.filename,
        "quality_score": res.quality_score,
        "quality_feedback": res.quality_feedback,
        "parsed_data": res.parsed_data,
        "is_resume_verified": True,
        "doc_verification": verification,
        "has_file": True,
        "rag_synced": True,
    }


@router.get("/resumes/{resume_id}")
def get_resume_detail(resume_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.query(Resume).filter(Resume.id == resume_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Resume not found")
    if user.role == "student" and r.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    return {
        "id": r.id,
        "filename": r.filename,
        "quality_score": r.quality_score,
        "quality_feedback": r.quality_feedback,
        "parsed_data": r.parsed_data,
        "extracted_text": r.extracted_text or "",
        "is_resume_verified": r.is_resume_verified,
        "doc_verification": r.doc_verification or {},
        "has_file": bool(r.file_path and Path(r.file_path).exists()),
        "created_at": r.created_at.isoformat(),
    }


@router.get("/resumes/{resume_id}/file")
def view_resume_file(resume_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.query(Resume).filter(Resume.id == resume_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Resume not found")
    if user.role == "student" and r.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if not r.file_path or not Path(r.file_path).exists():
        raise HTTPException(status_code=404, detail="Original file bytes not stored for this legacy upload; view extracted text instead.")
    lower = r.filename.lower()
    media = "application/pdf" if lower.endswith(".pdf") else (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" if lower.endswith(".docx") else "text/plain; charset=utf-8"
    )
    return FileResponse(path=r.file_path, media_type=media, filename=r.filename, headers={"Content-Disposition": f'inline; filename="{r.filename}"'})


@router.delete("/resumes/{resume_id}")
def delete_resume(resume_id: str, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    r = db.query(Resume).filter(Resume.id == resume_id, Resume.student_id == user.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Resume not found")
    if r.file_path and Path(r.file_path).exists():
        try:
            Path(r.file_path).unlink()
        except Exception:
            pass
    db.delete(r)
    db.commit()
    index_student_knowledge(db, user.id)
    return {"deleted": True, "id": resume_id}


@router.post("/apply")
def apply_to_job(payload: ApplyJobRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    job = db.query(Job).filter(Job.id == payload.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    existing = db.query(Application).filter(Application.job_id == job.id, Application.student_id == user.id).first()
    if existing:
        return {"id": existing.id, "stage": existing.stage, "match_score": existing.match_score, "already_applied": True}
    latest_resume = db.query(Resume).filter(Resume.student_id == user.id).order_by(Resume.created_at.desc()).first()
    match = compute_explainable_candidate_match(db, job, user.id, latest_resume)
    app_row = Application(
        job_id=job.id,
        student_id=user.id,
        resume_id=latest_resume.id if latest_resume else None,
        stage="applied",
        match_score=match["total_score"],
        match_breakdown=match,
    )
    db.add(app_row)
    db.commit()
    db.refresh(app_row)

    # Notify RECRUITER immediately (respecting blind screening default!)
    total_apps_for_job = db.query(Application).filter(Application.job_id == job.id).count()
    cand_label = f"Candidate SB-{user.id[:6].upper()}" if job.blind_screening_default else user.full_name
    db.add(Notification(
        user_id=job.recruiter_user_id,
        title=f"New Application: {job.title}",
        message=f"{cand_label} applied ({match['total_score']}% verified match). Total applicants for this role: {total_apps_for_job}.",
        kind="application_received",
        action_url="/recruiter",
    ))
    db.add(Notification(
        user_id=user.id,
        title=f"Applied: {job.title}",
        message=f"Your verified profile was sent ({match['total_score']}% match). You'll be alerted when an exam or interview date is scheduled.",
        kind="application_sent",
        action_url="/student/interviews",
    ))
    db.commit()
    award_xp(db, user.id, "application", 25, f"Applied to {job.title}")
    return {"id": app_row.id, "stage": app_row.stage, "match_score": app_row.match_score, "breakdown": match}


@router.get("/gamification")
def get_gamification(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    gp = db.query(GamificationProfile).filter(GamificationProfile.student_id == user.id).first()
    events = db.query(XpEvent).filter(XpEvent.student_id == user.id).order_by(XpEvent.created_at.desc()).limit(15).all()
    board_rows = db.query(GamificationProfile).order_by(GamificationProfile.xp.desc()).limit(10).all()
    leaderboard = []
    for idx, row in enumerate(board_rows, 1):
        u = db.query(User).filter(User.id == row.student_id).first()
        sp = db.query(StudentProfile).filter(StudentProfile.user_id == row.student_id).first()
        leaderboard.append({
            "rank": idx,
            "name": u.full_name if u else "Learner",
            "domain": sp.primary_domain if sp else "",
            "xp": row.xp,
            "level": row.level,
            "streak_days": row.streak_days,
            "is_me": row.student_id == user.id,
        })
    return {
        "xp": gp.xp if gp else 0,
        "level": gp.level if gp else 1,
        "next_level_xp": ((gp.level if gp else 1) * 250),
        "streak_days": gp.streak_days if gp else 1,
        "badges": gp.badges if gp else [],
        "events": [{"type": e.event_type, "points": e.points, "reason": e.reason, "created_at": e.created_at.isoformat()} for e in events],
        "leaderboard": leaderboard,
        "integrity_note": "XP rewards consistency and participation only; verified technical proficiency scores change solely through demonstrated evidence.",
    }


@router.get("/mentors")
def list_mentors(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    dom = (prof.primary_domain if prof else "").lower()
    mentors = db.query(Mentor).all()
    reqs = {r.mentor_id: r.status for r in db.query(MentorshipRequest).filter(MentorshipRequest.student_id == user.id).all()}
    out = []
    for m in mentors:
        match_boost = any(dom and dom in d.lower() for d in (m.domains or []))
        out.append({
            "id": m.id,
            "full_name": m.full_name,
            "role_title": m.role_title,
            "company": m.company,
            "domains": m.domains,
            "skills": m.skills,
            "bio": m.bio,
            "availability": m.availability,
            "recommended": match_boost,
            "request_status": reqs.get(m.id),
        })
    out.sort(key=lambda x: not x["recommended"])
    return out


@router.post("/mentors/{mentor_id}/request")
def request_mentor(mentor_id: str, payload: MentorRequestBody, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    if not db.query(Mentor).filter(Mentor.id == mentor_id).first():
        raise HTTPException(status_code=404, detail="Mentor not found")
    existing = db.query(MentorshipRequest).filter(MentorshipRequest.student_id == user.id, MentorshipRequest.mentor_id == mentor_id).first()
    if existing:
        return {"status": existing.status, "id": existing.id}
    req = MentorshipRequest(student_id=user.id, mentor_id=mentor_id, goal=payload.goal)
    db.add(req)
    db.commit()
    return {"status": "requested", "id": req.id}


@router.get("/peers")
def list_peers(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    groups = db.query(PeerGroup).all()
    posts = db.query(PeerPost).order_by(PeerPost.created_at.desc()).limit(25).all()
    return {
        "groups": [{"id": g.id, "name": g.name, "domain_slug": g.domain_slug, "description": g.description, "member_count": g.member_count, "needed_skills": g.needed_skills} for g in groups],
        "posts": [{"id": p.id, "author_name": p.author_name, "post_type": p.post_type, "title": p.title, "content": p.content, "tags": p.tags, "created_at": p.created_at.isoformat()} for p in posts],
    }


@router.post("/peers/posts")
def create_peer_post(payload: PeerPostCreate, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    post = PeerPost(
        author_id=user.id,
        author_name=user.full_name,
        group_id=payload.group_id,
        post_type=payload.post_type,
        title=payload.title[:200],
        content=payload.content[:3000],
        tags=payload.tags[:8],
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    award_xp(db, user.id, "peer_collab", 20, f"Shared peer collaboration post: {post.title[:60]}")
    return {"id": post.id, "title": post.title}


@router.get("/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Notification).filter(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(30).all()
    return [
        {
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "kind": n.kind,
            "action_url": getattr(n, "action_url", "") or "",
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in rows
    ]


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(notif_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if n:
        n.is_read = True
        db.commit()
    return {"ok": True}


@router.post("/notifications/read-all")
def mark_all_notifications_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read == False).update({"is_read": True})
    db.commit()
    return {"ok": True}
