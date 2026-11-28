from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    APP_ENV: str = "development"
    SECRET_KEY: str = "dev-secret-key-change-in-production"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    CORS_ORIGINS: str = "http://localhost:3000"

    DATABASE_URL: str = "postgresql+asyncpg://pactora:pactora@localhost:5432/pactora_db"
    REDIS_URL: str = "redis://localhost:6379/0"

    # AI
    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    LLM_PROVIDER: str = "mock"

    # STT
    DEEPGRAM_API_KEY: str = ""
    STT_PROVIDER: str = "mock"

    # Translation
    DEEPL_API_KEY: str = ""
    GOOGLE_TRANSLATE_KEY: str = ""
    TRANSLATION_PROVIDER: str = "mock"

    # Meeting
    ZOOM_CLIENT_ID: str = ""
    ZOOM_CLIENT_SECRET: str = ""
    ZOOM_BOT_TOKEN: str = ""
    RECALL_API_KEY: str = ""
    RECALL_REGION: str = "us-west-2"
    PUBLIC_WEBHOOK_BASE_URL: str = ""
    MEETING_PROVIDER: str = "mock"

    # Agent
    AGENT_HEARTBEAT_INTERVAL_SECONDS: int = 10
    AGENT_MAX_RETRIES: int = 5

    # Catch-up
    CATCHUP_DEFAULT_MINUTES: int = 5

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",")]

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
