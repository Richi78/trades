import type {
  BacktestResult,
  BacktestScanItem,
  BotConfig,
  BotLog,
  BotState,
  Candle,
  ExchangeAccountOverview,
  PairOption,
  StrategyType,
  Timeframe,
  Trade,
} from './types';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let detail = `Error HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getPairs: () => request<PairOption[]>('/api/pairs'),
  getState: () => request<BotState>('/api/state'),
  getCandles: () => request<Candle[]>('/api/candles'),
  getTrades: () => request<Trade[]>('/api/trades'),
  getLogs: () => request<BotLog[]>('/api/logs'),

  updateConfig: (patch: Partial<BotConfig>) =>
    request<BotState>('/api/config', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  startBot: () => request<BotState>('/api/bot/start', { method: 'POST' }),
  pauseBot: () => request<BotState>('/api/bot/pause', { method: 'POST' }),
  stopBot: () => request<BotState>('/api/bot/stop', { method: 'POST' }),
  emergencyStop: () => request<BotState>('/api/bot/emergency-stop', { method: 'POST' }),

  manualOrder: (action: 'BUY' | 'SHORT' | 'CLOSE', amount_usdt?: number) =>
    request<BotState>('/api/orders/manual', {
      method: 'POST',
      body: JSON.stringify({ action, amount_usdt }),
    }),

  resetPaper: (initial_capital: number) =>
    request<BotState>('/api/paper/reset', {
      method: 'POST',
      body: JSON.stringify({ initial_capital }),
    }),

  runBacktest: (params: {
    symbol?: string;
    timeframe?: Timeframe;
    strategy?: StrategyType;
    candles_limit?: number;
    days?: number;
  }) =>
    request<BacktestResult>('/api/backtest', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  compareBacktest: (params: {
    symbol?: string;
    timeframe?: Timeframe;
    candles_limit?: number;
    days?: number;
  }) =>
    request<BacktestResult[]>('/api/backtest/compare', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  scanPairsBacktest: (params: {
    timeframe?: Timeframe;
    strategy?: StrategyType;
    candles_limit?: number;
    days?: number;
  }) =>
    request<BacktestScanItem[]>('/api/backtest/scan-pairs', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getExchangeAccount: (symbol?: string) =>
    request<ExchangeAccountOverview>(
      symbol
        ? `/api/exchange/account?symbol=${encodeURIComponent(symbol)}`
        : '/api/exchange/account'
    ),
};

export function getWebSocketUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}
