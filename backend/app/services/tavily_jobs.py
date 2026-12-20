import logging
from datetime import datetime, timezone
from typing import Dict, List
from urllib.parse import urlparse

import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import LiveJobListing, Resume, StudentProfile, StudentSkill

logger = logging.getLogger(__name__)


def _build_student_job_query(db: Session, student_id: str, override_query: str = "", domain_override: str = "") -> tuple[str, str, List[str]]:
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == student_id).first()
    verified = [s.skill_slug for s in db.query(StudentSkill).filter(StudentSkill.student_id == student_id).order_by(StudentSkill.score.desc()).limit(6).all()]
    declared = [str(d.get("name") or d.get("skill_slug", "")).strip() for d in ((prof.declared_skills if prof else None) or [])]
    latest_res = db.query(Resume).filter(Resume.student_id == student_id, Resume.is_resume_verified == True).order_by(Resume.created_at.desc()).first()
    res_skills = (latest_res.parsed_data or {}).get("skills", []) if latest_res else []

    all_skills = []
    for sk in verified + declared + res_skills:
        norm = sk.lower().replace("-", " ").strip()
        if norm and norm not in all_skills:
            all_skills.append(norm)

    domain = domain_override or (prof.primary_domain if prof else "data-science") or "data-science"
    if override_query.strip():
        return override_query.strip(), domain, all_skills

    role_or_goal = (
        (prof.career_goal if prof and prof.career_goal else "")
        or ((prof.target_job_roles or [""])[0] if prof else "")
        or domain.replace("-", " ")
    )
    top_sk = " ".join(all_skills[:4])
    loc = (prof.location if prof and prof.location else "India")
    query = f"{role_or_goal} jobs internships {top_sk} {loc} hiring apply 2026".strip()
    return query, domain, all_skills


def fetch_and_cache_live_jobs(
    db: Session,
    student_id: str,
    override_query: str = "",
    domain_override: str = "",
    max_results: int = 8,
) -> Dict:
    settings = get_settings()
    if not settings.TAVILY_API_KEY:
        return {
            "jobs": [],
            "source": "tavily_unconfigured",
            "query": "",
            "message": "Set TAVILY_API_KEY in backend/.env to fetch real-time job listings.",
        }

    query, domain, student_skills = _build_student_job_query(db, student_id, override_query, domain_override)

    try:
        resp = httpx.post(
            "https://api.tavily.com/search",
            json={
                "api_key": settings.TAVILY_API_KEY,
                "query": query,
                "search_depth": "basic",
                "max_results": max_results,
                "include_answer": False,
            },
            timeout=18.0,
        )
        if resp.status_code != 200:
            logger.warning("Tavily HTTP %s: %s", resp.status_code, resp.text[:200])
            return {
                "jobs": get_cached_live_jobs(db, student_id),
                "source": "tavily_cache_fallback",
                "query": query,
                "message": f"Tavily API returned HTTP {resp.status_code}; showing cached results if available.",
            }
        raw_results = resp.json().get("results", [])
    except Exception as exc:
        logger.warning("Tavily error: %s", exc)
        return {
            "jobs": get_cached_live_jobs(db, student_id),
            "source": "tavily_cache_fallback",
            "query": query,
            "message": f"Tavily temporarily unreachable ({type(exc).__name__}); showing cached results.",
        }

    # Replace previous cache for this student so listings stay fresh
    db.query(LiveJobListing).filter(LiveJobListing.student_id == student_id).delete()
    now = datetime.now(timezone.utc)
    seen_urls = set()
    saved: List[LiveJobListing] = []

    for item in raw_results:
        url = (item.get("url") or "").strip()
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)
        title = (item.get("title") or "Job Listing").strip()[:290]
        snippet = (item.get("content") or "").strip()[:1000]
        src_domain = urlparse(url).netloc.replace("www.", "")
        hay = (title + " " + snippet).lower()
        matched = [sk for sk in student_skills if sk in hay]
        match_pct = round(min(96.0, 38.0 + (len(matched) / max(1, min(len(student_skills), 5))) * 58.0), 1) if student_skills else 50.0

        row = LiveJobListing(
            student_id=student_id,
            query=query[:230],
            domain_slug=domain,
            title=title,
            url=url,
            source_domain=src_domain,
            snippet=snippet,
            matched_skills=matched[:6],
            match_pct=match_pct,
            published_date=str(item.get("published_date") or "")[:50],
            fetched_at=now,
        )
        db.add(row)
        saved.append(row)

    db.commit()
    return {
        "jobs": [_serialize_live_job(r) for r in sorted(saved, key=lambda x: -x.match_pct)],
        "source": "tavily_live",
        "query": query,
        "domain": domain,
        "fetched_at": now.isoformat(),
        "student_skills_used": student_skills[:10],
    }


def get_cached_live_jobs(db: Session, student_id: str) -> List[Dict]:
    rows = (
        db.query(LiveJobListing)
        .filter(LiveJobListing.student_id == student_id)
        .order_by(LiveJobListing.match_pct.desc(), LiveJobListing.fetched_at.desc())
        .all()
    )
    return [_serialize_live_job(r) for r in rows]


def _serialize_live_job(r: LiveJobListing) -> Dict:
    return {
        "id": r.id,
        "title": r.title,
        "url": r.url,
        "source_domain": r.source_domain,
        "snippet": r.snippet,
        "matched_skills": r.matched_skills or [],
        "match_pct": r.match_pct,
        "published_date": r.published_date,
        "query": r.query,
        "fetched_at": r.fetched_at.isoformat() if r.fetched_at else "",
    }
