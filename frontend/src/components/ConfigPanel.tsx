import { useEffect, useState } from 'react';
import { Clock, Flame, RotateCcw, Save, Shield, SlidersHorizontal } from 'lucide-react';
import type { BotConfig, BotMode, DataSource, StrategyType } from '../types';

interface ConfigPanelProps {
  config: BotConfig;
  apiKeysConfigured: boolean;
  busy: boolean;
  onSave: (patch: Partial<BotConfig>) => Promise<void>;
  onRequestResetPaper: () => void;
}

const SESSION_PRESETS = [
  { label: '1 hora', minutes: 60 },
  { label: '2 horas', minutes: 120 },
  { label: '4 horas', minutes: 240 },
  { label: 'Sin límite', minutes: 0 },
];

const LEVERAGE_PRESETS = [1, 2, 3, 5, 10, 20];

export function ConfigPanel({
  config,
  apiKeysConfigured,
  busy,
  onSave,
  onRequestResetPaper,
}: ConfigPanelProps) {
  const [draft, setDraft] = useState<BotConfig>(config);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setDraft(config);
    }
  }, [config, dirty]);

  const updateField = <K extends keyof BotConfig>(key: K, value: BotConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      strategy: draft.strategy,
      mode: draft.mode,
      data_source: draft.data_source,
      ema_fast: Number(draft.ema_fast),
      ema_slow: Number(draft.ema_slow),
      rsi_period: Number(draft.rsi_period),
      rsi_oversold: Number(draft.rsi_oversold),
      rsi_overbought: Number(draft.rsi_overbought),
      bb_period: Number(draft.bb_period),
      bb_std: Number(draft.bb_std),
      supertrend_period: Number(draft.supertrend_period),
      supertrend_mult: Number(draft.supertrend_mult),
      adx_period: Number(draft.adx_period),
      adx_threshold: Number(draft.adx_threshold),
      volume_mult: Number(draft.volume_mult),
      trade_amount_usdt: Number(draft.trade_amount_usdt),
      leverage: Number(draft.leverage),
      allow_short: draft.allow_short,
      stop_loss_pct: Number(draft.stop_loss_pct),
      take_profit_pct: Number(draft.take_profit_pct),
      trailing_stop_pct: Number(draft.trailing_stop_pct),
      use_atr_sl_tp: draft.use_atr_sl_tp,
      atr_sl_mult: Number(draft.atr_sl_mult),
      atr_tp_mult: Number(draft.atr_tp_mult),
      use_ema200_filter: draft.use_ema200_filter,
      cooldown_candles: Number(draft.cooldown_candles),
      use_exchange_oco: draft.use_exchange_oco,
      max_session_loss_pct: Number(draft.max_session_loss_pct),
      fee_pct: Number(draft.fee_pct),
      session_duration_minutes: Number(draft.session_duration_minutes),
      auto_close_on_session_end: draft.auto_close_on_session_end,
      poll_interval_seconds: Number(draft.poll_interval_seconds),
    });
    setDirty(false);
  };

  return (
    <aside className="panel config-panel" aria-label="Configuración del bot">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="config-section">
          <h2 className="section-title">
            <SlidersHorizontal size={14} />
            Estrategia
          </h2>

          <div className="field">
            <label htmlFor="strategy-select">Algoritmo activo</label>
            <select
              id="strategy-select"
              className="select"
              value={draft.strategy}
              onChange={(e) => updateField('strategy', e.target.value as StrategyType)}
            >
              <optgroup label="Estrategias Pro (Recomendadas)">
                <option value="supertrend_vwap">Supertrend + VWAP + ADX</option>
                <option value="squeeze_breakout">Volatility Squeeze Breakout</option>
                <option value="trend_pullback">Pullback Tendencia (EMA50 + RSI)</option>
              </optgroup>
              <optgroup label="Estrategias Clásicas">
                <option value="ema_cross">Cruce de Medias (EMA Crossover)</option>
                <option value="rsi_reversion">Reversión RSI (Sobreventa/Sobrecompra)</option>
                <option value="bb_breakout">Bandas de Bollinger (Rebote)</option>
              </optgroup>
            </select>
          </div>

          {draft.strategy === 'supertrend_vwap' && (
            <>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="st-period">Período Supertrend</label>
                  <input
                    id="st-period"
                    type="number"
                    min={5}
                    max={50}
                    className="input mono"
                    value={draft.supertrend_period}
                    onChange={(e) => updateField('supertrend_period', Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-mult">Multiplicador ATR</label>
                  <input
                    id="st-mult"
                    type="number"
                    min={1}
                    max={6}
                    step="0.1"
                    className="input mono"
                    value={draft.supertrend_mult}
                    onChange={(e) => updateField('supertrend_mult', Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="adx-thresh">Filtro ADX mínimo</label>
                <input
                  id="adx-thresh"
                  type="number"
                  min={10}
                  max={50}
                  step="1"
                  className="input mono"
                  value={draft.adx_threshold}
                  onChange={(e) => updateField('adx_threshold', Number(e.target.value))}
                />
              </div>
            </>
          )}

          {draft.strategy === 'squeeze_breakout' && (
            <>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="sq-bb-period">Período BB</label>
                  <input
                    id="sq-bb-period"
                    type="number"
                    min={5}
                    max={100}
                    className="input mono"
                    value={draft.bb_period}
                    onChange={(e) => updateField('bb_period', Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sq-bb-std">Desviación (σ)</label>
                  <input
                    id="sq-bb-std"
                    type="number"
                    min={0.5}
                    max={4}
                    step="0.1"
                    className="input mono"
                    value={draft.bb_std}
                    onChange={(e) => updateField('bb_std', Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="sq-vol-mult">Multiplicador de Volumen (x)</label>
                <input
                  id="sq-vol-mult"
                  type="number"
                  min={1}
                  max={5}
                  step="0.1"
                  className="input mono"
                  value={draft.volume_mult}
                  onChange={(e) => updateField('volume_mult', Number(e.target.value))}
                />
              </div>
            </>
          )}

          {draft.strategy === 'trend_pullback' && (
            <div className="field-grid">
              <div className="field">
                <label htmlFor="pb-ema">EMA Pullback</label>
                <input
                  id="pb-ema"
                  type="number"
                  min={5}
                  max={200}
                  className="input mono"
                  value={draft.ema_slow}
                  onChange={(e) => updateField('ema_slow', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="pb-rsi">Período RSI</label>
                <input
                  id="pb-rsi"
                  type="number"
                  min={3}
                  max={50}
                  className="input mono"
                  value={draft.rsi_period}
                  onChange={(e) => updateField('rsi_period', Number(e.target.value))}
                />
              </div>
            </div>
          )}

          {draft.strategy === 'ema_cross' && (
            <div className="field-grid">
              <div className="field">
                <label htmlFor="ema-fast">EMA Rápida</label>
                <input
                  id="ema-fast"
                  type="number"
                  min={2}
                  max={100}
                  className="input mono"
                  value={draft.ema_fast}
                  onChange={(e) => updateField('ema_fast', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="ema-slow">EMA Lenta</label>
                <input
                  id="ema-slow"
                  type="number"
                  min={5}
                  max={200}
                  className="input mono"
                  value={draft.ema_slow}
                  onChange={(e) => updateField('ema_slow', Number(e.target.value))}
                />
              </div>
            </div>
          )}

          {draft.strategy === 'rsi_reversion' && (
            <>
              <div className="field">
                <label htmlFor="rsi-period">Período RSI</label>
                <input
                  id="rsi-period"
                  type="number"
                  min={3}
                  max={50}
                  className="input mono"
                  value={draft.rsi_period}
                  onChange={(e) => updateField('rsi_period', Number(e.target.value))}
                />
              </div>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="rsi-low">Sobreventa (Compra)</label>
                  <input
                    id="rsi-low"
                    type="number"
                    min={5}
                    max={49}
                    step="1"
                    className="input mono"
                    value={draft.rsi_oversold}
                    onChange={(e) => updateField('rsi_oversold', Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="rsi-high">Sobrecompra (Venta)</label>
                  <input
                    id="rsi-high"
                    type="number"
                    min={51}
                    max={95}
                    step="1"
                    className="input mono"
                    value={draft.rsi_overbought}
                    onChange={(e) => updateField('rsi_overbought', Number(e.target.value))}
                  />
                </div>
              </div>
            </>
          )}

          {draft.strategy === 'bb_breakout' && (
            <div className="field-grid">
              <div className="field">
                <label htmlFor="bb-period">Período BB</label>
                <input
                  id="bb-period"
                  type="number"
                  min={5}
                  max={100}
                  className="input mono"
                  value={draft.bb_period}
                  onChange={(e) => updateField('bb_period', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="bb-std">Desviación (σ)</label>
                <input
                  id="bb-std"
                  type="number"
                  min={0.5}
                  max={4}
                  step="0.1"
                  className="input mono"
                  value={draft.bb_std}
                  onChange={(e) => updateField('bb_std', Number(e.target.value))}
                />
              </div>
            </div>
          )}
        </div>

        {draft.mode === 'paper' && (
          <div className="config-section">
            <h2 className="section-title">
              <Flame size={14} />
              Apalancamiento (Margen Aislado)
            </h2>

            <div className="lev-preset-row" role="group" aria-label="Apalancamiento rápido">
              {LEVERAGE_PRESETS.map((lev) => (
                <button
                  key={lev}
                  type="button"
                  className={`preset-btn mono ${draft.leverage === lev ? 'active' : ''}`}
                  onClick={() => updateField('leverage', lev)}
                >
                  {lev}x
                </button>
              ))}
            </div>

            <div className="field">
              <label htmlFor="lev-slider" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Multiplicador</span>
                <strong className="mono" style={{ color: draft.leverage >= 10 ? '#fb7185' : draft.leverage > 1 ? '#fbbf24' : 'var(--text-primary)' }}>
                  {draft.leverage}x {draft.leverage === 1 ? '(Spot)' : '(Aislado)'}
                </strong>
              </label>
              <input
                id="lev-slider"
                type="range"
                min={1}
                max={20}
                step={1}
                value={draft.leverage}
                onChange={(e) => updateField('leverage', Number(e.target.value))}
              />
            </div>

            <div className={`lev-summary mono ${draft.leverage >= 10 ? 'lev-high' : ''}`}>
              <div>
                Exposición por trade:{' '}
                <strong>${(Number(draft.trade_amount_usdt) * Number(draft.leverage)).toLocaleString('en-US', { maximumFractionDigits: 0 })} USDT</strong>
              </div>
              {draft.leverage > 1 ? (
                <div>
                  Liquidación aprox.:{' '}
                  <strong>~{Math.max(0.5, 100 / draft.leverage - 0.5).toFixed(1)}%</strong> contra entrada
                </div>
              ) : (
                <div>Sin riesgo de liquidación (1x Spot)</div>
              )}
              {draft.leverage > 1 && !draft.use_atr_sl_tp && draft.stop_loss_pct >= 100 / draft.leverage - 0.5 && (
                <div className="text-bear" style={{ marginTop: 4 }}>
                  ⚠ Tu Stop Loss ({draft.stop_loss_pct}%) es mayor que la distancia a liquidación: bajalo para proteger el margen.
                </div>
              )}
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.allow_short}
                onChange={(e) => updateField('allow_short', e.target.checked)}
              />
              <span>Permitir posiciones SHORT en señales de venta</span>
            </label>
          </div>
        )}

        <div className="config-section">
          <h2 className="section-title">
            <Shield size={14} />
            Capital y Gestión de Riesgo
          </h2>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="trade-amt">
                {draft.mode === 'paper' ? 'Margen por Trade (USDT)' : 'Monto por Trade (USDT)'}
              </label>
              <input
                id="trade-amt"
                type="number"
                min={5}
                step="5"
                className="input mono"
                value={draft.trade_amount_usdt}
                onChange={(e) => updateField('trade_amount_usdt', Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="fee-pct">Comisión (%)</label>
              <input
                id="fee-pct"
                type="number"
                min={0}
                max={2}
                step="0.01"
                className="input mono"
                value={draft.fee_pct}
                onChange={(e) => updateField('fee_pct', Number(e.target.value))}
              />
            </div>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={draft.use_atr_sl_tp}
              onChange={(e) => updateField('use_atr_sl_tp', e.target.checked)}
            />
            <span>SL / TP dinámicos por ATR (volatilidad real)</span>
          </label>

          {draft.use_atr_sl_tp ? (
            <div className="field-grid">
              <div className="field">
                <label htmlFor="atr-sl">SL (× ATR)</label>
                <input
                  id="atr-sl"
                  type="number"
                  min={0.5}
                  max={8}
                  step="0.1"
                  className="input mono"
                  value={draft.atr_sl_mult}
                  onChange={(e) => updateField('atr_sl_mult', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="atr-tp">TP (× ATR)</label>
                <input
                  id="atr-tp"
                  type="number"
                  min={0.5}
                  max={15}
                  step="0.1"
                  className="input mono"
                  value={draft.atr_tp_mult}
                  onChange={(e) => updateField('atr_tp_mult', Number(e.target.value))}
                />
              </div>
            </div>
          ) : (
            <div className="field-grid">
              <div className="field">
                <label htmlFor="sl-pct">Stop Loss (%)</label>
                <input
                  id="sl-pct"
                  type="number"
                  min={0.1}
                  max={50}
                  step="0.1"
                  className="input mono"
                  value={draft.stop_loss_pct}
                  onChange={(e) => updateField('stop_loss_pct', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="tp-pct">Take Profit (%)</label>
                <input
                  id="tp-pct"
                  type="number"
                  min={0.1}
                  max={100}
                  step="0.1"
                  className="input mono"
                  value={draft.take_profit_pct}
                  onChange={(e) => updateField('take_profit_pct', Number(e.target.value))}
                />
              </div>
            </div>
          )}

          <div className="field-grid">
            <div className="field">
              <label htmlFor="trailing-sl">Trailing Stop (%)</label>
              <input
                id="trailing-sl"
                type="number"
                min={0}
                max={25}
                step="0.1"
                className="input mono"
                value={draft.trailing_stop_pct}
                onChange={(e) => updateField('trailing_stop_pct', Number(e.target.value))}
                title="0 = desactivado. Sube/baja el SL automáticamente cuando el precio avanza a favor."
              />
            </div>
            <div className="field">
              <label htmlFor="cooldown-candles">Cooldown post-SL (velas)</label>
              <input
                id="cooldown-candles"
                type="number"
                min={0}
                max={20}
                step="1"
                className="input mono"
                value={draft.cooldown_candles}
                onChange={(e) => updateField('cooldown_candles', Number(e.target.value))}
                title="Velas de espera después de un Stop Loss antes de volver a entrar."
              />
            </div>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={draft.use_ema200_filter}
              onChange={(e) => updateField('use_ema200_filter', e.target.checked)}
            />
            <span>Filtro tendencia macro (EMA 200)</span>
          </label>

          {draft.mode !== 'paper' && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.use_exchange_oco}
                onChange={(e) => updateField('use_exchange_oco', e.target.checked)}
              />
              <span>Proteger SL/TP en servidor de Binance (OCO)</span>
            </label>
          )}

          <div className="field">
            <label htmlFor="max-loss">Límite pérdida de sesión (%)</label>
            <input
              id="max-loss"
              type="number"
              min={0.5}
              max={50}
              step="0.5"
              className="input mono"
              value={draft.max_session_loss_pct}
              onChange={(e) => updateField('max_session_loss_pct', Number(e.target.value))}
            />
          </div>
        </div>

        <div className="config-section">
          <h2 className="section-title">
            <Clock size={14} />
            Sesión Local (1–4 horas)
          </h2>

          <div className="preset-row" role="group" aria-label="Duración de sesión">
            {SESSION_PRESETS.map((p) => (
              <button
                key={p.minutes}
                type="button"
                className={`preset-btn ${draft.session_duration_minutes === p.minutes ? 'active' : ''}`}
                onClick={() => updateField('session_duration_minutes', p.minutes)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={draft.auto_close_on_session_end}
              onChange={(e) => updateField('auto_close_on_session_end', e.target.checked)}
            />
            <span>Cerrar posición abierta al terminar el tiempo</span>
          </label>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="mode-select">Modo ejecución</label>
              <select
                id="mode-select"
                className="select"
                value={draft.mode}
                onChange={(e) => {
                  const nextMode = e.target.value as BotMode;
                  setDraft((prev) => ({
                    ...prev,
                    mode: nextMode,
                    ...(nextMode !== 'paper' ? { leverage: 1, allow_short: false } : {}),
                  }));
                  setDirty(true);
                }}
              >
                <option value="paper">Paper (Simulado)</option>
                <option value="testnet" disabled={!apiKeysConfigured}>
                  Binance Demo / Testnet {!apiKeysConfigured ? '(sin keys)' : ''}
                </option>
                <option value="live" disabled={!apiKeysConfigured}>
                  Binance LIVE {!apiKeysConfigured ? '(sin keys)' : ''}
                </option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="source-select">Fuente precios</label>
              <select
                id="source-select"
                className="select"
                value={draft.data_source}
                onChange={(e) => updateField('data_source', e.target.value as DataSource)}
              >
                <option value="binance">Binance Real</option>
                <option value="simulated">Simulado local</option>
              </select>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !dirty}
          >
            <Save size={15} />
            {dirty ? 'Aplicar configuración' : 'Configuración sincronizada'}
          </button>

          {config.mode === 'paper' && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={onRequestResetPaper}
            >
              <RotateCcw size={14} />
              Reiniciar cuenta Paper (elegir capital)
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
