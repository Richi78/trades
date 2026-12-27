from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BotConfig(Base):
    __tablename__ = "bot_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    symbol: Mapped[str] = mapped_column(String(24), default="BTC/USDT")
    timeframe: Mapped[str] = mapped_column(String(12), default="1m")
    mode: Mapped[str] = mapped_column(String(16), default="paper")  # paper | testnet | live
    data_source: Mapped[str] = mapped_column(String(16), default="binance")  # binance | simulated
    strategy: Mapped[str] = mapped_column(String(32), default="supertrend_vwap")

    # Strategy parameters
    ema_fast: Mapped[int] = mapped_column(Integer, default=9)
    ema_slow: Mapped[int] = mapped_column(Integer, default=21)
    rsi_period: Mapped[int] = mapped_column(Integer, default=14)
    rsi_oversold: Mapped[float] = mapped_column(Float, default=30.0)
    rsi_overbought: Mapped[float] = mapped_column(Float, default=70.0)
    bb_period: Mapped[int] = mapped_column(Integer, default=20)
    bb_std: Mapped[float] = mapped_column(Float, default=2.0)
    supertrend_period: Mapped[int] = mapped_column(Integer, default=10)
    supertrend_mult: Mapped[float] = mapped_column(Float, default=3.0)
    adx_period: Mapped[int] = mapped_column(Integer, default=14)
    adx_threshold: Mapped[float] = mapped_column(Float, default=22.0)
    volume_mult: Mapped[float] = mapped_column(Float, default=1.5)

    # Capital & Risk
    initial_capital: Mapped[float] = mapped_column(Float, default=10000.0)
    paper_cash: Mapped[float] = mapped_column(Float, default=10000.0)
    trade_amount_usdt: Mapped[float] = mapped_column(Float, default=1000.0)
    leverage: Mapped[int] = mapped_column(Integer, default=1)  # 1x (Spot) up to 20x (Isolated Margin)
    allow_short: Mapped[bool] = mapped_column(Boolean, default=False)
    stop_loss_pct: Mapped[float] = mapped_column(Float, default=1.5)
    take_profit_pct: Mapped[float] = mapped_column(Float, default=3.0)
    trailing_stop_pct: Mapped[float] = mapped_column(Float, default=0.0)
    use_atr_sl_tp: Mapped[bool] = mapped_column(Boolean, default=False)
    atr_sl_mult: Mapped[float] = mapped_column(Float, default=1.5)
    atr_tp_mult: Mapped[float] = mapped_column(Float, default=3.0)
    use_ema200_filter: Mapped[bool] = mapped_column(Boolean, default=False)
    cooldown_candles: Mapped[int] = mapped_column(Integer, default=0)
    use_exchange_oco: Mapped[bool] = mapped_column(Boolean, default=True)
    max_session_loss_pct: Mapped[float] = mapped_column(Float, default=5.0)
    fee_pct: Mapped[float] = mapped_column(Float, default=0.1)

    # Session control (1-4 hours workflow)
    session_duration_minutes: Mapped[int] = mapped_column(Integer, default=120)  # 0 = unlimited
    auto_close_on_session_end: Mapped[bool] = mapped_column(Boolean, default=True)
    poll_interval_seconds: Mapped[int] = mapped_column(Integer, default=3)

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Trade(Base):
    __tablename__ = "trades"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(24), index=True)
    side: Mapped[str] = mapped_column(String(8), default="LONG")  # LONG | SHORT
    mode: Mapped[str] = mapped_column(String(16), default="paper")
    strategy: Mapped[str] = mapped_column(String(32), default="ema_cross")
    status: Mapped[str] = mapped_column(String(16), default="OPEN", index=True)  # OPEN | CLOSED

    leverage: Mapped[int] = mapped_column(Integer, default=1)
    margin_usdt: Mapped[float] = mapped_column(Float, default=0.0)
    quantity: Mapped[float] = mapped_column(Float)
    entry_price: Mapped[float] = mapped_column(Float)
    exit_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    stop_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    take_profit: Mapped[float | None] = mapped_column(Float, nullable=True)
    liquidation_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    exchange_oco_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    fees_usdt: Mapped[float] = mapped_column(Float, default=0.0)
    pnl_usdt: Mapped[float] = mapped_column(Float, default=0.0)
    pnl_pct: Mapped[float] = mapped_column(Float, default=0.0)
    reason: Mapped[str] = mapped_column(String(120), default="signal")

    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EquitySnapshot(Base):
    __tablename__ = "equity_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    symbol: Mapped[str] = mapped_column(String(24))
    equity_usdt: Mapped[float] = mapped_column(Float)
    cash_usdt: Mapped[float] = mapped_column(Float)
    unrealized_pnl: Mapped[float] = mapped_column(Float, default=0.0)


class BotLog(Base):
    __tablename__ = "bot_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    level: Mapped[str] = mapped_column(String(12), default="INFO")  # INFO | SIGNAL | TRADE | WARN | ERROR
    message: Mapped[str] = mapped_column(Text)


class CandleCache(Base):
    __tablename__ = "candles_cache"

    symbol: Mapped[str] = mapped_column(String(24), primary_key=True)
    timeframe: Mapped[str] = mapped_column(String(12), primary_key=True)
    open_time: Mapped[int] = mapped_column(Integer, primary_key=True)  # Unix seconds
    open: Mapped[float] = mapped_column(Float)
    high: Mapped[float] = mapped_column(Float)
    low: Mapped[float] = mapped_column(Float)
    close: Mapped[float] = mapped_column(Float)
    volume: Mapped[float] = mapped_column(Float)
