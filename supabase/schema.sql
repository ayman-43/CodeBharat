-- SkillBridge AI — Production Supabase PostgreSQL + pgvector + RLS Schema
-- Apply in Supabase SQL Editor or via psql against a PostgreSQL 15+ instance.

create extension if not exists "pgcrypto";
create extension if not exists "vector";

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  password_hash text not null,
  full_name text not null,
  role text not null check (role in ('student', 'recruiter', 'admin')),
  is_active boolean not null default true,
  preferred_language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.domains (
  id serial primary key,
  slug text unique not null,
  name text not null,
  description text not null,
  icon text not null default 'code'
);

create table if not exists public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references public.users(id) on delete cascade,
  headline text default '',
  bio text default '',
  college text default '',
  department text default 'Computer Science',
  graduation_year int,
  cgpa numeric(3,2),
  primary_domain text default '',
  secondary_domains jsonb not null default '[]',
  experience_level text default 'beginner',
  preferred_languages jsonb not null default '["Python"]',
  career_interests jsonb not null default '[]',
  target_job_roles jsonb not null default '["Data Scientist"]',
  learning_goals text default '',
  onboarding_completed boolean not null default false,
  github_url text default '',
  linkedin_url text default '',
  kaggle_url text default '',
  portfolio_url text default '',
  job_readiness_score numeric(5,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.company_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references public.users(id) on delete cascade,
  company_name text not null,
  industry text default 'Technology',
  website text default '',
  location text default 'Bengaluru, India',
  description text default '',
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.skills (
  id serial primary key,
  slug text unique not null,
  name text not null,
  domain_slug text not null,
  category text not null default 'technical',
  description text default ''
);

create table if not exists public.skill_dependencies (
  id serial primary key,
  skill_slug text not null references public.skills(slug) on delete cascade,
  prerequisite_slug text not null references public.skills(slug) on delete cascade,
  unique (skill_slug, prerequisite_slug)
);

create table if not exists public.student_skills (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users(id) on delete cascade,
  skill_slug text not null references public.skills(slug) on delete cascade,
  score numeric(5,2) not null default 0,
  confidence numeric(3,2) not null default 0.3,
  evidence_count int not null default 0,
  status text not null default 'unverified',
  last_evidence_summary text default '',
  updated_at timestamptz not null default now(),
  unique (student_id, skill_slug)
);

create table if not exists public.skill_evidence (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users(id) on delete cascade,
  skill_slug text not null,
  source_type text not null, -- github_analysis | kaggle_analysis | linkedin_public | viva | assessment | interview | challenge
  source_ref text not null,
  score_contribution numeric(5,2) not null,
  confidence numeric(3,2) not null default 0.6,
  evidence_text text not null,
  verified boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.repositories (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  repo_url text not null,
  source_type text not null, -- github_api | uploaded_archive | local_demo_fixture
  language_breakdown jsonb not null default '{}',
  file_count int not null default 0,
  file_tree jsonb not null default '[]',
  commit_count int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.project_analysis_reports (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid references public.repositories(id) on delete cascade,
  student_id uuid not null references public.users(id) on delete cascade,
  analysis_type text not null default 'github', -- github | linkedin | kaggle
  provider_used text not null,
  overall_score numeric(5,2) not null,
  scores_breakdown jsonb not null default '{}',
  tech_stack jsonb not null default '[]',
  strengths jsonb not null default '[]',
  weaknesses jsonb not null default '[]',
  improvements jsonb not null default '[]',
  extracted_skills jsonb not null default '[]',
  agent_trace jsonb not null default '[]',
  unverified_items jsonb not null default '[]',
  evidence_snippets jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table if not exists public.rag_documents (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private', 'public_market', 'role_shared')),
  source_type text not null,
  provenance text not null check (provenance in ('verified_evidence', 'student_claim', 'external_market')),
  title text not null,
  content text not null,
  metadata jsonb not null default '{}',
  embedding vector(384),
  created_at timestamptz not null default now()
);
create index if not exists idx_rag_docs_owner on public.rag_documents(owner_user_id);
create index if not exists idx_rag_docs_embedding on public.rag_documents using ivfflat (embedding vector_cosine_ops);

create table if not exists public.credentials (
  id text primary key,
  student_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  issuer_did text not null,
  payload_json jsonb not null,
  sha256_hash text not null,
  ed25519_signature text not null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  actor_role text,
  action text not null,
  resource_type text not null,
  resource_id text,
  severity text not null default 'info',
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Row Level Security (Supabase Auth compatible when mapped to auth.uid())
alter table public.student_profiles enable row level security;
alter table public.student_skills enable row level security;
alter table public.skill_evidence enable row level security;
alter table public.rag_documents enable row level security;
alter table public.credentials enable row level security;

create policy "students_read_own_profile" on public.student_profiles
  for select using (auth.uid() = user_id);
create policy "students_update_own_profile" on public.student_profiles
  for update using (auth.uid() = user_id);
create policy "rag_private_isolation" on public.rag_documents
  for select using (visibility = 'public_market' or auth.uid() = owner_user_id);
create policy "credentials_public_verify" on public.credentials
  for select using (true);
