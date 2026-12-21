from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import CareerRole, LearningRoadmap, RoadmapTask, Skill, StudentSkill

CURATED_RESOURCES: Dict[str, List[Dict[str, str]]] = {
    "python": [
        {"title": "Official Python 3 Tutorial", "url": "https://docs.python.org/3/tutorial/", "type": "docs"},
        {"title": "CS50P — Introduction to Programming with Python", "url": "https://cs50.harvard.edu/python/", "type": "course"},
    ],
    "numpy": [
        {"title": "NumPy Absolute Beginners Guide", "url": "https://numpy.org/doc/stable/user/absolute_beginners.html", "type": "docs"},
    ],
    "pandas": [
        {"title": "10 Minutes to Pandas", "url": "https://pandas.pydata.org/docs/user_guide/10min.html", "type": "docs"},
        {"title": "Kaggle Learn — Pandas", "url": "https://www.kaggle.com/learn/pandas", "type": "practice"},
    ],
    "sql": [
        {"title": "SQLBolt Interactive Lessons", "url": "https://sqlbolt.com/", "type": "practice"},
        {"title": "PostgreSQL Tutorial", "url": "https://www.postgresql.org/docs/current/tutorial.html", "type": "docs"},
    ],
    "statistics": [
        {"title": "StatQuest — Statistics Fundamentals", "url": "https://statquest.org/", "type": "video"},
    ],
    "data-visualization": [
        {"title": "Kaggle Learn — Data Visualization", "url": "https://www.kaggle.com/learn/data-visualization", "type": "practice"},
    ],
    "scikit-learn": [
        {"title": "Scikit-learn User Guide", "url": "https://scikit-learn.org/stable/user_guide.html", "type": "docs"},
    ],
    "machine-learning": [
        {"title": "Kaggle Learn — Intro to Machine Learning", "url": "https://www.kaggle.com/learn/intro-to-machine-learning", "type": "course"},
        {"title": "Google Machine Learning Crash Course", "url": "https://developers.google.com/machine-learning/crash-course", "type": "course"},
    ],
    "deep-learning": [
        {"title": "PyTorch Official Tutorials", "url": "https://pytorch.org/tutorials/", "type": "docs"},
    ],
    "fastapi": [
        {"title": "FastAPI Official User Guide", "url": "https://fastapi.tiangolo.com/tutorial/", "type": "docs"},
    ],
    "react": [
        {"title": "React Official Docs (Learn)", "url": "https://react.dev/learn", "type": "docs"},
    ],
    "typescript": [
        {"title": "TypeScript Handbook", "url": "https://www.typescriptlang.org/docs/handbook/intro.html", "type": "docs"},
    ],
    "docker": [
        {"title": "Docker Get Started Workshop", "url": "https://docs.docker.com/get-started/", "type": "docs"},
    ],
    "aws": [
        {"title": "AWS Skill Builder Free Tier", "url": "https://skillbuilder.aws/", "type": "course"},
    ],
    "ci-cd": [
        {"title": "GitHub Actions Quickstart", "url": "https://docs.github.com/en/actions/quickstart", "type": "docs"},
    ],
    "testing": [
        {"title": "pytest Getting Started", "url": "https://docs.pytest.org/en/stable/getting-started.html", "type": "docs"},
    ],
    "security": [
        {"title": "OWASP Top Ten Guide", "url": "https://owasp.org/www-project-top-ten/", "type": "docs"},
    ],
    "dsa": [
        {"title": "NeetCode Practice Roadmap", "url": "https://neetcode.io/roadmap", "type": "practice"},
    ],
}


def compute_role_gap(db: Session, student_id: str, role: CareerRole) -> Dict:
    student_skills = {
        ss.skill_slug: ss
        for ss in db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    }
    skill_names = {s.slug: s.name for s in db.query(Skill).all()}

    items = []
    missing = []
    weak = []
    ratios = []

    for slug, target in (role.required_skills or {}).items():
        ss = student_skills.get(slug)
        current = ss.score if ss else 0.0
        gap = max(0.0, float(target) - current)
        ratios.append(min(1.0, current / max(1.0, float(target))))
        entry = {
            "skill_slug": slug,
            "skill_name": skill_names.get(slug, slug.replace("-", " ").title()),
            "current_score": round(current, 1),
            "required_score": float(target),
            "gap": round(gap, 1),
            "confidence": round(ss.confidence, 2) if ss else 0.0,
        }
        items.append(entry)
        if current < 25:
            missing.append(entry)
        elif gap > 5:
            weak.append(entry)

    coverage = round((sum(ratios) / max(1, len(ratios))) * 100.0, 1)
    items.sort(key=lambda x: -x["gap"])
    return {
        "role_slug": role.slug,
        "role_title": role.title,
        "coverage_pct": coverage,
        "readiness_estimate": coverage,
        "comparison": items,
        "missing_skills": missing,
        "weak_skills": weak,
    }


def generate_adaptive_roadmap(
    db: Session,
    student_id: str,
    role_slug: str,
    duration_weeks: int = 4,
) -> LearningRoadmap:
    role = db.query(CareerRole).filter(CareerRole.slug == role_slug).first()
    if not role:
        role = db.query(CareerRole).first()

    gap = compute_role_gap(db, student_id, role)

    # Deactivate prior active roadmaps for clean view
    db.query(LearningRoadmap).filter(
        LearningRoadmap.student_id == student_id, LearningRoadmap.is_active == True
    ).update({"is_active": False})

    roadmap = LearningRoadmap(
        student_id=student_id,
        role_slug=role.slug,
        role_title=role.title,
        duration_weeks=max(2, min(8, duration_weeks)),
        current_coverage=gap["coverage_pct"],
        readiness_estimate=gap["readiness_estimate"],
        missing_skills=gap["missing_skills"],
        weak_skills=gap["weak_skills"],
        is_active=True,
    )
    db.add(roadmap)
    db.flush()

    prioritized = gap["comparison"]
    if not prioritized:
        prioritized = [{"skill_slug": "python", "skill_name": "Python", "current_score": 0, "required_score": 75, "gap": 75}]

    for week in range(1, roadmap.duration_weeks + 1):
        # Assign up to 2 highest-gap skills per week cycling evenly
        idx = (week - 1) % len(prioritized)
        focus = prioritized[idx]
        slug = focus["skill_slug"]
        sname = focus["skill_name"]
        res = CURATED_RESOURCES.get(slug, [{"title": f"Official {sname} Documentation", "url": "https://developer.mozilla.org/", "type": "docs"}])

        task = RoadmapTask(
            roadmap_id=roadmap.id,
            week_number=week,
            title=f"Close {sname} gap ({int(focus['current_score'])} → {int(focus['required_score'])})",
            objective=f"Build demonstrated evidence in {sname} for the {role.title} role (current gap: {int(focus['gap'])} pts).",
            skill_slug=slug,
            resources=res,
            practice_task=f"Complete a targeted adaptive assessment in {sname} and solve 3 applied debugging/coding exercises.",
            mini_project=f"Add a verified {sname} module with tests and README evidence to your portfolio repository.",
            is_completed=False,
        )
        db.add(task)

    db.commit()
    db.refresh(roadmap)
    return roadmap
