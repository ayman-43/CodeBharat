from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import MarketSnapshot, StudentSkill, User
from app.security import get_current_user
from app.services.rag_service import index_student_knowledge
from app.services.tavily_jobs import fetch_and_cache_live_jobs, get_cached_live_jobs
from app.services.tech_news import fetch_tech_news

router = APIRouter(prefix="/api/market", tags=["market"])
settings = get_settings()


class LiveJobsRefreshRequest(BaseModel):
    query: str = ""
    domain: str = ""
    max_results: int = 8


@router.get("/tech-news")
def tech_news(topic: str = "AI software engineering technology", max_results: int = 6):
    return fetch_tech_news(topic=topic, max_results=max(2, min(10, max_results)))


@router.get("/live-jobs")
def live_jobs(query: str = "", domain: str = "", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cached = get_cached_live_jobs(db, user.id)
    if cached and not query and not domain:
        return {
            "jobs": cached,
            "source": "tavily_cached",
            "tavily_configured": bool(settings.TAVILY_API_KEY),
        }
    res = fetch_and_cache_live_jobs(db, user.id, override_query=query, domain_override=domain, max_results=8)
    if user.role == "student" and res.get("jobs"):
        index_student_knowledge(db, user.id)
    return {**res, "tavily_configured": bool(settings.TAVILY_API_KEY)}


@router.post("/live-jobs/refresh")
def refresh_live_jobs(payload: LiveJobsRefreshRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    res = fetch_and_cache_live_jobs(
        db,
        user.id,
        override_query=payload.query,
        domain_override=payload.domain,
        max_results=max(3, min(12, payload.max_results)),
    )
    if user.role == "student" and res.get("jobs"):
        index_student_knowledge(db, user.id)
    return {**res, "tavily_configured": bool(settings.TAVILY_API_KEY)}


@router.get("/radar")
def market_radar(domain: str = "", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(MarketSnapshot)
    if domain:
        q = q.filter(MarketSnapshot.domain_slug == domain)
    rows = q.all()
    student_skills = {
        s.skill_slug: s.score
        for s in db.query(StudentSkill).filter(StudentSkill.student_id == user.id).all()
    } if user.role == "student" else {}

    snapshots = []
    roi_recommendations = []
    for r in rows:
        enriched = []
        for d in (r.demanded_skills or []):
            slug = d.get("slug", d["skill"].lower().replace(" ", "-"))
            mine = student_skills.get(slug, 0.0)
            enriched.append({**d, "slug": slug, "student_score": mine, "gap": round(max(0.0, 75.0 - mine), 1)})
            if user.role == "student" and mine < 70:
                roi_recommendations.append({
                    "skill": d["skill"],
                    "slug": slug,
                    "domain_slug": r.domain_slug,
                    "demand_pct": d["demand_pct"],
                    "growth_yoy": d.get("growth_yoy", "+15%"),
                    "student_score": mine,
                    "impact_score": round(d["demand_pct"] * (1 - mine / 100.0), 1),
                })
        snapshots.append({
            "domain_slug": r.domain_slug,
            "role_slug": r.role_slug,
            "source": r.source,
            "last_updated": r.last_updated,
            "demanded_skills": enriched,
            "emerging_tech": r.emerging_tech,
            "salary_range_inr": r.salary_range_inr,
            "open_roles_estimate": r.open_roles_estimate,
        })

    roi_recommendations.sort(key=lambda x: -x["impact_score"])
    return {
        "snapshots": snapshots,
        "top_roi_skills": roi_recommendations[:6],
        "live_jobs_count": len(get_cached_live_jobs(db, user.id)),
        "tavily_configured": bool(settings.TAVILY_API_KEY),
        "transparency_note": "Benchmark snapshots show explicit sources & update dates; live real-time job postings are powered directly by Tavily Search API matched to your profile goal & skills.",
    }
