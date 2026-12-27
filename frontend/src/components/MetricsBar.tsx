import { ShieldAlert, TrendingUp, Wallet, Target, BarChart3 } from 'lucide-react';
import type { BotState } from '../types';

interface MetricsBarProps {
  state: BotState;
  busy: boolean;
  onQuickClosePosition: () => void;
}

export function MetricsBar({ state, busy, onQuickClosePosition }: MetricsBarProps) {
  const { metrics, open_position: pos } = state;
  const pnlPositive = metrics.session_pnl_usdt >= 0;
  const unrealizedPositive = metrics.unrealized_pnl_usdt >= 0;

  return (
    <section className="metrics-grid" aria-label="Resumen de rendimiento">
      <div className="panel metric-card">
        <div className="metric-label">
          <span>
            {state.config.mode === 'testnet'
              ? 'Saldo Binance Demo'
              : state.config.mode === 'live'
                ? 'Saldo Binance LIVE'
                : 'Capital Paper (SQLite)'}
          </span>
          <Wallet size={14} />
        </div>
        <div className="metric-value mono">
          ${metrics.equity_usdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
        <div className="metric-sub mono">
          Efectivo libre: ${metrics.cash_usdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
      </div>

      <div className="panel metric-card">
        <div className="metric-label">
          <span>PnL de Sesión</span>
          <TrendingUp size={14} />
        </div>
        <div className={`metric-value mono ${pnlPositive ? 'text-bull' : 'text-bear'}`}>
          {pnlPositive ? '+' : ''}
          ${metrics.session_pnl_usdt.toFixed(2)} ({pnlPositive ? '+' : ''}
          {metrics.session_pnl_pct.toFixed(2)}%)
        </div>
        <div className="metric-sub mono">
          Realizado: {metrics.realized_pnl_usdt >= 0 ? '+' : ''}${metrics.realized_pnl_usdt.toFixed(2)}
        </div>
      </div>

      <div className="panel metric-card">
        <div className="metric-label">
          <span>Posición Abierta</span>
          {pos ? (
            <span className={`badge mono ${pos.side === 'SHORT' ? 'badge-bear' : 'badge-bull'}`} style={{ padding: '1px 7px', fontSize: '0.68rem' }}>
              {state.config.mode === 'paper' ? `${pos.side} ${pos.leverage}x` : 'SPOT'}
            </span>
          ) : (
            <Target size={14} />
          )}
        </div>
        {pos ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className={`metric-value mono ${unrealizedPositive ? 'text-bull' : 'text-bear'}`}>
                {unrealizedPositive ? '+' : ''}${metrics.unrealized_pnl_usdt.toFixed(2)}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={busy}
                onClick={onQuickClosePosition}
              >
                Cerrar
              </button>
            </div>
            <div className="metric-sub mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>
                {pos.symbol} @ ${pos.entry_price.toFixed(2)}
                {pos.liquidation_price ? ` · Liq $${pos.liquidation_price.toFixed(2)}` : ''}
              </span>
              {pos.exchange_oco_id && (
                <span className="badge badge-bull mono" style={{ padding: '1px 6px', fontSize: '0.67rem' }} title="Stop Loss y Take Profit colocados en el servidor de Binance">
                  OCO #{pos.exchange_oco_id}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="metric-value" style={{ color: 'var(--text-muted)' }}>
              Sin posición
            </div>
            <div className="metric-sub">
              {state.config.mode === 'paper'
                ? `Apalancamiento ${state.config.leverage}x · ${state.config.allow_short ? 'Long / Short' : 'Solo Long'}`
                : 'Spot · Esperando señal de entrada'}
            </div>
          </>
        )}
      </div>

      <div className="panel metric-card">
        <div className="metric-label">
          <span>Win Rate / Trades</span>
          <BarChart3 size={14} />
        </div>
        <div className="metric-value mono">
          {metrics.win_rate_pct.toFixed(1)}%
        </div>
        <div className="metric-sub mono">
          {metrics.total_trades} ops ({metrics.winning_trades}G / {metrics.losing_trades}P) · PF {metrics.profit_factor.toFixed(2)}
        </div>
      </div>

      <div className="panel metric-card">
        <div className="metric-label">
          <span>Riesgo & Drawdown</span>
          <ShieldAlert size={14} />
        </div>
        <div className={`metric-value mono ${metrics.max_drawdown_pct > 3 ? 'text-warn' : ''}`}>
          -{metrics.max_drawdown_pct.toFixed(2)}%
        </div>
        <div className="metric-sub mono">
          Límite sesión: -{state.config.max_session_loss_pct}% · SL {state.config.stop_loss_pct}% / TP {state.config.take_profit_pct}%
        </div>
      </div>
    </section>
  );
}
