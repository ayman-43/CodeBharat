import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app  # noqa: E402
from app.services import lab_service  # noqa: E402
from app.services.llm_provider import llm_provider  # noqa: E402

LED = {
    "nodes": [
        {"id": "p", "type": "custom", "position": {"x": 0, "y": 0},
         "data": {"label": "5V Power Supply", "component": {"id": "power", "label": "Power Supply", "category": "electronics", "properties": {"voltage": "5V"}}}},
        {"id": "r", "type": "custom", "position": {"x": 1, "y": 0},
         "data": {"label": "220Ω Resistor", "component": {"id": "res", "label": "Resistor", "category": "electronics"}}},
        {"id": "l", "type": "custom", "position": {"x": 2, "y": 0},
         "data": {"label": "Red LED", "component": {"id": "led", "label": "LED", "category": "electronics"}}},
    ],
    "edges": [{"id": "e1", "source": "p", "target": "r"}, {"id": "e2", "source": "r", "target": "l"}],
    "metadata": {"title": "LED", "description": "", "created": "2026-01-01"},
}


def _token(c: TestClient) -> str:
    r = c.post("/api/auth/login", json={"email": "ananya@demo.skillbridge.ai", "password": "DemoPass123!"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def test_lab_requires_auth():
    with TestClient(app) as c:
        assert c.post("/api/lab/analyze", json={"experiment": LED}).status_code == 401


def test_lab_compacts_graph_for_llm():
    compact = lab_service._compact_experiment(LED)
    assert compact["edges"] == [{"from": "p", "to": "r"}, {"from": "r", "to": "l"}]
    assert "position" not in compact["nodes"][0]
    assert compact["nodes"][0]["properties"] == {"voltage": "5V"}


def test_lab_analyze_and_hint_with_llm(monkeypatch):
    monkeypatch.setattr(llm_provider, "generate_json", lambda *a, **k: {
        "success": True, "title": "Experiment Success!", "message": "LED lights.", "mistake": "x",
        "explanation": "I = (5-2)/220", "svg": "<svg viewBox='0 0 10 10'></svg>"})
    monkeypatch.setattr(llm_provider, "generate_text", lambda *a, **k: "What limits the current? 🤔")
    with TestClient(app) as c:
        h = {"Authorization": f"Bearer {_token(c)}"}
        r = c.post("/api/lab/analyze", json={"experiment": LED}, headers=h)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["success"] is True and body["mistake"] is None and body["svg"].startswith("<svg")
        r = c.post("/api/lab/hint", json={"experiment": LED, "question": "help"}, headers=h)
        assert r.json()["hint"] == "What limits the current? 🤔"


def test_lab_falls_back_without_llm(monkeypatch):
    monkeypatch.setattr(llm_provider, "generate_json", lambda *a, **k: None)
    monkeypatch.setattr(llm_provider, "generate_text", lambda *a, **k: None)
    broken = {**LED, "edges": LED["edges"][:1]}
    with TestClient(app) as c:
        h = {"Authorization": f"Bearer {_token(c)}"}
        body = c.post("/api/lab/analyze", json={"experiment": broken}, headers=h).json()
        assert body["success"] is False and "Red LED" in body["mistake"]
        assert body["provider_used"] == "deterministic_evidence_engine"
        assert c.post("/api/lab/hint", json={"experiment": LED, "question": "?"}, headers=h).json()["hint"]
