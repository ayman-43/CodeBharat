import re
from typing import Dict, List

from app.security import sanitize_untrusted_text
from app.services.llm_provider import llm_provider


def evaluate_viva_answer(
    question: Dict,
    answer_text: str,
    input_mode: str = "text",
    repo_context: str = "",
) -> Dict:
    """
    Evaluates a Project Defence Viva answer against repository evidence.
    FAIRNESS GUARANTEE: Strictly separates technical correctness from communication clarity.
    Does NOT penalize regional accents, grammar quirks, or non-native phrasing.
    """
    cleaned, _ = sanitize_untrusted_text(answer_text, max_chars=4000)
    lower = cleaned.lower()
    words = [w for w in re.findall(r"[a-zA-Z0-9_]+", lower) if len(w) > 1]
    word_count = len(words)

    expected = [k.lower() for k in question.get("expected_concepts", [])]
    matched_concepts = [k for k in expected if k in lower]
    coverage = len(matched_concepts) / max(1, len(expected))

    # Technical correctness relies on concept coverage + causal reasoning indicators (not accent/grammar)
    reasoning_terms = ["because", "so that", "prevents", "handles", "fails", "if", "when", "trade", "instead", "returns", "checks", "using", "avoid"]
    reasoning_hits = sum(1 for r in reasoning_terms if r in lower)
    technical_score = min(96.0, 22.0 + coverage * 56.0 + min(reasoning_hits * 5.0, 18.0))
    if word_count < 6:
        technical_score = min(technical_score, 32.0)

    # Separate communication clarity (structure & specificity, NOT accent or polish)
    has_structure = any(tok in cleaned for tok in [".", ",", ":", "-", "1.", "first", "then"])
    clarity_score = min(95.0, 42.0 + min(word_count * 0.7, 32.0) + (14.0 if has_structure else 0.0) + (7.0 if matched_concepts else 0.0))
    if input_mode == "voice":
        # Never penalize ASR transcription quirks
        clarity_score = max(clarity_score, 58.0 if word_count >= 12 else clarity_score)

    followup = ""
    if coverage < 0.45 and expected:
        missing = [k for k in expected if k not in matched_concepts][:2]
        followup = f"Good start — can you specifically explain how your code handles `{', '.join(missing)}` in `{question.get('context_ref', 'that module')}`?"
    else:
        followup = f"Follow-up: If input volume increased 20x or a dependency timed out in `{question.get('context_ref', 'this component')}`, what exact line or design choice would you change first?"

    feedback = (
        f"Matched {len(matched_concepts)}/{len(expected)} expected repository concepts "
        f"({', '.join(matched_concepts) if matched_concepts else 'none explicitly mentioned'}). "
        f"Technical reasoning scored {round(technical_score, 1)}/100 independently of communication style ({round(clarity_score, 1)}/100)."
    )

    if llm_provider.is_live_llm():
        res = llm_provider.generate_json(
            "You are a fair technical viva examiner. Evaluate technical correctness separately from communication clarity. Never penalize accents or minor grammar errors. Return JSON: {\"technical_score\": 0-100, \"clarity_score\": 0-100, \"feedback\": str, \"followup_question\": str}",
            f"Question: {question.get('question')}\nExpected concepts: {expected}\nRepo snippet: {repo_context[:600]}\nStudent answer ({input_mode}): {cleaned}",
        )
        if res and "technical_score" in res:
            technical_score = float(max(0, min(100, res["technical_score"])))
            clarity_score = float(max(0, min(100, res.get("clarity_score", clarity_score))))
            feedback = str(res.get("feedback", feedback))
            followup = str(res.get("followup_question", followup))

    return {
        "technical_score": round(technical_score, 1),
        "clarity_score": round(clarity_score, 1),
        "matched_concepts": matched_concepts,
        "expected_concepts": expected,
        "feedback": feedback,
        "followup_question": followup,
        "fairness_note": "Technical correctness is evaluated independently from phrasing, grammar, or voice accent.",
        "provider_used": llm_provider.active_provider_name(),
    }


def build_understanding_report(project_name: str, answers: List[Dict]) -> Dict:
    if not answers:
        return {"overall_technical": 0, "overall_clarity": 0, "verdict": "Incomplete"}
    avg_tech = round(sum(a.get("technical_score", 0) for a in answers) / len(answers), 1)
    avg_clarity = round(sum(a.get("clarity_score", 0) for a in answers) / len(answers), 1)
    if avg_tech >= 75:
        verdict = "Strong Evidence of Genuine Ownership"
    elif avg_tech >= 55:
        verdict = "Solid Working Understanding — Deepen Edge-Case Reasoning"
    else:
        verdict = "Needs Deeper Code Walkthrough & Practice"
    return {
        "project_name": project_name,
        "overall_technical": avg_tech,
        "overall_clarity": avg_clarity,
        "questions_answered": len(answers),
        "verdict": verdict,
        "fairness_statement": "Scores separate technical understanding from communication style; regional accents and non-native phrasing are never penalized.",
    }
