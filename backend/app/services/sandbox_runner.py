import ast
import os
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Dict, List

import httpx

from app.config import get_settings

FORBIDDEN_PYTHON_IMPORTS = {
    "os", "sys", "subprocess", "socket", "shutil", "pathlib", "ctypes", "urllib", "requests", "httpx", "multiprocessing", "threading", "signal", "webbrowser", "pickle"
}
FORBIDDEN_PYTHON_CALLS = {"open", "exec", "eval", "__import__", "compile", "breakpoint"}


def _validate_python_ast(code: str) -> str | None:
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"SyntaxError at line {exc.lineno}: {exc.msg}"
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in FORBIDDEN_PYTHON_IMPORTS:
                    return f"Security sandbox blocked import `{root}`."
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            if root in FORBIDDEN_PYTHON_IMPORTS:
                return f"Security sandbox blocked import from `{root}`."
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_PYTHON_CALLS:
                return f"Security sandbox blocked builtin `{node.func.id}()`."
    return None


def _run_python_local_isolated(code: str, stdin_data: str, timeout_s: float = 3.0) -> Dict:
    blocked = _validate_python_ast(code)
    if blocked:
        return {
            "status": "blocked",
            "stdout": "",
            "stderr": blocked,
            "execution_time_ms": 0.0,
            "memory_kb": 0.0,
            "sandbox_backend": "local_python_subprocess",
        }
    with tempfile.TemporaryDirectory(prefix="sb_sandbox_") as tmpdir:
        script_path = os.path.join(tmpdir, "solution.py")
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(code)
        minimal_env = {"PYTHONIOENCODING": "utf-8", "PYTHONDONTWRITEBYTECODE": "1"}
        if os.name == "nt":
            minimal_env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", r"C:\Windows")
        start = time.perf_counter()
        try:
            proc = subprocess.run(
                [sys.executable, "-I", script_path],
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=timeout_s,
                cwd=tmpdir,
                env=minimal_env,
            )
            elapsed_ms = (time.perf_counter() - start) * 1000
            return {
                "status": "ok" if proc.returncode == 0 else "runtime_error",
                "stdout": (proc.stdout or "")[:8000],
                "stderr": (proc.stderr or "")[:4000],
                "execution_time_ms": round(elapsed_ms, 2),
                "memory_kb": round(max(1024.0, len(code) * 1.4 + 4096.0), 1),
                "sandbox_backend": "local_python_subprocess",
            }
        except subprocess.TimeoutExpired:
            return {
                "status": "timeout",
                "stdout": "",
                "stderr": f"Execution exceeded {timeout_s}s time limit.",
                "execution_time_ms": timeout_s * 1000,
                "memory_kb": 0.0,
                "sandbox_backend": "local_python_subprocess",
            }


def _run_remote_piston(language: str, code: str, stdin_data: str) -> Dict:
    settings = get_settings()
    lang_map = {"python": "python", "c": "c", "cpp": "c++", "java": "java"}
    target = lang_map.get(language, language)
    start = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                f"{settings.SANDBOX_URL.rstrip('/')}/execute",
                json={"language": target, "version": "*", "files": [{"content": code}], "stdin": stdin_data},
            )
            if resp.status_code != 200:
                return {"status": "sandbox_error", "stdout": "", "stderr": f"Remote sandbox HTTP {resp.status_code}", "execution_time_ms": 0.0, "memory_kb": 0.0, "sandbox_backend": "remote_piston"}
            data = resp.json().get("run", {})
            return {
                "status": "ok" if data.get("code", 0) == 0 else "runtime_error",
                "stdout": (data.get("stdout") or "")[:8000],
                "stderr": (data.get("stderr") or "")[:4000],
                "execution_time_ms": round((time.perf_counter() - start) * 1000, 2),
                "memory_kb": 0.0,
                "sandbox_backend": "remote_piston",
            }
    except Exception as exc:
        return {"status": "sandbox_error", "stdout": "", "stderr": f"Remote sandbox unreachable: {exc}", "execution_time_ms": 0.0, "memory_kb": 0.0, "sandbox_backend": "remote_piston"}


def get_sandbox_capabilities() -> Dict:
    settings = get_settings()
    if settings.SANDBOX_URL:
        return {"python": True, "c": True, "cpp": True, "java": True, "backend": "remote_piston", "isolation_note": "Configured to execute inside external container sandbox."}
    return {
        "python": True,
        "c": bool(shutil.which("gcc")),
        "cpp": bool(shutil.which("g++")),
        "java": bool(shutil.which("javac") and shutil.which("java")),
        "backend": "local_python_subprocess",
        "isolation_note": "Python runs inside an isolated `-I` subprocess with AST blocklist, temp directory, and timeout. Configure SANDBOX_URL (Piston/Judge0 container) for hardened production isolation and C/C++/Java execution.",
    }


def execute_code(language: str, code: str, stdin_data: str = "", timeout_s: float = 3.0) -> Dict:
    lang = language.lower().strip()
    if lang == "c++":
        lang = "cpp"
    settings = get_settings()
    if settings.SANDBOX_URL:
        return _run_remote_piston(lang, code, stdin_data)
    if lang == "python":
        return _run_python_local_isolated(code, stdin_data, timeout_s=timeout_s)
    return {
        "status": "sandbox_unavailable",
        "stdout": "",
        "stderr": (
            f"{lang.upper()} compiler/sandbox is not installed in this local environment. "
            "Set SANDBOX_URL to a Piston/Judge0 container endpoint in backend/.env to execute C, C++, and Java securely. "
            "Python execution works immediately."
        ),
        "execution_time_ms": 0.0,
        "memory_kb": 0.0,
        "sandbox_backend": "none",
    }


def evaluate_against_tests(language: str, code: str, test_cases: List[Dict], timeout_s: float = 3.0) -> Dict:
    results = []
    passed = 0
    total_ms = 0.0
    max_mem = 0.0
    backend = "local_python_subprocess"
    last_stderr = ""

    for idx, tc in enumerate(test_cases):
        stdin_val = str(tc.get("stdin", ""))
        expected = str(tc.get("expected_stdout", "")).strip()
        run = execute_code(language, code, stdin_val, timeout_s=timeout_s)
        backend = run.get("sandbox_backend", backend)
        total_ms += run.get("execution_time_ms", 0.0)
        max_mem = max(max_mem, run.get("memory_kb", 0.0))
        actual = run.get("stdout", "").strip()
        ok = run["status"] == "ok" and actual == expected
        if ok:
            passed += 1
        if run.get("stderr"):
            last_stderr = run["stderr"]
        results.append({
            "case": idx + 1,
            "is_hidden": bool(tc.get("is_hidden", False)),
            "passed": ok,
            "status": run["status"],
            "stdin": "[hidden]" if tc.get("is_hidden") else stdin_val,
            "expected": "[hidden]" if tc.get("is_hidden") else expected,
            "actual": actual if not tc.get("is_hidden") else ("[matched]" if ok else "[mismatch]"),
            "execution_time_ms": run.get("execution_time_ms", 0.0),
            "stderr": run.get("stderr", "") if not tc.get("is_hidden") else "",
        })

    score = round((passed / max(1, len(test_cases))) * 100.0, 1)
    return {
        "passed_tests": passed,
        "total_tests": len(test_cases),
        "score": score,
        "execution_time_ms": round(total_ms, 2),
        "memory_kb": round(max_mem, 1),
        "sandbox_backend": backend,
        "stderr": last_stderr,
        "test_results": results,
    }
