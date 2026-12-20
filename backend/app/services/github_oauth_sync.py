import ast
import base64
import hashlib
import hmac
import json
import logging
import re
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import httpx
from cryptography.fernet import Fernet
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Repository, StudentProfile, User
from app.security import sanitize_untrusted_text
from app.services.llm_provider import llm_provider

logger = logging.getLogger(__name__)

EXCLUDED_DIRS = (
    "node_modules/", ".git/", "dist/", "build/", "out/", ".next/", "__pycache__/",
    ".venv/", "venv/", "env/", "vendor/", "coverage/", ".pytest_cache/", ".idea/",
    ".vscode/", "target/", "bin/", "obj/", "pods/",
)
EXCLUDED_EXTS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg", ".pdf", ".zip", ".tar",
    ".gz", ".7z", ".exe", ".dll", ".so", ".dylib", ".class", ".jar", ".pyc", ".woff",
    ".woff2", ".ttf", ".eot", ".mp3", ".mp4", ".mov", ".avi", ".db", ".sqlite", ".bin",
    ".lock", ".map", ".min.js", ".min.css",
}
IGNORED_FILENAMES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "composer.lock",
    "cargo.lock", "gemfile.lock",
}
SOURCE_EXTS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".go", ".rs", ".c", ".cpp", ".h",
    ".cs", ".php", ".rb", ".kt", ".swift", ".sql", ".prisma", ".graphql", ".ipynb",
}
CONFIG_NAMES = {
    "requirements.txt", "pyproject.toml", "package.json", "dockerfile",
    "docker-compose.yml", "docker-compose.yaml", "pom.xml", "build.gradle", "go.mod",
    "cargo.toml", "readme.md",
}

FRAMEWORK_PATTERNS = {
    "fastapi": "FastAPI",
    "flask": "Flask",
    "django": "Django",
    "sqlalchemy": "SQLAlchemy",
    "pydantic": "Pydantic",
    "express": "Express.js",
    "next": "Next.js",
    "react": "React",
    "vue": "Vue.js",
    "angular": "Angular",
    "tailwind": "Tailwind CSS",
    "typescript": "TypeScript",
    "pandas": "Pandas",
    "numpy": "NumPy",
    "scikit-learn": "Scikit-learn",
    "sklearn": "Scikit-learn",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "langchain": "LangChain",
    "langgraph": "LangGraph",
    "supabase": "Supabase",
    "postgres": "PostgreSQL",
    "mongodb": "MongoDB",
    "mongoose": "MongoDB",
    "redis": "Redis",
    "docker": "Docker",
    "pytest": "Pytest",
    "jest": "Jest",
    "jwt": "JWT Auth",
    "bcrypt": "bcrypt",
    "groq": "Groq LLM",
    "openai": "OpenAI",
    "streamlit": "Streamlit",
}


def _fernet() -> Fernet:
    settings = get_settings()
    digest = hashlib.sha256(f"sb-gh-tok::{settings.SECRET_KEY}".encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_github_token(token: str) -> str:
    if not token:
        return ""
    return _fernet().encrypt(token.encode("utf-8")).decode("ascii")


def decrypt_github_token(token_enc: str) -> str:
    if not token_enc:
        return ""
    try:
        return _fernet().decrypt(token_enc.encode("ascii")).decode("utf-8")
    except Exception:
        return ""


def create_oauth_state(user_id: str) -> str:
    settings = get_settings()
    ts = str(int(time.time()))
    msg = f"{user_id}.{ts}"
    sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"{msg}.{sig}"


def verify_oauth_state(state: str, max_age_s: int = 600) -> Optional[str]:
    settings = get_settings()
    try:
        parts = state.split(".")
        if len(parts) != 3:
            return None
        user_id, ts_str, sig = parts
        msg = f"{user_id}.{ts_str}"
        expected = hmac.new(settings.SECRET_KEY.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
        if not hmac.compare_digest(sig, expected):
            return None
        if time.time() - int(ts_str) > max_age_s:
            return None
        return user_id
    except Exception:
        return None


def _gh_get_with_retry(client: httpx.Client, url: str, headers: Dict, params: dict | None = None, retries: int = 2) -> Tuple[int, Optional[dict | list], str]:
    for attempt in range(retries + 1):
        try:
            resp = client.get(url, headers=headers, params=params)
            if resp.status_code in (429, 502, 503):
                wait = min(4.0, float(resp.headers.get("Retry-After", 1.2 * (attempt + 1))))
                time.sleep(wait)
                continue
            if resp.status_code == 403 and "rate limit" in resp.text.lower():
                return 403, None, "GitHub API rate limit exceeded. Wait before retrying."
            if resp.status_code != 200:
                return resp.status_code, None, f"HTTP {resp.status_code}: {resp.text[:160]}"
            return 200, resp.json(), ""
        except Exception as exc:
            if attempt == retries:
                return 0, None, f"Network error: {type(exc).__name__}"
            time.sleep(0.8 * (attempt + 1))
    return 0, None, "Request failed after retries"


def fetch_github_user(access_token: str) -> Tuple[Optional[dict], str]:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "SkillBridge-AI-Viva",
    }
    with httpx.Client(timeout=15.0) as client:
        code, data, err = _gh_get_with_retry(client, "https://api.github.com/user", headers)
        if code != 200 or not isinstance(data, dict):
            return None, err or "Invalid GitHub token or unauthorized access."
        return data, ""


def fetch_all_accessible_repos(client: httpx.Client, headers: Dict) -> Tuple[List[dict], List[str]]:
    """
    Retrieves EVERY repository accessible through the authenticated GitHub account
    across ALL pages using per_page=100 pagination (never stops at 30 or 100!).
    """
    all_repos: List[dict] = []
    errors: List[str] = []
    page = 1
    while True:
        code, data, err = _gh_get_with_retry(
            client,
            "https://api.github.com/user/repos",
            headers,
            params={
                "per_page": 100,
                "page": page,
                "affiliation": "owner,collaborator,organization_member",
                "sort": "updated",
                "direction": "desc",
            },
        )
        if code != 200 or not isinstance(data, list):
            errors.append(f"Pagination page {page} failed: {err}")
            break
        if not data:
            break
        all_repos.extend(data)
        if len(data) < 100:
            break
        page += 1
        if page > 25:  # safety guard for 2,500 repos
            errors.append("Pagination safety cap reached at 2,500 repositories.")
            break
    return all_repos, errors


def _should_exclude_path(path: str) -> bool:
    pl = path.lower().replace("\\", "/")
    if any(seg in pl for seg in EXCLUDED_DIRS):
        return True
    name = Path(pl).name
    if name in IGNORED_FILENAMES or name.endswith((".min.js", ".min.css")):
        return True
    ext = Path(pl).suffix
    return ext in EXCLUDED_EXTS


def _file_priority(path: str) -> int:
    pl = path.lower()
    name = Path(pl).name
    if any(k in pl for k in ("route", "router", "controller", "api", "main.py", "app.py", "server.")):
        return 0
    if any(k in pl for k in ("model", "schema", "database", "auth", "security", "service", "middleware")):
        return 1
    if Path(pl).suffix in (".py", ".ts", ".tsx", ".js", ".jsx", ".sql", ".java", ".go", ".rs", ".cpp", ".c", ".ipynb"):
        return 2
    if name in ("package.json", "requirements.txt", "pyproject.toml", "dockerfile", "docker-compose.yml"):
        return 3
    if name == "readme.md":
        return 5
    return 8


def build_repo_knowledge_index(repo_name: str, files: Dict[str, str], tree: List[str]) -> Dict:
    """
    Constructs a structured knowledge index from actual source files (zero code execution!).
    Sanitizes every snippet against prompt injection before storing or passing to Groq.
    """
    functions: List[Dict] = []
    classes: List[Dict] = []
    api_endpoints: List[Dict] = []
    db_patterns: List[str] = []
    auth_patterns: List[str] = []
    error_handling_refs: List[str] = []
    frameworks: set = set()
    imports_set: set = set()
    sanitized_snippets: List[Dict] = []
    relationships: List[str] = []
    injection_hits = 0

    for path, raw_content in files.items():
        cleaned, inj = sanitize_untrusted_text(raw_content, max_chars=8000)
        injection_hits += len(inj)
        cl = cleaned.lower()

        for tok, fw_name in FRAMEWORK_PATTERNS.items():
            if re.search(rf"\b{re.escape(tok)}\b", cl):
                frameworks.add(fw_name)

        # Notebook extraction
        if path.endswith(".ipynb"):
            try:
                nb = json.loads(raw_content)
                code_text = "\n".join("".join(c.get("source", [])) for c in nb.get("cells", []) if c.get("cell_type") == "code")
                cleaned, _ = sanitize_untrusted_text(code_text, max_chars=6000)
                cl = cleaned.lower()
            except Exception:
                pass

        # API routes detection (FastAPI, Flask, Express, Next.js)
        for m in re.finditer(r"@(app|router)\.(get|post|put|patch|delete)\(\s*['\"]([^'\"]+)['\"]", cleaned):
            api_endpoints.append({"file": path, "method": m.group(2).upper(), "path": m.group(3)})
        for m in re.finditer(r"(app|router)\.(get|post|put|delete)\(\s*['\"]([^'\"]+)['\"]", cleaned):
            api_endpoints.append({"file": path, "method": m.group(2).upper(), "path": m.group(3)})

        # DB / SQL / Auth / Error signals (DOTALL so multi-line SQL SELECT ... FROM matches!)
        if re.search(r"SELECT\s+.*FROM|CREATE\s+TABLE|ForeignKey|relationship\(|SessionLocal|prisma|mongoose", cleaned, re.I | re.S):
            db_patterns.append(path)
        if re.search(r"jwt|bcrypt|oauth|Depends\(.*user|get_current_user|require_roles|Authorization", cleaned, re.I):
            auth_patterns.append(path)
        if re.search(r"try\s*:|catch\s*\(|except\s+", cleaned):
            error_handling_refs.append(path)

        # Python AST deep extraction
        if path.endswith(".py"):
            try:
                parsed = ast.parse(raw_content)
                for node in ast.walk(parsed):
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        args = [a.arg for a in node.args.args[:6]]
                        end_ln = getattr(node, "end_lineno", node.lineno)
                        functions.append({
                            "file": path,
                            "name": node.name,
                            "args": args,
                            "line": node.lineno,
                            "length": end_ln - node.lineno + 1,
                        })
                    elif isinstance(node, ast.ClassDef):
                        classes.append({"file": path, "name": node.name, "line": node.lineno})
                    elif isinstance(node, ast.ImportFrom) and node.module:
                        imports_set.add(node.module.split(".")[0])
                        if node.module.startswith(("app.", "src.", ".")):
                            relationships.append(f"{path} -> {node.module}")
                    elif isinstance(node, ast.Import):
                        for alias in node.names:
                            imports_set.add(alias.name.split(".")[0])
            except SyntaxError:
                pass
        else:
            # JS/TS/Java/Go function extraction
            for m in re.finditer(r"(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]{0,80})\)", cleaned):
                functions.append({"file": path, "name": m.group(1), "args": [a.strip() for a in m.group(2).split(",") if a.strip()][:5], "line": 1, "length": 10})
            for m in re.finditer(r"import\s+.*?\s+from\s+['\"]([^'\"]+)['\"]", cleaned):
                mod = m.group(1)
                imports_set.add(mod)
                if mod.startswith((".", "@/")):
                    relationships.append(f"{path} -> {mod}")

        # Keep concise sanitized code snippet for evidence-grounded viva questions
        if Path(path).suffix.lower() in SOURCE_EXTS and len(sanitized_snippets) < 10 and len(cleaned.strip()) > 60:
            sanitized_snippets.append({
                "repo": repo_name,
                "file": path,
                "code": cleaned[:1100],
            })

    return {
        "repo_name": repo_name,
        "inspected_file_count": len(files),
        "total_tree_files": len(tree),
        "frameworks": sorted(list(frameworks)),
        "imports": sorted(list(imports_set))[:25],
        "functions": functions[:30],
        "classes": classes[:15],
        "api_endpoints": api_endpoints[:20],
        "db_files": sorted(list(set(db_patterns)))[:10],
        "auth_files": sorted(list(set(auth_patterns)))[:10],
        "error_handling_files": sorted(list(set(error_handling_refs)))[:10],
        "relationships": sorted(list(set(relationships)))[:20],
        "has_tests": any("test" in p.lower() for p in tree),
        "has_readme": any(p.lower().endswith("readme.md") for p in tree),
        "sanitized_snippets": sanitized_snippets,
        "prompt_injections_sanitized": injection_hits,
    }


def _fetch_repo_source_files(client: httpx.Client, headers: Dict, full_name: str, default_branch: str) -> Tuple[List[str], Dict[str, str], str, int, str]:
    # Latest commit SHA + count (for incremental cache)
    commit_sha = ""
    commit_count = 0
    cc, cdata, _ = _gh_get_with_retry(client, f"https://api.github.com/repos/{full_name}/commits", headers, params={"sha": default_branch, "per_page": 15})
    if cc == 200 and isinstance(cdata, list) and cdata:
        commit_sha = str(cdata[0].get("sha", ""))[:40]
        commit_count = len(cdata)

    tc, tdata, terr = _gh_get_with_retry(client, f"https://api.github.com/repos/{full_name}/git/trees/{default_branch}", headers, params={"recursive": "1"})
    if tc != 200 or not isinstance(tdata, dict):
        return [], {}, commit_sha, commit_count, terr or "Unable to read repository file tree."

    raw_blobs = [it["path"] for it in tdata.get("tree", []) if it.get("type") == "blob" and not _should_exclude_path(it["path"])]
    prioritized = sorted(raw_blobs, key=_file_priority)
    selected = [p for p in prioritized if Path(p).suffix.lower() in SOURCE_EXTS or Path(p).name.lower() in CONFIG_NAMES][:10]

    files: Dict[str, str] = {}
    for path in selected:
        fc, fdata, _ = _gh_get_with_retry(client, f"https://api.github.com/repos/{full_name}/contents/{path}", headers, params={"ref": default_branch})
        if fc == 200 and isinstance(fdata, dict) and fdata.get("content") and fdata.get("encoding") == "base64":
            if int(fdata.get("size", 0)) > 180_000:
                continue
            try:
                decoded = base64.b64decode(fdata["content"]).decode("utf-8", errors="replace")
                files[path] = decoded[:12000]
            except Exception:
                continue
    return raw_blobs[:300], files, commit_sha, commit_count, ""


def _generate_ai_overview(github_login: str, languages: List[str], technologies: List[str], repo_summaries: List[dict]) -> str:
    if not repo_summaries:
        return "No analyzable source-code repositories were discovered yet."
    facts = "\n".join(
        f"- {r['name']} ({r['visibility']}, {r.get('primary_language') or 'unknown'}): {r.get('frameworks', [])}, {r.get('functions_count', 0)} funcs, {r.get('endpoints_count', 0)} endpoints"
        for r in repo_summaries[:15]
    )
    if llm_provider.is_live_llm():
        text = llm_provider.generate_text(
            "You are a concise senior engineering reviewer. Summarize the student's actual coding portfolio in 2-3 clear sentences based STRICTLY on the facts below. Never invent technologies or projects.",
            f"GitHub user: @{github_login}\nLanguages: {', '.join(languages)}\nTechnologies: {', '.join(technologies)}\nRepositories:\n{facts}",
            temperature=0.2,
        )
        if text:
            return text.strip()[:600]
    return (
        f"Discovered {len(repo_summaries)} analyzed/cached repositories across "
        f"{', '.join(languages[:5]) or 'multiple languages'} using {', '.join(technologies[:6]) or 'standard libraries'}."
    )


def sync_all_github_repositories(db: Session, user: User, force_refresh: bool = False) -> Dict:
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if not prof or not prof.github_connected or not prof.github_token_enc:
        raise ValueError("GitHub account is not connected. Please authorize GitHub OAuth first.")

    token = decrypt_github_token(prof.github_token_enc)
    if not token:
        raise ValueError("Stored GitHub authorization could not be decrypted. Please reconnect GitHub.")

    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "SkillBridge-AI-Viva",
    }

    analyzed_count = 0
    cached_count = 0
    skipped_count = 0
    unavailable_count = 0
    errors: List[str] = []
    lang_counter: Counter = Counter()
    tech_set: set = set()
    repo_briefs: List[dict] = []

    with httpx.Client(timeout=20.0) as client:
        raw_repos, page_errors = fetch_all_accessible_repos(client, headers)
        errors.extend(page_errors)

        existing_by_url = {
            r.repo_url: r
            for r in db.query(Repository).filter(Repository.student_id == user.id, Repository.source_type == "github_oauth").all()
        }

        for idx, meta in enumerate(raw_repos):
            full_name = meta.get("full_name", "")
            repo_url = meta.get("html_url") or f"https://github.com/{full_name}"
            name = meta.get("name") or full_name
            branch = meta.get("default_branch") or "main"
            visibility = "private" if meta.get("private") else "public"
            prim_lang = meta.get("language") or ""
            topics = meta.get("topics") or []
            updated_remote = meta.get("updated_at") or ""
            size_kb = int(meta.get("size") or 0)

            if prim_lang:
                lang_counter[prim_lang] += 1

            existing = existing_by_url.get(repo_url)

            # Empty repo check
            if size_kb == 0:
                skipped_count += 1
                _upsert_repo(db, existing, user.id, name, repo_url, meta.get("description") or "", branch, visibility, topics, updated_remote, "skipped", "Repository is empty (0 KB).", {}, {}, [], 0, "")
                continue

            # Cap deep per-file downloads cleanly on huge accounts (keeps metadata for all repos!)
            if idx >= 25:
                skipped_count += 1
                _upsert_repo(db, existing, user.id, name, repo_url, meta.get("description") or "", branch, visibility, topics, updated_remote, "skipped", "Metadata discovered; deep source scan prioritized top 25 most recently updated repositories to stay within GitHub API limits.", {prim_lang: 1} if prim_lang else {}, {}, [], 0, "")
                continue

            # Incremental SHA check: skip re-fetching files if repo hasn't changed!
            if existing and not force_refresh and existing.updated_remote_at == updated_remote and existing.knowledge_index and existing.analysis_status in ("analyzed", "cached"):
                existing.analysis_status = "cached"
                cached_count += 1
                ki = existing.knowledge_index or {}
                tech_set.update(ki.get("frameworks", []))
                repo_briefs.append({"name": name, "visibility": visibility, "primary_language": prim_lang, "frameworks": ki.get("frameworks", []), "functions_count": len(ki.get("functions", [])), "endpoints_count": len(ki.get("api_endpoints", []))})
                continue

            tree, files, commit_sha, commit_count, ferr = _fetch_repo_source_files(client, headers, full_name, branch)
            if ferr:
                unavailable_count += 1
                errors.append(f"{full_name}: {ferr}")
                _upsert_repo(db, existing, user.id, name, repo_url, meta.get("description") or "", branch, visibility, topics, updated_remote, "unavailable", ferr, {}, {}, [], 0, commit_sha)
                continue

            if not files:
                skipped_count += 1
                _upsert_repo(db, existing, user.id, name, repo_url, meta.get("description") or "", branch, visibility, topics, updated_remote, "skipped", "No analyzable source code files found after excluding binaries/build folders.", {}, {}, tree, commit_count, commit_sha)
                continue

            # Language breakdown from inspected source extensions
            lmap: Counter = Counter()
            for p in tree:
                ext = Path(p).suffix.lower()
                if ext == ".py": lmap["Python"] += 1
                elif ext in (".ts", ".tsx"): lmap["TypeScript"] += 1
                elif ext in (".js", ".jsx"): lmap["JavaScript"] += 1
                elif ext == ".sql": lmap["SQL"] += 1
                elif ext == ".java": lmap["Java"] += 1
                elif ext == ".go": lmap["Go"] += 1
                elif ext == ".ipynb": lmap["Jupyter"] += 1
            if not lmap and prim_lang:
                lmap[prim_lang] = 1

            ki = build_repo_knowledge_index(name, files, tree)
            tech_set.update(ki.get("frameworks", []))
            _upsert_repo(
                db, existing, user.id, name, repo_url, meta.get("description") or "", branch, visibility,
                topics, updated_remote, "analyzed", "", dict(lmap), ki, tree, commit_count, commit_sha,
            )
            analyzed_count += 1
            repo_briefs.append({"name": name, "visibility": visibility, "primary_language": prim_lang, "frameworks": ki.get("frameworks", []), "functions_count": len(ki.get("functions", [])), "endpoints_count": len(ki.get("api_endpoints", []))})

    languages = [k for k, _ in lang_counter.most_common(12)]
    technologies = sorted(list(tech_set))[:20]
    ai_overview = _generate_ai_overview(prof.github_login, languages, technologies, repo_briefs)

    now = datetime.now(timezone.utc)
    prof.github_last_sync = now
    prof.github_sync_summary = {
        "discovered": len(raw_repos),
        "analyzed": analyzed_count,
        "cached": cached_count,
        "skipped": skipped_count,
        "unavailable": unavailable_count,
        "languages": languages,
        "technologies": technologies,
        "ai_overview": ai_overview,
        "errors": errors[:10],
        "last_sync": now.isoformat(),
    }
    db.commit()
    return prof.github_sync_summary


def _upsert_repo(
    db: Session, existing: Optional[Repository], student_id: str, name: str, repo_url: str,
    desc: str, branch: str, visibility: str, topics: list, updated_remote: str,
    status: str, skip_reason: str, lang_breakdown: dict, ki: dict, tree: list,
    commit_count: int, commit_sha: str,
):
    if not existing:
        existing = Repository(student_id=student_id, name=name, repo_url=repo_url, source_type="github_oauth")
        db.add(existing)
    existing.name = name
    existing.description = desc[:500]
    existing.default_branch = branch
    existing.visibility = visibility
    existing.topics = topics
    existing.updated_remote_at = updated_remote
    existing.analysis_status = status
    existing.skip_reason = skip_reason
    existing.language_breakdown = lang_breakdown
    existing.knowledge_index = ki
    existing.file_tree = tree[:200]
    existing.file_count = len(tree)
    existing.commit_count = commit_count
    existing.latest_commit_sha = commit_sha
    existing.sampled_files = {s["file"]: s["code"] for s in (ki.get("sanitized_snippets") or [])[:6]}
