import ast
import io
import json
import re
import zipfile
from collections import Counter
from pathlib import Path
from typing import Dict, List, Tuple
from urllib.parse import urlparse

import httpx

from app.config import get_settings
from app.security import sanitize_untrusted_text

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures" / "sample_repos"

EXT_LANG_MAP = {
    ".py": "Python",
    ".ipynb": "Jupyter Notebook",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".sql": "SQL",
    ".html": "HTML",
    ".css": "CSS",
    ".java": "Java",
    ".cpp": "C++",
    ".c": "C",
    ".go": "Go",
    ".md": "Markdown",
    ".yml": "YAML",
    ".yaml": "YAML",
    ".json": "JSON",
    ".toml": "TOML",
    ".sh": "Shell",
}

TECH_SIGNATURES = {
    "pandas": ("Pandas", "pandas"),
    "numpy": ("NumPy", "numpy"),
    "sklearn": ("Scikit-learn", "scikit-learn"),
    "scikit-learn": ("Scikit-learn", "scikit-learn"),
    "torch": ("PyTorch", "deep-learning"),
    "tensorflow": ("TensorFlow", "deep-learning"),
    "xgboost": ("XGBoost", "machine-learning"),
    "matplotlib": ("Matplotlib", "data-visualization"),
    "seaborn": ("Seaborn", "data-visualization"),
    "plotly": ("Plotly", "data-visualization"),
    "fastapi": ("FastAPI", "fastapi"),
    "flask": ("Flask", "python"),
    "django": ("Django", "python"),
    "sqlalchemy": ("SQLAlchemy", "sql"),
    "psycopg": ("PostgreSQL", "sql"),
    "sqlite3": ("SQLite", "sql"),
    "pytest": ("Pytest", "testing"),
    "react": ("React", "react"),
    "next": ("Next.js", "react"),
    "tailwindcss": ("Tailwind CSS", "frontend"),
    "typescript": ("TypeScript", "typescript"),
    "docker": ("Docker", "docker"),
    "kubernetes": ("Kubernetes", "kubernetes"),
    "langchain": ("LangChain", "llm-ai"),
    "langgraph": ("LangGraph", "llm-ai"),
    "jwt": ("JWT Auth", "security"),
    "bcrypt": ("bcrypt", "security"),
    "pydantic": ("Pydantic", "api-design"),
    "streamlit": ("Streamlit", "data-visualization"),
}

SECRET_PATTERNS = [
    (re.compile(r"sk-[A-Za-z0-9]{20,}"), "Possible hardcoded OpenAI-style API key"),
    (re.compile(r"AIza[0-9A-Za-z\-_]{25,}"), "Possible hardcoded Google API key"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "Possible hardcoded AWS access key"),
    (re.compile(r"(password|secret_key|api_key)\s*=\s*['\"][^'\"]{8,}['\"]", re.IGNORECASE), "Possible hardcoded credential literal"),
]


def parse_github_owner_repo(repo_url: str) -> Tuple[str, str]:
    parsed = urlparse(repo_url.strip())
    if parsed.netloc and "github.com" not in parsed.netloc.lower():
        return "", ""
    parts = [p for p in parsed.path.strip("/").split("/") if p]
    if len(parts) < 2:
        return "", ""
    owner, repo = parts[0], parts[1].replace(".git", "")
    return owner, repo


def load_demo_fixture(repo_identifier: str) -> Dict:
    lower = repo_identifier.lower()
    if "taskflow" in lower or "fastapi" in lower or "react" in lower:
        folder = FIXTURES_DIR / "taskflow_fastapi"
        name = "taskflow-fastapi-react"
        desc = "Full-stack FastAPI + React task management platform (bundled demo fixture with real source code)."
        commits = 28
    else:
        folder = FIXTURES_DIR / "churn_ml_pipeline"
        name = "customer-churn-ml-pipeline"
        desc = "End-to-end customer churn prediction pipeline with preprocessing, Scikit-learn models, SQL extraction & pytest checks (bundled demo fixture with real source code)."
        commits = 24

    files: Dict[str, str] = {}
    tree: List[str] = []
    if folder.exists():
        for p in sorted(folder.rglob("*")):
            if p.is_file():
                rel = p.relative_to(folder).as_posix()
                tree.append(rel)
                try:
                    files[rel] = p.read_text(encoding="utf-8", errors="replace")[:15000]
                except Exception:
                    continue
    return {
        "name": name,
        "description": desc,
        "source_type": "local_demo_fixture",
        "file_tree": tree,
        "files": files,
        "commit_count": commits,
        "note": "Analyzed from bundled fictional sample repository source files because a demo/offline repository was requested or GitHub API was unreachable.",
    }


def extract_zip_archive(raw_bytes: bytes, filename: str) -> Dict:
    files: Dict[str, str] = {}
    tree: List[str] = []
    ignored = ("node_modules/", ".git/", "__pycache__/", ".venv/", "venv/", "dist/", "build/")
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            path = info.filename.replace("\\", "/")
            if any(seg in path for seg in ignored):
                continue
            if info.file_size > 300_000:
                tree.append(path)
                continue
            tree.append(path)
            if len(files) < 40:
                ext = Path(path).suffix.lower()
                if ext in EXT_LANG_MAP or Path(path).name.lower() in ("dockerfile", "readme.md", "requirements.txt", "package.json"):
                    try:
                        files[path] = zf.read(info.filename).decode("utf-8", errors="replace")[:15000]
                    except Exception:
                        pass
    return {
        "name": Path(filename).stem,
        "description": f"Uploaded archive: {filename}",
        "source_type": "uploaded_archive",
        "file_tree": tree[:300],
        "files": files,
        "commit_count": 0,
        "note": "Analyzed directly from uploaded ZIP source files. Commit history is unavailable for ZIP uploads.",
    }


async def fetch_github_repository(repo_url: str) -> Dict:
    if repo_url.startswith("demo://") or "demo/" in repo_url.lower() or "skillbridge-demo" in repo_url.lower():
        return load_demo_fixture(repo_url)

    owner, repo = parse_github_owner_repo(repo_url)
    if not owner or not repo:
        return load_demo_fixture(repo_url)

    settings = get_settings()
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "SkillBridge-AI-Analyzer"}
    if settings.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            meta_resp = await client.get(f"https://api.github.com/repos/{owner}/{repo}", headers=headers)
            if meta_resp.status_code != 200:
                return {
                    **load_demo_fixture(repo_url),
                    "note": f"GitHub API returned HTTP {meta_resp.status_code} for {owner}/{repo}; fell back to local_demo_fixture for offline demonstration. Upload a ZIP of the repo to inspect exact private/custom files.",
                }
            meta = meta_resp.json()
            default_branch = meta.get("default_branch", "main")

            tree_resp = await client.get(
                f"https://api.github.com/repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1",
                headers=headers,
            )
            tree_items = tree_resp.json().get("tree", []) if tree_resp.status_code == 200 else []
            blobs = [
                item["path"]
                for item in tree_items
                if item.get("type") == "blob"
                and not any(x in item["path"] for x in ("node_modules/", ".git/", "dist/", "build/", "__pycache__/"))
            ]

            commits_resp = await client.get(
                f"https://api.github.com/repos/{owner}/{repo}/commits?per_page=30",
                headers=headers,
            )
            commit_count = len(commits_resp.json()) if commits_resp.status_code == 200 and isinstance(commits_resp.json(), list) else 0

            # Prioritize README, requirements, package.json, Dockerfile, tests, and real source files
            def _priority(p: str) -> int:
                pl = p.lower()
                if pl.endswith("readme.md"):
                    return 0
                if pl.endswith(("requirements.txt", "package.json", "pyproject.toml", "dockerfile")):
                    return 1
                if "test" in pl and Path(p).suffix in (".py", ".js", ".ts"):
                    return 2
                if Path(p).suffix in (".py", ".ipynb", ".ts", ".tsx", ".js", ".sql"):
                    return 3
                return 9

            chosen = sorted(blobs, key=_priority)[:18]
            files: Dict[str, str] = {}
            for path in chosen:
                raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{default_branch}/{path}"
                fresp = await client.get(raw_url, headers={"User-Agent": "SkillBridge-AI-Analyzer"})
                if fresp.status_code == 200:
                    files[path] = fresp.text[:15000]

            return {
                "name": meta.get("name", repo),
                "description": meta.get("description") or "",
                "source_type": "github_api",
                "file_tree": blobs[:300],
                "files": files,
                "commit_count": commit_count,
                "stars": meta.get("stargazers_count", 0),
                "note": f"Fetched live from GitHub API ({len(files)} source files inspected out of {len(blobs)} total blobs).",
            }
    except Exception as exc:
        return {
            **load_demo_fixture(repo_url),
            "note": f"Network/GitHub API unavailable ({type(exc).__name__}); analyzed bundled local_demo_fixture instead.",
        }


def run_static_code_inspection(repo_data: Dict) -> Dict:
    """
    Deterministic AST & static source inspection — examines actual code files,
    NEVER scores based on README text alone.
    """
    files: Dict[str, str] = repo_data.get("files", {})
    tree: List[str] = repo_data.get("file_tree", [])

    lang_counts: Counter = Counter()
    for p in tree:
        ext = Path(p).suffix.lower()
        if ext in EXT_LANG_MAP:
            lang_counts[EXT_LANG_MAP[ext]] += 1
        elif Path(p).name.lower() == "dockerfile":
            lang_counts["Dockerfile"] += 1

    py_files = {p: c for p, c in files.items() if p.endswith(".py")}
    functions_found: List[Dict] = []
    classes_found: List[str] = []
    try_except_count = 0
    docstring_count = 0
    type_hint_count = 0
    imports_found = set()
    syntax_errors: List[str] = []
    long_functions = 0
    injection_findings: List[str] = []
    security_warnings: List[str] = []
    evidence_snippets: List[Dict] = []
    detected_tech = {}

    for path, content in files.items():
        _, inj = sanitize_untrusted_text(content)
        if inj:
            injection_findings.append(f"{path}: potential prompt-injection pattern sanitized")

        # Secret scanning (skip test/example files mildly by flagging as warning, not accusing)
        if not path.lower().endswith((".md", ".example")):
            for pat, msg in SECRET_PATTERNS:
                if pat.search(content):
                    security_warnings.append(f"{path}: {msg}")

        # Tech detection from real file contents / imports / manifests
        cl = content.lower()
        for token, (label, skill_slug) in TECH_SIGNATURES.items():
            if re.search(rf"\b{re.escape(token)}\b", cl):
                detected_tech[label] = skill_slug

        if path.endswith(".ipynb"):
            try:
                nb = json.loads(content)
                for cell in nb.get("cells", []):
                    if cell.get("cell_type") == "code":
                        src = "".join(cell.get("source", []))
                        for tok, (lbl, sk) in TECH_SIGNATURES.items():
                            if re.search(rf"\b{re.escape(tok)}\b", src.lower()):
                                detected_tech[lbl] = sk
                        if re.search(r"train_test_split|cross_val_score|classification_report|roc_auc", src):
                            detected_tech["Model Evaluation"] = "machine-learning"
                            evidence_snippets.append({"file": path, "finding": "Contains quantitative model validation (train_test_split / CV / metrics).", "snippet": src[:200]})
            except Exception:
                pass

    # AST analysis on Python source files
    total_loc = 0
    for path, content in files.items():
        total_loc += len([ln for ln in content.splitlines() if ln.strip()])

    for path, code in py_files.items():
        try:
            tree_ast = ast.parse(code)
            for node in ast.walk(tree_ast):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    end_ln = getattr(node, "end_lineno", node.lineno)
                    length = end_ln - node.lineno + 1
                    if length > 60:
                        long_functions += 1
                    has_doc = bool(ast.get_docstring(node))
                    if has_doc:
                        docstring_count += 1
                    if node.returns is not None or any(a.annotation is not None for a in node.args.args):
                        type_hint_count += 1
                    functions_found.append({
                        "file": path,
                        "name": node.name,
                        "line": node.lineno,
                        "length": length,
                        "has_docstring": has_doc,
                    })
                elif isinstance(node, ast.ClassDef):
                    classes_found.append(f"{path}:{node.name}")
                elif isinstance(node, ast.Try):
                    try_except_count += 1
                elif isinstance(node, ast.Import):
                    for alias in node.names:
                        imports_found.add(alias.name.split(".")[0])
                elif isinstance(node, ast.ImportFrom) and node.module:
                    imports_found.add(node.module.split(".")[0])
            if len(evidence_snippets) < 6 and functions_found:
                top_fn = next((f for f in functions_found if f["file"] == path), None)
                if top_fn:
                    lines = code.splitlines()
                    snip = "\n".join(lines[max(0, top_fn["line"] - 1): top_fn["line"] + 6])
                    evidence_snippets.append({
                        "file": path,
                        "finding": f"Defines `{top_fn['name']}()` at line {top_fn['line']} ({top_fn['length']} lines).",
                        "snippet": snip[:320],
                    })
        except SyntaxError as se:
            syntax_errors.append(f"{path}:{se.lineno} SyntaxError: {se.msg}")

    # Architectural signals from tree
    tree_lower = [p.lower() for p in tree]
    has_readme = any(p.endswith("readme.md") for p in tree_lower)
    readme_text = next((v for k, v in files.items() if k.lower().endswith("readme.md")), "")
    has_tests = any("test" in p and p.endswith((".py", ".js", ".ts", ".tsx")) for p in tree_lower)
    has_ci = any(".github/workflows" in p for p in tree_lower)
    has_docker = any("dockerfile" in p or "docker-compose" in p for p in tree_lower)
    has_env_example = any(".env.example" in p for p in tree_lower)
    has_gitignore = any(p.endswith(".gitignore") for p in tree_lower)
    has_requirements = any(p.endswith(("requirements.txt", "pyproject.toml", "package.json")) for p in tree_lower)
    has_modular_dirs = len({Path(p).parts[0] for p in tree if len(Path(p).parts) > 1}) >= 2

    # Security checks
    uses_eval_exec = any(re.search(r"\b(eval|exec)\s*\(", c) for c in py_files.values())
    uses_sql_fstring = any(re.search(r"execute\s*\(\s*f['\"]", c) for c in py_files.values())
    if uses_eval_exec:
        security_warnings.append("Detected `eval()` or `exec()` call in Python source.")
    if uses_sql_fstring:
        security_warnings.append("Potential SQL injection risk: f-string passed directly to `execute()`.")

    return {
        "language_breakdown": dict(lang_counts),
        "total_files": len(tree),
        "inspected_files": len(files),
        "total_loc": total_loc,
        "functions_found": functions_found[:30],
        "function_count": len(functions_found),
        "classes_found": classes_found[:20],
        "imports_found": sorted(list(imports_found))[:30],
        "try_except_count": try_except_count,
        "docstring_count": docstring_count,
        "type_hint_count": type_hint_count,
        "long_functions": long_functions,
        "syntax_errors": syntax_errors,
        "has_readme": has_readme,
        "readme_length": len(readme_text),
        "has_tests": has_tests,
        "has_ci": has_ci,
        "has_docker": has_docker,
        "has_env_example": has_env_example,
        "has_gitignore": has_gitignore,
        "has_requirements": has_requirements,
        "has_modular_dirs": has_modular_dirs,
        "security_warnings": security_warnings,
        "injection_findings": injection_findings,
        "detected_tech": detected_tech,
        "evidence_snippets": evidence_snippets,
        "commit_count": repo_data.get("commit_count", 0),
        "note": repo_data.get("note", ""),
        "source_type": repo_data.get("source_type", "github_api"),
    }
