from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import RagConversation, RagMessage, User
from app.security import get_current_user
from app.services.rag_service import answer_career_query

router = APIRouter(prefix="/api/rag", tags=["rag"])


class ChatRequest(BaseModel):
    question: str
    conversation_id: Optional[str] = None


@router.post("/chat")
def chat(payload: ChatRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = None
    if payload.conversation_id:
        conv = db.query(RagConversation).filter(RagConversation.id == payload.conversation_id, RagConversation.user_id == user.id).first()
    if not conv:
        conv = RagConversation(user_id=user.id, title=payload.question[:70])
        db.add(conv)
        db.flush()

    db.add(RagMessage(conversation_id=conv.id, role="user", content=payload.question))
    res = answer_career_query(db, user, payload.question)
    ai_msg = RagMessage(
        conversation_id=conv.id,
        role="assistant",
        content=res["answer"],
        citations=res["citations"],
        provider_used=res["provider_used"],
    )
    db.add(ai_msg)
    db.commit()
    return {
        "conversation_id": conv.id,
        "answer": res["answer"],
        "citations": res["citations"],
        "provider_used": res["provider_used"],
        "security_note": res.get("security_note", ""),
    }


@router.get("/conversations")
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(RagConversation).filter(RagConversation.user_id == user.id).order_by(RagConversation.created_at.desc()).all()
    return [{"id": c.id, "title": c.title, "created_at": c.created_at.isoformat()} for c in rows]


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(RagConversation).filter(RagConversation.id == conversation_id, RagConversation.user_id == user.id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    msgs = db.query(RagMessage).filter(RagMessage.conversation_id == conv.id).order_by(RagMessage.created_at).all()
    return {
        "id": conv.id,
        "title": conv.title,
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "citations": m.citations, "provider_used": m.provider_used, "created_at": m.created_at.isoformat()}
            for m in msgs
        ],
    }


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(RagConversation).filter(RagConversation.id == conversation_id, RagConversation.user_id == user.id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    db.delete(conv)
    db.commit()
    return {"deleted": True}
