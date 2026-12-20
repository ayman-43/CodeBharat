import json
import logging
import re
from typing import Any, Dict, Optional

from app.config import get_settings

logger = logging.getLogger(__name__)


def _strip_reasoning_tags(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()


class LLMProvider:
    """
    Unified LLM provider abstraction supporting Groq, Gemini, OpenAI,
    and an honest Deterministic Evidence Engine fallback when no cloud key is set.
    """

    def __init__(self):
        self.settings = get_settings()

    def active_provider_name(self) -> str:
        pref = (self.settings.LLM_PROVIDER or "auto").lower()
        if pref == "deterministic":
            return "deterministic_evidence_engine"
        if pref == "groq" and self.settings.GROQ_API_KEY:
            return f"groq:{self.settings.GROQ_MODEL}"
        if pref == "gemini" and self.settings.GEMINI_API_KEY:
            return f"gemini:{self.settings.GEMINI_MODEL}"
        if pref == "openai" and self.settings.OPENAI_API_KEY:
            return f"openai:{self.settings.OPENAI_MODEL}"
        if pref == "auto":
            if self.settings.GROQ_API_KEY:
                return f"groq:{self.settings.GROQ_MODEL}"
            if self.settings.GEMINI_API_KEY:
                return f"gemini:{self.settings.GEMINI_MODEL}"
            if self.settings.OPENAI_API_KEY:
                return f"openai:{self.settings.OPENAI_MODEL}"
        return "deterministic_evidence_engine"

    def is_live_llm(self) -> bool:
        return self.active_provider_name() != "deterministic_evidence_engine"

    def _call_groq(self, system_prompt: str, user_prompt: str, temperature: float, json_mode: bool = False) -> Optional[str]:
        from groq import Groq
        client = Groq(api_key=self.settings.GROQ_API_KEY)
        models_to_try = [self.settings.GROQ_MODEL]
        if "qwen/qwen3.8-27b" not in models_to_try:
            models_to_try.append("qwen/qwen3.8-27b")
        for model in models_to_try:
            try:
                kwargs: Dict[str, Any] = {
                    "model": model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "temperature": temperature,
                    "max_tokens": 1200,
                }
                if json_mode:
                    kwargs["response_format"] = {"type": "json_object"}
                resp = client.chat.completions.create(**kwargs)
                text = resp.choices[0].message.content or ""
                return _strip_reasoning_tags(text)
            except Exception as exc:
                logger.warning("Groq model %s failed: %s", model, exc)
        return None

    def generate_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> Optional[str]:
        provider = self.active_provider_name()
        if provider == "deterministic_evidence_engine":
            return None
        try:
            if provider.startswith("groq:"):
                return self._call_groq(system_prompt, user_prompt, temperature, json_mode=False)

            if provider.startswith("gemini:"):
                from google import genai
                client = genai.Client(api_key=self.settings.GEMINI_API_KEY)
                resp = client.models.generate_content(
                    model=self.settings.GEMINI_MODEL,
                    contents=f"{system_prompt}\n\n{user_prompt}",
                )
                return getattr(resp, "text", None)

            if provider.startswith("openai:"):
                from openai import OpenAI
                client = OpenAI(api_key=self.settings.OPENAI_API_KEY)
                resp = client.chat.completions.create(
                    model=self.settings.OPENAI_MODEL,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=temperature,
                )
                return resp.choices[0].message.content
        except Exception as exc:
            logger.warning("LLM provider %s failed, falling back to deterministic engine: %s", provider, exc)
            return None
        return None

    def generate_json(self, system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
        provider = self.active_provider_name()
        if provider == "deterministic_evidence_engine":
            return None
        sys_p = system_prompt + "\nRespond with valid JSON only. No markdown fences."
        if provider.startswith("groq:"):
            raw = self._call_groq(sys_p, user_prompt, temperature=0.05, json_mode=True)
        else:
            raw = self.generate_text(sys_p, user_prompt, temperature=0.05)
        if not raw:
            return None
        cleaned = _strip_reasoning_tags(raw)
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            cleaned = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:])
        try:
            return json.loads(cleaned)
        except Exception:
            start = cleaned.find("{")
            end = cleaned.rfind("}")
            if start != -1 and end > start:
                try:
                    return json.loads(cleaned[start : end + 1])
                except Exception:
                    return None
        return None


llm_provider = LLMProvider()
