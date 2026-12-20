from collections import Counter
from typing import Dict, List

import networkx as nx
from sqlalchemy.orm import Session

from app.models import CareerRole, Resume, Skill, SkillDependency, SkillEvidence, StudentProfile, StudentSkill

LEVEL_TO_SCORE = {"beginner": 45.0, "intermediate": 68.0, "advanced": 85.0}


def build_student_skill_graph(db: Session, student_id: str, domain_filter: str = "") -> Dict:
    skills = db.query(Skill).all()
    deps = db.query(SkillDependency).all()
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == student_id).first()
    student_map = {
        ss.skill_slug: ss
        for ss in db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    }
    latest_resume = (
        db.query(Resume)
        .filter(Resume.student_id == student_id, Resume.is_resume_verified == True)
        .order_by(Resume.created_at.desc())
        .first()
    )
    resume_skills = set((latest_resume.parsed_data or {}).get("skills", []) if latest_resume else [])

    # Self-reported skills from Profile (marked clearly as student_claim!)
    declared_map: Dict[str, float] = {}
    for d in ((prof.declared_skills if prof else None) or []):
        slug = str(d.get("skill_slug") or d.get("name", "")).strip().lower().replace(" ", "-")
        lvl = str(d.get("level", "intermediate")).lower()
        declared_map[slug] = LEVEL_TO_SCORE.get(lvl, 65.0)
    for rsk in resume_skills:
        declared_map.setdefault(rsk, 60.0)

    # Target role benchmark for Radar chart comparison
    target_title = ((prof.target_job_roles if prof else None) or ["Data Scientist"])[0]
    role = (
        db.query(CareerRole).filter(CareerRole.title.ilike(f"%{target_title}%")).first()
        or db.query(CareerRole).first()
    )
    role_reqs = (role.required_skills if role else {}) or {}

    G = nx.DiGraph()
    skill_by_slug = {s.slug: s for s in skills}
    for s in skills:
        G.add_node(s.slug, name=s.name, domain=s.domain_slug)
    for d in deps:
        if d.prerequisite_slug in skill_by_slug and d.skill_slug in skill_by_slug:
            G.add_edge(d.prerequisite_slug, d.skill_slug)

    try:
        layers = list(nx.topological_generations(G))
    except Exception:
        layers = [[s.slug for s in skills]]

    node_layer_pos: Dict[str, Dict[str, int]] = {}
    for layer_idx, group in enumerate(layers):
        vertical_offset = max(0, (5 - len(group)) * 38)
        for row_idx, slug in enumerate(sorted(group)):
            node_layer_pos[slug] = {"x": 120 + layer_idx * 220, "y": 80 + vertical_offset + row_idx * 102}

    nodes = []
    missing_prereqs: Dict[str, List[str]] = {}
    for s in skills:
        if domain_filter and s.domain_slug != domain_filter and s.slug not in ("python", "sql", "git"):
            continue
        ss = student_map.get(s.slug)
        score = ss.score if ss else 0.0
        conf = ss.confidence if ss else 0.0
        ev_cnt = ss.evidence_count if ss else 0
        declared_score = declared_map.get(s.slug, 0.0)
        target_score = float(role_reqs.get(s.slug, 0.0))

        if ev_cnt > 0:
            if score >= 78:
                status = "mastered"
            elif score >= 58:
                status = "developing"
            else:
                status = "weak"
        elif declared_score > 0:
            status = "self_reported"
        else:
            status = "unverified"

        prereqs = list(G.predecessors(s.slug))
        unmet = [
            p for p in prereqs
            if (student_map.get(p).score if student_map.get(p) else 0.0) < 60
        ]
        if unmet:
            missing_prereqs[s.slug] = unmet

        pos = node_layer_pos.get(s.slug, {"x": 120, "y": 120})
        nodes.append({
            "slug": s.slug,
            "name": s.name,
            "domain_slug": s.domain_slug,
            "category": s.category,
            "description": s.description,
            "score": round(score, 1),
            "declared_score": round(declared_score, 1),
            "target_score": round(target_score, 1),
            "in_resume": s.slug in resume_skills,
            "confidence": round(conf, 2),
            "evidence_count": ev_cnt,
            "status": status,
            "prerequisites": prereqs,
            "missing_prerequisites": unmet,
            "unlocks": list(G.successors(s.slug)),
            "career_unlocks": s.career_unlocks or [],
            "last_evidence": (
                ss.last_evidence_summary
                if ss
                else (
                    "Claimed in your Profile / Resume — take an assessment or analyze a project to verify!"
                    if declared_score > 0
                    else "No verified evidence submitted yet."
                )
            ),
            "x": pos["x"],
            "y": pos["y"],
        })

    node_slugs = {n["slug"] for n in nodes}
    edges = [
        {"from": d.prerequisite_slug, "to": d.skill_slug}
        for d in deps
        if d.prerequisite_slug in node_slugs and d.skill_slug in node_slugs
    ]

    # Real Radar chart dataset vs target role benchmark
    radar_data = []
    for sk, req in role_reqs.items():
        s_obj = skill_by_slug.get(sk)
        radar_data.append({
            "skill": (s_obj.name if s_obj else sk).replace(" & ", "/"),
            "verified": round(student_map[sk].score, 1) if sk in student_map else 0,
            "claimed": round(declared_map.get(sk, 0.0), 1),
            "target": round(float(req), 1),
        })

    # Real SkillEvidence breakdown by source_type
    all_ev = db.query(SkillEvidence).filter(SkillEvidence.student_id == student_id).all()
    src_counts = Counter(e.source_type for e in all_ev)
    source_labels = {
        "github_analysis": "GitHub AST",
        "kaggle_analysis": "Kaggle NB",
        "assessment": "Adaptive Tests",
        "viva": "Project Viva",
        "interview": "Live Interviews",
        "challenge": "Challenges",
        "linkedin_public": "LinkedIn (Claim)",
    }
    evidence_breakdown = [
        {"source": source_labels.get(k, k), "count": v, "avg_score": round(sum(e.score_contribution for e in all_ev if e.source_type == k) / v, 1)}
        for k, v in src_counts.items()
    ]
    if declared_map:
        evidence_breakdown.append({
            "source": "Profile / Resume Claims",
            "count": len(declared_map),
            "avg_score": round(sum(declared_map.values()) / len(declared_map), 1),
        })

    recommended = sorted(
        [n for n in nodes if n["status"] in ("unverified", "self_reported", "weak", "developing")],
        key=lambda n: (n["status"] != "self_reported", len(n["missing_prerequisites"]), -len(n["unlocks"]), n["score"]),
    )[:4]

    return {
        "nodes": nodes,
        "edges": edges,
        "target_role_title": role.title if role else "Data Scientist",
        "radar_data": radar_data,
        "evidence_breakdown": evidence_breakdown,
        "summary": {
            "mastered": sum(1 for n in nodes if n["status"] == "mastered"),
            "developing": sum(1 for n in nodes if n["status"] == "developing"),
            "weak": sum(1 for n in nodes if n["status"] == "weak"),
            "self_reported": sum(1 for n in nodes if n["status"] == "self_reported"),
            "unverified": sum(1 for n in nodes if n["status"] == "unverified"),
        },
        "recommended_next": [
            {
                "slug": n["slug"],
                "name": n["name"],
                "reason": (
                    "Claimed in Profile/Resume — verify via assessment or repo!"
                    if n["status"] == "self_reported"
                    else f"Unlocks {len(n['unlocks'])} downstream skill(s); {len(n['missing_prerequisites'])} prerequisite gap(s)."
                ),
                "career_unlocks": n["career_unlocks"],
            }
            for n in recommended
        ],
    }
