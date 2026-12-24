# From #1 in Phase 2 to Top 5: How Team Quadbits Built **SkillBridge AI** at CodeBharat 2026

*By **Team Quadbits** (`CB26-T016`) · **SGBIT Belagavi** · **CodeBharat 2026** (19–20 December 2026 — "From Code to Concrete Innovation") · Problem Statement Sl No. 3: "The Unproven Talent: Where Ability Waits to Be Seen"*

> **TL;DR:** Out of **125 squads** at **CodeBharat 2026** (and **33 squads** in *The Unproven Talent* track), **Team Quadbits** from **SGBIT Belagavi** built **SkillBridge AI**—a proof-of-work talent platform with a **10-agent LangGraph evaluation pipeline**, **automated GitHub AI viva**, **full English / हिन्दी / ಕನ್ನಡ UI & adaptive assessments**, **blind hiring**, **WebRTC + MediaPipe live coding interviews**, the **AI Experiment Lab**, and **Ed25519-signed W3C Skill Passports** you can tamper-test live. Our run took us to **the top of the Phase 2 leaderboard (26.5 jury score, tied for #1 on the board)**, into the **Top 25**, and all the way to a **Top 5** finish.

---

![Team Quadbits (CB26-T016, SGBIT Belagavi) standing in front of the live CodeBharat 2026 leaderboard projector screen showing Quadbits tied at a 26.5 jury score](docs/blog-images/quadbits_team_leaderboard.jpeg)
*Team Quadbits (`CB26-T016`, SGBIT Belagavi) in front of the live **CodeBharat 2026** leaderboard — **125 squads** across all tracks, **Quadbits** sitting right at the top with a **`26.5`** jury score!*

---

## The Problem: *The Unproven Talent*

In India, hiring still leans heavily on proxies—college pedigree, CGPA cutoffs, and polished English resumes. Capable builders outside tier-1 campuses get filtered out before anyone even looks at what they built, and a static PDF resume can't prove whether someone genuinely understands the code on their GitHub.

That was the challenge behind **Problem Statement Sl No. 3 at CodeBharat 2026**:
***"The Unproven Talent: Where Ability Waits to Be Seen."***

Our guiding principle for **SkillBridge AI** came down to one line:

> **Don't just ask students what they know. Make them demonstrate it, verify the evidence, and connect them with opportunities.**

---

## Our CodeBharat 2026 Journey: Phase 2 #1 → Top 25 → Top 5

**19–20 December 2026** was a nonstop sprint of building, pitching, breaking, fixing, and shipping under pressure across **125 competing squads**.

### Phase 1: Building Around Verifiable Evidence
Instead of building yet another single-prompt chatbot wrapper, we architected a full-stack monorepo with **three role-separated portals** (Student, Recruiter, and Institution/Admin) plus a **public cryptographic verifier**, all backed by one FastAPI backend and a 29-table relational schema. Every single score in SkillBridge AI had to trace back to real evidence: AST-parsed source code, Jupyter notebook cells, adaptive assessment responses, or live viva answers.

### Phase 2: Topping the Leaderboard (`26.5` Jury Score)
When Phase 2 judging wrapped and the scores hit the live board, **Team Quadbits (`CB26-T016`)** rose straight to the top—leading the **33-squad *The Unproven Talent* track** with a **`26.5` jury score** (and tied for the highest jury score on the projected board across all 125 squads, alongside *Forbidden Protocol* and *Roger Pirates*!).

![CodeBharat 2026 digital leaderboard filtered to The Unproven Talent track (33 squads), showing Quadbits (CB26-T016, SGBIT Belagavi) as FINALIST at the top of the track with a 26.5 jury score](docs/blog-images/codebharat_unproven_talent_leaderboard.jpeg)
*Live **CodeBharat 2026** leaderboard filtered to **The Unproven Talent** (**33 squads**) — **`Quadbits FINALIST`** (`CB26-T016 · SGBIT Belagavi`) at the top of the track with a **`26.5`** jury score (`15.9` weighted total, `#15` overall at this pre-gate snapshot while waiting for first gate completion).*

Seeing our team name at the top of the track gave us huge validation: judges cared about real evidence pipelines, honest system fallbacks (never faking LLM responses or compiler stdout), and a joyful, sticker-book interface built in the spirit of CodeBharat.

### Selected for the Top 25
Making the **Top 25** cut pushed the bar much higher. From here on, it wasn't about having a strong idea—it was about proving every piece worked cleanly under live scrutiny. We doubled down on:
- Streamlining the recruiter workflow and shipping **automated GitHub OAuth sync + AI viva**
- Integrating the **AI Experiment Lab** (`/student/lab`) for visual hands-on experimentation
- Localizing the **entire UI into English, हिन्दी (Hindi), and ಕನ್ನಡ (Kannada)** (1,290+ UI strings!)
- Hardening production reliability: enforcing **Supabase PostgreSQL + `pgvector`** (no silent SQLite fallback in prod), fixing **WebRTC screen sharing**, and adding a **Supabase Realtime signalling relay** (`realtime_bus.py`) so exam-room sockets stay resilient across server instances and reconnects.

### The Final Phase: Pitching Live & Finishing in the Top 5
In the final evaluation rounds, we walked the jury panel through the entire end-to-end SkillBridge flow live—from repo analysis and accent-independent voice viva to cryptographic tamper testing and live coding interviews.

![Close-up of Team Quadbits demonstrating SkillBridge AI live on a laptop to the CodeBharat 2026 jury panel](docs/blog-images/quadbits_jury_pitch_closeup.jpeg)
*Walking the jury through **SkillBridge AI** live during the evaluation round at CodeBharat 2026.*

![Wide view of all four members of Team Quadbits presenting SkillBridge AI to two judges taking notes during the final phase](docs/blog-images/quadbits_jury_evaluation.jpeg)
*All four members of **Team Quadbits** facing the jury Q&A and taking SkillBridge AI through its final-phase showcase.*

When the final results were announced, **Team Quadbits finished in the Top 5** out of all **125 squads** at CodeBharat 2026!

---

## What We Built: Inside **SkillBridge AI**

SkillBridge AI connects verified student ability directly to fair hiring through one cohesive **19-step end-to-end workflow**.

### 1. 10-Agent LangGraph Evaluation Pipeline
Instead of stuffing everything into a single giant prompt, `agents_graph.py` orchestrates **10 specialized LangGraph agents** over a student's real work—public **GitHub repositories** (URL or `.zip` upload), **Kaggle `.ipynb` notebooks**, and user-provided public **LinkedIn** text:

1. **Repository Analysis Agent** — inspects file trees, LOC, commits, and tech stacks
2. **Code Quality Agent** — AST-backed static quality metrics
3. **Architecture Analysis Agent** — modularity and project layout
4. **Documentation Analysis Agent** — README and code documentation
5. **Testing & Security Agent** — test coverage presence and hygiene checks
6. **LinkedIn Intelligence Agent** — evaluates pasted public posts/certs (no unauthorized scraping)
7. **Kaggle Analysis Agent** — parses real Jupyter `.ipynb` code cells, imports, CV/splits, and metrics
8. **Skill Extraction Agent** — maps evidence to structured skill nodes
9. **Project Defence Agent** — seeds repository-grounded viva questions
10. **Final Evaluation Agent** — aggregates scores, explicit unverified boundaries, and a transparent 10-agent execution trace

### 2. Automated GitHub AI Viva (Accent-Independent Defence)
Anyone can fork a repo; defending it is another story. From `/student/projects`, students launch an **automated AI Project Viva** (`/student/viva`) that asks questions grounded directly in *their own repository's code*. Students answer by text or **voice** (`en-IN`, `hi-IN`, `kn-IN` via the Web Speech API)—and **technical correctness is always scored independently of accent or phrasing**.

### 3. Multilingual by Design: English, हिन्दी & ಕನ್ನಡ
We made Indian languages a first-class feature rather than a bolt-on:
- **Adaptive Assessments** (`/student/assessments`) run in **English, Hindi, and Kannada**, complete with autosave and live difficulty adaptation.
- **Full-UI Localization** translates **1,290+ interface strings** across `source.json`, `hi.json`, and `kn.json`, with a live language switcher across every portal.

### 4. Interactive Skill Graph, 4-Week Roadmap & Career Digital Twin
- **Skill Graph (`/student/skill-graph`):** Built with **NetworkX** and **React Flow** to visualize how verified skills unlock target roles.
- **Career Roadmap (`/student/roadmap`):** Generates a personalized **4-week plan** paired with **YouTube learning resources**.
- **Career Digital Twin (`/student/digital-twin`):** Lets students run *"What-If"* simulations—clearly labeled as **simulated** vs. **verified** so nothing misleads recruiters.
- **Market Radar & Live Jobs (`/student/opportunities`):** Pulls live opportunities and tech news via **Tavily**, plus PDF/DOCX resume parsing and ATS matching.

### 5. ACL-Isolated RAG Career Assistant
In `/student/rag`, students query an access-controlled RAG assistant using hybrid **TF-IDF + token BM25** retrieval (with `pgvector` support on Supabase). Every response includes **provenance tags** (`verified_evidence` vs `student_claim` vs `external_market`), and a **prompt-injection guard** wraps all untrusted repo, resume, and notebook text before it touches any LLM.

### 6. AI Experiment Lab (`/student/lab`)
We integrated the **AI Experiment Lab** straight into SkillBridge—an interactive drawing canvas featuring freehand **shape recognition**, undo/redo, a component library, example experiments, and an AI **Robot Assistant** so learners can sketch and explore concepts visually.

### 7. Ed25519-Signed W3C Skill Passport & Live Tamper Test
Talk is cheap; cryptographic proof isn't. In `/student/passport`, SkillBridge issues an **Ed25519-signed W3C Verifiable Credential** with a **SHA-256 digest**, **QR code**, revocation controls, and a public DID document at `/.well-known/did.json`.

During our demo, opening the **Public Verifier (`/verify/:id`)**, modifying a single character of the credential payload, and watching the **live tamper test** instantly reject the signature was an unforgettable moment.

### 8. Blind Hiring & Live Proctored Coding Interviews
On the **Recruiter Portal** (`/recruiter/candidates`):
- **Blind Talent Discovery** hides college name, photograph, email, phone, and CGPA (unless explicitly required by a role flag) so recruiters evaluate proven ability first.
- **Side-by-side candidate comparison**, ATS resume viewer modal, company challenges, and interview scheduling.
- **Live Coding Interview Room (`/interview/:id`):** Pairs a **Monaco Editor** and isolated Python execution sandbox (optional Piston/Judge0 for C/C++/Java) with **WebRTC video/audio & screen sharing** (relayed across server instances via **Supabase Realtime** in `realtime_bus.py`) and **on-device MediaPipe face monitoring** (`blaze_face_short_range.tflite`).
- **Admin & Fairness Governance (`/admin`):** Department readiness analytics, skill gaps, score appeals, audit logs, and live integration diagnostics.

---

## Architecture at a Glance

```mermaid
flowchart TD
    UI["React + Vite + TypeScript UI\n(Student · Recruiter · Admin · Public Verify)\nEN / हिन्दी / ಕನ್ನಡ"] --> API["FastAPI REST + WebSocket API"]
    API --> SEC["Security & Fairness\nJWT · bcrypt · RBAC · Prompt-Injection Guard\nBlind Screening · Audit Logs"]
    API --> DB["SQLAlchemy 2.0 (29 Tables)\nSQLite local · Supabase Postgres + pgvector prod"]
    API --> LG["LangGraph 10-Agent Pipeline\nGitHub · ZIP · Kaggle .ipynb · LinkedIn"]
    LG --> LLM["Multi-LLM Layer\nGemini · Groq · OpenAI\n+ Deterministic Evidence Fallback"]
    API --> FEAT["Core Engines\nAI Viva · Adaptive Exams · Skill DAG\nACL-RAG · Digital Twin · AI Experiment Lab · ATS"]
    API --> CRED["Ed25519 W3C Skill Passport\nSHA-256 · QR · DID · Tamper Verifier"]
    API --> RT["Live Interview Room\nMonaco · Sandbox · WebRTC · MediaPipe\nSupabase Realtime Relay"]
```

### Tech Stack
- **Frontend:** React 18, Vite 6, TypeScript, Tailwind CSS, Framer Motion, React Flow, Recharts, Monaco Editor, MediaPipe Tasks Vision
- **Backend:** FastAPI, Uvicorn, SQLAlchemy 2.0 (29 relational tables), Pydantic, WebSockets, NetworkX, scikit-learn, `cryptography` (Ed25519), `qrcode`, `pypdf`, `python-docx`
- **AI & Orchestration:** LangGraph, LangChain, Google Gemini, Groq, OpenAI — with a clearly labeled **Deterministic Evidence Engine** fallback when keys aren't configured
- **Data, Search & Realtime:** Supabase PostgreSQL + `pgvector` + RLS, Supabase Realtime (cross-instance WebRTC signalling relay), Tavily (live jobs & tech news), YouTube Data API
- **Testing:** End-to-end `pytest` suites (`test_e2e_mvp.py`, `test_lab.py`)

---

## What We Learned

1. **Honesty beats fake polish.** When an LLM key or C/C++/Java sandbox compiler isn't configured, SkillBridge explicitly reports `deterministic_evidence_engine` or `sandbox_unavailable`—never fake AI claims or fabricated output.
2. **Real security and fairness are architectural.** `bcrypt` (cost 12), strict RBAC, prompt-injection guards on untrusted inputs, blind screening, and keeping gamification XP decoupled from verified technical scores all had to be baked in from day one.
3. **Production real-time takes real engineering.** Moving WebRTC exam-room signalling onto a **Supabase Realtime** bus with per-loop HTTP clients stopped reconnect races and kept live rooms stable across instances.
4. **Momentum matters across every phase.** Topping **Phase 2** (`26.5` jury score), clearing the **Top 25** cut, and finishing in the **Top 5** out of **125 squads** showed how much consistent iteration and live-demo reliability matter.

---

## Team Quadbits (`CB26-T016 · SGBIT Belagavi`)

- **Ayman Dehalvi**
- **Amol Kumbhar**
- **Om**
- **Rakhi**

*(A huge thank you to the **CodeBharat 2026** organizers, tech partner **Ability**, mentors, and jury panel for hosting an unforgettable 19–20 December sprint!)*
