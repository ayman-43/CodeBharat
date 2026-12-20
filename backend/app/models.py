import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Integer,
    Float,
    Boolean,
    Text,
    DateTime,
    JSON,
    ForeignKey,
    UniqueConstraint,
)
from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --- 1. Identity & Portals ---

class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True, default=_uuid)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(200), nullable=False)
    role = Column(String(32), nullable=False, index=True)  # student | recruiter | admin
    is_active = Column(Boolean, default=True, nullable=False)
    preferred_language = Column(String(16), default="en", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)


class UserConsent(Base):
    __tablename__ = "user_consents"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    data_processing_consent = Column(Boolean, default=True, nullable=False)
    ai_analysis_consent = Column(Boolean, default=True, nullable=False)
    voice_recording_consent = Column(Boolean, default=False, nullable=False)
    proctoring_notice_accepted = Column(Boolean, default=False, nullable=False)
    public_passport_enabled = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)


class StudentProfile(Base):
    __tablename__ = "student_profiles"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    headline = Column(String(255), default="")
    bio = Column(Text, default="")
    college = Column(String(200), default="")  # Hidden in blind recruitment mode
    department = Column(String(120), default="Computer Science")
    graduation_year = Column(Integer, default=2026)
    cgpa = Column(Float, nullable=True)  # Hidden in blind recruitment mode unless role requires eligibility
    location = Column(String(120), default="India")
    primary_domain = Column(String(80), default="")
    secondary_domains = Column(JSON, default=list)
    experience_level = Column(String(40), default="beginner")  # beginner | intermediate | advanced
    preferred_languages = Column(JSON, default=lambda: ["Python"])
    career_interests = Column(JSON, default=list)
    target_job_roles = Column(JSON, default=lambda: ["Data Scientist"])
    career_goal = Column(Text, default="")  # Primary profile goal used by ATS, RAG & Tavily live jobs
    declared_skills = Column(JSON, default=list)  # [{skill_slug, name, level}] self-reported claims
    learning_goals = Column(Text, default="")
    onboarding_completed = Column(Boolean, default=False, nullable=False)
    github_url = Column(String(500), default="")
    github_connected = Column(Boolean, default=False)
    github_login = Column(String(120), default="")
    github_avatar_url = Column(String(500), default="")
    github_token_enc = Column(Text, default="")  # Fernet-encrypted OAuth access token (never exposed to client!)
    github_last_sync = Column(DateTime(timezone=True), nullable=True)
    github_sync_summary = Column(JSON, default=dict)
    linkedin_url = Column(String(500), default="")
    kaggle_url = Column(String(500), default="")
    portfolio_url = Column(String(500), default="")
    job_readiness_score = Column(Float, default=0.0)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)


class CompanyProfile(Base):
    __tablename__ = "company_profiles"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    company_name = Column(String(200), nullable=False)
    industry = Column(String(120), default="Technology")
    website = Column(String(300), default="")
    location = Column(String(160), default="Bengaluru, India")
    description = Column(Text, default="")
    company_size = Column(String(60), default="50-200")
    is_verified = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class InstitutionProfile(Base):
    __tablename__ = "institution_profiles"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    institution_name = Column(String(200), nullable=False)
    city = Column(String(120), default="Bengaluru")
    accreditation = Column(String(120), default="Partner Institution")
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 2. Domains, Skills & Evidence Graph ---

class Domain(Base):
    __tablename__ = "domains"
    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(80), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    description = Column(Text, default="")
    icon = Column(String(60), default="code")


class Skill(Base):
    __tablename__ = "skills"
    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(80), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    domain_slug = Column(String(80), nullable=False, index=True)
    category = Column(String(60), default="technical")
    description = Column(Text, default="")
    career_unlocks = Column(JSON, default=list)


class SkillDependency(Base):
    __tablename__ = "skill_dependencies"
    id = Column(Integer, primary_key=True, autoincrement=True)
    skill_slug = Column(String(80), ForeignKey("skills.slug", ondelete="CASCADE"), nullable=False)
    prerequisite_slug = Column(String(80), ForeignKey("skills.slug", ondelete="CASCADE"), nullable=False)
    __table_args__ = (UniqueConstraint("skill_slug", "prerequisite_slug", name="uq_skill_dep"),)


class StudentSkill(Base):
    __tablename__ = "student_skills"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_slug = Column(String(80), ForeignKey("skills.slug", ondelete="CASCADE"), nullable=False)
    score = Column(Float, default=0.0, nullable=False)
    confidence = Column(Float, default=0.3, nullable=False)
    evidence_count = Column(Integer, default=0, nullable=False)
    status = Column(String(32), default="unverified")  # mastered | developing | weak | unverified
    last_evidence_summary = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)
    __table_args__ = (UniqueConstraint("student_id", "skill_slug", name="uq_student_skill"),)


class SkillEvidence(Base):
    __tablename__ = "skill_evidence"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_slug = Column(String(80), nullable=False, index=True)
    source_type = Column(String(60), nullable=False)  # github_analysis | kaggle_analysis | linkedin_public | viva | assessment | interview | challenge
    source_ref = Column(String(120), nullable=False)
    score_contribution = Column(Float, nullable=False)
    confidence = Column(Float, default=0.65)
    evidence_text = Column(Text, nullable=False)
    verified = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 3. External Profiles, Repositories, Multi-Agent Analysis & Viva ---

class ExternalProfile(Base):
    __tablename__ = "external_profiles"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    platform = Column(String(40), nullable=False)  # linkedin | kaggle | portfolio | github
    profile_url = Column(String(500), nullable=False)
    raw_public_content = Column(Text, default="")
    parsed_summary = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)


class Repository(Base):
    __tablename__ = "repositories"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    repo_url = Column(String(500), nullable=False)
    source_type = Column(String(40), default="github_api")  # github_api | uploaded_archive | local_demo_fixture
    description = Column(Text, default="")
    language_breakdown = Column(JSON, default=dict)
    file_count = Column(Integer, default=0)
    file_tree = Column(JSON, default=list)
    commit_count = Column(Integer, default=0)
    default_branch = Column(String(80), default="main")
    visibility = Column(String(24), default="public")  # public | private
    topics = Column(JSON, default=list)
    latest_commit_sha = Column(String(80), default="")
    analysis_status = Column(String(32), default="analyzed")  # analyzed | cached | skipped | unavailable
    skip_reason = Column(Text, default="")
    knowledge_index = Column(JSON, default=dict)
    sampled_files = Column(JSON, default=dict)  # path -> truncated source snippet for viva & inspection
    updated_remote_at = Column(String(60), default="")
    created_at = Column(DateTime(timezone=True), default=_now)


class ProjectAnalysisReport(Base):
    __tablename__ = "project_analysis_reports"
    id = Column(String(36), primary_key=True, default=_uuid)
    repository_id = Column(String(36), ForeignKey("repositories.id", ondelete="SET NULL"), nullable=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    analysis_type = Column(String(32), default="github")  # github | linkedin | kaggle
    title = Column(String(240), default="Project Analysis")
    source_type = Column(String(40), default="github_api")
    provider_used = Column(String(80), default="deterministic_evidence_engine")
    overall_score = Column(Float, default=0.0)
    scores_breakdown = Column(JSON, default=dict)
    tech_stack = Column(JSON, default=list)
    strengths = Column(JSON, default=list)
    weaknesses = Column(JSON, default=list)
    improvements = Column(JSON, default=list)
    extracted_skills = Column(JSON, default=list)
    agent_trace = Column(JSON, default=list)
    unverified_items = Column(JSON, default=list)
    evidence_snippets = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), default=_now)


class VivaSession(Base):
    __tablename__ = "viva_sessions"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    repository_id = Column(String(36), ForeignKey("repositories.id", ondelete="SET NULL"), nullable=True)
    report_id = Column(String(36), ForeignKey("project_analysis_reports.id", ondelete="SET NULL"), nullable=True)
    project_name = Column(String(200), nullable=False)
    status = Column(String(32), default="in_progress")  # in_progress | completed
    questions = Column(JSON, default=list)  # list of {id, question, context_ref, difficulty, expected_concepts, type}
    answers = Column(JSON, default=list)    # list of {question_id, answer, input_mode, technical_score, clarity_score, feedback, followup_question}
    technical_score = Column(Float, default=0.0)
    clarity_score = Column(Float, default=0.0)
    overall_score = Column(Float, default=0.0)
    difficulty_level = Column(Integer, default=1)  # 1=Beginner .. 4=Expert
    total_questions = Column(Integer, default=6)
    dimension_scores = Column(JSON, default=dict)  # 6 weighted rubric dimensions
    previous_score = Column(Float, nullable=True)
    improvement_pct = Column(Float, nullable=True)
    recommendations = Column(JSON, default=dict)
    understanding_report = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)
    completed_at = Column(DateTime(timezone=True), nullable=True)


# --- 4. Adaptive Multilingual Assessments & Appeals ---

class AssessmentQuestion(Base):
    __tablename__ = "assessment_questions"
    id = Column(String(36), primary_key=True, default=_uuid)
    skill_slug = Column(String(80), index=True, nullable=False)
    domain_slug = Column(String(80), index=True, nullable=False)
    difficulty = Column(Integer, default=2, nullable=False)  # 1=easy, 2=medium, 3=hard
    question_format = Column(String(40), default="technical")  # technical | case_study | debugging | coding | voice
    translations = Column(JSON, default=dict)  # {en: {prompt, options, hint}, hi: {...}, kn: {...}}
    correct_option = Column(Integer, nullable=True)
    expected_keywords = Column(JSON, default=list)
    rubric = Column(Text, default="")
    is_active = Column(Boolean, default=True)


class Assessment(Base):
    __tablename__ = "assessments"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    domain_slug = Column(String(80), default="data-science")
    target_skills = Column(JSON, default=list)
    language = Column(String(16), default="en")
    status = Column(String(32), default="in_progress")  # in_progress | completed
    current_difficulty = Column(Integer, default=2)
    question_ids = Column(JSON, default=list)
    draft_answers = Column(JSON, default=dict)  # autosave support
    overall_score = Column(Float, default=0.0)
    skill_scores = Column(JSON, default=dict)
    explanation = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class AssessmentResponse(Base):
    __tablename__ = "assessment_responses"
    id = Column(String(36), primary_key=True, default=_uuid)
    assessment_id = Column(String(36), ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(String(36), ForeignKey("assessment_questions.id", ondelete="CASCADE"), nullable=False)
    answer_text = Column(Text, default="")
    selected_option = Column(Integer, nullable=True)
    input_mode = Column(String(20), default="text")  # text | voice
    technical_score = Column(Float, default=0.0)
    clarity_score = Column(Float, default=0.0)
    difficulty_at_time = Column(Integer, default=2)
    evaluation_notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_now)


class ScoreAppeal(Base):
    __tablename__ = "score_appeals"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    source_type = Column(String(40), nullable=False)  # assessment | project | viva | interview
    source_id = Column(String(100), nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(32), default="pending")  # pending | reviewed | upheld | adjusted
    admin_notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 5. Career Roles, Roadmaps & RAG ---

class CareerRole(Base):
    __tablename__ = "career_roles"
    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(80), unique=True, nullable=False)
    title = Column(String(120), nullable=False)
    domain_slug = Column(String(80), nullable=False)
    description = Column(Text, default="")
    required_skills = Column(JSON, default=dict)  # {skill_slug: target_score}
    salary_range_inr = Column(String(80), default="6 - 14 LPA")
    demand_level = Column(String(32), default="high")


class LearningRoadmap(Base):
    __tablename__ = "learning_roadmaps"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role_slug = Column(String(80), nullable=False)
    role_title = Column(String(120), nullable=False)
    duration_weeks = Column(Integer, default=4)
    current_coverage = Column(Float, default=0.0)
    readiness_estimate = Column(Float, default=0.0)
    missing_skills = Column(JSON, default=list)
    weak_skills = Column(JSON, default=list)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=_now)


class RoadmapTask(Base):
    __tablename__ = "roadmap_tasks"
    id = Column(String(36), primary_key=True, default=_uuid)
    roadmap_id = Column(String(36), ForeignKey("learning_roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)
    week_number = Column(Integer, nullable=False)
    title = Column(String(200), nullable=False)
    objective = Column(Text, default="")
    skill_slug = Column(String(80), default="")
    resources = Column(JSON, default=list)  # [{title, url, type}]
    practice_task = Column(Text, default="")
    mini_project = Column(Text, default="")
    is_completed = Column(Boolean, default=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class RagDocument(Base):
    __tablename__ = "rag_documents"
    id = Column(String(36), primary_key=True, default=_uuid)
    owner_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    visibility = Column(String(32), default="private")  # private | public_market | role_shared
    source_type = Column(String(60), nullable=False)
    provenance = Column(String(40), default="verified_evidence")  # verified_evidence | student_claim | external_market
    title = Column(String(240), nullable=False)
    content = Column(Text, nullable=False)
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)


class RagConversation(Base):
    __tablename__ = "rag_conversations"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), default="New Career Chat")
    created_at = Column(DateTime(timezone=True), default=_now)


class RagMessage(Base):
    __tablename__ = "rag_messages"
    id = Column(String(36), primary_key=True, default=_uuid)
    conversation_id = Column(String(36), ForeignKey("rag_conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    citations = Column(JSON, default=list)
    provider_used = Column(String(80), default="")
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 6. Recruitment, ATS, Interviews & Coding ---

class Job(Base):
    __tablename__ = "jobs"
    id = Column(String(36), primary_key=True, default=_uuid)
    company_id = Column(String(36), ForeignKey("company_profiles.id", ondelete="CASCADE"), nullable=False)
    recruiter_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    opportunity_type = Column(String(40), default="job")  # job | internship | hackathon | research | mentorship
    domain_slug = Column(String(80), default="data-science")
    role_slug = Column(String(80), default="data-scientist")
    location = Column(String(120), default="Bengaluru / Remote")
    work_mode = Column(String(40), default="hybrid")
    stipend_or_salary = Column(String(100), default="8 - 14 LPA")
    description = Column(Text, nullable=False)
    required_skills = Column(JSON, default=dict)  # {skill_slug: target_score}
    nice_to_have_skills = Column(JSON, default=list)
    min_cgpa_required = Column(Float, nullable=True)  # Separate hard eligibility only if genuinely required
    scoring_weights = Column(JSON, default=lambda: {
        "verified_skills": 0.35,
        "practical_assessment": 0.25,
        "project_evidence": 0.15,
        "resume_compatibility": 0.10,
        "communication_skills": 0.10,
        "education_eligibility": 0.05,
    })
    blind_screening_default = Column(Boolean, default=True)
    status = Column(String(32), default="open")  # open | paused | closed
    created_at = Column(DateTime(timezone=True), default=_now)


class Resume(Base):
    __tablename__ = "resumes"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    uploaded_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    filename = Column(String(255), nullable=False)
    file_path = Column(String(500), default="")
    extracted_text = Column(Text, default="")
    parsed_data = Column(JSON, default=dict)  # skills, education, projects, experience
    quality_score = Column(Float, default=0.0)
    quality_feedback = Column(JSON, default=list)
    is_resume_verified = Column(Boolean, default=True)
    doc_verification = Column(JSON, default=dict)  # LLM verification verdict {is_resume, candidate_name, name_matches_profile, confidence, ...}
    created_at = Column(DateTime(timezone=True), default=_now)


class Application(Base):
    __tablename__ = "applications"
    id = Column(String(36), primary_key=True, default=_uuid)
    job_id = Column(String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(String(36), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True)
    stage = Column(String(40), default="applied")  # applied | screened | shortlisted | interview | offer | hired | review_hold
    match_score = Column(Float, default=0.0)
    match_breakdown = Column(JSON, default=dict)
    recruiter_notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_now)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)
    __table_args__ = (UniqueConstraint("job_id", "student_id", name="uq_job_student_app"),)


class CandidateMatch(Base):
    __tablename__ = "candidate_matches"
    id = Column(String(36), primary_key=True, default=_uuid)
    job_id = Column(String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    total_score = Column(Float, default=0.0)
    category = Column(String(32), default="near_ready")  # apply_now | near_ready | future
    breakdown = Column(JSON, default=dict)
    missing_skills = Column(JSON, default=list)
    computed_at = Column(DateTime(timezone=True), default=_now)


class CodingQuestion(Base):
    __tablename__ = "coding_questions"
    id = Column(String(36), primary_key=True, default=_uuid)
    created_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    domain_slug = Column(String(80), default="programming-dsa")
    skill_slug = Column(String(80), default="python")
    difficulty = Column(String(32), default="medium")
    prompt = Column(Text, nullable=False)
    starter_code = Column(JSON, default=dict)  # {python, c, cpp, java}
    test_cases = Column(JSON, default=list)    # [{stdin, expected_stdout, is_hidden}]
    time_limit_ms = Column(Integer, default=3000)


class Interview(Base):
    __tablename__ = "interviews"
    id = Column(String(36), primary_key=True, default=_uuid)
    job_id = Column(String(36), ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recruiter_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    coding_question_id = Column(String(36), ForeignKey("coding_questions.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    scheduled_at = Column(DateTime(timezone=True), default=_now)
    duration_minutes = Column(Integer, default=45)
    status = Column(String(32), default="scheduled")  # scheduled | live | completed | cancelled
    blind_mode = Column(Boolean, default=True)
    exam_type = Column(String(40), default="blind_exam")  # blind_exam | live_coding_interview
    started_at = Column(DateTime(timezone=True), nullable=True)
    consent_accepted = Column(Boolean, default=False)
    evaluation_criteria = Column(JSON, default=lambda: ["Problem Solving", "Code Quality", "Edge Cases", "Technical Explanation"])
    technical_score = Column(Float, nullable=True)
    communication_score = Column(Float, nullable=True)
    ai_auto_score = Column(Float, nullable=True)
    time_taken_seconds = Column(Integer, default=0)
    tab_switch_count = Column(Integer, default=0)
    paste_count = Column(Integer, default=0)
    fullscreen_exit_count = Column(Integer, default=0)
    evaluation_report = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)


class CodingSubmission(Base):
    __tablename__ = "coding_submissions"
    id = Column(String(36), primary_key=True, default=_uuid)
    interview_id = Column(String(36), ForeignKey("interviews.id", ondelete="SET NULL"), nullable=True)
    question_id = Column(String(36), ForeignKey("coding_questions.id", ondelete="SET NULL"), nullable=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    language = Column(String(24), default="python")
    source_code = Column(Text, nullable=False)
    passed_tests = Column(Integer, default=0)
    total_tests = Column(Integer, default=0)
    score = Column(Float, default=0.0)
    execution_time_ms = Column(Float, default=0.0)
    memory_kb = Column(Float, default=0.0)
    time_taken_seconds = Column(Integer, default=0)
    tab_switch_count = Column(Integer, default=0)
    paste_count = Column(Integer, default=0)
    fullscreen_exit_count = Column(Integer, default=0)
    ai_auto_score = Column(Float, nullable=True)
    ai_evaluation = Column(JSON, default=dict)
    status = Column(String(40), default="completed")
    stdout = Column(Text, default="")
    stderr = Column(Text, default="")
    test_results = Column(JSON, default=list)
    sandbox_backend = Column(String(60), default="local_python_subprocess")
    created_at = Column(DateTime(timezone=True), default=_now)


class InterviewEvent(Base):
    __tablename__ = "interview_events"
    id = Column(String(36), primary_key=True, default=_uuid)
    interview_id = Column(String(36), ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    event_type = Column(String(60), nullable=False)  # tab_blur | fullscreen_exit | paste_blocked | chat | ai_followup | consent | code_snapshot
    severity = Column(String(20), default="info")    # info | advisory | flagged
    payload = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 7. Proof-of-Work Challenge Arena & Skill Passport Credentials ---

class Challenge(Base):
    __tablename__ = "challenges"
    id = Column(String(36), primary_key=True, default=_uuid)
    company_id = Column(String(36), ForeignKey("company_profiles.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(220), nullable=False)
    domain_slug = Column(String(80), default="data-science")
    difficulty = Column(String(32), default="intermediate")
    description = Column(Text, nullable=False)
    deliverables = Column(JSON, default=list)
    skill_tags = Column(JSON, default=list)
    reward_xp = Column(Integer, default=250)
    prize_label = Column(String(120), default="Verified Challenge Badge")
    deadline = Column(String(40), default="2027-01-31")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=_now)


class ChallengeSubmission(Base):
    __tablename__ = "challenge_submissions"
    id = Column(String(36), primary_key=True, default=_uuid)
    challenge_id = Column(String(36), ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    repo_url = Column(String(500), default="")
    summary = Column(Text, default="")
    auto_score = Column(Float, default=0.0)
    company_score = Column(Float, nullable=True)
    company_feedback = Column(Text, default="")
    status = Column(String(32), default="submitted")  # submitted | auto_evaluated | reviewed | awarded
    created_at = Column(DateTime(timezone=True), default=_now)


class Credential(Base):
    __tablename__ = "credentials"
    id = Column(String(64), primary_key=True)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(220), nullable=False)
    issuer_did = Column(String(200), nullable=False)
    issuer_name = Column(String(160), default="SkillBridge AI Verification Authority")
    payload_json = Column(JSON, nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    ed25519_signature = Column(Text, nullable=False)
    public_key_b64 = Column(Text, nullable=False)
    status = Column(String(24), default="active")  # active | revoked
    issued_at = Column(DateTime(timezone=True), default=_now)
    expires_at = Column(DateTime(timezone=True), nullable=True)


# --- 8. Gamification, Mentorship & Peer Collaboration ---

class GamificationProfile(Base):
    __tablename__ = "gamification_profiles"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    xp = Column(Integer, default=0, nullable=False)
    level = Column(Integer, default=1, nullable=False)
    streak_days = Column(Integer, default=1, nullable=False)
    badges = Column(JSON, default=list)
    last_active_date = Column(String(20), default="")


class XpEvent(Base):
    __tablename__ = "xp_events"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(60), nullable=False)
    points = Column(Integer, nullable=False)
    reason = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class Mentor(Base):
    __tablename__ = "mentors"
    id = Column(String(36), primary_key=True, default=_uuid)
    full_name = Column(String(160), nullable=False)
    role_title = Column(String(160), nullable=False)
    company = Column(String(160), nullable=False)
    domains = Column(JSON, default=list)
    skills = Column(JSON, default=list)
    bio = Column(Text, default="")
    availability = Column(String(120), default="Weekends · 2 slots")


class MentorshipRequest(Base):
    __tablename__ = "mentorship_requests"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    mentor_id = Column(String(36), ForeignKey("mentors.id", ondelete="CASCADE"), nullable=False)
    goal = Column(Text, default="")
    status = Column(String(32), default="requested")
    created_at = Column(DateTime(timezone=True), default=_now)


class PeerGroup(Base):
    __tablename__ = "peer_groups"
    id = Column(String(36), primary_key=True, default=_uuid)
    name = Column(String(160), nullable=False)
    domain_slug = Column(String(80), nullable=False)
    description = Column(Text, default="")
    member_count = Column(Integer, default=1)
    needed_skills = Column(JSON, default=list)


class PeerPost(Base):
    __tablename__ = "peer_posts"
    id = Column(String(36), primary_key=True, default=_uuid)
    author_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    author_name = Column(String(160), nullable=False)
    group_id = Column(String(36), ForeignKey("peer_groups.id", ondelete="SET NULL"), nullable=True)
    post_type = Column(String(40), default="discussion")  # discussion | code_review | team_call
    title = Column(String(220), nullable=False)
    content = Column(Text, nullable=False)
    tags = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), default=_now)


# --- 9. Notifications, Audit Logs, Config & Market Radar ---

class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    kind = Column(String(40), default="info")
    action_url = Column(String(300), default="")
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(String(36), primary_key=True, default=_uuid)
    actor_id = Column(String(36), nullable=True)
    actor_role = Column(String(32), default="system")
    action = Column(String(120), nullable=False)
    resource_type = Column(String(80), default="")
    resource_id = Column(String(120), default="")
    severity = Column(String(24), default="info")  # info | warning | security
    details = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_now)


class PlatformConfig(Base):
    __tablename__ = "platform_configs"
    key = Column(String(100), primary_key=True)
    value = Column(JSON, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now)


class MarketSnapshot(Base):
    __tablename__ = "market_snapshots"
    id = Column(String(36), primary_key=True, default=_uuid)
    domain_slug = Column(String(80), nullable=False, index=True)
    role_slug = Column(String(80), default="")
    source = Column(String(220), nullable=False)
    last_updated = Column(String(40), nullable=False)
    demanded_skills = Column(JSON, default=list)  # [{skill, demand_pct, growth_yoy, avg_salary_lpa}]
    emerging_tech = Column(JSON, default=list)
    salary_range_inr = Column(String(80), default="6 - 16 LPA")
    open_roles_estimate = Column(Integer, default=0)


class LiveJobListing(Base):
    __tablename__ = "live_job_listings"
    id = Column(String(36), primary_key=True, default=_uuid)
    student_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    query = Column(String(240), default="")
    domain_slug = Column(String(80), default="", index=True)
    title = Column(String(300), nullable=False)
    url = Column(String(800), nullable=False)
    source_domain = Column(String(160), default="")
    snippet = Column(Text, default="")
    matched_skills = Column(JSON, default=list)
    match_pct = Column(Float, default=0.0)
    published_date = Column(String(60), default="")
    fetched_at = Column(DateTime(timezone=True), default=_now)
