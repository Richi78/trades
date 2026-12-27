from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    default_mode: str = "paper"
    database_url: str = "sqlite:///./trading.db"
    binance_api_key: str = ""
    binance_api_secret: str = ""
    binance_use_testnet: bool = True
    binance_testnet_base_url: str = "https://demo-api.binance.com"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
