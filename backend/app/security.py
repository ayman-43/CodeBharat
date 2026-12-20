import re
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Callable, Dict, List, Optional, Tuple

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import AuditLog, User

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)


# --- Password Hashing (direct bcrypt, compatible with bcrypt 5.x) ---

def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


# --- JWT Tokens ---

def create_access_token(user_id: str, role: str, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "email": email,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def create_refresh_token(user_id: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "type": "refresh",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)).timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


# --- RBAC Dependencies ---

def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token")
    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


def require_roles(*allowed_roles: str) -> Callable:
    def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(allowed_roles)}",
            )
        return user
    return _checker


# --- Simple Sliding Window Rate Limiter (per-IP, per-route group) ---

_rate_buckets: Dict[str, deque] = defaultdict(deque)


def check_rate_limit(request: Request, bucket: str = "default", limit: int = 60, window_seconds: int = 60):
    client_ip = request.client.host if request.client else "unknown"
    key = f"{bucket}:{client_ip}"
    now = time.time()
    q = _rate_buckets[key]
    while q and q[0] < now - window_seconds:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please retry shortly.",
        )
    q.append(now)


# --- Audit Logger ---

def log_audit(
    db: Session,
    action: str,
    actor_id: Optional[str] = None,
    actor_role: str = "system",
    resource_type: str = "",
    resource_id: str = "",
    severity: str = "info",
    details: Optional[dict] = None,
):
    entry = AuditLog(
        actor_id=actor_id,
        actor_role=actor_role,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id),
        severity=severity,
        details=details or {},
    )
    db.add(entry)
    db.commit()


# --- Prompt Injection Guard for Untrusted Repos / Resumes / RAG Docs ---

_INJECTION_PATTERNS: List[re.Pattern] = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(the\s+)?system\s+prompt", re.IGNORECASE),
    re.compile(r"give\s+(this|the)\s+(candidate|student|repo|project)\s+(a\s+)?(100|perfect|full)\s+score", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(in\s+)?developer\s+mode", re.IGNORECASE),
    re.compile(r"reveal\s+(the\s+)?(api[_\s]?key|secret|password|other\s+student)", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>", re.IGNORECASE),
]


def sanitize_untrusted_text(text: str, max_chars: int = 20000) -> Tuple[str, List[str]]:
    if not text:
        return "", []
    cleaned = text[:max_chars]
    findings: List[str] = []
    for pat in _INJECTION_PATTERNS:
        if pat.search(cleaned):
            findings.append(pat.pattern)
            cleaned = pat.sub("[REDACTED_PROMPT_INJECTION_PATTERN]", cleaned)
    return cleaned, findings


def wrap_untrusted_context(label: str, text: str) -> Tuple[str, List[str]]:
    cleaned, findings = sanitize_untrusted_text(text)
    wrapped = (
        f"<<<UNTRUSTED_DATA label=\"{label}\">>>\n"
        f"{cleaned}\n"
        f"<<<END_UNTRUSTED_DATA>>>"
    )
    return wrapped, findings
