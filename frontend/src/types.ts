export type BotStatus = 'STOPPED' | 'RUNNING' | 'PAUSED';
export type FeedStatus = 'LIVE_BINANCE' | 'SIMULATED' | 'CONNECTING';
export type BotMode = 'paper' | 'testnet' | 'live';
export type DataSource = 'binance' | 'simulated';
export type StrategyType =
  | 'supertrend_vwap'
  | 'squeeze_breakout'
  | 'trend_pullback'
  | 'ema_cross'
  | 'rsi_reversion'
  | 'bb_breakout';
export type Timeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '4h';

export interface PairOption {
  symbol: string;
  name: string;
  base_price: number;
}

export interface BotConfig {
  symbol: string;
  timeframe: Timeframe;
  mode: BotMode;
  data_source: DataSource;
  strategy: StrategyType;
  ema_fast: number;
  ema_slow: number;
  rsi_period: number;
  rsi_oversold: number;
  rsi_overbought: number;
  bb_period: number;
  bb_std: number;
  supertrend_period: number;
  supertrend_mult: number;
  adx_period: number;
  adx_threshold: number;
  volume_mult: number;
  initial_capital: number;
  paper_cash: number;
  trade_amount_usdt: number;
  leverage: number;
  allow_short: boolean;
  stop_loss_pct: number;
  take_profit_pct: number;
  trailing_stop_pct: number;
  use_atr_sl_tp: boolean;
  atr_sl_mult: number;
  atr_tp_mult: number;
  use_ema200_filter: boolean;
  cooldown_candles: number;
  use_exchange_oco: boolean;
  max_session_loss_pct: number;
  fee_pct: number;
  session_duration_minutes: number;
  auto_close_on_session_end: boolean;
  poll_interval_seconds: number;
}

export interface Trade {
  id: number;
  symbol: string;
  side: string;
  mode: string;
  strategy: string;
  status: 'OPEN' | 'CLOSED';
  leverage: number;
  margin_usdt: number;
  quantity: number;
  entry_price: number;
  exit_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  liquidation_price: number | null;
  exchange_oco_id: number | null;
  fees_usdt: number;
  pnl_usdt: number;
  pnl_pct: number;
  reason: string;
  opened_at: string;
  closed_at: string | null;
}

export interface BotLog {
  id: number;
  timestamp: string;
  level: 'INFO' | 'SIGNAL' | 'TRADE' | 'WARN' | 'ERROR';
  message: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

export interface ColoredLinePoint {
  time: number;
  value: number;
  color?: string;
}

export interface IndicatorSeries {
  ema_fast: LinePoint[];
  ema_slow: LinePoint[];
  ema_trend: LinePoint[];
  ema_200: LinePoint[];
  bb_upper: LinePoint[];
  bb_mid: LinePoint[];
  bb_lower: LinePoint[];
  vwap: LinePoint[];
  supertrend: ColoredLinePoint[];
  rsi_last: number | null;
  adx_last: number | null;
  atr_last: number | null;
  vwap_last: number | null;
  ema_200_last: number | null;
}

export interface Metrics {
  equity_usdt: number;
  cash_usdt: number;
  position_value_usdt: number;
  realized_pnl_usdt: number;
  unrealized_pnl_usdt: number;
  session_pnl_usdt: number;
  session_pnl_pct: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  profit_factor: number;
}

export interface BotState {
  status: BotStatus;
  feed_status: FeedStatus;
  last_price: number | null;
  price_change_24h_pct: number | null;
  last_signal: string;
  last_signal_reason: string;
  session_started_at: string | null;
  session_remaining_seconds: number | null;
  api_keys_configured: boolean;
  config: BotConfig;
  open_position: Trade | null;
  metrics: Metrics;
  indicators: IndicatorSeries;
}

export interface SnapshotMessage {
  type: 'snapshot';
  state: BotState;
  candles: Candle[];
  trades: Trade[];
  logs: BotLog[];
}

export interface BacktestTradeItem {
  side: string;
  leverage: number;
  entry_time: number;
  exit_time: number;
  entry_price: number;
  exit_price: number;
  pnl_usdt: number;
  pnl_pct: number;
  reason: string;
}

export interface BacktestResult {
  symbol: string;
  timeframe: string;
  strategy: string;
  leverage: number;
  allow_short: boolean;
  candles_tested: number;
  days_covered: number;
  cache_used: boolean;
  initial_capital: number;
  final_equity: number;
  total_return_pct: number;
  buy_and_hold_pct: number;
  alpha_vs_bh_pct: number;
  total_trades: number;
  win_rate_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  fees_paid_usdt: number;
  equity_curve: LinePoint[];
  trades: BacktestTradeItem[];
}

export interface BacktestScanItem {
  symbol: string;
  name: string;
  timeframe: string;
  strategy: string;
  candles_tested: number;
  days_covered: number;
  cache_used: boolean;
  total_return_pct: number;
  buy_and_hold_pct: number;
  alpha_vs_bh_pct: number;
  final_equity: number;
  total_trades: number;
  win_rate_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  fees_paid_usdt: number;
  above_ema200: boolean | null;
  adx_last: number | null;
}

export interface ExchangeBalanceItem {
  asset: string;
  free: number;
  locked: number;
}

export interface ExchangeOrderItem {
  order_id: number;
  symbol: string;
  side: string;
  order_type: string;
  status: string;
  executed_qty: number;
  quote_qty: number;
  avg_price: number;
  time: number;
}

export interface ExchangeAccountOverview {
  connected: boolean;
  endpoint: string;
  mode: string;
  can_trade: boolean;
  account_type: string | null;
  balances: ExchangeBalanceItem[];
  recent_orders: ExchangeOrderItem[];
  error: string | null;
}
