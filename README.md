# SkillBridge AI — The Unproven Talent

**Official Problem Statement:** Sl No. 3 — *The Unproven Talent: Where Ability Waits to Be Seen*

> Don't just ask students what they know. Make them demonstrate it, verify the evidence, and connect them with opportunities.

## Quickstart (Windows / PowerShell)

### 1. Start the Backend (FastAPI + LangGraph + Ed25519 + SQLite)
```powershell
cd backend
# Optional: copy .env.example to .env and add GEMINI_API_KEY / GROQ_API_KEY / OPENAI_API_KEY / SANDBOX_URL / DATABASE_URL
uvicorn app.main:app --reload --port 8000
```
API docs: `http://127.0.0.1:8000/docs` · Health: `http://127.0.0.1:8000/api/health` · DID doc: `http://127.0.0.1:8000/.well-known/did.json`

### 2. Start the Frontend (React + Vite + TypeScript + Tailwind + Recharts + Monaco)
```powershell
cd frontend
npm install
npm run dev
```
Open: `http://localhost:5173`

### 3. Run End-to-End Backend Test Suite
```powershell
cd backend
python -m pytest -v tests/test_e2e_mvp.py
```

## Fictional Demo Accounts
All accounts use password: **`DemoPass123!`**

| Portal | Email | Description |
|---|---|---|
| Student | `ananya@demo.skillbridge.ai` | Data Science learner with analyzed ML repo, roadmap, Skill Passport & VC QR |
| Student (peer) | `rohan@demo.skillbridge.ai` | Full-Stack FastAPI + React builder |
| Student (peer) | `kavya@demo.skillbridge.ai` | ML & Analytics explorer |
| Recruiter | `recruiter@demo.skillbridge.ai` | DataPulse Labs (blind screening, ATS parser, interviews, challenges) |
| Institution / Admin | `admin@demo.skillbridge.ai` | VidyaTech Institute (cohort analytics, appeals, audit logs, system status) |

## End-to-End 19-Step Hackathon Demonstration Flow
1. Register or sign in on `/auth` (or click a quick fictional demo account).
2. Complete 15-domain onboarding (`/student/onboarding`), selecting **Data Science** + target roles.
3. Open **AI Project Analysis** (`/student/projects`) and run the **10-agent LangGraph pipeline** on `demo://skillbridge-demo/customer-churn-ml-pipeline`, any public GitHub URL, a `.zip` repo upload, a `.ipynb` Kaggle notebook, or public LinkedIn text.
4. Inspect the real AST-backed scores, tech stack, evidence snippets, explicit unverified boundaries, and 10-agent execution trace.
5. Click **Start Project Viva** (`/student/viva`) to answer repo-specific questions by text or voice — technical accuracy is scored independently of accent/phrasing.
6. Take a **Multilingual Adaptive Assessment** (`/student/assessments`) in English, Hindi (`हिन्दी`), or Kannada (`ಕನ್ನಡ`) with autosave and difficulty adaptation.
7. Explore your updated **Interactive Skill Graph** (`/student/skill-graph`).
8. Generate a **4-week Career Roadmap** (`/student/roadmap`) tailored to Data Scientist.
9. Run a **What-If Simulation** on the **Career Digital Twin** (`/student/digital-twin`) — clearly labeled as simulated vs. verified.
10. Query the **ACL-isolated RAG Career Assistant** (`/student/rag`) — watch provenance tags (`verified_evidence` vs `student_claim` vs `external_market`) and prompt-injection defense.
11. Check **Jobs & ATS** (`/student/opportunities`), upload a PDF/DOCX resume, and apply with your verified profile.
12. Open **Skill Passport** (`/student/passport`), issue an Ed25519-signed W3C VC, view the QR code, and click **Open Public Verifier & Tamper Test** (`/verify/:id`) to prove tamper detection live!
13. Sign in as **Recruiter** (`recruiter@demo.skillbridge.ai`), open **Blind Talent Discovery** (`/recruiter/candidates`) with college & CGPA hidden, compare candidates, invite to a **Live Coding Interview** (`/interview/:id`), run Python code in the isolated sandbox, and publish an evaluation report.
14. Sign in as **Admin** (`admin@demo.skillbridge.ai`) to inspect department readiness, skill gaps, fairness appeals, audit logs, and live integration diagnostics.

## Honest Integration Notes
See [ARCHITECTURE.md](file:///e:/IIIt_final/ARCHITECTURE.md) for full module dependency map, Supabase `pgvector` + RLS deployment SQL ([supabase/schema.sql](file:///e:/IIIt_final/supabase/schema.sql)), external API limits, and deterministic fallbacks when cloud keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `SANDBOX_URL`, `DATABASE_URL`) are not set.
