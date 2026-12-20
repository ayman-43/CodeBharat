from datetime import datetime, timezone
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import Assessment, AssessmentQuestion, AssessmentResponse, SkillEvidence, StudentProfile, StudentSkill

SUPPORTED_LANGUAGES = [
    {"code": "en", "name": "English", "native_name": "English", "speech_locale": "en-IN"},
    {"code": "hi", "name": "Hindi", "native_name": "हिन्दी", "speech_locale": "hi-IN"},
    {"code": "kn", "name": "Kannada", "native_name": "ಕನ್ನಡ", "speech_locale": "kn-IN"},
]


def record_skill_evidence(
    db: Session,
    student_id: str,
    skill_slug: str,
    source_type: str,
    source_ref: str,
    score_contribution: float,
    confidence: float,
    evidence_text: str,
    verified: bool = True,
) -> Optional[StudentSkill]:
    """
    Single authoritative updater for evidence-backed skill proficiency.
    NOTE: Gamification XP NEVER calls this function — only real verified evidence does.
    """
    score_contribution = round(max(0.0, min(100.0, float(score_contribution))), 1)
    confidence = round(max(0.1, min(0.98, float(confidence))), 2)

    from app.models import Skill
    if not db.query(Skill).filter(Skill.slug == skill_slug).first():
        return None

    ev = SkillEvidence(
        student_id=student_id,
        skill_slug=skill_slug,
        source_type=source_type,
        source_ref=source_ref,
        score_contribution=score_contribution,
        confidence=confidence,
        evidence_text=evidence_text,
        verified=verified,
    )
    db.add(ev)
    db.flush()

    all_ev = (
        db.query(SkillEvidence)
        .filter(SkillEvidence.student_id == student_id, SkillEvidence.skill_slug == skill_slug)
        .all()
    )
    weight_sum = sum(e.confidence for e in all_ev) or 1.0
    weighted_score = sum(e.score_contribution * e.confidence for e in all_ev) / weight_sum
    # Confidence rises asymptotically with diverse independent sources
    unique_sources = len({e.source_type for e in all_ev})
    combined_conf = min(0.96, 0.35 + 0.14 * unique_sources + 0.05 * min(len(all_ev), 6))

    status = "mastered" if weighted_score >= 78 else ("developing" if weighted_score >= 58 else "weak")
    ss = (
        db.query(StudentSkill)
        .filter(StudentSkill.student_id == student_id, StudentSkill.skill_slug == skill_slug)
        .first()
    )
    if not ss:
        ss = StudentSkill(student_id=student_id, skill_slug=skill_slug)
        db.add(ss)
    ss.score = round(weighted_score, 1)
    ss.confidence = round(combined_conf, 2)
    ss.evidence_count = len(all_ev)
    ss.status = status
    ss.last_evidence_summary = evidence_text[:280]
    ss.updated_at = datetime.now(timezone.utc)
    db.flush()

    # Recompute student job readiness score across their primary target role
    recompute_job_readiness(db, student_id)
    return ss


def recompute_job_readiness(db: Session, student_id: str) -> float:
    from app.models import CareerRole
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == student_id).first()
    if not prof:
        return 0.0
    target_title = (prof.target_job_roles or ["Data Scientist"])[0]
    role = (
        db.query(CareerRole).filter(CareerRole.title.ilike(f"%{target_title}%")).first()
        or db.query(CareerRole).first()
    )
    skills_map = {
        s.skill_slug: s.score
        for s in db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    }
    if not role or not role.required_skills:
        avg = sum(skills_map.values()) / max(1, len(skills_map))
        prof.job_readiness_score = round(avg, 1)
        return prof.job_readiness_score

    ratios = []
    for sk, req in role.required_skills.items():
        ratios.append(min(1.0, skills_map.get(sk, 0.0) / max(1.0, float(req))))
    readiness = round((sum(ratios) / len(ratios)) * 100.0, 1)
    prof.job_readiness_score = readiness
    return readiness


def pick_next_adaptive_question(
    db: Session,
    domain_slug: str,
    target_skills: List[str],
    difficulty: int,
    already_used_ids: List[str],
) -> Optional[AssessmentQuestion]:
    q = db.query(AssessmentQuestion).filter(AssessmentQuestion.is_active == True)
    if already_used_ids:
        q = q.filter(~AssessmentQuestion.id.in_(already_used_ids))
    candidates = q.all()
    if not candidates:
        return None

    def _rank(item: AssessmentQuestion):
        skill_match = 0 if item.skill_slug in target_skills else 1
        domain_match = 0 if item.domain_slug == domain_slug else 1
        diff_gap = abs(item.difficulty - difficulty)
        return (skill_match, domain_match, diff_gap)

    candidates.sort(key=_rank)
    return candidates[0]


def serialize_question(q: AssessmentQuestion, lang: str = "en") -> Dict:
    tr = q.translations or {}
    loc = tr.get(lang) or tr.get("en") or {}
    return {
        "id": q.id,
        "skill_slug": q.skill_slug,
        "domain_slug": q.domain_slug,
        "difficulty": q.difficulty,
        "difficulty_label": {1: "Foundation", 2: "Applied", 3: "Advanced"}.get(q.difficulty, "Applied"),
        "question_format": q.question_format,
        "prompt": loc.get("prompt", ""),
        "options": loc.get("options", []),
        "hint": loc.get("hint", ""),
        "language_served": lang if lang in tr else "en",
    }


def evaluate_response(
    q: AssessmentQuestion,
    selected_option: Optional[int],
    answer_text: str,
    input_mode: str = "text",
) -> Dict:
    """
    Deterministic explainable scorer separating technical correctness from communication clarity.
    """
    text_lower = (answer_text or "").lower()
    keywords = [k.lower() for k in (q.expected_keywords or [])]
    matched = [k for k in keywords if k in text_lower]

    if q.correct_option is not None and selected_option is not None:
        is_correct = int(selected_option) == int(q.correct_option)
        base_diff_bonus = {1: 0, 2: 8, 3: 15}.get(q.difficulty, 8)
        tech_score = (78.0 + base_diff_bonus) if is_correct else (28.0 if matched else 18.0)
        if matched and is_correct:
            tech_score = min(98.0, tech_score + 4.0)
        notes = (
            f"Correct option selected at difficulty {q.difficulty}/3."
            if is_correct
            else f"Incorrect option selected. Expected concept focus: {', '.join(keywords[:3]) or q.rubric[:80]}."
        )
    else:
        cov = len(matched) / max(1, len(keywords))
        word_cnt = len(text_lower.split())
        tech_score = min(95.0, 24.0 + cov * 60.0 + (10.0 if word_cnt >= 18 else 0.0))
        notes = f"Matched {len(matched)}/{len(keywords)} rubric concepts ({', '.join(matched) if matched else 'none'})."

    clarity = min(95.0, 50.0 + min(len(text_lower.split()) * 1.1, 30.0) + (10.0 if matched else 0.0))
    if input_mode == "voice":
        clarity = max(clarity, 62.0 if len(text_lower.split()) >= 8 else clarity)

    return {
        "technical_score": round(tech_score, 1),
        "clarity_score": round(clarity, 1),
        "notes": notes,
        "matched_keywords": matched,
    }


def adjust_difficulty(current_difficulty: int, tech_score: float) -> int:
    if tech_score >= 78:
        return min(3, current_difficulty + 1)
    if tech_score < 50:
        return max(1, current_difficulty - 1)
    return current_difficulty


def finalize_assessment(db: Session, assessment: Assessment) -> Dict:
    responses = db.query(AssessmentResponse).filter(AssessmentResponse.assessment_id == assessment.id).all()
    if not responses:
        assessment.status = "completed"
        assessment.completed_at = datetime.now(timezone.utc)
        assessment.overall_score = 0.0
        db.commit()
        return {"overall_score": 0.0, "skill_scores": {}}

    per_skill: Dict[str, List[Dict]] = {}
    for r in responses:
        q = db.query(AssessmentQuestion).filter(AssessmentQuestion.id == r.question_id).first()
        if not q:
            continue
        per_skill.setdefault(q.skill_slug, []).append({
            "score": r.technical_score,
            "difficulty": r.difficulty_at_time,
            "clarity": r.clarity_score,
            "notes": r.evaluation_notes,
        })

    skill_scores = {}
    explanation = {}
    for slug, items in per_skill.items():
        # Difficulty-weighted skill score
        wsum = sum(0.8 + 0.25 * it["difficulty"] for it in items)
        weighted = sum(it["score"] * (0.8 + 0.25 * it["difficulty"]) for it in items) / wsum
        avg_diff = round(sum(it["difficulty"] for it in items) / len(items), 1)
        conf = round(min(0.88, 0.52 + 0.09 * len(items) + 0.06 * avg_diff), 2)
        skill_scores[slug] = round(weighted, 1)
        explanation[slug] = {
            "score": round(weighted, 1),
            "avg_difficulty": avg_diff,
            "confidence": conf,
            "items_evaluated": len(items),
            "criteria": "Adaptive multilingual evaluation weighted by question difficulty; technical correctness separated from language/accent.",
        }
        record_skill_evidence(
            db=db,
            student_id=assessment.student_id,
            skill_slug=slug,
            source_type="assessment",
            source_ref=f"assessment:{assessment.id}",
            score_contribution=weighted,
            confidence=conf,
            evidence_text=f"Adaptive {assessment.language.upper()} assessment ({len(items)} item(s), avg diff {avg_diff}/3) scored {round(weighted,1)}/100.",
            verified=True,
        )

    overall = round(sum(skill_scores.values()) / max(1, len(skill_scores)), 1)
    assessment.overall_score = overall
    assessment.skill_scores = skill_scores
    assessment.explanation = explanation
    assessment.status = "completed"
    assessment.completed_at = datetime.now(timezone.utc)
    db.commit()
    return {"overall_score": overall, "skill_scores": skill_scores, "explanation": explanation}
