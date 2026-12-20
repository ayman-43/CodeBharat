"""
LangGraph 10-Agent Multi-Agent Talent & Project Evaluation Pipeline.

Coordinates:
1. Repository Analysis Agent
2. Code Quality Agent
3. Architecture Analysis Agent
4. Documentation Analysis Agent
5. Testing and Security Agent
6. LinkedIn Intelligence Agent
7. Kaggle Analysis Agent
8. Skill Extraction Agent
9. Project Defence Agent (seeds repository-grounded viva questions)
10. Final Evaluation Agent
"""
from typing import Any, Dict, List, TypedDict

from langgraph.graph import END, StateGraph

from app.services.llm_provider import llm_provider


class AnalysisState(TypedDict, total=False):
    repo_name: str
    static_metrics: Dict[str, Any]
    linkedin_data: Dict[str, Any]
    kaggle_data: Dict[str, Any]
    scores: Dict[str, float]
    tech_stack: List[str]
    strengths: List[str]
    weaknesses: List[str]
    improvements: List[str]
    extracted_skills: List[Dict[str, Any]]
    viva_seeds: List[Dict[str, Any]]
    unverified_items: List[str]
    agent_trace: List[Dict[str, Any]]
    overall_score: float
    provider_used: str


def _append_trace(state: AnalysisState, agent: str, summary: str, score: float | None = None):
    trace = list(state.get("agent_trace", []))
    entry: Dict[str, Any] = {"agent": agent, "status": "completed", "summary": summary}
    if score is not None:
        entry["score"] = round(score, 1)
    trace.append(entry)
    return trace


def repo_analysis_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    files = m.get("inspected_files", 0)
    total = m.get("total_files", 0)
    loc = m.get("total_loc", 0)
    tech = list(m.get("detected_tech", {}).keys())
    complexity = min(96.0, 28 + min(loc / 35, 35) + min(total * 1.8, 22) + min(len(tech) * 2.2, 14))
    if m.get("commit_count", 0) >= 10:
        complexity = min(98.0, complexity + 6)
    scores = dict(state.get("scores", {}))
    scores["technical_complexity"] = round(complexity, 1)
    return {
        "scores": scores,
        "tech_stack": sorted(tech),
        "agent_trace": _append_trace(
            state,
            "1. Repository Analysis Agent",
            f"Inspected {files}/{total} files ({loc} non-empty LOC), {m.get('commit_count', 0)} commits, stack: {', '.join(tech[:8]) or 'none detected'}.",
            complexity,
        ),
    }


def code_quality_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    fn_cnt = max(1, m.get("function_count", 0))
    doc_ratio = m.get("docstring_count", 0) / fn_cnt
    type_ratio = m.get("type_hint_count", 0) / fn_cnt
    err_handling = min(15, m.get("try_except_count", 0) * 4)
    syntax_penalty = len(m.get("syntax_errors", [])) * 15
    long_fn_penalty = m.get("long_functions", 0) * 4

    q = 48 + doc_ratio * 16 + type_ratio * 16 + err_handling - syntax_penalty - long_fn_penalty
    if m.get("function_count", 0) >= 4:
        q += 8
    q = max(15.0, min(95.0, q))

    scores = dict(state.get("scores", {}))
    scores["code_quality"] = round(q, 1)
    strengths = list(state.get("strengths", []))
    weaknesses = list(state.get("weaknesses", []))
    improvements = list(state.get("improvements", []))

    if m.get("type_hint_count", 0) > 0:
        strengths.append(f"Type annotations detected on {m['type_hint_count']} Python function(s).")
    if m.get("try_except_count", 0) > 0:
        strengths.append(f"Explicit error handling present ({m['try_except_count']} try/except block(s)).")
    if m.get("syntax_errors"):
        weaknesses.append(f"Syntax errors detected in source files: {', '.join(m['syntax_errors'][:2])}.")
    if m.get("long_functions", 0) > 0:
        weaknesses.append(f"{m['long_functions']} oversized function(s) (>60 lines) reduce maintainability.")
        improvements.append("Refactor long functions into cohesive, single-responsibility units.")
    if m.get("docstring_count", 0) == 0 and m.get("function_count", 0) > 0:
        improvements.append("Add docstrings describing inputs, return types, and edge cases.")

    return {
        "scores": scores,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "improvements": improvements,
        "agent_trace": _append_trace(
            state,
            "2. Code Quality Agent",
            f"Parsed {m.get('function_count', 0)} functions, {len(m.get('classes_found', []))} classes, {m.get('try_except_count', 0)} error handlers, {len(m.get('syntax_errors', []))} syntax errors.",
            q,
        ),
    }


def architecture_analysis_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    arch = 40.0
    if m.get("has_modular_dirs"):
        arch += 22
    if m.get("has_requirements"):
        arch += 12
    if m.get("has_docker"):
        arch += 10
    if m.get("has_ci"):
        arch += 8
    if len(m.get("classes_found", [])) >= 1 or m.get("function_count", 0) >= 6:
        arch += 6
    arch = min(95.0, arch)
    scores = dict(state.get("scores", {}))
    scores["architecture"] = round(arch, 1)
    strengths = list(state.get("strengths", []))
    improvements = list(state.get("improvements", []))
    if m.get("has_modular_dirs"):
        strengths.append("Modular multi-directory project structure separates concerns cleanly.")
    else:
        improvements.append("Reorganize flat scripts into `src/`, `tests/`, and config modules.")
    if m.get("has_requirements"):
        strengths.append("Explicit dependency manifest detected (`requirements.txt` / `package.json`).")
    return {
        "scores": scores,
        "strengths": strengths,
        "improvements": improvements,
        "agent_trace": _append_trace(
            state,
            "3. Architecture Analysis Agent",
            f"Modular dirs={m.get('has_modular_dirs')}, manifest={m.get('has_requirements')}, docker={m.get('has_docker')}, CI={m.get('has_ci')}.",
            arch,
        ),
    }


def documentation_analysis_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    doc = 28.0
    if m.get("has_readme"):
        doc += 28
        if m.get("readme_length", 0) >= 400:
            doc += 18
        elif m.get("readme_length", 0) >= 150:
            doc += 10
    if m.get("has_env_example"):
        doc += 8
    if m.get("docstring_count", 0) >= 2:
        doc += 10
    doc = min(95.0, doc)
    scores = dict(state.get("scores", {}))
    scores["documentation"] = round(doc, 1)
    weaknesses = list(state.get("weaknesses", []))
    improvements = list(state.get("improvements", []))
    if not m.get("has_readme"):
        weaknesses.append("No README.md found — evaluators cannot verify setup or architectural intent.")
        improvements.append("Add a README with problem statement, architecture diagram, setup steps, and metrics.")
    return {
        "scores": scores,
        "weaknesses": weaknesses,
        "improvements": improvements,
        "agent_trace": _append_trace(
            state,
            "4. Documentation Analysis Agent",
            f"README={m.get('has_readme')} ({m.get('readme_length', 0)} chars), .env.example={m.get('has_env_example')}, docstrings={m.get('docstring_count', 0)}.",
            doc,
        ),
    }


def testing_security_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    ts = 30.0
    if m.get("has_tests"):
        ts += 36
    if m.get("has_gitignore"):
        ts += 10
    if m.get("has_env_example"):
        ts += 8
    sec_warns = m.get("security_warnings", [])
    ts -= len(sec_warns) * 14
    ts = max(12.0, min(95.0, ts))
    scores = dict(state.get("scores", {}))
    scores["testing_security"] = round(ts, 1)
    strengths = list(state.get("strengths", []))
    weaknesses = list(state.get("weaknesses", []))
    improvements = list(state.get("improvements", []))
    if m.get("has_tests"):
        strengths.append("Automated test file(s) discovered in repository tree.")
    else:
        weaknesses.append("No automated tests detected in repository.")
        improvements.append("Add unit and integration tests using pytest / Vitest with edge-case assertions.")
    for w in sec_warns:
        weaknesses.append(f"Security flag: {w}")
    return {
        "scores": scores,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "improvements": improvements,
        "agent_trace": _append_trace(
            state,
            "5. Testing & Security Agent",
            f"Tests present={m.get('has_tests')}, security warnings={len(sec_warns)}, prompt-injection patterns sanitized={len(m.get('injection_findings', []))}.",
            ts,
        ),
    }


def linkedin_intelligence_agent(state: AnalysisState) -> AnalysisState:
    li = state.get("linkedin_data") or {}
    if not li:
        return {
            "agent_trace": _append_trace(
                state,
                "6. LinkedIn Intelligence Agent",
                "Skipped (no public LinkedIn content submitted in this run).",
            )
        }
    scores = dict(state.get("scores", {}))
    scores["linkedin_signal"] = float(li.get("overall_score", 0))
    return {
        "scores": scores,
        "agent_trace": _append_trace(
            state,
            "6. LinkedIn Intelligence Agent",
            f"Evaluated user-provided public LinkedIn content (confidence capped at 0.42 because self-reported).",
            scores["linkedin_signal"],
        ),
    }


def kaggle_analysis_agent(state: AnalysisState) -> AnalysisState:
    kg = state.get("kaggle_data") or {}
    if not kg:
        return {
            "agent_trace": _append_trace(
                state,
                "7. Kaggle Analysis Agent",
                "Skipped (no Kaggle notebook/summary submitted in this run).",
            )
        }
    scores = dict(state.get("scores", {}))
    scores["kaggle_rigor"] = float(kg.get("overall_score", 0))
    return {
        "scores": scores,
        "agent_trace": _append_trace(
            state,
            "7. Kaggle Analysis Agent",
            f"Evaluated Kaggle source={kg.get('source_type')} (EDA/CV/metrics cell checks).",
            scores["kaggle_rigor"],
        ),
    }


def skill_extraction_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    scores = state.get("scores", {})
    base_quality = (scores.get("code_quality", 60) + scores.get("architecture", 55)) / 2
    extracted: List[Dict[str, Any]] = []
    seen = set()

    # Source-code backed skills
    for lang, count in m.get("language_breakdown", {}).items():
        if lang == "Python" and "python" not in seen:
            seen.add("python")
            extracted.append({
                "skill_slug": "python",
                "score": round(min(92, max(50, base_quality + min(count * 3, 12))), 1),
                "confidence": 0.78 if m.get("function_count", 0) >= 3 else 0.58,
                "evidence": f"Inspected {count} Python file(s) with {m.get('function_count', 0)} AST-parsed functions.",
            })
        elif lang == "SQL" and "sql" not in seen:
            seen.add("sql")
            extracted.append({
                "skill_slug": "sql",
                "score": round(min(85, 62 + count * 6), 1),
                "confidence": 0.68,
                "evidence": f"Detected {count} SQL file(s) in repository.",
            })
        elif lang in ("TypeScript", "JavaScript") and "react" not in seen and "React" in state.get("tech_stack", []):
            seen.add("react")
            extracted.append({
                "skill_slug": "react",
                "score": round(min(88, 60 + count * 4), 1),
                "confidence": 0.72,
                "evidence": f"React usage verified alongside {count} {lang} file(s).",
            })

    for tech_label, skill_slug in m.get("detected_tech", {}).items():
        if skill_slug in seen:
            continue
        seen.add(skill_slug)
        conf = 0.74 if skill_slug in ("pandas", "numpy", "scikit-learn", "fastapi", "testing") else 0.62
        sk_score = min(88, max(52, base_quality + (4 if m.get("has_tests") else -4)))
        extracted.append({
            "skill_slug": skill_slug,
            "score": round(sk_score, 1),
            "confidence": conf,
            "evidence": f"{tech_label} imported/referenced inside inspected repository source files.",
        })

    for extra_src in (state.get("kaggle_data", {}).get("extracted_skills", []) + state.get("linkedin_data", {}).get("extracted_skills", [])):
        if extra_src["skill_slug"] not in seen:
            seen.add(extra_src["skill_slug"])
            extracted.append(extra_src)

    return {
        "extracted_skills": extracted,
        "agent_trace": _append_trace(
            state,
            "8. Skill Extraction Agent",
            f"Extracted {len(extracted)} evidence-backed skill records linked to source files/imports.",
        ),
    }


def project_defence_agent(state: AnalysisState) -> AnalysisState:
    m = state.get("static_metrics", {})
    tech = state.get("tech_stack", [])
    fns = m.get("functions_found", [])
    repo_name = state.get("repo_name", "this project")

    seeds: List[Dict[str, Any]] = []
    if fns:
        top = sorted(fns, key=lambda x: x["length"], reverse=True)[0]
        seeds.append({
            "id": "q1",
            "question": f"Walk through `{top['name']}()` in `{top['file']}` (around line {top['line']}). What inputs does it expect, what edge cases can break it, and why did you structure it this way?",
            "context_ref": f"{top['file']}:{top['line']}",
            "difficulty": "medium",
            "expected_concepts": [top["name"], "edge", "input", "error", "validation", "return", "data"],
            "type": "implementation",
        })
    if "FastAPI" in tech:
        seeds.append({
            "id": "q2",
            "question": f"Why did you choose FastAPI for `{repo_name}` instead of Flask or Django, and how does your API handle validation or database failures?",
            "context_ref": "tech_stack:FastAPI",
            "difficulty": "medium",
            "expected_concepts": ["async", "pydantic", "validation", "exception", "status", "schema", "database", "rollback"],
            "type": "architecture",
        })
    elif "Scikit-learn" in tech or "Pandas" in tech:
        seeds.append({
            "id": "q2",
            "question": f"In `{repo_name}`, how did you prevent data leakage between training and test splits, and which metric matters most for your business goal?",
            "context_ref": "tech_stack:ML",
            "difficulty": "medium",
            "expected_concepts": ["leakage", "pipeline", "split", "cross-validation", "precision", "recall", "f1", "auc", "imbalance"],
            "type": "methodology",
        })
    else:
        seeds.append({
            "id": "q2",
            "question": f"What were the two biggest architectural trade-offs you made in `{repo_name}`, and how would you redesign it for 10x traffic or data volume?",
            "context_ref": "architecture",
            "difficulty": "medium",
            "expected_concepts": ["trade-off", "cache", "index", "async", "scale", "bottleneck", "queue", "memory"],
            "type": "architecture",
        })

    if m.get("has_tests"):
        seeds.append({
            "id": "q3",
            "question": "Which failure scenario is NOT yet covered by your current test suite, and how would you write an automated test for it?",
            "context_ref": "tests/",
            "difficulty": "hard",
            "expected_concepts": ["mock", "edge", "boundary", "assert", "integration", "null", "timeout", "regression"],
            "type": "testing",
        })
    else:
        seeds.append({
            "id": "q3",
            "question": "Your repository currently has no automated test suite detected. Pick one critical module and explain how you would unit-test it deterministically.",
            "context_ref": "missing_tests",
            "difficulty": "medium",
            "expected_concepts": ["pytest", "mock", "fixture", "assert", "unit", "edge", "expected"],
            "type": "testing",
        })

    seeds.append({
        "id": "q4",
        "question": "If a database connection, external API, or input file fails in production, what exactly happens in your code right now?",
        "context_ref": "error_handling",
        "difficulty": "hard",
        "expected_concepts": ["try", "except", "timeout", "retry", "log", "fallback", "graceful", "status"],
        "type": "reliability",
    })

    return {
        "viva_seeds": seeds,
        "agent_trace": _append_trace(
            state,
            "9. Project Defence Agent",
            f"Prepared {len(seeds)} repository-grounded technical viva questions referencing real files/functions.",
        ),
    }


def final_evaluation_agent(state: AnalysisState) -> AnalysisState:
    s = state.get("scores", {})
    weights = {
        "code_quality": 0.30,
        "architecture": 0.25,
        "documentation": 0.15,
        "testing_security": 0.20,
        "technical_complexity": 0.10,
    }
    overall = sum(s.get(k, 50.0) * w for k, w in weights.items())
    overall = round(min(98.0, max(10.0, overall)), 1)

    unverified = [
        "Runtime functionality was NOT executed inside a live container during static repository analysis — mark end-to-end execution as unverified until run via tests or Proof-of-Work Arena.",
        "Authorship originality is inferred from commit/structure signals only; confirm deep understanding via Project Defence Viva.",
    ]
    if state.get("static_metrics", {}).get("source_type") == "uploaded_archive":
        unverified.append("Commit history is unavailable for ZIP uploads.")
    if state.get("static_metrics", {}).get("source_type") == "local_demo_fixture":
        unverified.append("Evaluated bundled fictional demo repository fixture rather than a remote live repository.")

    provider = llm_provider.active_provider_name()
    summary_suffix = "Synthesized via live LLM." if llm_provider.is_live_llm() else "Synthesized via deterministic AST & rubric engine (no LLM API key configured)."

    if llm_provider.is_live_llm():
        llm_notes = llm_provider.generate_json(
            "You are a senior software engineering reviewer. Given static evidence metrics, add 2 concise concrete improvements and 1 strength. JSON keys: {\"strengths\": [...], \"improvements\": [...]}",
            f"Repo: {state.get('repo_name')}\nScores: {s}\nStack: {state.get('tech_stack')}\nWeaknesses: {state.get('weaknesses')}",
        )
        if llm_notes:
            strengths = list(state.get("strengths", [])) + [str(x) for x in llm_notes.get("strengths", [])[:2]]
            improvements = list(state.get("improvements", [])) + [str(x) for x in llm_notes.get("improvements", [])[:2]]
            state = {**state, "strengths": strengths, "improvements": improvements}

    return {
        "overall_score": overall,
        "unverified_items": unverified,
        "provider_used": provider,
        "agent_trace": _append_trace(
            state,
            "10. Final Evaluation Agent",
            f"Weighted quality score = {overall}/100 (code 30%, arch 25%, docs 15%, tests/sec 20%, complexity 10%). {summary_suffix}",
            overall,
        ),
    }


def _build_graph():
    graph = StateGraph(AnalysisState)
    graph.add_node("repo_analysis", repo_analysis_agent)
    graph.add_node("code_quality", code_quality_agent)
    graph.add_node("architecture", architecture_analysis_agent)
    graph.add_node("documentation", documentation_analysis_agent)
    graph.add_node("testing_security", testing_security_agent)
    graph.add_node("linkedin_intel", linkedin_intelligence_agent)
    graph.add_node("kaggle_intel", kaggle_analysis_agent)
    graph.add_node("skill_extraction", skill_extraction_agent)
    graph.add_node("project_defence", project_defence_agent)
    graph.add_node("final_eval", final_evaluation_agent)

    graph.set_entry_point("repo_analysis")
    graph.add_edge("repo_analysis", "code_quality")
    graph.add_edge("code_quality", "architecture")
    graph.add_edge("architecture", "documentation")
    graph.add_edge("documentation", "testing_security")
    graph.add_edge("testing_security", "linkedin_intel")
    graph.add_edge("linkedin_intel", "kaggle_intel")
    graph.add_edge("kaggle_intel", "skill_extraction")
    graph.add_edge("skill_extraction", "project_defence")
    graph.add_edge("project_defence", "final_eval")
    graph.add_edge("final_eval", END)
    return graph.compile()


MULTI_AGENT_GRAPH = _build_graph()


def run_multi_agent_analysis(
    repo_name: str,
    static_metrics: Dict[str, Any],
    linkedin_data: Dict[str, Any] | None = None,
    kaggle_data: Dict[str, Any] | None = None,
) -> AnalysisState:
    initial_state: AnalysisState = {
        "repo_name": repo_name,
        "static_metrics": static_metrics,
        "linkedin_data": linkedin_data or {},
        "kaggle_data": kaggle_data or {},
        "scores": {},
        "strengths": [],
        "weaknesses": [],
        "improvements": [],
        "extracted_skills": [],
        "viva_seeds": [],
        "agent_trace": [],
    }
    return MULTI_AGENT_GRAPH.invoke(initial_state)
