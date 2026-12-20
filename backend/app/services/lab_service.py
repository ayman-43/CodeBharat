"""
AI Experiment Lab (ported from Yukti AI Experiment Simulation).

Students build node graphs of components (electronics, chemistry, physics, code, ...)
on a canvas; this service asks the configured LLM to predict the outcome or give a hint.
Without a live LLM it falls back to an honest structural check of the graph.
"""
import json
from typing import Any, Dict, List

from app.services.llm_provider import llm_provider

MAX_NODES = 150
MAX_EDGES = 300

ANALYZE_SYSTEM = (
    "You are an expert science and engineering simulation AI for students. "
    "You receive an experiment as a node graph: nodes are components (electronic, chemical, physical, "
    "mathematical, biological, quantum or code blocks), edges are connections/flow between them, and an "
    "edge condition says when that connection is active. Predict the outcome realistically."
)

ANALYZE_INSTRUCTIONS = """Return a JSON object with exactly these keys:
{
  "success": boolean,        // true if the experiment is valid and produces a result
  "title": string,           // "Experiment Success!" or "Experiment Failed"
  "message": string,         // 1-2 sentence summary of the result
  "mistake": string | null,  // if failed: what is wrong, WITHOUT giving the solution; null on success
  "explanation": string,     // what happens and why, with key numbers (max ~150 words)
  "svg": string | null       // on success: a small self-contained colorful SVG (<svg ...>...</svg>, viewBox, at most ~40 elements, no scripts) visualizing the result; null on failure
}"""

HINT_SYSTEM = (
    "You are a friendly lab assistant robot helping a student with their experiment. "
    "Give a hint that guides them, never the full solution: ask guiding questions, point out relationships "
    "between components they already placed (refer to them by name) and what might be missing or wrong. "
    "Be encouraging and conversational, under 120 words, with an occasional emoji."
)


def _compact_experiment(experiment: Dict[str, Any]) -> Dict[str, Any]:
    """Keep only what matters for reasoning; positions, icons etc. only cost tokens and latency."""
    nodes_out: List[Dict[str, Any]] = []
    for n in (experiment.get("nodes") or [])[:MAX_NODES]:
        data = n.get("data") or {}
        comp = data.get("component") or {}
        node: Dict[str, Any] = {
            "id": n.get("id"),
            "label": data.get("label") or comp.get("label"),
            "category": comp.get("category"),
        }
        if comp.get("label") and comp.get("label") != node["label"]:
            node["component"] = comp.get("label")
        props = data.get("properties") or comp.get("properties")
        if props:
            node["properties"] = props
        if data.get("customText"):
            node["note"] = data.get("customText")
        nodes_out.append({k: v for k, v in node.items() if v not in (None, "", {})})

    edges_out: List[Dict[str, Any]] = []
    for e in (experiment.get("edges") or [])[:MAX_EDGES]:
        edge = {"from": e.get("source"), "to": e.get("target")}
        if e.get("label"):
            edge["label"] = e.get("label")
        if e.get("condition"):
            edge["condition"] = e.get("condition")
        edges_out.append(edge)

    meta = experiment.get("metadata") or {}
    out: Dict[str, Any] = {"nodes": nodes_out, "edges": edges_out}
    if meta.get("title") and meta.get("title") != "Untitled Experiment":
        out["title"] = meta["title"]
    if meta.get("description"):
        out["description"] = meta["description"]
    return out


def _structural_check(compact: Dict[str, Any]) -> Dict[str, Any]:
    """Deterministic fallback when no LLM key is configured."""
    nodes, edges = compact["nodes"], compact["edges"]
    ids = {n.get("id") for n in nodes}
    connected = {e["from"] for e in edges} | {e["to"] for e in edges}
    isolated = [n.get("label") or n.get("id") for n in nodes if n.get("id") not in connected]
    dangling = [e for e in edges if e["from"] not in ids or e["to"] not in ids]

    note = (
        " (AI analysis is offline: set GROQ_API_KEY, BEDROCK_API_KEY, GEMINI_API_KEY or OPENAI_API_KEY "
        "in backend/.env for a full prediction.)"
    )
    if len(nodes) < 2 or not edges:
        return {
            "success": False,
            "title": "Experiment Failed",
            "message": "The experiment needs at least two connected components.",
            "mistake": "Nothing is connected yet, so nothing can flow between components.",
            "explanation": "Drag components onto the canvas and connect an output (green) to an input (blue)." + note,
            "svg": None,
            "provider_used": "deterministic_evidence_engine",
        }
    if isolated or dangling:
        return {
            "success": False,
            "title": "Experiment Failed",
            "message": "Some components are not part of the circuit/flow.",
            "mistake": "Unconnected components: " + ", ".join(map(str, isolated[:8])) if isolated else "Some connections point to missing components.",
            "explanation": "Every component has to be connected for the experiment to work end to end." + note,
            "svg": None,
            "provider_used": "deterministic_evidence_engine",
        }
    return {
        "success": True,
        "title": "Structure Looks Complete",
        "message": f"All {len(nodes)} components are connected by {len(edges)} connections.",
        "mistake": None,
        "explanation": "The graph is fully connected. Physical/chemical correctness was not evaluated." + note,
        "svg": None,
        "provider_used": "deterministic_evidence_engine",
    }


def analyze_experiment(experiment: Dict[str, Any]) -> Dict[str, Any]:
    compact = _compact_experiment(experiment)
    if not compact["nodes"]:
        return _structural_check(compact)

    user_prompt = (
        "Experiment graph (JSON):\n"
        + json.dumps(compact, separators=(",", ":"), ensure_ascii=False)
        + "\n\n"
        + ANALYZE_INSTRUCTIONS
    )
    result = llm_provider.generate_json(ANALYZE_SYSTEM, user_prompt, max_tokens=4000)
    if not isinstance(result, dict) or "success" not in result:
        return _structural_check(compact)

    success = bool(result.get("success"))
    svg = result.get("svg")
    if not (success and isinstance(svg, str) and svg.lstrip().startswith("<svg")):
        svg = None
    return {
        "success": success,
        "title": str(result.get("title") or ("Experiment Success!" if success else "Experiment Failed")),
        "message": str(result.get("message") or ""),
        "mistake": None if success else (result.get("mistake") or None),
        "explanation": str(result.get("explanation") or ""),
        "svg": svg,
        "provider_used": llm_provider.active_provider_name(),
    }


def experiment_hint(experiment: Dict[str, Any], question: str) -> Dict[str, Any]:
    compact = _compact_experiment(experiment)
    user_prompt = (
        "Current experiment (JSON):\n"
        + json.dumps(compact, separators=(",", ":"), ensure_ascii=False)
        + f'\n\nStudent\'s question: "{question.strip()[:1000]}"'
    )
    text = llm_provider.generate_text(HINT_SYSTEM, user_prompt, temperature=0.5, max_tokens=400)
    if text:
        return {"hint": text.strip(), "provider_used": llm_provider.active_provider_name()}

    labels = [n.get("label") for n in compact["nodes"] if n.get("label")]
    if not labels:
        hint = "Start by dragging a few components onto the canvas 🔬 — what do you want your experiment to show?"
    elif not compact["edges"]:
        hint = f"You have {', '.join(labels[:4])} on the canvas. How should they connect so something can flow between them? 🤔"
    else:
        hint = (
            f"Look at how {labels[0]} connects to the rest. Is every component on a complete path, "
            "and are the values (voltage, concentration, mass…) realistic for what you expect? ✨"
        )
    return {"hint": hint, "provider_used": "deterministic_evidence_engine"}
