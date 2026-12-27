import { useEffect, useRef } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { BotState, Candle, Timeframe, Trade } from '../types';

const TIMEFRAMES: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '4h'];

interface CandlestickChartProps {
  state: BotState;
  candles: Candle[];
  trades: Trade[];
  busy: boolean;
  onChangeTimeframe: (tf: Timeframe) => void;
  onManualBuy: () => void;
  onManualShort: () => void;
  onManualClose: () => void;
}

export function CandlestickChart({
  state,
  candles,
  trades,
  busy,
  onChangeTimeframe,
  onManualBuy,
  onManualShort,
  onManualClose,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const emaFastRef = useRef<ISeriesApi<'Line'> | null>(null);
  const emaSlowRef = useRef<ISeriesApi<'Line'> | null>(null);
  const emaTrendRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema200Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapRef = useRef<ISeriesApi<'Line'> | null>(null);
  const supertrendRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0b101b' },
        textColor: '#9aa7bd',
      },
      grid: {
        vertLines: { color: '#162033' },
        horzLines: { color: '#162033' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#1f2a3e',
      },
      timeScale: {
        borderColor: '#1f2a3e',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });

    const emaFast = chart.addLineSeries({
      color: '#22d3ee',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const emaSlow = chart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const emaTrend = chart.addLineSeries({
      color: '#a78bfa',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema200 = chart.addLineSeries({
      color: '#e2e8f0',
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const bbUpper = chart.addLineSeries({
      color: 'rgba(167, 139, 250, 0.7)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const bbLower = chart.addLineSeries({
      color: 'rgba(167, 139, 250, 0.7)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const vwap = chart.addLineSeries({
      color: '#facc15',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const supertrend = chart.addLineSeries({
      color: '#10b981',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    emaFastRef.current = emaFast;
    emaSlowRef.current = emaSlow;
    emaTrendRef.current = emaTrend;
    ema200Ref.current = ema200;
    bbUpperRef.current = bbUpper;
    bbLowerRef.current = bbLower;
    vwapRef.current = vwap;
    supertrendRef.current = supertrend;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        chart.applyOptions({ width, height });
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const emaFast = emaFastRef.current;
    const emaSlow = emaSlowRef.current;
    const emaTrend = emaTrendRef.current;
    const ema200 = ema200Ref.current;
    const bbUpper = bbUpperRef.current;
    const bbLower = bbLowerRef.current;
    const vwap = vwapRef.current;
    const supertrend = supertrendRef.current;
    if (!candleSeries || !emaFast || !emaSlow || !emaTrend || !ema200 || !bbUpper || !bbLower || !vwap || !supertrend) return;

    if (candles.length > 0) {
      candleSeries.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    }

    const strat = state.config.strategy;
    const showST = strat === 'supertrend_vwap';
    const showBB = strat === 'bb_breakout' || strat === 'squeeze_breakout';
    const showPullback = strat === 'trend_pullback';
    const showEmaCross = strat === 'ema_cross' || strat === 'rsi_reversion';

    emaFast.setData(
      showEmaCross
        ? state.indicators.ema_fast.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    emaSlow.setData(
      showEmaCross || showPullback
        ? state.indicators.ema_slow.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    emaTrend.setData(
      showPullback
        ? (state.indicators.ema_trend ?? []).map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    bbUpper.setData(
      showBB
        ? state.indicators.bb_upper.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    bbLower.setData(
      showBB
        ? state.indicators.bb_lower.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    vwap.setData(
      showST
        ? (state.indicators.vwap ?? []).map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );
    supertrend.setData(
      showST
        ? (state.indicators.supertrend ?? []).map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
            color: p.color ?? '#10b981',
          }))
        : []
    );
    ema200.setData(
      state.config.use_ema200_filter
        ? (state.indicators.ema_200 ?? []).map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        : []
    );

    // Draw trade entry/exit markers for the active symbol
    if (candles.length > 0) {
      const minTime = candles[0].time;
      const markers: SeriesMarker<Time>[] = [];
      for (const t of trades) {
        if (t.symbol !== state.config.symbol) continue;
        const openTs = Math.floor(new Date(t.opened_at).getTime() / 1000);
        const isShort = t.side === 'SHORT';
        if (openTs >= minTime) {
          markers.push({
            time: openTs as UTCTimestamp,
            position: isShort ? 'aboveBar' : 'belowBar',
            color: isShort ? '#fb923c' : '#10b981',
            shape: isShort ? 'arrowDown' : 'arrowUp',
            text:
              state.config.mode === 'paper'
                ? `${t.side} ${t.leverage}x $${t.entry_price.toFixed(2)}`
                : `BUY $${t.entry_price.toFixed(2)}`,
          });
        }
        if (t.closed_at && t.exit_price !== null) {
          const closeTs = Math.floor(new Date(t.closed_at).getTime() / 1000);
          if (closeTs >= minTime) {
            markers.push({
              time: closeTs as UTCTimestamp,
              position: isShort ? 'belowBar' : 'aboveBar',
              color: t.pnl_usdt >= 0 ? '#22d3ee' : '#f43f5e',
              shape: isShort ? 'arrowUp' : 'arrowDown',
              text: `CLOSE ${t.pnl_usdt >= 0 ? '+' : ''}$${t.pnl_usdt.toFixed(1)}`,
            });
          }
        }
      }
      markers.sort((a, b) => Number(a.time) - Number(b.time));
      candleSeries.setMarkers(markers);
    }

    // Clear previous entry / SL / TP price lines
    for (const line of priceLinesRef.current) {
      candleSeries.removePriceLine(line);
    }
    priceLinesRef.current = [];

    const pos = state.open_position;
    if (pos && pos.symbol === state.config.symbol) {
      priceLinesRef.current.push(
        candleSeries.createPriceLine({
          price: pos.entry_price,
          color: '#22d3ee',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: state.config.mode === 'paper' ? `${pos.side} ${pos.leverage}x` : 'ENTRADA',
        })
      );
      if (pos.stop_loss) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: pos.stop_loss,
            color: '#f43f5e',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'SL',
          })
        );
      }
      if (pos.take_profit) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: pos.take_profit,
            color: '#10b981',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'TP',
          })
        );
      }
      if (pos.liquidation_price) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: pos.liquidation_price,
            color: '#fb923c',
            lineWidth: 2,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'LIQ',
          })
        );
      }
    }
  }, [candles, state.indicators, state.config.strategy, state.config.symbol, state.config.use_ema200_filter, state.open_position, trades]);

  const signalBadge =
    state.last_signal === 'BUY'
      ? 'badge-bull'
      : state.last_signal === 'SELL'
        ? 'badge-bear'
        : 'badge-neutral';

  return (
    <section className="panel chart-panel" aria-label="Gráfico de velas en tiempo real">
      <div className="chart-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="tf-group" role="group" aria-label="Temporalidad">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                className={`tf-btn mono ${state.config.timeframe === tf ? 'active' : ''}`}
                disabled={busy}
                onClick={() => onChangeTimeframe(tf)}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="legend-row mono">
            {state.config.strategy === 'supertrend_vwap' ? (
              <>
                <span>
                  <span className="legend-dot" style={{ background: '#10b981' }} />
                  Supertrend ({state.config.supertrend_period}, {state.config.supertrend_mult})
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#facc15' }} />
                  VWAP
                </span>
              </>
            ) : state.config.strategy === 'bb_breakout' || state.config.strategy === 'squeeze_breakout' ? (
              <span>
                <span className="legend-dot" style={{ background: '#a78bfa' }} />
                Bollinger ({state.config.bb_period}, {state.config.bb_std}σ)
              </span>
            ) : state.config.strategy === 'trend_pullback' ? (
              <>
                <span>
                  <span className="legend-dot" style={{ background: '#f59e0b' }} />
                  EMA {state.config.ema_slow}
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#a78bfa' }} />
                  EMA 50
                </span>
              </>
            ) : (
              <>
                <span>
                  <span className="legend-dot" style={{ background: '#22d3ee' }} />
                  EMA {state.config.ema_fast}
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#f59e0b' }} />
                  EMA {state.config.ema_slow}
                </span>
              </>
            )}
            {state.indicators.adx_last !== null && (
              <span>ADX: {state.indicators.adx_last.toFixed(1)}</span>
            )}
            {state.indicators.rsi_last !== null && (
              <span>RSI({state.config.rsi_period}): {state.indicators.rsi_last.toFixed(1)}</span>
            )}
            {state.indicators.atr_last !== null && (
              <span>ATR: {state.indicators.atr_last >= 1 ? state.indicators.atr_last.toFixed(2) : state.indicators.atr_last.toFixed(5)}</span>
            )}
            {state.config.use_ema200_filter && (
              <span>
                <span className="legend-dot" style={{ background: '#e2e8f0' }} />
                EMA 200
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-bull"
            disabled={busy || state.open_position !== null}
            onClick={onManualBuy}
            title={
              state.config.mode === 'paper'
                ? `Abrir LONG ${state.config.leverage}x manual`
                : 'Comprar a precio de mercado (Spot)'
            }
          >
            <ArrowUpRight size={14} />
            {state.config.mode === 'paper' ? `Long ${state.config.leverage}x` : 'Comprar (Spot)'}
          </button>
          {state.config.mode === 'paper' && (
            <button
              type="button"
              className="btn btn-sm btn-warn"
              disabled={busy || state.open_position !== null}
              onClick={onManualShort}
              title={`Abrir SHORT ${state.config.leverage}x manual`}
            >
              <ArrowDownRight size={14} />
              Short {state.config.leverage}x
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={busy || state.open_position === null}
            onClick={onManualClose}
            title="Cerrar posición abierta a precio de mercado"
          >
            Cerrar
          </button>
        </div>
      </div>

      <div ref={containerRef} className="chart-container" />

      <div className="signal-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`badge ${signalBadge}`}>SEÑAL: {state.last_signal}</span>
          <span style={{ color: 'var(--text-secondary)' }}>{state.last_signal_reason}</span>
        </div>
        <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
          {candles.length} velas · {state.config.symbol} ({state.config.timeframe})
        </span>
      </div>
    </section>
  );
}
