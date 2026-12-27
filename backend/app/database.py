from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
    future=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def _migrate_sqlite_columns() -> None:
    """Safely add newly introduced columns to an existing local SQLite database."""
    if not settings.database_url.startswith("sqlite"):
        return

    migrations: dict[str, list[tuple[str, str]]] = {
        "bot_config": [
            ("leverage", "INTEGER NOT NULL DEFAULT 1"),
            ("allow_short", "BOOLEAN NOT NULL DEFAULT 0"),
            ("supertrend_period", "INTEGER NOT NULL DEFAULT 10"),
            ("supertrend_mult", "FLOAT NOT NULL DEFAULT 3.0"),
            ("adx_period", "INTEGER NOT NULL DEFAULT 14"),
            ("adx_threshold", "FLOAT NOT NULL DEFAULT 22.0"),
            ("volume_mult", "FLOAT NOT NULL DEFAULT 1.5"),
            ("trailing_stop_pct", "FLOAT NOT NULL DEFAULT 0.0"),
            ("use_atr_sl_tp", "BOOLEAN NOT NULL DEFAULT 0"),
            ("atr_sl_mult", "FLOAT NOT NULL DEFAULT 1.5"),
            ("atr_tp_mult", "FLOAT NOT NULL DEFAULT 3.0"),
            ("use_ema200_filter", "BOOLEAN NOT NULL DEFAULT 0"),
            ("cooldown_candles", "INTEGER NOT NULL DEFAULT 0"),
            ("use_exchange_oco", "BOOLEAN NOT NULL DEFAULT 1"),
        ],
        "trades": [
            ("leverage", "INTEGER NOT NULL DEFAULT 1"),
            ("margin_usdt", "FLOAT NOT NULL DEFAULT 0.0"),
            ("liquidation_price", "FLOAT"),
            ("exchange_oco_id", "INTEGER"),
        ],
    }

    with engine.begin() as conn:
        for table, columns in migrations.items():
            existing = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_def in columns:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))


def init_db() -> None:
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite_columns()
