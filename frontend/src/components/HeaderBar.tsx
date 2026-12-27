import { useState } from 'react';
import {
  Activity,
  Clock,
  Landmark,
  OctagonAlert,
  Pause,
  Play,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BotState, PairOption } from '../types';

interface HeaderBarProps {
  state: BotState;
  pairs: PairOption[];
  wsConnected: boolean;
  busy: boolean;
  onChangePair: (symbol: string) => void;
  onStart: () => void;
  onPause: () => void;
  onStop: () => void;
  onRequestKillSwitch: () => void;
  onOpenExchangeAccount: () => void;
}

function formatCountdown(seconds: number | null, configuredMinutes: number): string {
  if (seconds !== null) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  if (configuredMinutes <= 0) return 'Sin límite';
  if (configuredMinutes >= 60 && configuredMinutes % 60 === 0) {
    return `Sesión ${configuredMinutes / 60}h`;
  }
  return `Sesión ${configuredMinutes}m`;
}

function formatPrice(value: number | null): string {
  if (value === null) return '—';
  if (value >= 1000) return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (value >= 1) return `$${value.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 6 })}`;
}

export function HeaderBar({
  state,
  pairs,
  wsConnected,
  busy,
  onChangePair,
  onStart,
  onPause,
  onStop,
  onRequestKillSwitch,
  onOpenExchangeAccount,
}: HeaderBarProps) {
  const [customPair, setCustomPair] = useState('');
  const [showCustom, setShowCustom] = useState(false);

  const change24h = state.price_change_24h_pct;
  const statusBadgeClass =
    state.status === 'RUNNING'
      ? 'badge-bull'
      : state.status === 'PAUSED'
        ? 'badge-warn'
        : 'badge-neutral';

  const statusLabel =
    state.status === 'RUNNING'
      ? 'OPERANDO'
      : state.status === 'PAUSED'
        ? 'PAUSADO'
        : 'DETENIDO';

  const knownSymbols = pairs.map((p) => p.symbol);
  const currentSymbolInList = knownSymbols.includes(state.config.symbol);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPair.trim()) return;
    onChangePair(customPair.trim());
    setCustomPair('');
    setShowCustom(false);
  };

  return (
    <header className="panel header-bar">
      <div className="header-left">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <Activity size={18} />
          </div>
          <span>CryptoBot Desk</span>
        </div>

        <div className="pair-switcher">
          <select
            aria-label="Seleccionar par de criptomoneda"
            className="select mono"
            value={state.config.symbol}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value === '__custom__') {
                setShowCustom(true);
              } else {
                setShowCustom(false);
                onChangePair(e.target.value);
              }
            }}
          >
            {!currentSymbolInList && (
              <option value={state.config.symbol}>{state.config.symbol}</option>
            )}
            {pairs.map((p) => (
              <option key={p.symbol} value={p.symbol}>
                {p.symbol} — {p.name}
              </option>
            ))}
            <option value="__custom__">+ Otro par (custom)...</option>
          </select>

          {showCustom && (
            <form onSubmit={handleApplyCustom} style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="input mono"
                style={{ width: 120 }}
                placeholder="Ej: PEPE/USDT"
                value={customPair}
                onChange={(e) => setCustomPair(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
                Usar
              </button>
            </form>
          )}
        </div>

        <div className="price-block">
          <span className="price-main mono">{formatPrice(state.last_price)}</span>
          {change24h !== null && (
            <span className={`badge mono ${change24h >= 0 ? 'badge-bull' : 'badge-bear'}`}>
              {change24h >= 0 ? '+' : ''}
              {change24h.toFixed(2)}% 24h
            </span>
          )}
        </div>
      </div>

      <div className="header-center">
        <span className={`badge ${statusBadgeClass}`}>
          <span className={`status-dot ${state.status === 'RUNNING' ? 'pulse' : ''}`} />
          {statusLabel}
        </span>

        <span className={`badge ${state.config.mode === 'live' ? 'badge-bear' : state.config.mode === 'testnet' ? 'badge-warn' : 'badge-accent'}`}>
          {state.config.mode === 'testnet' ? 'BINANCE DEMO' : state.config.mode.toUpperCase()}
        </span>

        {state.config.mode === 'paper' && (
          <span
            className={`badge mono ${
              state.config.leverage >= 10
                ? 'badge-bear'
                : state.config.leverage > 1
                  ? 'badge-warn'
                  : 'badge-neutral'
            }`}
            title="Apalancamiento activo en margen aislado"
          >
            {state.config.leverage}x {state.config.leverage > 1 ? 'AISLADO' : 'SPOT'}
          </span>
        )}

        <span className="badge badge-neutral mono" title="Temporizador de sesión (1-4h)">
          <Clock size={13} />
          {formatCountdown(state.session_remaining_seconds, state.config.session_duration_minutes)}
        </span>

        <span
          className={`badge ${wsConnected ? 'badge-neutral' : 'badge-bear'}`}
          title="Estado del feed de precios y WebSocket"
        >
          {wsConnected ? <Wifi size={13} /> : <WifiOff size={13} />}
          {state.feed_status === 'LIVE_BINANCE' ? 'Binance Live' : state.feed_status === 'SIMULATED' ? 'Feed Simulado' : 'Conectando'}
        </span>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenExchangeAccount}
          title="Ver saldo real, estado de conexión y últimas órdenes devueltas por Binance"
        >
          <Landmark size={14} />
          Saldo Binance
        </button>

        {state.status !== 'RUNNING' ? (
          <button type="button" className="btn btn-bull" disabled={busy} onClick={onStart}>
            <Play size={15} />
            {state.status === 'PAUSED' ? 'Reanudar' : 'Iniciar'}
          </button>
        ) : (
          <button type="button" className="btn btn-warn" disabled={busy} onClick={onPause}>
            <Pause size={15} />
            Pausar
          </button>
        )}

        <button
          type="button"
          className="btn"
          disabled={busy || state.status === 'STOPPED'}
          onClick={onStop}
        >
          <Square size={14} />
          Detener
        </button>

        <button
          type="button"
          className="btn btn-danger"
          disabled={busy}
          onClick={onRequestKillSwitch}
          title="Cierra cualquier posición abierta y detiene el bot inmediatamente"
        >
          <OctagonAlert size={15} />
          Kill Switch
        </button>
      </div>
    </header>
  );
}
