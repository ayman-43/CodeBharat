from typing import Dict

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Credential, User
from app.security import log_audit, require_roles
from app.services.credentials_service import (
    generate_qr_png_bytes,
    get_did_document,
    get_issuer_public_key_b64,
    issue_skill_passport,
    verify_signature,
)
from app.services.gamification import award_xp

router = APIRouter(tags=["credentials"])
settings = get_settings()


class IssueRequest(BaseModel):
    title: str = "SkillBridge Verified Skill Passport"


class VerifyPayloadRequest(BaseModel):
    payload_json: Dict
    ed25519_signature: str
    public_key_b64: str


@router.get("/.well-known/did.json")
def did_document():
    return get_did_document()


@router.get("/api/credentials/issuer-key")
def issuer_key():
    return {
        "issuer_did": settings.CREDENTIAL_ISSUER_DID,
        "algorithm": "Ed25519",
        "hash": "SHA-256",
        "public_key_b64": get_issuer_public_key_b64(),
    }


@router.post("/api/credentials/issue")
def issue_credential(payload: IssueRequest, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    cred = issue_skill_passport(db, user, title=payload.title)
    award_xp(db, user.id, "credential_issued", 100, "Issued Ed25519-signed Digital Skill Passport", badge_name="Passport Holder")
    log_audit(db, action="credential.issued", actor_id=user.id, actor_role=user.role, resource_type="credential", resource_id=cred.id)
    verify_url = f"{settings.PUBLIC_VERIFY_BASE_URL.rstrip('/')}/verify/{cred.id}"
    return {
        "id": cred.id,
        "title": cred.title,
        "issuer_did": cred.issuer_did,
        "sha256_hash": cred.sha256_hash,
        "ed25519_signature": cred.ed25519_signature,
        "public_key_b64": cred.public_key_b64,
        "status": cred.status,
        "verify_url": verify_url,
        "issued_at": cred.issued_at.isoformat(),
        "expires_at": cred.expires_at.isoformat() if cred.expires_at else None,
        "payload_json": cred.payload_json,
    }


@router.get("/api/credentials/my")
def my_credentials(user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    rows = db.query(Credential).filter(Credential.student_id == user.id).order_by(Credential.issued_at.desc()).all()
    base = settings.PUBLIC_VERIFY_BASE_URL.rstrip("/")
    return [
        {
            "id": c.id,
            "title": c.title,
            "issuer_did": c.issuer_did,
            "issuer_name": c.issuer_name,
            "sha256_hash": c.sha256_hash,
            "ed25519_signature": c.ed25519_signature,
            "public_key_b64": c.public_key_b64,
            "status": c.status,
            "verify_url": f"{base}/verify/{c.id}",
            "issued_at": c.issued_at.isoformat(),
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "payload_json": c.payload_json,
        }
        for c in rows
    ]


@router.post("/api/credentials/{cred_id}/revoke")
def revoke_credential(cred_id: str, user: User = Depends(require_roles("student", "admin")), db: Session = Depends(get_db)):
    cred = db.query(Credential).filter(Credential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    if user.role == "student" and cred.student_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    cred.status = "revoked"
    db.commit()
    log_audit(db, action="credential.revoked", actor_id=user.id, actor_role=user.role, resource_type="credential", resource_id=cred.id, severity="warning")
    return {"id": cred.id, "status": "revoked"}


@router.get("/api/credentials/{cred_id}/qr")
def credential_qr(cred_id: str, db: Session = Depends(get_db)):
    cred = db.query(Credential).filter(Credential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    verify_url = f"{settings.PUBLIC_VERIFY_BASE_URL.rstrip('/')}/verify/{cred.id}"
    png_bytes = generate_qr_png_bytes(verify_url)
    return Response(content=png_bytes, media_type="image/png")


@router.get("/api/credentials/verify/{cred_id}")
def verify_credential(cred_id: str, db: Session = Depends(get_db)):
    cred = db.query(Credential).filter(Credential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    sig_check = verify_signature(cred.payload_json, cred.ed25519_signature, cred.public_key_b64)
    hash_match = sig_check["sha256_hash"] == cred.sha256_hash
    valid = sig_check["signature_valid"] and sig_check["matches_trusted_issuer_key"] and hash_match and cred.status == "active"
    return {
        "credential_id": cred.id,
        "valid": valid,
        "status": cred.status,
        "title": cred.title,
        "issuer_did": cred.issuer_did,
        "issuer_name": cred.issuer_name,
        "issued_at": cred.issued_at.isoformat(),
        "expires_at": cred.expires_at.isoformat() if cred.expires_at else None,
        "checks": {
            "ed25519_signature_valid": sig_check["signature_valid"],
            "sha256_integrity_match": hash_match,
            "trusted_issuer_key": sig_check["matches_trusted_issuer_key"],
            "not_revoked": cred.status == "active",
        },
        "sha256_hash": cred.sha256_hash,
        "ed25519_signature": cred.ed25519_signature,
        "public_key_b64": cred.public_key_b64,
        "payload_json": cred.payload_json,
    }


@router.post("/api/credentials/verify/payload")
def verify_raw_payload(req: VerifyPayloadRequest):
    sig_check = verify_signature(req.payload_json, req.ed25519_signature, req.public_key_b64)
    return {
        "valid": bool(sig_check["signature_valid"] and sig_check["matches_trusted_issuer_key"]),
        **sig_check,
        "explanation": (
            "Cryptographic Ed25519 signature verified against trusted SkillBridge issuer public key."
            if sig_check["signature_valid"] and sig_check["matches_trusted_issuer_key"]
            else "TAMPER OR UNTRUSTED ISSUER DETECTED: payload contents or signature do not match the issuer Ed25519 key."
        ),
    }
