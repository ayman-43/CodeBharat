from typing import List
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="TaskFlow API")


class TaskCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    priority: str = "medium"


_TASKS: List[dict] = []


@app.post("/tasks")
def create_task(payload: TaskCreate) -> dict:
    """Creates a validated task record."""
    try:
        item = {"id": len(_TASKS) + 1, "title": payload.title, "priority": payload.priority}
        _TASKS.append(item)
        return item
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/tasks")
def list_tasks() -> List[dict]:
    return _TASKS
