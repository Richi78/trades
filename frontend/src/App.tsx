import { useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router';
import { BookOpen, FlaskConical, LineChart, ListOrdered, Terminal, X } from 'lucide-react';
import { api, getWebSocketUrl } from './api';
import { ActiveSessionBanner } from './components/ActiveSessionBanner';
import { BacktestPanel, type BacktestRunParams } from './components/BacktestPanel';
import { CandlestickChart } from './components/CandlestickChart';
import { ConfigPanel } from './components/ConfigPanel';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExchangeAccountDialog } from './components/ExchangeAccountDialog';
import { HeaderBar } from './components/HeaderBar';
import { LiveLogs } from './components/LiveLogs';
import { MetricsBar } from './components/MetricsBar';
import { ResetPaperDialog } from './components/ResetPaperDialog';
import { StrategyGuide } from './components/StrategyGuide';
import { TradesTable } from './components/TradesTable';
import type {
  BacktestResult,
  BacktestScanItem,
  BotConfig,
  BotLog,
  BotState,
  Candle,
  PairOption,
  SnapshotMessage,
  StrategyType,
  Timeframe,
  Trade,
} from './types';

type ActiveTab = 'trades' | 'logs' | 'backtest';

export default function App() {
  const navigate = useNavigate();
  const [state, setState] = useState<BotState | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [logs, setLogs] = useState<BotLog[]>([]);
  const [pairs, setPairs] = useState<PairOption[]>([]);

  const [wsConnected, setWsConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('trades');

  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [compareResults, setCompareResults] = useState<BacktestResult[] | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [scanResults, setScanResults] = useState<BacktestScanItem[] | null>(null);
  const [scanLoading, setScanLoading] = useState(false);

  const [confirmModal, setConfirmModal] = useState<'kill' | 'reset' | null>(null);
  const [exchangeModalOpen, setExchangeModalOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    try {
      const [pairList, currentState, initialCandles, initialTrades, initialLogs] = await Promise.all([
        api.getPairs(),
        api.getState(),
        api.getCandles(),
        api.getTrades(),
        api.getLogs(),
      ]);
      setPairs(pairList);
      setState(currentState);
      setCandles(initialCandles);
      setTrades(initialTrades);
      setLogs(initialLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conectar con el backend (puerto 8000)');
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;

    const connect = () => {
      ws = new WebSocket(getWebSocketUrl());
      ws.onopen = () => {
        setWsConnected(true);
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as SnapshotMessage;
          if (msg.type === 'snapshot') {
            setState(msg.state);
            setCandles(msg.candles);
            setTrades(msg.trades);
            setLogs(msg.logs);
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const runAction = async (fn: () => Promise<BotState>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error ejecutando la acción');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (patch: Partial<BotConfig>) => {
    await runAction(() => api.updateConfig(patch));
  };

  const handleChangePair = (symbol: string) => {
    void handleSaveConfig({ symbol });
  };

  const handleChangeTimeframe = (timeframe: Timeframe) => {
    void handleSaveConfig({ timeframe });
  };

  const handleRunBacktest = async (params: BacktestRunParams) => {
    setBacktestLoading(true);
    setError(null);
    try {
      const res = await api.runBacktest(params);
      setBacktestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error ejecutando backtest');
    } finally {
      setBacktestLoading(false);
    }
  };

  const handleCompareBacktest = async (params: BacktestRunParams) => {
    setCompareLoading(true);
    setError(null);
    try {
      const res = await api.compareBacktest(params);
      setCompareResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error comparando estrategias');
    } finally {
      setCompareLoading(false);
    }
  };

  const handleScanPairsBacktest = async (params: BacktestRunParams) => {
    setScanLoading(true);
    setError(null);
    try {
      const res = await api.scanPairsBacktest(params);
      setScanResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error escaneando las 10 monedas');
    } finally {
      setScanLoading(false);
    }
  };

  const handleSelectStrategyFromGuide = async (patch: Partial<BotConfig>) => {
    await handleSaveConfig(patch);
    navigate('/');
  };

  const handleApplyStrategyFromCompare = (strategy: StrategyType) => {
    void handleSaveConfig({ strategy });
  };

  if (!state) {
    return (
      <main className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="panel" style={{ padding: 28, maxWidth: 420, textAlign: 'center' }}>
          <h1 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>Conectando con CryptoBot Backend...</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            {error ?? 'Asegurate de tener corriendo uvicorn en http://127.0.0.1:8000'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <HeaderBar
        state={state}
        pairs={pairs}
        wsConnected={wsConnected}
        busy={busy}
        onChangePair={handleChangePair}
        onStart={() => void runAction(api.startBot)}
        onPause={() => void runAction(api.pauseBot)}
        onStop={() => void runAction(api.stopBot)}
        onRequestKillSwitch={() => setConfirmModal('kill')}
        onOpenExchangeAccount={() => setExchangeModalOpen(true)}
      />

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Cerrar alerta"
            onClick={() => setError(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <nav className="top-nav-tabs" aria-label="Vistas principales">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `top-nav-btn ${isActive ? 'active' : ''}`}
        >
          <LineChart size={16} />
          Operación en Vivo
        </NavLink>
        <NavLink
          to="/estrategias"
          className={({ isActive }) => `top-nav-btn ${isActive ? 'active' : ''}`}
        >
          <BookOpen size={16} />
          Guía de Estrategias (6)
        </NavLink>
      </nav>

      <Routes>
        <Route
          path="/"
          element={
            <>
              <ActiveSessionBanner state={state} />
              <MetricsBar
                state={state}
                busy={busy}
                onQuickClosePosition={() => void runAction(() => api.manualOrder('CLOSE'))}
              />

              <main className="workspace-grid">
                <div className="left-column">
                  <CandlestickChart
                    state={state}
                    candles={candles}
                    trades={trades}
                    busy={busy}
                    onChangeTimeframe={handleChangeTimeframe}
                    onManualBuy={() => void runAction(() => api.manualOrder('BUY'))}
                    onManualShort={() => void runAction(() => api.manualOrder('SHORT'))}
                    onManualClose={() => void runAction(() => api.manualOrder('CLOSE'))}
                  />

                  <section className="panel tabs-panel" aria-label="Actividad y herramientas">
                    <div className="tabs-header" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'trades'}
                        className={`tab-btn ${activeTab === 'trades' ? 'active' : ''}`}
                        onClick={() => setActiveTab('trades')}
                      >
                        <ListOrdered size={15} />
                        Operaciones ({trades.length})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'logs'}
                        className={`tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
                        onClick={() => setActiveTab('logs')}
                      >
                        <Terminal size={15} />
                        Logs en vivo ({logs.length})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'backtest'}
                        className={`tab-btn ${activeTab === 'backtest' ? 'active' : ''}`}
                        onClick={() => setActiveTab('backtest')}
                      >
                        <FlaskConical size={15} />
                        Backtest & Comparador
                      </button>
                    </div>

                    <div className="tab-body">
                      {activeTab === 'trades' && <TradesTable trades={trades} />}
                      {activeTab === 'logs' && <LiveLogs logs={logs} />}
                      {activeTab === 'backtest' && (
                        <BacktestPanel
                          config={state.config}
                          result={backtestResult}
                          compareResults={compareResults}
                          scanResults={scanResults}
                          loading={backtestLoading}
                          compareLoading={compareLoading}
                          scanLoading={scanLoading}
                          onRun={handleRunBacktest}
                          onCompare={handleCompareBacktest}
                          onScanPairs={handleScanPairsBacktest}
                          onApplyStrategy={handleApplyStrategyFromCompare}
                          onSelectPair={handleChangePair}
                        />
                      )}
                    </div>
                  </section>
                </div>

                <ConfigPanel
                  config={state.config}
                  apiKeysConfigured={state.api_keys_configured}
                  busy={busy}
                  onSave={handleSaveConfig}
                  onRequestResetPaper={() => setConfirmModal('reset')}
                />
              </main>
            </>
          }
        />
        <Route
          path="/estrategias"
          element={
            <StrategyGuide
              activeStrategy={state.config.strategy}
              busy={busy}
              onSelectStrategy={handleSelectStrategyFromGuide}
            />
          }
        />
        <Route
          path="/estrategias/:strategyId"
          element={
            <StrategyGuide
              activeStrategy={state.config.strategy}
              busy={busy}
              onSelectStrategy={handleSelectStrategyFromGuide}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <ConfirmDialog
        open={confirmModal === 'kill'}
        title="¿Activar Kill Switch?"
        description="Se cerrará inmediatamente cualquier posición abierta al precio de mercado actual y se detendrá el motor de trading."
        confirmLabel="Sí, cerrar todo y detener"
        danger
        onConfirm={() => {
          setConfirmModal(null);
          void runAction(api.emergencyStop);
        }}
        onCancel={() => setConfirmModal(null)}
      />

      <ResetPaperDialog
        open={confirmModal === 'reset'}
        currentInitialCapital={state.config.initial_capital}
        onConfirm={(initialCapital) => {
          setConfirmModal(null);
          void runAction(() => api.resetPaper(initialCapital));
        }}
        onCancel={() => setConfirmModal(null)}
      />

      <ExchangeAccountDialog
        open={exchangeModalOpen}
        activeSymbol={state.config.symbol}
        onClose={() => setExchangeModalOpen(false)}
      />
    </div>
  );
}
