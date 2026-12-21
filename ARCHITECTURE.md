# SkillBridge AI — Architecture, Contracts & Integration Guide

**Problem Statement:** Sl No. 3 — *The Unproven Talent: Where Ability Waits to Be Seen*

## 1. Existing Codebase Audit
At project start, `e:\IIIt_final` was an empty workspace. SkillBridge AI is built cleanly as a modular full-stack monorepo with zero redundant services, a single backend API, a unified relational schema, and three role-separated portals sharing one authentication layer.

## 2. Module Dependency Map

```mermaid
flowchart TD
    UI["React + Vite + TS Frontend (Student / Recruiter / Admin / Public Verify)"] --> API["FastAPI REST + WebSocket API"]
    API --> AUTH["security.py (JWT + bcrypt + RBAC + Rate Limit + Audit + Prompt Guard)"]
    API --> DB["SQLAlchemy 2.0 ORM (SQLite local / Supabase PostgreSQL + pgvector prod)"]
    API --> LG["agents_graph.py (LangGraph 10-Agent Coordinator)"]
    LG --> LLM["llm_provider.py (Gemini / Groq / OpenAI / Deterministic Evidence Engine)"]
    LG --> GH["github_analyzer.py (GitHub REST API + ZIP AST Inspector)"]
    LG --> PROF["profile_analyzers.py (LinkedIn Public Content + Kaggle .ipynb/API)"]
    API --> VIVA["viva_service.py (Evidence-grounded Project Defence)"]
    API --> ADAPT["assessment_engine.py (Adaptive Multilingual EN/HI/KN Engine)"]
    API --> GRAPH["skill_graph.py (NetworkX Skill DAG)"]
    API --> ROAD["roadmap_service.py (Skill-Gap & Week-by-Week Roadmap)"]
    API --> RAG["rag_service.py (ACL-Filtered RAG + Provenance Tagging)"]
    API --> TWIN["digital_twin.py (Digital Twin & What-If Simulator)"]
    API --> ATS["ats_engine.py (PDF/DOCX Parser + Configurable Blind Matching)"]
    API --> SBX["sandbox_runner.py (Isolated Python Subprocess / optional Piston)"]
    API --> CRED["credentials_service.py (Ed25519 + SHA-256 + W3C VC + QR)"]
    API --> RADAR["market_radar.py (Sourced Industry Demand Radar)"]
    API --> OPP["opportunity_matcher.py (Apply Now / Near Ready / Future)"]
    API --> GAM["gamification.py (XP / Streaks / Badges — decoupled from verified skills)"]
    API --> WS["interview_ws.py (WebRTC Signaling + Live Code + Consent Proctoring)"]
```

## 3. Database Schema Overview
All entities live in `backend/app/models.py` (29 relational tables, SQLite-compatible locally and mirrored in `supabase/schema.sql` with `pgvector` + Row Level Security for production):

- **Identity & Portals:** `users`, `student_profiles`, `company_profiles`, `institution_profiles`, `user_consents`
- **Taxonomy & Verified Skills:** `domains`, `skills`, `skill_dependencies`, `student_skills`, `skill_evidence`
- **Project & Profile Intelligence:** `external_profiles`, `repositories`, `project_analysis_reports`, `viva_sessions`
- **Assessments & Appeals:** `assessment_questions`, `assessments`, `assessment_responses`, `score_appeals`
- **Career Intelligence:** `career_roles`, `learning_roadmaps`, `roadmap_tasks`, `rag_documents`, `rag_conversations`, `rag_messages`
- **Recruitment & ATS:** `jobs`, `resumes`, `applications`, `candidate_matches`, `interviews`, `interview_events`, `coding_submissions`
- **Proof-of-Work & Credentials:** `challenges`, `challenge_submissions`, `credentials`
- **Growth & Collaboration:** `gamification_profiles`, `xp_events`, `badges`, `mentors`, `peer_groups`, `peer_posts`
- **Governance:** `notifications`, `audit_logs`, `platform_configs`, `market_snapshots`

## 4. API Contracts (Grouped by Router)
All protected endpoints require `Authorization: Bearer <jwt>` and enforce strict RBAC (`student`, `recruiter`, `admin`).

- `/api/auth`: `POST /register`, `POST /login`, `POST /refresh`, `GET /me`, `PUT /consent`
- `/api/student`: `GET /domains`, `POST /onboarding`, `GET /dashboard`, `GET /profile`, `PUT /profile`, `GET /skill-graph`, `GET /roles`, `POST /roadmap/generate`, `PATCH /roadmap/tasks/{id}`, `GET /digital-twin`, `POST /digital-twin/simulate`, `GET /opportunities`, `GET /gamification`, `GET /leaderboard`, `GET /mentors`, `POST /mentors/{id}/request`, `GET /peers`, `POST /peers/posts`, `GET /notifications`
- `/api/analysis`: `POST /github`, `POST /github/upload-zip`, `POST /linkedin`, `POST /kaggle`, `POST /kaggle/upload-notebook`, `GET /projects`, `GET /projects/{id}`, `POST /viva/start`, `POST /viva/{id}/answer`, `GET /viva/{id}`
- `/api/assessments`: `GET /languages`, `POST /start`, `GET /{id}`, `POST /{id}/autosave`, `POST /{id}/answer`, `POST /{id}/complete`, `GET /history/me`, `POST /appeals`
- `/api/rag`: `POST /chat`, `GET /conversations`, `GET /conversations/{id}`, `DELETE /conversations/{id}`
- `/api/recruiter`: `GET /profile`, `PUT /profile`, `GET /dashboard`, `GET /jobs`, `POST /jobs`, `PUT /jobs/{id}`, `POST /jobs/{id}/parse-resumes`, `GET /candidates`, `GET /candidates/{student_id}`, `POST /candidates/compare`, `GET /applications`, `PATCH /applications/{id}`, `GET /challenges`, `POST /challenges`, `GET /challenges/{id}/submissions`, `POST /challenges/submissions/{id}/review`
- `/api/interviews`: `GET /questions`, `POST /questions`, `POST /compiler/execute`, `GET /`, `POST /`, `GET /{id}`, `POST /{id}/consent`, `POST /{id}/submit-code`, `POST /{id}/event`, `POST /{id}/ai-followup`, `POST /{id}/evaluate`, `WS /ws/interview/{id}?token=...`
- `/api/challenges`: `GET /`, `GET /{id}`, `POST /{id}/submit`, `GET /my/submissions`
- `/api/credentials`: `POST /issue`, `GET /my`, `GET /issuer-key`, `POST /{id}/revoke`, `GET /{id}/qr`, `GET /verify/{id}`, `POST /verify/payload`, plus `GET /.well-known/did.json`
- `/api/market`: `GET /radar`, `GET /roles/{slug}`
- `/api/admin`: `GET /dashboard`, `GET /users`, `PATCH /users/{id}/status`, `GET /audit-logs`, `GET /appeals`, `PATCH /appeals/{id}`, `GET /config`, `PUT /config`, `GET /system-status`

## 5. External API Limitations, Honest Fallbacks & Production Requirements

| Integration | Behavior When Configured | Behavior When Unconfigured (Local Default) |
|---|---|---|
| **LLM API** (`GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENAI_API_KEY`) | Calls live model via `llm_provider.py` abstraction with structured output parsing | Uses **Deterministic Evidence Engine** (`provider: "deterministic_evidence_engine"`), clearly labeled in API responses & UI. Never fabricates LLM claims. |
| **Database** (`DATABASE_URL`) | Connects to Supabase PostgreSQL + `pgvector` with RLS | Uses local SQLite (`backend/skillbridge.db`) with identical SQLAlchemy 2.0 ORM schema. |
| **GitHub API** (`GITHUB_TOKEN` optional) | Fetches public repo tree, source files, README, commits via REST API | Still fetches unauthenticated public repos (60 req/hr limit). Also supports **ZIP upload** and clearly labeled `local_demo_fixture` sample repos for offline demonstration. |
| **LinkedIn Intelligence** | No unauthorized scraping | Evaluates user-provided public URL metadata + pasted public post/article/cert text. Clearly states private content is inaccessible. |
| **Kaggle Intelligence** (`KAGGLE_USERNAME`/`KAGGLE_KEY` optional) | Queries public Kaggle metadata API where allowed | Parses real uploaded `.ipynb` Jupyter notebook JSON (code cells, imports, CV/split/metrics, markdown docs) + pasted profile details. |
| **Code Execution Sandbox** (`SANDBOX_URL` Piston/Judge0 optional) | Executes Python, C, C++, Java inside external isolated container sandbox | Executes **Python** in a restricted subprocess with AST safety checks, temp directory, strict timeout & output caps. **C / C++ / Java** honestly report `sandbox_unavailable` when neither local compilers nor `SANDBOX_URL` are present (never fakes output). |
| **Embeddings / RAG** | Uses configured LLM embedding API or pgvector | Hybrid **TF-IDF + token BM25** vector retrieval via `scikit-learn` (zero download latency, deterministic, ACL-filtered, provenance-tagged). |
| **Speech Recognition** | Browser Web Speech API (`en-IN`, `hi-IN`, `kn-IN`) | Graceful fallback to text input if browser lacks support or mic permission is denied. |
| **WebRTC Video/Audio** | Real SDP/ICE signaling over FastAPI WebSockets (STUN default) | Production NAT traversal requires TURN server (`TURN_URL`, `TURN_USER`, `TURN_CREDENTIAL`). |
| **W3C Skill Passport** | Real Ed25519 signing + SHA-256 hash + QR + DID doc | Generated locally with persistent Ed25519 key stored under `backend/.keys/` (gitignored). Set `CREDENTIAL_PRIVATE_KEY_B64` in production. |

## 6. Security & Fairness Controls
- Passwords hashed with `bcrypt` (cost 12); signed HS256 JWTs with expiration & strict secret config.
- Prompt-injection guard wraps all untrusted repo/resume/notebook text before LLM or RAG context injection and strips known override instructions, logging detections.
- Blind recruitment mode strips college name, photograph, email, phone, and CGPA (unless explicitly required by a role flag).
- Technical correctness is always scored separately from communication clarity; regional accents are never penalized.
- Proctoring events require explicit candidate consent, are clearly marked advisory, and never automatically disqualify candidates.
- Gamification XP **never** modifies verified technical skill proficiency scores.
