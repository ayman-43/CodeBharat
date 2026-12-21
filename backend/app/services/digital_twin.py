from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import (
    Assessment,
    CareerRole,
    Interview,
    Job,
    ProjectAnalysisReport,
    StudentProfile,
    StudentSkill,
    VivaSession,
)


def build_digital_twin(db: Session, student_id: str) -> Dict:
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == student_id).first()
    skills = db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    projects = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == student_id).all()
    assessments = db.query(Assessment).filter(Assessment.student_id == student_id, Assessment.status == "completed").all()
    vivas = db.query(VivaSession).filter(VivaSession.student_id == student_id, VivaSession.status == "completed").all()
    interviews = db.query(Interview).filter(Interview.student_id == student_id, Interview.status == "completed").all()

    roles = db.query(CareerRole).all()
    skill_map = {s.skill_slug: s.score for s in skills}

    role_readiness = []
    for r in roles:
        reqs = r.required_skills or {}
        if not reqs:
            continue
        pct = sum(min(1.0, skill_map.get(k, 0.0) / max(1.0, float(v))) for k, v in reqs.items()) / len(reqs) * 100
        role_readiness.append({
            "role_slug": r.slug,
            "role_title": r.title,
            "readiness_pct": round(pct, 1),
            "salary_range_inr": r.salary_range_inr,
        })
    role_readiness.sort(key=lambda x: -x["readiness_pct"])

    return {
        "state_label": "verified_digital_twin",
        "primary_domain": prof.primary_domain if prof else "",
        "target_roles": prof.target_job_roles if prof else [],
        "overall_job_readiness": prof.job_readiness_score if prof else 0.0,
        "verified_skills": [
            {
                "skill_slug": s.skill_slug,
                "score": s.score,
                "confidence": s.confidence,
                "status": s.status,
                "evidence_count": s.evidence_count,
            }
            for s in sorted(skills, key=lambda x: -x.score)
        ],
        "project_count": len(projects),
        "avg_project_score": round(sum(p.overall_score for p in projects) / len(projects), 1) if projects else 0.0,
        "assessment_count": len(assessments),
        "viva_count": len(vivas),
        "interview_count": len(interviews),
        "role_readiness": role_readiness,
    }


def simulate_what_if(db: Session, student_id: str, target_skills: List[str], simulated_level: float = 80.0) -> Dict:
    """
    What-If Career Simulator: models hypothetical skill additions and clearly marks
    all deltas as `simulated_prediction` — NEVER overwrites verified student skills.
    """
    base = build_digital_twin(db, student_id)
    current_map = {s["skill_slug"]: s["score"] for s in base["verified_skills"]}
    sim_map = dict(current_map)
    for sk in target_skills:
        slug = sk.strip().lower().replace(" ", "-")
        sim_map[slug] = max(sim_map.get(slug, 0.0), min(95.0, float(simulated_level)))

    roles = db.query(CareerRole).all()
    role_deltas = []
    for r in roles:
        reqs = r.required_skills or {}
        if not reqs:
            continue
        before = sum(min(1.0, current_map.get(k, 0.0) / max(1.0, float(v))) for k, v in reqs.items()) / len(reqs) * 100
        after = sum(min(1.0, sim_map.get(k, 0.0) / max(1.0, float(v))) for k, v in reqs.items()) / len(reqs) * 100
        role_deltas.append({
            "role_slug": r.slug,
            "role_title": r.title,
            "verified_readiness_pct": round(before, 1),
            "simulated_readiness_pct": round(after, 1),
            "delta_pct": round(after - before, 1),
        })
    role_deltas.sort(key=lambda x: -x["delta_pct"])

    open_jobs = db.query(Job).filter(Job.status == "open").all()
    newly_unlocked_jobs = []
    for j in open_jobs:
        reqs = j.required_skills or {}
        if not reqs:
            continue
        before = sum(min(1.0, current_map.get(k, 0.0) / max(1.0, float(v))) for k, v in reqs.items()) / len(reqs) * 100
        after = sum(min(1.0, sim_map.get(k, 0.0) / max(1.0, float(v))) for k, v in reqs.items()) / len(reqs) * 100
        if after >= 65 and before < 65:
            newly_unlocked_jobs.append({
                "job_id": j.id,
                "title": j.title,
                "before_pct": round(before, 1),
                "after_pct": round(after, 1),
            })

    return {
        "is_simulation": True,
        "disclaimer": "SIMULATED PREDICTION ONLY — does not alter your verified Skill Passport or evidence scores.",
        "added_skills": target_skills,
        "assumed_proficiency": simulated_level,
        "role_deltas": role_deltas,
        "newly_unlocked_jobs": newly_unlocked_jobs,
    }
