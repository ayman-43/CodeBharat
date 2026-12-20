from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import CompanyProfile, Job
from app.services.ats_engine import compute_explainable_candidate_match


def match_opportunities_for_student(db: Session, student_id: str) -> Dict[str, List[Dict]]:
    jobs = db.query(Job).filter(Job.status == "open").all()
    grouped = {"apply_now": [], "near_ready": [], "future": []}

    for j in jobs:
        comp = db.query(CompanyProfile).filter(CompanyProfile.id == j.company_id).first()
        m = compute_explainable_candidate_match(db, j, student_id)
        item = {
            "job_id": j.id,
            "title": j.title,
            "company_name": comp.company_name if comp else "Partner Company",
            "opportunity_type": j.opportunity_type,
            "domain_slug": j.domain_slug,
            "location": j.location,
            "work_mode": j.work_mode,
            "stipend_or_salary": j.stipend_or_salary,
            "match_score": m["total_score"],
            "category": m["category"],
            "missing_skills": m["missing_skills"],
            "components": m["components"],
            "required_skills": j.required_skills,
            "why_recommended": (
                f"Verified evidence covers {m['components']['verified_skills']}% of required skills; "
                f"missing/below target: {', '.join(m['missing_skills']) if m['missing_skills'] else 'none'}."
            ),
        }
        grouped[m["category"]].append(item)

    for key in grouped:
        grouped[key].sort(key=lambda x: -x["match_score"])
    return grouped
