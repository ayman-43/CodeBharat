from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import ACTIVE_DB_BACKEND, DB_FALLBACK_REASON, get_db
from app.models import (
    Application,
    Assessment,
    AuditLog,
    CompanyProfile,
    Credential,
    Domain,
    Interview,
    Job,
    PlatformConfig,
    ProjectAnalysisReport,
    ScoreAppeal,
    StudentProfile,
    StudentSkill,
    User,
)
from app.security import log_audit, require_roles
from app.services.llm_provider import llm_provider
from app.services.sandbox_runner import get_sandbox_capabilities

router = APIRouter(prefix="/api/admin", tags=["admin"])
settings = get_settings()


class UserStatusUpdate(BaseModel):
    is_active: bool


class AppealUpdate(BaseModel):
    status: str  # reviewed | upheld | adjusted
    admin_notes: str = ""


class ConfigUpdate(BaseModel):
    key: str
    value: dict


@router.get("/dashboard")
def admin_dashboard(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    students = db.query(StudentProfile).all()
    dept_scores = defaultdict(list)
    domain_counts = Counter()
    for sp in students:
        dept_scores[sp.department or "General"].append(sp.job_readiness_score or 0.0)
        domain_counts[sp.primary_domain or "unassigned"] += 1

    dept_analytics = [
        {"department": dept, "student_count": len(vals), "avg_readiness": round(sum(vals) / len(vals), 1)}
        for dept, vals in dept_scores.items()
    ]
    domain_analytics = [{"domain": d, "count": c} for d, c in domain_counts.most_common()]

    reports = db.query(ProjectAnalysisReport).all()
    quality_buckets = {"0-40": 0, "41-60": 0, "61-80": 0, "81-100": 0}
    for r in reports:
        if r.overall_score <= 40:
            quality_buckets["0-40"] += 1
        elif r.overall_score <= 60:
            quality_buckets["41-60"] += 1
        elif r.overall_score <= 80:
            quality_buckets["61-80"] += 1
        else:
            quality_buckets["81-100"] += 1

    skill_avgs = defaultdict(list)
    for ss in db.query(StudentSkill).all():
        skill_avgs[ss.skill_slug].append(ss.score)
    skill_gaps = sorted(
        [{"skill": k, "avg_score": round(sum(v) / len(v), 1), "learners": len(v)} for k, v in skill_avgs.items()],
        key=lambda x: x["avg_score"],
    )[:8]

    return {
        "metrics": {
            "total_students": db.query(User).filter(User.role == "student").count(),
            "total_companies": db.query(CompanyProfile).count(),
            "open_jobs": db.query(Job).filter(Job.status == "open").count(),
            "total_applications": db.query(Application).count(),
            "assessments_completed": db.query(Assessment).filter(Assessment.status == "completed").count(),
            "projects_analyzed": len(reports),
            "interviews_total": db.query(Interview).count(),
            "credentials_issued": db.query(Credential).count(),
            "pending_appeals": db.query(ScoreAppeal).filter(ScoreAppeal.status == "pending").count(),
        },
        "department_readiness": dept_analytics,
        "domain_distribution": domain_analytics,
        "project_quality_distribution": [{"bucket": k, "count": v} for k, v in quality_buckets.items()],
        "skill_gap_trends": skill_gaps,
        "privacy_notice": "Institutional views aggregate cohort metrics by default to preserve individual student privacy.",
    }


@router.get("/users")
def list_users(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(User).order_by(User.created_at.desc()).all()
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat(),
        }
        for u in rows
    ]


@router.patch("/users/{user_id}/status")
def toggle_user_status(user_id: str, payload: UserStatusUpdate, user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    target.is_active = payload.is_active
    db.commit()
    log_audit(db, action="admin.user_status_changed", actor_id=user.id, actor_role="admin", resource_type="user", resource_id=target.id, severity="warning", details={"is_active": payload.is_active})
    return {"id": target.id, "is_active": target.is_active}


@router.get("/audit-logs")
def get_audit_logs(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": a.id,
            "actor_role": a.actor_role,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "severity": a.severity,
            "details": a.details,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.get("/appeals")
def list_appeals(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(ScoreAppeal).order_by(ScoreAppeal.created_at.desc()).all()
    out = []
    for ap in rows:
        st = db.query(User).filter(User.id == ap.student_id).first()
        out.append({
            "id": ap.id,
            "student_name": st.full_name if st else "Student",
            "source_type": ap.source_type,
            "source_id": ap.source_id,
            "reason": ap.reason,
            "status": ap.status,
            "admin_notes": ap.admin_notes,
            "created_at": ap.created_at.isoformat(),
        })
    return out


@router.patch("/appeals/{appeal_id}")
def update_appeal(appeal_id: str, payload: AppealUpdate, user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    ap = db.query(ScoreAppeal).filter(ScoreAppeal.id == appeal_id).first()
    if not ap:
        raise HTTPException(status_code=404, detail="Appeal not found")
    ap.status = payload.status
    ap.admin_notes = payload.admin_notes
    db.commit()
    log_audit(db, action="admin.appeal_updated", actor_id=user.id, actor_role="admin", resource_type="appeal", resource_id=ap.id)
    return {"id": ap.id, "status": ap.status}


@router.get("/config")
def get_config(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(PlatformConfig).all()
    domains = db.query(Domain).all()
    return {
        "configs": {r.key: r.value for r in rows},
        "assessment_categories": [{"slug": d.slug, "name": d.name} for d in domains],
    }


@router.put("/config")
def update_config(payload: ConfigUpdate, user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(PlatformConfig).filter(PlatformConfig.key == payload.key).first()
    if not row:
        row = PlatformConfig(key=payload.key, value=payload.value)
        db.add(row)
    else:
        row.value = payload.value
    db.commit()
    log_audit(db, action="admin.config_updated", actor_id=user.id, actor_role="admin", resource_type="config", resource_id=payload.key)
    return {"key": row.key, "value": row.value}


@router.get("/system-status")
def system_status(user: User = Depends(require_roles("admin"))):
    return {
        "llm_provider": llm_provider.active_provider_name(),
        "live_llm_enabled": llm_provider.is_live_llm(),
        "database_dialect": ACTIVE_DB_BACKEND,
        "db_fallback_reason": DB_FALLBACK_REASON,
        "tavily_configured": bool(settings.TAVILY_API_KEY),
        "youtube_configured": bool(settings.YOUTUBE_API_KEY),
        "github_token_configured": bool(settings.GITHUB_TOKEN),
        "kaggle_configured": bool(settings.KAGGLE_USERNAME and settings.KAGGLE_KEY),
        "supabase_configured": bool(settings.SUPABASE_URL),
        "supabase_url": settings.SUPABASE_URL,
        "sandbox": get_sandbox_capabilities(),
        "credential_issuer_did": settings.CREDENTIAL_ISSUER_DID,
    }
