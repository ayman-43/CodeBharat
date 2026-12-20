import json
import re
from typing import Dict, List

from app.security import sanitize_untrusted_text
from app.services.github_analyzer import TECH_SIGNATURES


def analyze_linkedin_public_content(profile_url: str, public_text: str) -> Dict:
    """
    Analyzes ONLY user-provided public LinkedIn text/announcements/certifications.
    Does not scrape LinkedIn behind authentication or claim access to private content.
    """
    cleaned, inj = sanitize_untrusted_text(public_text, max_chars=15000)
    lower = cleaned.lower()

    detected_skills: Dict[str, int] = {}
    for token, (label, slug) in TECH_SIGNATURES.items():
        hits = len(re.findall(rf"\b{re.escape(token)}\b", lower))
        if hits > 0:
            detected_skills[slug] = min(70, 48 + hits * 6)

    signals = {
        "has_technical_posts": bool(re.search(r"\b(post|built|implemented|architecture|deployed|article|published)\b", lower)),
        "has_certifications": bool(re.search(r"\b(certified|certification|coursera|nptel|aws certified|deeplearning\.ai|google)\b", lower)),
        "has_project_mentions": bool(re.search(r"\b(project|github|demo|capstone|hackathon|pipeline|api|dashboard)\b", lower)),
        "has_achievements": bool(re.search(r"\b(winner|finalist|rank|award|selected|open source|contributor|scholarship)\b", lower)),
        "word_count": len(cleaned.split()),
    }

    score = 25
    if signals["word_count"] >= 40:
        score += 15
    if signals["has_technical_posts"]:
        score += 18
    if signals["has_project_mentions"]:
        score += 16
    if signals["has_certifications"]:
        score += 10
    if signals["has_achievements"]:
        score += 12
    score = min(92, score)

    strengths: List[str] = []
    if signals["has_technical_posts"]:
        strengths.append("Demonstrates active technical communication through public project/article write-ups.")
    if signals["has_certifications"]:
        strengths.append("Mentions continuous learning / external certifications (verify issuer links before weighting heavily).")
    if signals["has_achievements"]:
        strengths.append("Highlights hackathons, awards, or open-source contributions.")
    if not strengths:
        strengths.append("Basic profile link provided; paste public posts, articles, or achievements for richer evidence.")

    return {
        "analysis_type": "linkedin",
        "source_type": "user_provided_public_content",
        "profile_url": profile_url,
        "overall_score": score,
        "signals": signals,
        "extracted_skills": [
            {"skill_slug": s, "score": sc, "confidence": 0.42, "evidence": "Mentioned in user-provided public LinkedIn content (self-reported claim; requires code/assessment verification)."}
            for s, sc in detected_skills.items()
        ],
        "strengths": strengths,
        "weaknesses": [
            "LinkedIn profile content is self-reported and carries lower verification confidence than executed code or adaptive assessments."
        ],
        "improvements": [
            "Link specific GitHub commits or live demos inside project posts.",
            "Write short post-mortems explaining engineering trade-offs rather than only tool lists.",
        ],
        "unverified_items": [
            "Private LinkedIn activity, messages, endorsements, and unlisted posts were NOT accessed.",
            "Listed certifications are unverified until matched against issuer URLs or Credential IDs.",
        ],
        "injection_findings": inj,
    }


def analyze_kaggle_notebook_content(profile_url: str, notebook_json_str: str = "", pasted_summary: str = "") -> Dict:
    """
    Inspects real Jupyter .ipynb JSON code cells, imports, CV/split hygiene,
    feature engineering, evaluation metrics, and markdown documentation.
    """
    code_cells: List[str] = []
    md_cells: List[str] = []
    source_type = "user_provided_summary"
    inj_findings: List[str] = []

    if notebook_json_str.strip():
        try:
            nb = json.loads(notebook_json_str)
            source_type = "uploaded_ipynb"
            for cell in nb.get("cells", []):
                src = "".join(cell.get("source", [])) if isinstance(cell.get("source"), list) else str(cell.get("source", ""))
                cleaned, inj = sanitize_untrusted_text(src)
                inj_findings.extend(inj)
                if cell.get("cell_type") == "code":
                    code_cells.append(cleaned)
                elif cell.get("cell_type") == "markdown":
                    md_cells.append(cleaned)
        except Exception:
            source_type = "raw_notebook_text"
            cleaned, inj = sanitize_untrusted_text(notebook_json_str)
            inj_findings.extend(inj)
            code_cells.append(cleaned)

    if pasted_summary.strip():
        cleaned, inj = sanitize_untrusted_text(pasted_summary)
        inj_findings.extend(inj)
        md_cells.append(cleaned)

    full_code = "\n".join(code_cells)
    full_md = "\n".join(md_cells)
    cl = full_code.lower()

    has_eda = bool(re.search(r"describe\(|info\(|isnull|isna|value_counts|histplot|boxplot|heatmap|corr\(", cl))
    has_fe = bool(re.search(r"onehotencoder|standardscaler|columntransformer|pipeline\(|fillna|get_dummies|feature|tfidf", cl))
    has_split_cv = bool(re.search(r"train_test_split|stratifiedkfold|cross_val_score|kfold|gridsearchcv", cl))
    has_models = bool(re.search(r"logisticregression|randomforest|xgboost|lgbm|catboost|svc\(|gradientboosting|nn\.module|sequential\(", cl))
    has_metrics = bool(re.search(r"f1_score|roc_auc|classification_report|mean_squared_error|rmse|r2_score|confusion_matrix|accuracy_score", cl))
    has_repro = bool(re.search(r"random_state|seed\(|torch\.manual_seed|np\.random\.seed", cl))
    has_leakage_guard = bool(re.search(r"pipeline\(|columntransformer|fit_transform.*train", cl))

    score = 20
    if len(code_cells) >= 3:
        score += 10
    if has_eda:
        score += 12
    if has_fe:
        score += 12
    if has_split_cv:
        score += 14
    if has_models:
        score += 10
    if has_metrics:
        score += 12
    if has_repro:
        score += 5
    if len(full_md.split()) >= 30:
        score += 5
    score = min(96, score)

    extracted = []
    if has_eda:
        extracted.append({"skill_slug": "pandas", "score": min(85, 62 + len(code_cells) * 2), "confidence": 0.72, "evidence": "EDA operations found in notebook code cells (describe/isnull/corr/plots)."})
        extracted.append({"skill_slug": "data-visualization", "score": 68, "confidence": 0.65, "evidence": "Plotting/visual inspection calls found in code cells."})
    if has_fe or has_models or has_metrics:
        ml_sc = 54 + (10 if has_fe else 0) + (10 if has_split_cv else 0) + (8 if has_metrics else 0)
        extracted.append({"skill_slug": "machine-learning", "score": min(88, ml_sc), "confidence": 0.76, "evidence": f"Notebook inspection: feature_eng={has_fe}, cv_split={has_split_cv}, metrics={has_metrics}."})
    if re.search(r"\bnumpy\b|\bnp\.", cl):
        extracted.append({"skill_slug": "numpy", "score": 70, "confidence": 0.68, "evidence": "NumPy numerical operations detected in notebook code."})
    if re.search(r"\bimport\s+pandas|\bpd\.", cl):
        if not any(e["skill_slug"] == "pandas" for e in extracted):
            extracted.append({"skill_slug": "pandas", "score": 68, "confidence": 0.68, "evidence": "Pandas DataFrame manipulation found."})

    weaknesses = []
    if not has_split_cv:
        weaknesses.append("No train/validation split or cross-validation detected — risk of overfitting or data leakage.")
    if not has_repro:
        weaknesses.append("Missing random seed (`random_state`), harming experiment reproducibility.")
    if not has_leakage_guard:
        weaknesses.append("Preprocessing not clearly wrapped in an sklearn Pipeline/ColumnTransformer.")
    if len(full_md.split()) < 30:
        weaknesses.append("Sparse markdown narrative explaining hypotheses, insights, and business trade-offs.")

    return {
        "analysis_type": "kaggle",
        "source_type": source_type,
        "profile_url": profile_url,
        "overall_score": score,
        "notebook_stats": {
            "code_cells": len(code_cells),
            "markdown_cells": len(md_cells),
            "has_eda": has_eda,
            "has_feature_engineering": has_fe,
            "has_validation_split": has_split_cv,
            "has_models": has_models,
            "has_metrics": has_metrics,
            "has_reproducibility_seed": has_repro,
            "has_pipeline_leakage_guard": has_leakage_guard,
        },
        "extracted_skills": extracted,
        "strengths": [
            s for s, flag in [
                ("Structured EDA performed in code cells.", has_eda),
                ("Explicit feature engineering and transformation logic detected.", has_fe),
                ("Uses train/test split or cross-validation strategy.", has_split_cv),
                ("Evaluates models with quantitative metrics beyond raw accuracy.", has_metrics),
                ("Includes reproducible random seeds.", has_repro),
            ] if flag
        ] or ["Notebook/profile metadata recorded; upload a .ipynb file for deep cell-level code verification."],
        "weaknesses": weaknesses,
        "improvements": [
            "Wrap imputers, encoders, and scalers inside `Pipeline` + `ColumnTransformer` to prevent data leakage.",
            "Log baseline vs. tuned metrics side by side with error analysis on false positives/negatives.",
            "Pin package versions and set `random_state` across splits and estimators.",
        ],
        "unverified_items": [
            "Notebook execution outputs were NOT re-executed on the server; reported metrics are unverified until re-run.",
            "Kaggle private competitions/rank cannot be queried without Kaggle API credentials (`KAGGLE_USERNAME`/`KAGGLE_KEY`).",
        ],
        "injection_findings": inj_findings,
    }
