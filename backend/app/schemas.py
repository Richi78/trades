from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


StrategyLiteral = Literal[
    "supertrend_vwap",
    "squeeze_breakout",
    "trend_pullback",
    "ema_cross",
    "rsi_reversion",
    "bb_breakout",
]


class BotConfigSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    symbol: str = "BTC/USDT"
    timeframe: str = "1m"
    mode: Literal["paper", "testnet", "live"] = "paper"
    data_source: Literal["binance", "simulated"] = "binance"
    strategy: StrategyLiteral = "supertrend_vwap"

    ema_fast: int = Field(default=9, ge=2, le=100)
    ema_slow: int = Field(default=21, ge=5, le=200)
    rsi_period: int = Field(default=14, ge=3, le=50)
    rsi_oversold: float = Field(default=30.0, ge=5.0, le=49.0)
    rsi_overbought: float = Field(default=70.0, ge=51.0, le=95.0)
    bb_period: int = Field(default=20, ge=5, le=100)
    bb_std: float = Field(default=2.0, ge=0.5, le=4.0)
    supertrend_period: int = Field(default=10, ge=5, le=50)
    supertrend_mult: float = Field(default=3.0, ge=1.0, le=6.0)
    adx_period: int = Field(default=14, ge=5, le=50)
    adx_threshold: float = Field(default=22.0, ge=10.0, le=50.0)
    volume_mult: float = Field(default=1.5, ge=1.0, le=5.0)

    initial_capital: float = Field(default=10000.0, ge=10.0, le=10_000_000.0)
    paper_cash: float = Field(default=10000.0, ge=0.0)
    trade_amount_usdt: float = Field(default=1000.0, ge=5.0, le=1_000_000.0)
    leverage: int = Field(default=1, ge=1, le=20)
    allow_short: bool = False
    stop_loss_pct: float = Field(default=1.5, ge=0.1, le=50.0)
    take_profit_pct: float = Field(default=3.0, ge=0.1, le=100.0)
    trailing_stop_pct: float = Field(default=0.0, ge=0.0, le=25.0)
    use_atr_sl_tp: bool = False
    atr_sl_mult: float = Field(default=1.5, ge=0.5, le=8.0)
    atr_tp_mult: float = Field(default=3.0, ge=0.5, le=15.0)
    use_ema200_filter: bool = False
    cooldown_candles: int = Field(default=0, ge=0, le=20)
    use_exchange_oco: bool = True
    max_session_loss_pct: float = Field(default=5.0, ge=0.5, le=50.0)
    fee_pct: float = Field(default=0.1, ge=0.0, le=2.0)

    session_duration_minutes: int = Field(default=120, ge=0, le=1440)
    auto_close_on_session_end: bool = True
    poll_interval_seconds: int = Field(default=3, ge=1, le=60)


class BotConfigUpdate(BaseModel):
    symbol: str | None = None
    timeframe: Literal["1m", "3m", "5m", "15m", "30m", "1h", "4h"] | None = None
    mode: Literal["paper", "testnet", "live"] | None = None
    data_source: Literal["binance", "simulated"] | None = None
    strategy: StrategyLiteral | None = None

    ema_fast: int | None = Field(default=None, ge=2, le=100)
    ema_slow: int | None = Field(default=None, ge=5, le=200)
    rsi_period: int | None = Field(default=None, ge=3, le=50)
    rsi_oversold: float | None = Field(default=None, ge=5.0, le=49.0)
    rsi_overbought: float | None = Field(default=None, ge=51.0, le=95.0)
    bb_period: int | None = Field(default=None, ge=5, le=100)
    bb_std: float | None = Field(default=None, ge=0.5, le=4.0)
    supertrend_period: int | None = Field(default=None, ge=5, le=50)
    supertrend_mult: float | None = Field(default=None, ge=1.0, le=6.0)
    adx_period: int | None = Field(default=None, ge=5, le=50)
    adx_threshold: float | None = Field(default=None, ge=10.0, le=50.0)
    volume_mult: float | None = Field(default=None, ge=1.0, le=5.0)

    trade_amount_usdt: float | None = Field(default=None, ge=5.0, le=1_000_000.0)
    leverage: int | None = Field(default=None, ge=1, le=20)
    allow_short: bool | None = None
    stop_loss_pct: float | None = Field(default=None, ge=0.1, le=50.0)
    take_profit_pct: float | None = Field(default=None, ge=0.1, le=100.0)
    trailing_stop_pct: float | None = Field(default=None, ge=0.0, le=25.0)
    use_atr_sl_tp: bool | None = None
    atr_sl_mult: float | None = Field(default=None, ge=0.5, le=8.0)
    atr_tp_mult: float | None = Field(default=None, ge=0.5, le=15.0)
    use_ema200_filter: bool | None = None
    cooldown_candles: int | None = Field(default=None, ge=0, le=20)
    use_exchange_oco: bool | None = None
    max_session_loss_pct: float | None = Field(default=None, ge=0.5, le=50.0)
    fee_pct: float | None = Field(default=None, ge=0.0, le=2.0)

    session_duration_minutes: int | None = Field(default=None, ge=0, le=1440)
    auto_close_on_session_end: bool | None = None
    poll_interval_seconds: int | None = Field(default=None, ge=1, le=60)


class TradeSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    symbol: str
    side: str
    mode: str
    strategy: str
    status: str
    leverage: int = 1
    margin_usdt: float = 0.0
    quantity: float
    entry_price: float
    exit_price: float | None = None
    stop_loss: float | None = None
    take_profit: float | None = None
    liquidation_price: float | None = None
    exchange_oco_id: int | None = None
    fees_usdt: float
    pnl_usdt: float
    pnl_pct: float
    reason: str
    opened_at: datetime
    closed_at: datetime | None = None


class BotLogSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    timestamp: datetime
    level: str
    message: str


class CandleSchema(BaseModel):
    time: int  # Unix seconds
    open: float
    high: float
    low: float
    close: float
    volume: float


class IndicatorSeriesSchema(BaseModel):
    ema_fast: list[dict[str, float | int]] = []
    ema_slow: list[dict[str, float | int]] = []
    ema_trend: list[dict[str, float | int]] = []
    ema_200: list[dict[str, float | int]] = []
    bb_upper: list[dict[str, float | int]] = []
    bb_mid: list[dict[str, float | int]] = []
    bb_lower: list[dict[str, float | int]] = []
    vwap: list[dict[str, float | int]] = []
    supertrend: list[dict[str, float | int | str]] = []
    rsi_last: float | None = None
    adx_last: float | None = None
    atr_last: float | None = None
    vwap_last: float | None = None
    ema_200_last: float | None = None


class MetricsSchema(BaseModel):
    equity_usdt: float
    cash_usdt: float
    position_value_usdt: float
    realized_pnl_usdt: float
    unrealized_pnl_usdt: float
    session_pnl_usdt: float
    session_pnl_pct: float
    total_trades: int
    winning_trades: int
    losing_trades: int
    win_rate_pct: float
    max_drawdown_pct: float
    profit_factor: float


class BotStateSchema(BaseModel):
    status: Literal["STOPPED", "RUNNING", "PAUSED"]
    feed_status: Literal["LIVE_BINANCE", "SIMULATED", "CONNECTING"]
    last_price: float | None = None
    price_change_24h_pct: float | None = None
    last_signal: str = "HOLD"
    last_signal_reason: str = "Esperando inicio de sesión"
    session_started_at: datetime | None = None
    session_remaining_seconds: int | None = None
    api_keys_configured: bool = False
    config: BotConfigSchema
    open_position: TradeSchema | None = None
    metrics: MetricsSchema
    indicators: IndicatorSeriesSchema


class ManualOrderRequest(BaseModel):
    action: Literal["BUY", "SHORT", "CLOSE"]
    amount_usdt: float | None = Field(default=None, ge=10.0)


class ResetPaperRequest(BaseModel):
    initial_capital: float = Field(default=10000.0, ge=10.0, le=10_000_000.0)


class BacktestRequest(BaseModel):
    symbol: str | None = None
    timeframe: Literal["1m", "3m", "5m", "15m", "30m", "1h", "4h"] | None = None
    strategy: StrategyLiteral | None = None
    candles_limit: int = Field(default=300, ge=80, le=10000)
    days: float | None = Field(default=None, ge=0.5, le=180.0)


class BacktestCompareRequest(BaseModel):
    symbol: str | None = None
    timeframe: Literal["1m", "3m", "5m", "15m", "30m", "1h", "4h"] | None = None
    candles_limit: int = Field(default=300, ge=80, le=10000)
    days: float | None = Field(default=None, ge=0.5, le=180.0)


class BacktestScanRequest(BaseModel):
    timeframe: Literal["1m", "3m", "5m", "15m", "30m", "1h", "4h"] | None = None
    strategy: StrategyLiteral | None = None
    candles_limit: int = Field(default=300, ge=80, le=10000)
    days: float | None = Field(default=None, ge=0.5, le=180.0)
    symbols: list[str] | None = None


class BacktestScanItem(BaseModel):
    symbol: str
    name: str
    timeframe: str
    strategy: str
    candles_tested: int
    days_covered: float
    cache_used: bool
    total_return_pct: float
    buy_and_hold_pct: float
    alpha_vs_bh_pct: float
    final_equity: float
    total_trades: int
    win_rate_pct: float
    profit_factor: float
    max_drawdown_pct: float
    fees_paid_usdt: float
    above_ema200: bool | None = None
    adx_last: float | None = None


class ExchangeBalanceItem(BaseModel):
    asset: str
    free: float
    locked: float


class ExchangeOrderItem(BaseModel):
    order_id: int
    symbol: str
    side: str
    order_type: str
    status: str
    executed_qty: float
    quote_qty: float
    avg_price: float
    time: int


class ExchangeAccountSchema(BaseModel):
    connected: bool
    endpoint: str
    mode: str
    can_trade: bool = False
    account_type: str | None = None
    balances: list[ExchangeBalanceItem] = []
    recent_orders: list[ExchangeOrderItem] = []
    error: str | None = None


class BacktestTradeItem(BaseModel):
    side: str = "LONG"
    leverage: int = 1
    entry_time: int
    exit_time: int
    entry_price: float
    exit_price: float
    pnl_usdt: float
    pnl_pct: float
    reason: str


class BacktestResultSchema(BaseModel):
    symbol: str
    timeframe: str
    strategy: str
    leverage: int = 1
    allow_short: bool = False
    candles_tested: int
    days_covered: float = 0.0
    cache_used: bool = False
    initial_capital: float
    final_equity: float
    total_return_pct: float
    buy_and_hold_pct: float = 0.0
    alpha_vs_bh_pct: float = 0.0
    total_trades: int
    win_rate_pct: float
    profit_factor: float
    max_drawdown_pct: float
    fees_paid_usdt: float
    equity_curve: list[dict[str, float | int]]
    trades: list[BacktestTradeItem]
