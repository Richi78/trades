import { Clock, ShieldCheck } from 'lucide-react';
import type { BotConfig, BotState } from '../types';

interface ActiveSessionBannerProps {
  state: BotState;
}

function formatCountdown(seconds: number | null, configuredMinutes: number): string {
  if (seconds !== null) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  if (configuredMinutes <= 0) return 'Sin límite';
  return `${configuredMinutes}m`;
}

function describeStrategy(cfg: BotConfig): string {
  switch (cfg.strategy) {
    case 'supertrend_vwap':
      return `Supertrend(${cfg.supertrend_period}, ${cfg.supertrend_mult}) + VWAP · ADX ≥ ${cfg.adx_threshold}`;
    case 'squeeze_breakout':
      return `Squeeze BB(${cfg.bb_period}, ${cfg.bb_std}σ) · Vol ≥ ${cfg.volume_mult}x`;
    case 'trend_pullback':
      return `Pullback EMA50/EMA${cfg.ema_slow} · RSI(${cfg.rsi_period})`;
    case 'ema_cross':
      return `EMA Cross(${cfg.ema_fast}/${cfg.ema_slow})`;
    case 'rsi_reversion':
      return `RSI(${cfg.rsi_period}) ${cfg.rsi_oversold}/${cfg.rsi_overbought}`;
    case 'bb_breakout':
      return `Bollinger(${cfg.bb_period}, ${cfg.bb_std}σ)`;
    default:
      return cfg.strategy;
  }
}

export function ActiveSessionBanner({ state }: ActiveSessionBannerProps) {
  if (state.status === 'STOPPED') return null;

  const { config: cfg, open_position: pos } = state;
  const isRunning = state.status === 'RUNNING';
  const startedLabel = state.session_started_at
    ? new Date(state.session_started_at).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section
      className={`panel session-banner ${isRunning ? 'running' : 'paused'}`}
      aria-label="Configuración de la sesión activa"
    >
      <div className="session-banner-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`badge ${isRunning ? 'badge-bull' : 'badge-warn'}`}>
            <span className={`status-dot ${isRunning ? 'pulse' : ''}`} />
            {isRunning ? 'SESIÓN ACTIVA' : 'SESIÓN PAUSADA'}
          </span>
          {startedLabel && (
            <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Inicio: {startedLabel}
            </span>
          )}
        </div>

        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: 'var(--text-primary)', fontWeight: 600 }}>
          <Clock size={14} />
          Resta: {formatCountdown(state.session_remaining_seconds, cfg.session_duration_minutes)}
        </span>
      </div>

      <div className="session-chips mono">
        <span className="session-chip accent">
          {cfg.symbol} · {cfg.timeframe}
        </span>
        <span className="session-chip">{describeStrategy(cfg)}</span>
        <span className="session-chip">
          Monto: ${cfg.trade_amount_usdt.toLocaleString('en-US')}
          {cfg.mode === 'paper' ? ` · ${cfg.leverage}x ${cfg.allow_short ? 'Long/Short' : 'Long'}` : ' · Spot'}
        </span>
        <span className="session-chip">
          {cfg.use_atr_sl_tp
            ? `SL ${cfg.atr_sl_mult}× ATR · TP ${cfg.atr_tp_mult}× ATR`
            : `SL ${cfg.stop_loss_pct}% · TP ${cfg.take_profit_pct}%`}
        </span>
        {cfg.trailing_stop_pct > 0 && (
          <span className="session-chip">Trailing {cfg.trailing_stop_pct}%</span>
        )}
        {cfg.use_ema200_filter && <span className="session-chip">EMA 200</span>}
        {cfg.cooldown_candles > 0 && (
          <span className="session-chip">Cooldown {cfg.cooldown_candles}v</span>
        )}
        {cfg.mode !== 'paper' && cfg.use_exchange_oco && (
          <span className="session-chip oco">
            <ShieldCheck size={12} /> OCO Binance
          </span>
        )}
        <span className="session-chip muted">Fee {cfg.fee_pct}%</span>
        <span className="session-chip muted">Límite -{cfg.max_session_loss_pct}%</span>
      </div>

      {pos && (
        <div className="session-pos-row mono">
          <span className="badge badge-bull" style={{ padding: '1px 7px', fontSize: '0.68rem' }}>
            {cfg.mode === 'paper' ? `${pos.side} ${pos.leverage}x` : 'POSICIÓN ABIERTA'}
          </span>
          <span>Entrada: <strong>${pos.entry_price.toFixed(4)}</strong></span>
          {pos.stop_loss !== null && (
            <span className="text-bear">SL: <strong>${pos.stop_loss.toFixed(4)}</strong></span>
          )}
          {pos.take_profit !== null && (
            <span className="text-bull">TP: <strong>${pos.take_profit.toFixed(4)}</strong></span>
          )}
          {pos.exchange_oco_id && (
            <span className="badge badge-bull" style={{ padding: '1px 6px', fontSize: '0.67rem' }}>
              OCO #{pos.exchange_oco_id}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
