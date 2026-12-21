from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ExternalProfile, ProjectAnalysisReport, Repository, StudentProfile, User, VivaSession
from app.security import log_audit, require_roles
from app.services.agents_graph import run_multi_agent_analysis
from app.services.assessment_engine import record_skill_evidence
from app.services.gamification import award_xp
from app.services.github_analyzer import extract_zip_archive, fetch_github_repository, run_static_code_inspection
from app.services.profile_analyzers import analyze_kaggle_notebook_content, analyze_linkedin_public_content
from app.services.viva_service import build_understanding_report, evaluate_viva_answer

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


class GitHubAnalysisRequest(BaseModel):
    repo_url: str
    linkedin_public_text: str = ""
    kaggle_summary: str = ""


class LinkedInAnalysisRequest(BaseModel):
    profile_url: str
    public_content: str


class KaggleAnalysisRequest(BaseModel):
    profile_url: str
    notebook_text: str = ""
    summary: str = ""


class VivaStartRequest(BaseModel):
    report_id: Optional[str] = None


class VivaAnswerRequest(BaseModel):
    question_id: str
    answer_text: str
    input_mode: str = "text"  # text | voice


def _persist_repo_and_report(
    db: Session,
    user: User,
    repo_url: str,
    repo_data: dict,
    linkedin_data: dict | None = None,
    kaggle_data: dict | None = None,
) -> ProjectAnalysisReport:
    static_m = run_static_code_inspection(repo_data)
    if static_m.get("injection_findings"):
        log_audit(
            db,
            action="security.prompt_injection_sanitized",
            actor_id=user.id,
            actor_role=user.role,
            resource_type="repository",
            resource_id=repo_data.get("name", ""),
            severity="security",
            details={"findings": static_m["injection_findings"]},
        )

    repo = Repository(
        student_id=user.id,
        name=repo_data["name"],
        repo_url=repo_url,
        source_type=repo_data.get("source_type", "github_api"),
        description=repo_data.get("description", ""),
        language_breakdown=static_m.get("language_breakdown", {}),
        file_count=static_m.get("total_files", 0),
        file_tree=static_m.get("file_tree", []) if "file_tree" in static_m else repo_data.get("file_tree", []),
        commit_count=repo_data.get("commit_count", 0),
        sampled_files={k: v[:2500] for k, v in list(repo_data.get("files", {}).items())[:8]},
    )
    db.add(repo)
    db.flush()

    state = run_multi_agent_analysis(
        repo_name=repo.name,
        static_metrics=static_m,
        linkedin_data=linkedin_data,
        kaggle_data=kaggle_data,
    )

    unverified = list(state.get("unverified_items", []))
    if static_m.get("note"):
        unverified.insert(0, static_m["note"])

    report = ProjectAnalysisReport(
        repository_id=repo.id,
        student_id=user.id,
        analysis_type="github",
        title=repo.name,
        source_type=repo.source_type,
        provider_used=state.get("provider_used", "deterministic_evidence_engine"),
        overall_score=state.get("overall_score", 0.0),
        scores_breakdown=state.get("scores", {}),
        tech_stack=state.get("tech_stack", []),
        strengths=state.get("strengths", []),
        weaknesses=state.get("weaknesses", []),
        improvements=state.get("improvements", []),
        extracted_skills=state.get("extracted_skills", []),
        agent_trace=state.get("agent_trace", []),
        unverified_items=unverified,
        evidence_snippets=static_m.get("evidence_snippets", []),
    )
    db.add(report)
    db.flush()

    # Save link on student profile if empty
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if sp and not sp.github_url:
        sp.github_url = repo_url

    # Update verified skill evidence from extracted skills
    for sk in state.get("extracted_skills", []):
        record_skill_evidence(
            db=db,
            student_id=user.id,
            skill_slug=sk["skill_slug"],
            source_type="github_analysis",
            source_ref=f"report:{report.id}",
            score_contribution=sk["score"],
            confidence=sk.get("confidence", 0.65),
            evidence_text=f"[{repo.name}] {sk.get('evidence', '')}",
            verified=(repo.source_type != "user_provided_public_content"),
        )

    db.commit()
    db.refresh(report)
    award_xp(db, user.id, "project_analysis", 80, f"Analyzed repository {repo.name} via 10-agent LangGraph pipeline", badge_name="Code Evidence Builder")
    return report


def _serialize_report(r: ProjectAnalysisReport) -> dict:
    return {
        "id": r.id,
        "repository_id": r.repository_id,
        "analysis_type": r.analysis_type,
        "title": r.title,
        "source_type": r.source_type,
        "provider_used": r.provider_used,
        "overall_score": r.overall_score,
        "scores_breakdown": r.scores_breakdown,
        "tech_stack": r.tech_stack,
        "strengths": r.strengths,
        "weaknesses": r.weaknesses,
        "improvements": r.improvements,
        "extracted_skills": r.extracted_skills,
        "agent_trace": r.agent_trace,
        "unverified_items": r.unverified_items,
        "evidence_snippets": r.evidence_snippets,
        "created_at": r.created_at.isoformat(),
    }


@router.post("/github")
async def analyze_github(
    payload: GitHubAnalysisRequest,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    repo_data = await fetch_github_repository(payload.repo_url)
    li = analyze_linkedin_public_content("", payload.linkedin_public_text) if payload.linkedin_public_text.strip() else None
    kg = analyze_kaggle_notebook_content("", "", payload.kaggle_summary) if payload.kaggle_summary.strip() else None
    report = _persist_repo_and_report(db, user, payload.repo_url, repo_data, linkedin_data=li, kaggle_data=kg)
    return _serialize_report(report)


@router.post("/github/upload-zip")
async def analyze_github_zip(
    file: UploadFile = File(...),
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    if len(raw) > 20_000_000:
        raise HTTPException(status_code=400, detail="ZIP archive exceeds 20 MB limit.")
    try:
        repo_data = extract_zip_archive(raw, file.filename or "project.zip")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ZIP archive.")
    report = _persist_repo_and_report(db, user, f"upload://{file.filename}", repo_data)
    return _serialize_report(report)


@router.post("/linkedin")
def analyze_linkedin(
    payload: LinkedInAnalysisRequest,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    res = analyze_linkedin_public_content(payload.profile_url, payload.public_content)
    db.add(ExternalProfile(
        student_id=user.id,
        platform="linkedin",
        profile_url=payload.profile_url,
        raw_public_content=payload.public_content[:12000],
        parsed_summary=res,
    ))
    report = ProjectAnalysisReport(
        student_id=user.id,
        analysis_type="linkedin",
        title="LinkedIn Public Intelligence",
        source_type="user_provided_public_content",
        provider_used="deterministic_evidence_engine",
        overall_score=res["overall_score"],
        scores_breakdown={"public_signal": res["overall_score"]},
        strengths=res["strengths"],
        weaknesses=res["weaknesses"],
        improvements=res["improvements"],
        extracted_skills=res["extracted_skills"],
        agent_trace=[{"agent": "LinkedIn Intelligence Agent", "status": "completed", "score": res["overall_score"], "summary": "Inspected user-provided public LinkedIn content only."}],
        unverified_items=res["unverified_items"],
    )
    db.add(report)
    db.flush()
    for sk in res["extracted_skills"]:
        record_skill_evidence(
            db, user.id, sk["skill_slug"], "linkedin_public", f"report:{report.id}", sk["score"], 0.35,
            sk["evidence"], verified=False,
        )
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if sp:
        sp.linkedin_url = payload.profile_url
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@router.post("/kaggle")
def analyze_kaggle(
    payload: KaggleAnalysisRequest,
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    res = analyze_kaggle_notebook_content(payload.profile_url, payload.notebook_text, payload.summary)
    return _save_kaggle_report(db, user, payload.profile_url, res)


@router.post("/kaggle/upload-notebook")
async def analyze_kaggle_notebook(
    profile_url: str = Form(""),
    summary: str = Form(""),
    file: UploadFile = File(...),
    user: User = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    raw = (await file.read()).decode("utf-8", errors="replace")
    res = analyze_kaggle_notebook_content(profile_url or f"upload://{file.filename}", raw, summary)
    return _save_kaggle_report(db, user, profile_url or f"upload://{file.filename}", res)


def _save_kaggle_report(db: Session, user: User, url: str, res: dict) -> dict:
    db.add(ExternalProfile(student_id=user.id, platform="kaggle", profile_url=url, parsed_summary=res))
    report = ProjectAnalysisReport(
        student_id=user.id,
        analysis_type="kaggle",
        title="Kaggle Notebook & Experiment Analysis",
        source_type=res["source_type"],
        provider_used="deterministic_evidence_engine",
        overall_score=res["overall_score"],
        scores_breakdown=res.get("notebook_stats", {}),
        strengths=res["strengths"],
        weaknesses=res["weaknesses"],
        improvements=res["improvements"],
        extracted_skills=res["extracted_skills"],
        agent_trace=[{"agent": "Kaggle Analysis Agent", "status": "completed", "score": res["overall_score"], "summary": f"Inspected notebook cells ({res['source_type']})."}],
        unverified_items=res["unverified_items"],
    )
    db.add(report)
    db.flush()
    for sk in res["extracted_skills"]:
        record_skill_evidence(
            db, user.id, sk["skill_slug"], "kaggle_analysis", f"report:{report.id}", sk["score"], sk["confidence"],
            sk["evidence"], verified=True,
        )
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if sp:
        sp.kaggle_url = url
    db.commit()
    db.refresh(report)
    award_xp(db, user.id, "kaggle_analysis", 60, "Analyzed Kaggle notebook implementation")
    return _serialize_report(report)


@router.get("/projects")
def list_projects(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == user.id).order_by(ProjectAnalysisReport.created_at.desc()).all()
    return [_serialize_report(r) for r in rows]


@router.get("/projects/{report_id}")
def get_project_report(report_id: str, user: User = Depends(require_roles("student", "recruiter", "admin")), db: Session = Depends(get_db)):
    r = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.id == report_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    if user.role == "student" and r.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    return _serialize_report(r)


@router.post("/viva/start")
def start_viva(payload: VivaStartRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    q = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == user.id, ProjectAnalysisReport.analysis_type == "github")
    report = q.filter(ProjectAnalysisReport.id == payload.report_id).first() if payload.report_id else q.order_by(ProjectAnalysisReport.created_at.desc()).first()
    if not report:
        raise HTTPException(status_code=404, detail="Please analyze a GitHub repository first before starting Project Defence Viva.")

    repo = db.query(Repository).filter(Repository.id == report.repository_id).first() if report.repository_id else None
    static_m = run_static_code_inspection({"files": repo.sampled_files if repo else {}, "file_tree": repo.file_tree if repo else [], "source_type": report.source_type})
    state = run_multi_agent_analysis(repo_name=report.title, static_metrics=static_m)
    questions = state.get("viva_seeds", [])

    viva = VivaSession(
        student_id=user.id,
        repository_id=report.repository_id,
        report_id=report.id,
        project_name=report.title,
        status="in_progress",
        questions=questions,
        answers=[],
    )
    db.add(viva)
    db.commit()
    db.refresh(viva)
    return _serialize_viva(viva)


@router.post("/viva/{viva_id}/answer")
def answer_viva(viva_id: str, payload: VivaAnswerRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    viva = db.query(VivaSession).filter(VivaSession.id == viva_id, VivaSession.student_id == user.id).first()
    if not viva:
        raise HTTPException(status_code=404, detail="Viva session not found")
    question = next((q for q in (viva.questions or []) if q["id"] == payload.question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found in session")

    repo = db.query(Repository).filter(Repository.id == viva.repository_id).first() if viva.repository_id else None
    repo_ctx = "\n".join(list((repo.sampled_files or {}).values())[:2]) if repo else ""
    eval_res = evaluate_viva_answer(question, payload.answer_text, input_mode=payload.input_mode, repo_context=repo_ctx)

    answers = [a for a in (viva.answers or []) if a.get("question_id") != payload.question_id]
    answers.append({
        "question_id": payload.question_id,
        "answer_text": payload.answer_text,
        "input_mode": payload.input_mode,
        **eval_res,
    })
    viva.answers = answers
    viva.technical_score = round(sum(a["technical_score"] for a in answers) / len(answers), 1)
    viva.clarity_score = round(sum(a["clarity_score"] for a in answers) / len(answers), 1)

    if len(answers) >= len(viva.questions or []):
        viva.status = "completed"
        viva.completed_at = datetime.now(timezone.utc)
        viva.understanding_report = build_understanding_report(viva.project_name, answers)
        # Push verified understanding evidence into skills linked to the project report
        report = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.id == viva.report_id).first() if viva.report_id else None
        if report:
            for sk in (report.extracted_skills or [])[:3]:
                record_skill_evidence(
                    db, user.id, sk["skill_slug"], "viva", f"viva:{viva.id}",
                    viva.technical_score, 0.78,
                    f"Project Defence Viva on {viva.project_name}: tech={viva.technical_score}/100 (comm={viva.clarity_score}/100).",
                    verified=True,
                )
        award_xp(db, user.id, "viva_completed", 100, f"Completed Project Defence Viva for {viva.project_name}", badge_name="Project Defender")

    db.commit()
    db.refresh(viva)
    return _serialize_viva(viva)


@router.get("/viva/{viva_id}")
def get_viva(viva_id: str, user: User = Depends(require_roles("student", "recruiter", "admin")), db: Session = Depends(get_db)):
    viva = db.query(VivaSession).filter(VivaSession.id == viva_id).first()
    if not viva:
        raise HTTPException(status_code=404, detail="Viva not found")
    if user.role == "student" and viva.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    return _serialize_viva(viva)


@router.get("/vivas")
def list_vivas(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = db.query(VivaSession).filter(VivaSession.student_id == user.id).order_by(VivaSession.created_at.desc()).all()
    return [_serialize_viva(v) for v in rows]


def _serialize_viva(v: VivaSession) -> dict:
    return {
        "id": v.id,
        "project_name": v.project_name,
        "report_id": v.report_id,
        "status": v.status,
        "questions": v.questions,
        "answers": v.answers,
        "technical_score": v.technical_score,
        "clarity_score": v.clarity_score,
        "understanding_report": v.understanding_report,
        "created_at": v.created_at.isoformat(),
    }
