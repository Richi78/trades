from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import init_db
from .engine import trading_engine
from .market_data import DEFAULT_PAIRS
from .schemas import (
    BacktestCompareRequest,
    BacktestRequest,
    BacktestResultSchema,
    BacktestScanItem,
    BacktestScanRequest,
    BotConfigUpdate,
    BotLogSchema,
    BotStateSchema,
    CandleSchema,
    ExchangeAccountSchema,
    ManualOrderRequest,
    ResetPaperRequest,
    TradeSchema,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    await trading_engine.start_background_loop()
    yield
    await trading_engine.shutdown()


app = FastAPI(
    title="Crypto Trading Bot API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/pairs")
async def list_pairs() -> list[dict[str, str | float]]:
    return DEFAULT_PAIRS


@app.get("/api/state", response_model=BotStateSchema)
async def get_state() -> BotStateSchema:
    return trading_engine.build_state()


@app.get("/api/candles", response_model=list[CandleSchema])
async def get_candles() -> list[CandleSchema]:
    return trading_engine.candles


@app.get("/api/trades", response_model=list[TradeSchema])
async def get_trades(limit: int = 100) -> list[TradeSchema]:
    return trading_engine.get_trades(limit=limit)


@app.get("/api/logs", response_model=list[BotLogSchema])
async def get_logs(limit: int = 80) -> list[BotLogSchema]:
    return trading_engine.get_logs(limit=limit)


@app.put("/api/config", response_model=BotStateSchema)
async def update_config(payload: BotConfigUpdate) -> BotStateSchema:
    try:
        return await trading_engine.update_config(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/bot/start", response_model=BotStateSchema)
async def start_bot() -> BotStateSchema:
    try:
        return await trading_engine.start_bot()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/bot/pause", response_model=BotStateSchema)
async def pause_bot() -> BotStateSchema:
    return await trading_engine.pause_bot()


@app.post("/api/bot/stop", response_model=BotStateSchema)
async def stop_bot() -> BotStateSchema:
    return await trading_engine.stop_bot()


@app.post("/api/bot/emergency-stop", response_model=BotStateSchema)
async def emergency_stop() -> BotStateSchema:
    try:
        return await trading_engine.emergency_stop()
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/orders/manual", response_model=BotStateSchema)
async def manual_order(payload: ManualOrderRequest) -> BotStateSchema:
    try:
        return await trading_engine.execute_manual_order(payload.action, payload.amount_usdt)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/paper/reset", response_model=BotStateSchema)
async def reset_paper(payload: ResetPaperRequest) -> BotStateSchema:
    return await trading_engine.reset_paper_account(payload.initial_capital)


@app.post("/api/backtest", response_model=BacktestResultSchema)
async def run_backtest(payload: BacktestRequest) -> BacktestResultSchema:
    return await trading_engine.run_backtest_request(payload)


@app.post("/api/backtest/compare", response_model=list[BacktestResultSchema])
async def compare_backtest(payload: BacktestCompareRequest) -> list[BacktestResultSchema]:
    return await trading_engine.compare_strategies_backtest(payload)


@app.post("/api/backtest/scan-pairs", response_model=list[BacktestScanItem])
async def scan_pairs_backtest(payload: BacktestScanRequest) -> list[BacktestScanItem]:
    return await trading_engine.scan_pairs_backtest(payload)


@app.get("/api/exchange/account", response_model=ExchangeAccountSchema)
async def get_exchange_account(symbol: str | None = None) -> ExchangeAccountSchema:
    return await trading_engine.get_exchange_account_overview(symbol=symbol)


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await trading_engine.ws_manager.connect(ws)
    try:
        # Send immediate initial snapshot on connect
        state = trading_engine.build_state()
        await ws.send_json(
            {
                "type": "snapshot",
                "state": state.model_dump(mode="json"),
                "candles": [c.model_dump(mode="json") for c in trading_engine.candles],
                "trades": [t.model_dump(mode="json") for t in trading_engine.get_trades(50)],
                "logs": [l.model_dump(mode="json") for l in trading_engine.get_logs(60)],
            }
        )
        while True:
            # Keep alive; ignore client pings or messages
            await ws.receive_text()
    except WebSocketDisconnect:
        trading_engine.ws_manager.disconnect(ws)
    except Exception:
        trading_engine.ws_manager.disconnect(ws)
