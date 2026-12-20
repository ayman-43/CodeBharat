from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CompanyProfile, GamificationProfile, InstitutionProfile, StudentProfile, User, UserConsent
from app.security import (
    check_rate_limit,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password,
    log_audit,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(default="student")  # student | recruiter | admin
    company_name: str = ""
    institution_name: str = ""
    preferred_language: str = "en"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class ConsentUpdate(BaseModel):
    data_processing_consent: bool = True
    ai_analysis_consent: bool = True
    voice_recording_consent: bool = False
    proctoring_notice_accepted: bool = False
    public_passport_enabled: bool = True


def _user_summary(db: Session, user: User) -> dict:
    onboarding_completed = True
    primary_domain = ""
    company_name = ""
    if user.role == "student":
        sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
        onboarding_completed = bool(sp.onboarding_completed) if sp else False
        primary_domain = sp.primary_domain if sp else ""
    elif user.role == "recruiter":
        cp = db.query(CompanyProfile).filter(CompanyProfile.user_id == user.id).first()
        company_name = cp.company_name if cp else ""
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "preferred_language": user.preferred_language,
        "onboarding_completed": onboarding_completed,
        "primary_domain": primary_domain,
        "company_name": company_name,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    check_rate_limit(request, bucket="auth", limit=30)
    role = payload.role.lower().strip()
    if role not in ("student", "recruiter", "admin"):
        raise HTTPException(status_code=400, detail="Role must be student, recruiter, or admin.")
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower().strip(),
        password_hash=hash_password(payload.password),
        role=role,
        preferred_language=payload.preferred_language or "en",
    )
    db.add(user)
    db.flush()
    db.add(UserConsent(user_id=user.id))

    if role == "student":
        db.add(StudentProfile(user_id=user.id, onboarding_completed=False))
        db.add(GamificationProfile(student_id=user.id, xp=50, level=1, streak_days=1, badges=[{"name": "Explorer", "earned_at": "day-1", "reason": "Joined SkillBridge AI"}]))
    elif role == "recruiter":
        db.add(CompanyProfile(user_id=user.id, company_name=payload.company_name or f"{payload.full_name}'s Company"))
    elif role == "admin":
        db.add(InstitutionProfile(user_id=user.id, institution_name=payload.institution_name or "Partner Institution"))

    db.commit()
    db.refresh(user)
    log_audit(db, action="user.registered", actor_id=user.id, actor_role=role, resource_type="user", resource_id=user.id)

    return {
        "access_token": create_access_token(user.id, user.role, user.email),
        "refresh_token": create_refresh_token(user.id, user.role),
        "user": _user_summary(db, user),
    }


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_rate_limit(request, bucket="auth", limit=40)
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account has been deactivated by an administrator.")
    log_audit(db, action="user.login", actor_id=user.id, actor_role=user.role, resource_type="user", resource_id=user.id)
    return {
        "access_token": create_access_token(user.id, user.role, user.email),
        "refresh_token": create_refresh_token(user.id, user.role),
        "user": _user_summary(db, user),
    }


@router.post("/refresh")
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    data = decode_token(payload.refresh_token)
    if data.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token.")
    user = db.query(User).filter(User.id == data.get("sub")).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found.")
    return {
        "access_token": create_access_token(user.id, user.role, user.email),
        "user": _user_summary(db, user),
    }


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    consent = db.query(UserConsent).filter(UserConsent.user_id == user.id).first()
    return {
        "user": _user_summary(db, user),
        "consent": {
            "data_processing_consent": consent.data_processing_consent if consent else True,
            "ai_analysis_consent": consent.ai_analysis_consent if consent else True,
            "voice_recording_consent": consent.voice_recording_consent if consent else False,
            "proctoring_notice_accepted": consent.proctoring_notice_accepted if consent else False,
            "public_passport_enabled": consent.public_passport_enabled if consent else True,
        },
    }


@router.put("/consent")
def update_consent(payload: ConsentUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    consent = db.query(UserConsent).filter(UserConsent.user_id == user.id).first()
    if not consent:
        consent = UserConsent(user_id=user.id)
        db.add(consent)
    for k, v in payload.model_dump().items():
        setattr(consent, k, v)
    db.commit()
    log_audit(db, action="user.consent_updated", actor_id=user.id, actor_role=user.role, resource_type="consent", resource_id=user.id)
    return {"status": "updated", "consent": payload.model_dump()}
