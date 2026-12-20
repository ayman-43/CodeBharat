from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Application,
    Challenge,
    ChallengeSubmission,
    CompanyProfile,
    Interview,
    Job,
    Notification,
    ProjectAnalysisReport,
    Resume,
    StudentProfile,
    User,
    VivaSession,
)
from app.security import log_audit, require_roles
from app.services.assessment_engine import record_skill_evidence
from app.services.ats_engine import (
    compute_explainable_candidate_match,
    extract_text_from_resume,
    parse_resume_text,
    serialize_candidate,
    verify_document_is_resume,
)

router = APIRouter(prefix="/api/recruiter", tags=["recruiter"])


class CompanyUpdate(BaseModel):
    company_name: Optional[str] = None
    industry: Optional[str] = None
    website: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    company_size: Optional[str] = None


class JobCreate(BaseModel):
    title: str
    opportunity_type: str = "job"
    domain_slug: str = "data-science"
    role_slug: str = "data-scientist"
    location: str = "Bengaluru / Remote"
    work_mode: str = "hybrid"
    stipend_or_salary: str = "8 - 14 LPA"
    description: str
    required_skills: Dict[str, float] = {}
    nice_to_have_skills: List[str] = []
    min_cgpa_required: Optional[float] = None
    scoring_weights: Optional[Dict[str, float]] = None
    blind_screening_default: bool = True


class ApplicationUpdate(BaseModel):
    stage: str
    recruiter_notes: Optional[str] = None


class CompareRequest(BaseModel):
    student_ids: List[str]
    job_id: Optional[str] = None
    blind_mode: bool = True


class ChallengeCreate(BaseModel):
    title: str
    domain_slug: str = "data-science"
    difficulty: str = "intermediate"
    description: str
    deliverables: List[str] = []
    skill_tags: List[str] = []
    reward_xp: int = 250
    prize_label: str = "Verified Challenge Badge"
    deadline: str = "2027-02-28"


class ChallengeReview(BaseModel):
    company_score: float
    company_feedback: str
    award_credential_evidence: bool = True


def _get_company(db: Session, user: User) -> CompanyProfile:
    cp = db.query(CompanyProfile).filter(CompanyProfile.user_id == user.id).first()
    if not cp:
        cp = CompanyProfile(user_id=user.id, company_name=f"{user.full_name}'s Company")
        db.add(cp)
        db.commit()
        db.refresh(cp)
    return cp


@router.get("/profile")
def get_company_profile(user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    return {
        "id": cp.id,
        "company_name": cp.company_name,
        "industry": cp.industry,
        "website": cp.website,
        "location": cp.location,
        "description": cp.description,
        "company_size": cp.company_size,
        "is_verified": cp.is_verified,
    }


@router.put("/profile")
def update_company_profile(payload: CompanyUpdate, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(cp, k, v)
    db.commit()
    return {"status": "updated"}


@router.get("/dashboard")
def recruiter_dashboard(user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    jobs = db.query(Job).filter(Job.company_id == cp.id).all()
    job_map = {j.id: j for j in jobs}
    job_ids = list(job_map.keys())
    apps = db.query(Application).filter(Application.job_id.in_(job_ids)).order_by(Application.created_at.desc()).all() if job_ids else []
    interviews = db.query(Interview).filter(Interview.recruiter_id == user.id).order_by(Interview.created_at.desc()).all()
    challenges = db.query(Challenge).filter(Challenge.company_id == cp.id).all()
    stage_counts: Dict[str, int] = {}
    per_job_map: Dict[str, int] = {}
    for a in apps:
        stage_counts[a.stage] = stage_counts.get(a.stage, 0) + 1
        per_job_map[a.job_id] = per_job_map.get(a.job_id, 0) + 1

    per_job_counts = [
        {"job_id": j.id, "title": j.title, "applicant_count": per_job_map.get(j.id, 0), "blind_mode": j.blind_screening_default, "status": j.status}
        for j in jobs
    ]

    recent_applicants = []
    for a in apps[:20]:
        st = db.query(User).filter(User.id == a.student_id).first()
        j = job_map[a.job_id]
        blind_active = bool(j.blind_screening_default and a.stage in ("applied", "screened", "shortlisted", "exam_scheduled"))
        iv_match = next((iv for iv in interviews if iv.student_id == a.student_id and (iv.job_id == a.job_id or iv.job_id is None)), None)
        recent_applicants.append({
            "application_id": a.id,
            "job_id": a.job_id,
            "job_title": j.title,
            "student_id": a.student_id,
            "candidate_label": f"Candidate SB-{a.student_id[:6].upper()}" if blind_active else (st.full_name if st else "Student"),
            "blind_active": blind_active,
            "stage": a.stage,
            "match_score": a.match_score,
            "applied_at": a.created_at.isoformat(),
            "interview_id": iv_match.id if iv_match else None,
            "interview_status": iv_match.status if iv_match else None,
            "interview_scheduled_at": iv_match.scheduled_at.isoformat() if iv_match and iv_match.scheduled_at else None,
        })

    unread_notifs = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read == False).count()
    return {
        "company_name": cp.company_name,
        "is_verified": cp.is_verified,
        "metrics": {
            "open_jobs": sum(1 for j in jobs if j.status == "open"),
            "total_applications": len(apps),
            "shortlisted": stage_counts.get("shortlisted", 0) + stage_counts.get("interview", 0) + stage_counts.get("exam_scheduled", 0),
            "interviews_scheduled": len(interviews),
            "live_exams": sum(1 for iv in interviews if iv.status == "live"),
            "challenges_published": len(challenges),
            "unread_notifications": unread_notifs,
        },
        "pipeline_stages": stage_counts,
        "per_job_counts": per_job_counts,
        "recent_applicants": recent_applicants,
        "total_students_discoverable": db.query(User).filter(User.role == "student").count(),
    }


@router.get("/jobs")
def list_company_jobs(user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    jobs = db.query(Job).filter(Job.company_id == cp.id).order_by(Job.created_at.desc()).all()
    return [
        {
            "id": j.id,
            "title": j.title,
            "opportunity_type": j.opportunity_type,
            "domain_slug": j.domain_slug,
            "location": j.location,
            "work_mode": j.work_mode,
            "stipend_or_salary": j.stipend_or_salary,
            "description": j.description,
            "required_skills": j.required_skills,
            "min_cgpa_required": j.min_cgpa_required,
            "scoring_weights": j.scoring_weights,
            "blind_screening_default": j.blind_screening_default,
            "status": j.status,
            "applicant_count": db.query(Application).filter(Application.job_id == j.id).count(),
        }
        for j in jobs
    ]


@router.post("/jobs")
def create_job(payload: JobCreate, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    data = payload.model_dump()
    if not data.get("scoring_weights"):
        data["scoring_weights"] = {
            "verified_skills": 0.35,
            "practical_assessment": 0.25,
            "project_evidence": 0.15,
            "resume_compatibility": 0.10,
            "communication_skills": 0.10,
            "education_eligibility": 0.05,
        }
    job = Job(company_id=cp.id, recruiter_user_id=user.id, **data)
    db.add(job)
    db.commit()
    db.refresh(job)
    log_audit(db, action="job.created", actor_id=user.id, actor_role="recruiter", resource_type="job", resource_id=job.id)
    return {"id": job.id, "title": job.title, "status": job.status}


@router.delete("/jobs/{job_id}")
def delete_job(job_id: str, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    cp = _get_company(db, user) if user.role == "recruiter" else None
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if cp and job.company_id != cp.id:
        raise HTTPException(status_code=403, detail="Access denied")
    db.query(Application).filter(Application.job_id == job.id).delete()
    db.delete(job)
    db.commit()
    log_audit(db, action="job.deleted", actor_id=user.id, actor_role=user.role, resource_type="job", resource_id=job_id, severity="warning")
    return {"deleted": True, "id": job_id}


@router.delete("/applications/{app_id}")
def delete_application(app_id: str, user: User = Depends(require_roles("recruiter", "admin")), db: Session = Depends(get_db)):
    app_row = db.query(Application).filter(Application.id == app_id).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found")
    if user.role == "recruiter":
        cp = _get_company(db, user)
        job = db.query(Job).filter(Job.id == app_row.job_id).first()
        if not job or job.company_id != cp.id:
            raise HTTPException(status_code=403, detail="Access denied")
    db.delete(app_row)
    db.commit()
    log_audit(db, action="application.deleted", actor_id=user.id, actor_role=user.role, resource_type="application", resource_id=app_id, severity="warning")
    return {"deleted": True, "id": app_id}


@router.post("/jobs/{job_id}/parse-resumes")
async def batch_parse_resumes(
    job_id: str,
    files: List[UploadFile] = File(...),
    user: User = Depends(require_roles("recruiter")),
    db: Session = Depends(get_db),
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    results = []
    req_skills = set((job.required_skills or {}).keys())
    for f in files[:10]:
        raw = await f.read()
        text = extract_text_from_resume(f.filename or "resume.txt", raw)
        ver = verify_document_is_resume(text, filename=f.filename or "resume.txt")
        if not ver.get("is_resume", False):
            results.append({
                "filename": f.filename or "upload",
                "rejected": True,
                "doc_verification": ver,
                "compatibility_pct": 0.0,
                "quality_score": 0.0,
                "matched_skills": [],
                "missing_skills": sorted(req_skills),
                "project_highlights": [],
                "note": f"Rejected by LLM classifier: {ver.get('doc_type_detected')} — {ver.get('reason')}",
            })
            continue
        parsed = parse_resume_text(text)
        found = set(parsed["skills"])
        overlap = sorted(req_skills.intersection(found))
        missing = sorted(req_skills.difference(found))
        compat = round((len(overlap) / max(1, len(req_skills))) * 100.0, 1) if req_skills else parsed["quality_score"]
        rec = Resume(
            uploaded_by=user.id,
            filename=f.filename or "resume.pdf",
            extracted_text=text[:15000],
            parsed_data=parsed,
            quality_score=parsed["quality_score"],
            quality_feedback=parsed["quality_feedback"],
            is_resume_verified=True,
            doc_verification=ver,
        )
        db.add(rec)
        results.append({
            "filename": rec.filename,
            "rejected": False,
            "doc_verification": ver,
            "compatibility_pct": compat,
            "quality_score": parsed["quality_score"],
            "matched_skills": overlap,
            "missing_skills": missing,
            "project_highlights": parsed["project_highlights"],
            "note": "Resume verified by LLM classifier; supplements verified skill evidence.",
        })
    db.commit()
    results.sort(key=lambda x: -x["compatibility_pct"])
    return {"job_title": job.title, "screened_count": len(results), "results": results}


@router.get("/candidates")
def discover_candidates(
    skill: str = "",
    domain: str = "",
    job_id: str = "",
    blind_mode: bool = True,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    job = db.query(Job).filter(Job.id == job_id).first() if job_id else None
    students = db.query(User).filter(User.role == "student", User.is_active == True).all()
    results = []
    for st in students:
        cand = serialize_candidate(db, st, blind_mode=blind_mode, job=job)
        if domain and domain.lower() not in (cand["primary_domain"] or "").lower():
            continue
        if skill and not any(skill.lower() in s["skill_slug"].lower() for s in cand["verified_skills"]):
            continue
        results.append(cand)
    if job:
        results.sort(key=lambda x: -x["match"]["total_score"])
    else:
        results.sort(key=lambda x: -x["job_readiness_score"])
    return results


@router.get("/candidates/{student_id}")
def candidate_detail(
    student_id: str,
    blind_mode: bool = False,
    job_id: str = "",
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    st = db.query(User).filter(User.id == student_id, User.role == "student").first()
    if not st:
        raise HTTPException(status_code=404, detail="Candidate not found")
    job = db.query(Job).filter(Job.id == job_id).first() if job_id else None
    data = serialize_candidate(db, st, blind_mode=blind_mode, job=job)
    reports = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == st.id).order_by(ProjectAnalysisReport.created_at.desc()).all()
    vivas = db.query(VivaSession).filter(VivaSession.student_id == st.id).order_by(VivaSession.created_at.desc()).all()
    data["projects"] = [
        {"id": r.id, "title": r.title, "type": r.analysis_type, "overall_score": r.overall_score, "tech_stack": r.tech_stack, "strengths": r.strengths, "weaknesses": r.weaknesses, "source_type": r.source_type}
        for r in reports
    ]
    data["vivas"] = [
        {"id": v.id, "project_name": v.project_name, "status": v.status, "technical_score": v.technical_score, "clarity_score": v.clarity_score, "verdict": (v.understanding_report or {}).get("verdict", "")}
        for v in vivas
    ]
    return data


@router.post("/candidates/compare")
def compare_candidates(
    payload: CompareRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    if len(payload.student_ids) < 2:
        raise HTTPException(status_code=400, detail="Select at least 2 candidates to compare.")
    job = db.query(Job).filter(Job.id == payload.job_id).first() if payload.job_id else None
    compared = []
    for sid in payload.student_ids[:4]:
        st = db.query(User).filter(User.id == sid, User.role == "student").first()
        if not st:
            continue
        c = serialize_candidate(db, st, blind_mode=payload.blind_mode, job=job)
        compared.append(c)
    return {
        "job_title": job.title if job else "General Technical Benchmark",
        "blind_mode": payload.blind_mode,
        "candidates": compared,
        "fairness_notice": "Comparison uses verified technical skills, project quality, coding/assessment evidence, and project understanding — excluding demographic proxies and college reputation.",
    }


@router.get("/applications")
def list_applications(user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    jobs = {j.id: j for j in db.query(Job).filter(Job.company_id == cp.id).all()}
    if not jobs:
        return []
    apps = db.query(Application).filter(Application.job_id.in_(list(jobs.keys()))).order_by(Application.created_at.desc()).all()
    out = []
    for a in apps:
        st = db.query(User).filter(User.id == a.student_id).first()
        j = jobs[a.job_id]
        out.append({
            "id": a.id,
            "job_id": a.job_id,
            "job_title": j.title,
            "student_id": a.student_id,
            "candidate_label": f"Candidate SB-{a.student_id[:6].upper()}" if j.blind_screening_default and a.stage in ("applied", "screened") else (st.full_name if st else "Candidate"),
            "blind_active": j.blind_screening_default and a.stage in ("applied", "screened"),
            "stage": a.stage,
            "match_score": a.match_score,
            "match_breakdown": a.match_breakdown,
            "recruiter_notes": a.recruiter_notes,
            "created_at": a.created_at.isoformat(),
        })
    return out


@router.patch("/applications/{app_id}")
def update_application(app_id: str, payload: ApplicationUpdate, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    app_row = db.query(Application).filter(Application.id == app_id).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found")
    app_row.stage = payload.stage
    if payload.recruiter_notes is not None:
        app_row.recruiter_notes = payload.recruiter_notes
    db.commit()
    db.add(Notification(
        user_id=app_row.student_id,
        title="Application Status Updated",
        message=f"Your application moved to stage: {payload.stage.replace('_', ' ').title()}.",
        kind="recruitment",
    ))
    db.commit()
    return {"id": app_row.id, "stage": app_row.stage}


@router.get("/challenges")
def list_company_challenges(user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    rows = db.query(Challenge).filter(Challenge.company_id == cp.id).order_by(Challenge.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "title": c.title,
            "domain_slug": c.domain_slug,
            "difficulty": c.difficulty,
            "deadline": c.deadline,
            "prize_label": c.prize_label,
            "submission_count": db.query(ChallengeSubmission).filter(ChallengeSubmission.challenge_id == c.id).count(),
        }
        for c in rows
    ]


@router.post("/challenges")
def create_challenge(payload: ChallengeCreate, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    cp = _get_company(db, user)
    ch = Challenge(company_id=cp.id, **payload.model_dump())
    db.add(ch)
    db.commit()
    db.refresh(ch)
    return {"id": ch.id, "title": ch.title}


@router.get("/challenges/{challenge_id}/submissions")
def list_challenge_submissions(challenge_id: str, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    rows = db.query(ChallengeSubmission).filter(ChallengeSubmission.challenge_id == challenge_id).all()
    out = []
    for s in rows:
        st = db.query(User).filter(User.id == s.student_id).first()
        out.append({
            "id": s.id,
            "student_id": s.student_id,
            "student_name": st.full_name if st else "Student",
            "repo_url": s.repo_url,
            "summary": s.summary,
            "auto_score": s.auto_score,
            "company_score": s.company_score,
            "company_feedback": s.company_feedback,
            "status": s.status,
            "created_at": s.created_at.isoformat(),
        })
    return out


@router.post("/challenges/submissions/{sub_id}/review")
def review_submission(sub_id: str, payload: ChallengeReview, user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    sub = db.query(ChallengeSubmission).filter(ChallengeSubmission.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found")
    sub.company_score = payload.company_score
    sub.company_feedback = payload.company_feedback
    sub.status = "awarded" if payload.company_score >= 75 else "reviewed"
    if payload.award_credential_evidence:
        ch = db.query(Challenge).filter(Challenge.id == sub.challenge_id).first()
        for sk in ((ch.skill_tags if ch else []) or ["python"])[:3]:
            record_skill_evidence(
                db, sub.student_id, sk, "challenge", f"challenge:{sub.challenge_id}",
                payload.company_score, 0.85,
                f"Company-reviewed Proof-of-Work challenge '{ch.title if ch else ''}' scored {payload.company_score}/100.",
                verified=True,
            )
    db.commit()
    return {"id": sub.id, "status": sub.status, "company_score": sub.company_score}
