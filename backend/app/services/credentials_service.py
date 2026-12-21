import base64
import hashlib
import io
import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Tuple

import qrcode
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Assessment,
    ChallengeSubmission,
    Credential,
    Interview,
    ProjectAnalysisReport,
    StudentProfile,
    StudentSkill,
    User,
    VivaSession,
)

settings = get_settings()


def _load_or_create_issuer_key() -> Tuple[Ed25519PrivateKey, Ed25519PublicKey]:
    if settings.CREDENTIAL_PRIVATE_KEY_B64:
        raw = base64.b64decode(settings.CREDENTIAL_PRIVATE_KEY_B64)
        priv = Ed25519PrivateKey.from_private_bytes(raw)
        return priv, priv.public_key()

    key_path = Path(settings.KEYS_DIR) / "issuer_ed25519.pem"
    if key_path.exists():
        priv = serialization.load_pem_private_key(key_path.read_bytes(), password=None)
        if isinstance(priv, Ed25519PrivateKey):
            return priv, priv.public_key()

    priv = Ed25519PrivateKey.generate()
    pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    key_path.write_bytes(pem)
    return priv, priv.public_key()


def get_issuer_public_key_b64() -> str:
    _, pub = _load_or_create_issuer_key()
    raw = pub.public_bytes(encoding=serialization.Encoding.Raw, format=serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode("ascii")


def get_did_document() -> Dict:
    pub_b64 = get_issuer_public_key_b64()
    did = settings.CREDENTIAL_ISSUER_DID
    return {
        "@context": ["https://www.w3.org/ns/did/v1"],
        "id": did,
        "verificationMethod": [
            {
                "id": f"{did}#ed25519-key-1",
                "type": "Ed25519VerificationKey2020",
                "controller": did,
                "publicKeyBase64": pub_b64,
            }
        ],
        "assertionMethod": [f"{did}#ed25519-key-1"],
    }


def canonicalize_json(obj: Dict) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sha256_digest(payload: Dict) -> str:
    return hashlib.sha256(canonicalize_json(payload)).hexdigest()


def sign_payload(payload: Dict) -> Tuple[str, str, str]:
    priv, _ = _load_or_create_issuer_key()
    canonical = canonicalize_json(payload)
    digest = hashlib.sha256(canonical).hexdigest()
    sig_bytes = priv.sign(canonical)
    sig_b64 = base64.b64encode(sig_bytes).decode("ascii")
    return digest, sig_b64, get_issuer_public_key_b64()


def verify_signature(payload: Dict, signature_b64: str, public_key_b64: str) -> Dict:
    try:
        canonical = canonicalize_json(payload)
        computed_hash = hashlib.sha256(canonical).hexdigest()
        pub_bytes = base64.b64decode(public_key_b64)
        sig_bytes = base64.b64decode(signature_b64)
        pub_key = Ed25519PublicKey.from_public_bytes(pub_bytes)
        pub_key.verify(sig_bytes, canonical)
        trusted_issuer = public_key_b64 == get_issuer_public_key_b64()
        return {
            "signature_valid": True,
            "sha256_hash": computed_hash,
            "matches_trusted_issuer_key": trusted_issuer,
        }
    except (InvalidSignature, ValueError, Exception) as exc:
        return {
            "signature_valid": False,
            "sha256_hash": sha256_digest(payload) if isinstance(payload, dict) else "",
            "matches_trusted_issuer_key": False,
            "error": str(exc) or "Invalid Ed25519 signature",
        }


def issue_skill_passport(db: Session, student: User, title: str = "SkillBridge Verified Skill Passport") -> Credential:
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == student.id).first()
    skills = db.query(StudentSkill).filter(StudentSkill.student_id == student.id).order_by(StudentSkill.score.desc()).all()
    projects = db.query(ProjectAnalysisReport).filter(ProjectAnalysisReport.student_id == student.id).all()
    assessments = db.query(Assessment).filter(Assessment.student_id == student.id, Assessment.status == "completed").all()
    vivas = db.query(VivaSession).filter(VivaSession.student_id == student.id, VivaSession.status == "completed").all()
    interviews = db.query(Interview).filter(Interview.student_id == student.id, Interview.status == "completed").all()
    challenges = db.query(ChallengeSubmission).filter(ChallengeSubmission.student_id == student.id).all()

    cred_id = f"sb-vc-{uuid.uuid4().hex[:16]}"
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=365)

    # W3C Verifiable Credentials + Open Badges 3.0 compatible structure
    vc_subject = {
        "id": f"urn:skillbridge:learner:{student.id}",
        "name": student.full_name,
        "primaryDomain": prof.primary_domain if prof else "",
        "jobReadinessScore": prof.job_readiness_score if prof else 0.0,
        "verifiedSkills": [
            {
                "skill": s.skill_slug,
                "score": s.score,
                "confidence": s.confidence,
                "evidenceCount": s.evidence_count,
                "status": s.status,
            }
            for s in skills
        ],
        "projectVerifications": [
            {"title": p.title, "type": p.analysis_type, "score": p.overall_score, "sourceType": p.source_type}
            for p in projects[:6]
        ],
        "assessmentRecords": [
            {"id": a.id, "domain": a.domain_slug, "language": a.language, "score": a.overall_score}
            for a in assessments[:6]
        ],
        "vivaDefences": [
            {"project": v.project_name, "technicalScore": v.technical_score, "clarityScore": v.clarity_score}
            for v in vivas[:5]
        ],
        "interviewAchievements": [
            {"title": i.title, "technicalScore": i.technical_score}
            for i in interviews[:5]
        ],
        "challengeAchievements": [
            {"challengeId": c.challenge_id, "autoScore": c.auto_score, "companyScore": c.company_score, "status": c.status}
            for c in challenges[:6]
        ],
    }

    payload = {
        "@context": [
            "https://www.w3.org/ns/credentials/v2",
            "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json",
        ],
        "id": cred_id,
        "type": ["VerifiableCredential", "OpenBadgeCredential", "SkillBridgePassport"],
        "issuer": {
            "id": settings.CREDENTIAL_ISSUER_DID,
            "name": "SkillBridge AI Verification Authority",
        },
        "validFrom": now.isoformat(),
        "validUntil": expires.isoformat(),
        "credentialSubject": vc_subject,
        "verificationNote": "Signed with Ed25519 over canonical JSON and SHA-256 content digest. Verify signature against issuer public key — a hash or QR alone is not proof of authenticity.",
    }

    digest, sig_b64, pub_b64 = sign_payload(payload)
    cred = Credential(
        id=cred_id,
        student_id=student.id,
        title=title,
        issuer_did=settings.CREDENTIAL_ISSUER_DID,
        issuer_name="SkillBridge AI Verification Authority",
        payload_json=payload,
        sha256_hash=digest,
        ed25519_signature=sig_b64,
        public_key_b64=pub_b64,
        status="active",
        issued_at=now,
        expires_at=expires,
    )
    db.add(cred)
    db.commit()
    db.refresh(cred)
    return cred


def generate_qr_png_bytes(verify_url: str) -> bytes:
    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(verify_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()
