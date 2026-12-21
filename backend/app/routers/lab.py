from typing import Any, Dict

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.models import User
from app.security import get_current_user
from app.services.lab_service import analyze_experiment, experiment_hint

router = APIRouter(prefix="/api/lab", tags=["experiment-lab"])


class AnalyzeRequest(BaseModel):
    experiment: Dict[str, Any]


class HintRequest(BaseModel):
    experiment: Dict[str, Any]
    question: str = Field(..., min_length=1, max_length=2000)


@router.post("/analyze")
def analyze(payload: AnalyzeRequest, user: User = Depends(get_current_user)):
    return analyze_experiment(payload.experiment)


@router.post("/hint")
def hint(payload: HintRequest, user: User = Depends(get_current_user)):
    return experiment_hint(payload.experiment, payload.question)
