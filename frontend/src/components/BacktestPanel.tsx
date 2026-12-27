import { useState } from 'react';
import { ArrowRightLeft, FlaskConical, Radar } from 'lucide-react';
import type { BacktestResult, BacktestScanItem, BotConfig, StrategyType, Timeframe } from '../types';

const STRATEGY_LABELS: Record<string, string> = {
  supertrend_vwap: 'Supertrend + VWAP + ADX',
  squeeze_breakout: 'Volatility Squeeze Breakout',
  trend_pullback: 'Pullback Tendencia (EMA50)',
  ema_cross: 'Cruce de Medias (EMA)',
  rsi_reversion: 'Reversión RSI',
  bb_breakout: 'Bandas de Bollinger',
};

const TF_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
};

type RangeOption = '300c' | '3d' | '7d' | '15d' | '30d';

export interface BacktestRunParams {
  candles_limit?: number;
  days?: number;
}

interface BacktestPanelProps {
  config: BotConfig;
  result: BacktestResult | null;
  compareResults: BacktestResult[] | null;
  scanResults: BacktestScanItem[] | null;
  loading: boolean;
  compareLoading: boolean;
  scanLoading: boolean;
  onRun: (params: BacktestRunParams) => Promise<void>;
  onCompare: (params: BacktestRunParams) => Promise<void>;
  onScanPairs: (params: BacktestRunParams) => Promise<void>;
  onApplyStrategy: (strategy: StrategyType) => void;
  onSelectPair: (symbol: string) => void;
}

function estimateCandles(tf: Timeframe, days: number): number {
  const step = TF_SECONDS[tf] ?? 300;
  return Math.min(10000, Math.max(120, Math.floor((days * 86400) / step)));
}

function toParams(range: RangeOption): BacktestRunParams {
  if (range === '300c') return { candles_limit: 300 };
  if (range === '3d') return { days: 3 };
  if (range === '15d') return { days: 15 };
  if (range === '30d') return { days: 30 };
  return { days: 7 };
}

function fmtSignedPct(val: number): string {
  return `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
}

export function BacktestPanel({
  config,
  result,
  compareResults,
  scanResults,
  loading,
  compareLoading,
  scanLoading,
  onRun,
  onCompare,
  onScanPairs,
  onApplyStrategy,
  onSelectPair,
}: BacktestPanelProps) {
  const [range, setRange] = useState<RangeOption>('7d');
  const anyLoading = loading || compareLoading || scanLoading;

  const renderEquitySvg = (bt: BacktestResult) => {
    const pts = bt.equity_curve;
    if (pts.length < 2) return null;
    const width = 640;
    const height = 110;
    const values = pts.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const rangeVal = max - min || 1;
    const path = pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * width;
        const y = height - 8 - ((p.value - min) / rangeVal) * (height - 16);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const stroke = bt.total_return_pct >= 0 ? '#10b981' : '#f43f5e';

    return (
      <div className="bt-svg-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 6 }}>
          <span>
            Curva de capital — {STRATEGY_LABELS[bt.strategy] ?? bt.strategy} ({bt.candles_tested.toLocaleString()} velas · ~{bt.days_covered} días)
          </span>
          <span className="mono">
            Min ${min.toFixed(2)} · Max ${max.toFixed(2)}
          </span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="110" role="img" aria-label="Curva de capital del backtest">
          <path d={path} fill="none" stroke={stroke} strokeWidth="2.2" />
        </svg>
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Simulá <strong style={{ color: 'var(--text-primary)' }}>{STRATEGY_LABELS[config.strategy] ?? config.strategy}</strong> en{' '}
          <strong className="mono" style={{ color: 'var(--text-primary)' }}>{config.symbol}</strong> ({config.timeframe} ·{' '}
          {config.mode === 'paper' ? (
            <>
              <strong className="mono" style={{ color: config.leverage > 1 ? '#fbbf24' : 'var(--text-primary)' }}>{config.leverage}x</strong>{' '}
              {config.allow_short ? 'Long/Short' : 'Long'}
            </>
          ) : (
            <strong style={{ color: 'var(--text-primary)' }}>Spot</strong>
          )}
          {config.use_atr_sl_tp ? ` · ATR ${config.atr_sl_mult}x/${config.atr_tp_mult}x` : ''}
          {config.use_ema200_filter ? ' · EMA200' : ''}
          {config.cooldown_candles > 0 ? ` · CD ${config.cooldown_candles}v` : ''}) con caché SQLite, comisiones y slippage.
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            aria-label="Rango histórico para backtest"
            className="select mono"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeOption)}
          >
            <option value="300c">Rápido (300 velas)</option>
            <option value="3d">3 días (~{estimateCandles(config.timeframe, 3).toLocaleString()} velas)</option>
            <option value="7d">7 días (~{estimateCandles(config.timeframe, 7).toLocaleString()} velas)</option>
            <option value="15d">15 días (~{estimateCandles(config.timeframe, 15).toLocaleString()} velas)</option>
            <option value="30d">30 días (~{estimateCandles(config.timeframe, 30).toLocaleString()} velas)</option>
          </select>

          <button
            type="button"
            className="btn"
            disabled={anyLoading}
            onClick={() => void onScanPairs(toParams(range))}
            title="Prueba la estrategia activa en los 10 pares principales para ver cuáles rinden mejor"
          >
            <Radar size={15} />
            {scanLoading ? 'Escaneando...' : 'Escanear 10 monedas'}
          </button>

          <button
            type="button"
            className="btn"
            disabled={anyLoading}
            onClick={() => void onCompare(toParams(range))}
          >
            <ArrowRightLeft size={15} />
            {compareLoading ? 'Comparando...' : 'Comparar las 6 estrategias'}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={anyLoading}
            onClick={() => void onRun(toParams(range))}
          >
            <FlaskConical size={15} />
            {loading ? 'Simulando...' : 'Correr Backtest'}
          </button>
        </div>
      </div>

      {scanResults && scanResults.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Escáner Multi-Par ({STRATEGY_LABELS[scanResults[0].strategy] ?? scanResults[0].strategy} · {scanResults[0].timeframe})
            </span>
            <span className="badge badge-neutral mono">
              {scanResults[0].candles_tested.toLocaleString()} velas · ~{scanResults[0].days_covered} días
            </span>
            <span className="badge badge-bull mono">
              {scanResults.filter((r) => r.total_return_pct > 0).length} / {scanResults.length} en positivo
            </span>
          </div>
          <div tabIndex={0} role="region" aria-label="Escáner multi-par" className="table-wrapper">
            <table className="data-table">
              <caption>Resultados de la estrategia activa en las 10 monedas principales</caption>
              <thead>
                <tr>
                  <th scope="col">Moneda</th>
                  <th scope="col">Régimen actual</th>
                  <th scope="col">Retorno Bot</th>
                  <th scope="col">Buy &amp; Hold</th>
                  <th scope="col">vs B&amp;H</th>
                  <th scope="col">Ops / WR</th>
                  <th scope="col">PF</th>
                  <th scope="col">Max DD</th>
                  <th scope="col">Comisiones</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {scanResults.map((row, idx) => (
                  <tr key={row.symbol}>
                    <th scope="row" className="mono">
                      {idx === 0 ? '★ ' : ''}
                      {row.symbol}
                    </th>
                    <td data-label="Régimen" className="mono" style={{ fontSize: '0.76rem' }}>
                      {row.above_ema200 !== null ? (
                        <span className={`badge ${row.above_ema200 ? 'badge-bull' : 'badge-bear'}`} style={{ marginRight: 5, padding: '1px 6px' }}>
                          {row.above_ema200 ? '↑ EMA200' : '↓ EMA200'}
                        </span>
                      ) : null}
                      {row.adx_last !== null ? <span>ADX {row.adx_last.toFixed(0)}</span> : '—'}
                    </td>
                    <td data-label="Retorno Bot" className={`mono ${row.total_return_pct >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {fmtSignedPct(row.total_return_pct)}
                    </td>
                    <td data-label="Buy & Hold" className={`mono ${row.buy_and_hold_pct >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {fmtSignedPct(row.buy_and_hold_pct)}
                    </td>
                    <td data-label="vs B&H" className={`mono ${row.alpha_vs_bh_pct >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {fmtSignedPct(row.alpha_vs_bh_pct)}
                    </td>
                    <td data-label="Ops / WR" className="mono">
                      {row.total_trades} ({row.win_rate_pct.toFixed(0)}%)
                    </td>
                    <td data-label="PF" className="mono">{row.profit_factor.toFixed(2)}</td>
                    <td data-label="Max DD" className="mono text-warn">-{row.max_drawdown_pct.toFixed(2)}%</td>
                    <td data-label="Comisiones" className="mono">${row.fees_paid_usdt.toFixed(2)}</td>
                    <td data-label="Acción">
                      <button
                        type="button"
                        className={`btn btn-sm ${config.symbol === row.symbol ? '' : 'btn-primary'}`}
                        disabled={config.symbol === row.symbol}
                        onClick={() => onSelectPair(row.symbol)}
                      >
                        {config.symbol === row.symbol ? 'Activa' : 'Operar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {compareResults && compareResults.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Ranking comparativo ({compareResults[0].symbol} · {compareResults[0].timeframe})
            </span>
            <span className="badge badge-neutral mono">
              {compareResults[0].candles_tested.toLocaleString()} velas · ~{compareResults[0].days_covered} días
            </span>
            <span className={`badge mono ${compareResults[0].buy_and_hold_pct >= 0 ? 'badge-bull' : 'badge-bear'}`}>
              B&amp;H: {fmtSignedPct(compareResults[0].buy_and_hold_pct)}
            </span>
            {compareResults[0].cache_used && (
              <span className="badge badge-accent">Caché SQLite</span>
            )}
          </div>
          <div tabIndex={0} role="region" aria-label="Comparación de estrategias" className="table-wrapper">
            <table className="data-table">
              <caption>Comparación de rendimiento entre las 6 estrategias</caption>
              <thead>
                <tr>
                  <th scope="col">Estrategia</th>
                  <th scope="col">Retorno %</th>
                  <th scope="col">vs B&amp;H</th>
                  <th scope="col">Capital Final</th>
                  <th scope="col">Ops</th>
                  <th scope="col">Win Rate</th>
                  <th scope="col">PF</th>
                  <th scope="col">Max DD</th>
                  <th scope="col">Comisiones</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {compareResults.map((row, idx) => (
                  <tr key={row.strategy}>
                    <th scope="row">
                      {idx === 0 ? '★ ' : ''}
                      {STRATEGY_LABELS[row.strategy] ?? row.strategy}
                    </th>
                    <td data-label="Retorno" className={`mono ${row.total_return_pct >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {fmtSignedPct(row.total_return_pct)}
                    </td>
                    <td data-label="vs B&H" className={`mono ${row.alpha_vs_bh_pct >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {fmtSignedPct(row.alpha_vs_bh_pct)}
                    </td>
                    <td data-label="Capital Final" className="mono">
                      ${row.final_equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td data-label="Ops" className="mono">{row.total_trades}</td>
                    <td data-label="Win Rate" className="mono">{row.win_rate_pct.toFixed(1)}%</td>
                    <td data-label="PF" className="mono">{row.profit_factor.toFixed(2)}</td>
                    <td data-label="Max DD" className="mono text-warn">-{row.max_drawdown_pct.toFixed(2)}%</td>
                    <td data-label="Comisiones" className="mono">${row.fees_paid_usdt.toFixed(2)}</td>
                    <td data-label="Acción">
                      <button
                        type="button"
                        className={`btn btn-sm ${config.strategy === row.strategy ? '' : 'btn-primary'}`}
                        disabled={config.strategy === row.strategy}
                        onClick={() => onApplyStrategy(row.strategy as StrategyType)}
                      >
                        {config.strategy === row.strategy ? 'Activa' : 'Aplicar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <span className="badge badge-neutral mono">
              {result.candles_tested.toLocaleString()} velas · ~{result.days_covered} días
            </span>
            {result.cache_used && <span className="badge badge-accent">Caché SQLite</span>}
            {result.total_trades < 30 && (
              <span className="badge badge-warn">
                Muestra chica ({result.total_trades} trades): probá 15–30 días para mayor validez estadística
              </span>
            )}
          </div>

          <div className="bt-stats">
            <div className="bt-stat">
              <div className="metric-label">Retorno Total</div>
              <div className={`mono ${result.total_return_pct >= 0 ? 'text-bull' : 'text-bear'}`} style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                {fmtSignedPct(result.total_return_pct)}
              </div>
            </div>
            <div className="bt-stat">
              <div className="metric-label">Buy &amp; Hold / Ventaja</div>
              <div className={`mono ${result.alpha_vs_bh_pct >= 0 ? 'text-bull' : 'text-bear'}`} style={{ fontSize: '1.02rem', fontWeight: 700 }}>
                B&amp;H {fmtSignedPct(result.buy_and_hold_pct)}
              </div>
              <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                Alpha: {fmtSignedPct(result.alpha_vs_bh_pct)}
              </div>
            </div>
            <div className="bt-stat">
              <div className="metric-label">Capital Final</div>
              <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                ${result.final_equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div className="bt-stat">
              <div className="metric-label">Operaciones / Win Rate</div>
              <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                {result.total_trades} ({result.win_rate_pct.toFixed(1)}%)
              </div>
            </div>
            <div className="bt-stat">
              <div className="metric-label">Max Drawdown</div>
              <div className="mono text-warn" style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                -{result.max_drawdown_pct.toFixed(2)}%
              </div>
            </div>
            <div className="bt-stat">
              <div className="metric-label">Comisiones</div>
              <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                ${result.fees_paid_usdt.toFixed(2)}
              </div>
            </div>
          </div>

          {renderEquitySvg(result)}
        </>
      )}
    </div>
  );
}
