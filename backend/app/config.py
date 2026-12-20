from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "SkillBridge AI — The Unproven Talent"
    APP_ENV: str = "development"
    SECRET_KEY: str = "skillbridge-dev-only-secret-change-in-production-7f9a2c4e1b8d"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'skillbridge.db').as_posix()}"

    # LLM Abstraction
    LLM_PROVIDER: str = "auto"  # auto | gemini | groq | bedrock | openai | deterministic
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.0-flash"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    # Amazon Bedrock (OpenAI-compatible "mantle" endpoint) — used by the Experiment Lab and any other LLM feature
    BEDROCK_API_KEY: str = ""
    BEDROCK_BASE_URL: str = "https://bedrock-mantle.eu-north-1.api.aws/v1"
    BEDROCK_MODEL: str = "deepseek.v3.2"

    # External APIs (optional)
    GITHUB_TOKEN: str = ""
    # WebRTC relays for screen share / webcam across strict NATs (comma-separated turn:/turns: URLs)
    TURN_URLS: str = ""
    TURN_USERNAME: str = ""
    TURN_CREDENTIAL: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_OAUTH_REDIRECT_URI: str = "http://127.0.0.1:5173/api/github/oauth/callback"
    FRONTEND_BASE_URL: str = "http://127.0.0.1:5173"
    KAGGLE_USERNAME: str = ""
    KAGGLE_KEY: str = ""
    TAVILY_API_KEY: str = ""
    YOUTUBE_API_KEY: str = ""
    SANDBOX_URL: str = ""  # Optional Piston API URL for C/C++/Java/hardened Python

    # Supabase (optional production hooks)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""

    # Verifiable Credentials
    CREDENTIAL_ISSUER_DID: str = "did:web:skillbridge.local"
    CREDENTIAL_PRIVATE_KEY_B64: str = ""
    PUBLIC_VERIFY_BASE_URL: str = "http://localhost:5173"

    # File storage
    UPLOAD_DIR: str = str(BACKEND_DIR / "uploads")
    KEYS_DIR: str = str(BACKEND_DIR / ".keys")

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache()
def get_settings() -> Settings:
    s = Settings()
    Path(s.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    Path(s.KEYS_DIR).mkdir(parents=True, exist_ok=True)
    return s
