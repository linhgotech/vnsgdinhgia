from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    node_env: str = "development"
    worker_port: int = 8000
    internal_service_hmac_secret: str = "local-dev-internal-hmac-secret-32b"
    llm_provider: str = "gemini"
    llm_api_key: str = ""
    ocr_engine_mode: str = "hybrid"


settings = WorkerSettings()
