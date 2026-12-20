"""Translate src/i18n/source.json into hi.json / kn.json using the backend's LLM provider.

Run from the backend folder so its settings (.env) load:
    cd backend && .venv/Scripts/python.exe ../frontend/scripts/i18n_translate.py
Existing translations are kept; only missing strings are sent. Re-run after i18n-extract.
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
from app.services.llm_provider import llm_provider  # noqa: E402

I18N = Path(__file__).resolve().parent.parent / "src" / "i18n"
LANGS = {"hi": "Hindi (Devanagari script)", "kn": "Kannada (Kannada script)"}
BATCH = 40

SYSTEM = """You translate the user interface of SkillBridge AI, an Indian career and skills platform for students and recruiters, into {lang}.
Rules:
- Return a JSON object with exactly the same keys as the input; each value is the translation of that key's string.
- Use natural, simple everyday {lang} that an Indian college student would use in an app. Common English tech words students actually say (AI, ATS, GitHub, Python, code, resume, dashboard, quiz, viva, project) may stay in English or be transliterated.
- Keep unchanged: brand and product names (SkillBridge, CodeBharat, Yukti, YouTube, Tavily, LinkedIn, Kaggle, Groq, PyTorch, Raspberry Pi, Arduino), chemical formulas and element symbols (H2O, CH3COOH, Na, Au), part numbers (BC547, 7408), units (1mH, 10kΩ), math functions, code, file names, URLs, environment variable names, text inside `backticks`, emoji and symbols.
- Keep leading/trailing punctuation, spaces-adjacent symbols like "→", "(", ")", "!", "—", "#", ":" and "…" exactly where they are, because fragments are joined with dynamic values.
- Keep HTML entities such as &amp; as they are.
- Never add explanations."""


def translate_batch(lang_code, items):
    payload = {str(i): s for i, s in enumerate(items)}
    for attempt in range(4):
        out = llm_provider.generate_json(
            SYSTEM.format(lang=LANGS[lang_code]),
            json.dumps(payload, ensure_ascii=False),
            max_tokens=6000,
        )
        if isinstance(out, dict):
            res = {}
            for i, s in enumerate(items):
                v = out.get(str(i))
                if isinstance(v, str) and v.strip():
                    res[s] = v
            if len(res) >= len(items) * 0.9:
                return res
        time.sleep(2 + attempt * 3)
    print(f"  [{lang_code}] batch failed after retries ({items[0][:40]!r}…)", flush=True)
    return {}


def main():
    print("LLM provider:", llm_provider.active_provider_name(), flush=True)
    if not llm_provider.is_live_llm():
        sys.exit("No live LLM configured in backend/.env")
    source = json.loads((I18N / "source.json").read_text(encoding="utf-8"))
    for code in LANGS:
        path = I18N / f"{code}.json"
        existing = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        todo = [s for s in source if s not in existing]
        batches = [todo[i : i + BATCH] for i in range(0, len(todo), BATCH)]
        print(f"[{code}] {len(todo)} to translate in {len(batches)} batches", flush=True)
        with ThreadPoolExecutor(max_workers=6) as pool:
            for n, res in enumerate(pool.map(lambda b: translate_batch(code, b), batches), 1):
                existing.update(res)
                print(f"  [{code}] {n}/{len(batches)} done", flush=True)
        ordered = {s: existing[s] for s in source if s in existing}
        path.write_text(json.dumps(ordered, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"[{code}] wrote {len(ordered)}/{len(source)}", flush=True)


if __name__ == "__main__":
    main()
