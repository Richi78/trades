import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from .database import SessionLocal
from .market_data import DEFAULT_PAIRS, TIMEFRAME_SECONDS, MarketDataClient, normalize_symbol
from .models import BotConfig, BotLog, EquitySnapshot, Trade, utcnow
from .risk_manager import RiskManager, is_short_side
from .schemas import (
    BacktestCompareRequest,
    BacktestRequest,
    BacktestResultSchema,
    BacktestScanItem,
    BacktestScanRequest,
    BotConfigSchema,
    BotConfigUpdate,
    BotLogSchema,
    BotStateSchema,
    CandleSchema,
    ExchangeAccountSchema,
    IndicatorSeriesSchema,
    MetricsSchema,
    TradeSchema,
)
from .strategies import ALL_STRATEGIES, calc_adx, calc_ema, evaluate_strategy, run_backtest


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self._connections.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self._connections.discard(ws)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._connections):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._connections.discard(ws)


class TradingEngine:
    def __init__(self) -> None:
        self.market = MarketDataClient()
        self.risk = RiskManager()
        self.ws_manager = ConnectionManager()

        self.status: str = "STOPPED"  # STOPPED | RUNNING | PAUSED
        self.feed_status: str = "CONNECTING"
        self.last_price: float | None = None
        self.price_change_24h_pct: float | None = None
        self.last_signal: str = "HOLD"
        self.last_signal_reason: str = "Bot detenido. Presioná Iniciar para comenzar la sesión."
        self.session_started_at: datetime | None = None
        self.session_start_equity: float | None = None
        self._last_signal_candle_time: int | None = None
        self._cooldown_until_candle_time: int | None = None
        self.exchange_usdt_free: float | None = None
        self.exchange_base_free: float | None = None

        self.candles: list[CandleSchema] = []
        self.indicators: IndicatorSeriesSchema = IndicatorSeriesSchema()

        self._loop_task: asyncio.Task[None] | None = None
        self._lock = asyncio.Lock()
        self._tick_counter = 0

    def _get_or_create_config(self, db: Session) -> BotConfig:
        cfg = db.get(BotConfig, 1)
        if cfg is None:
            cfg = BotConfig(id=1)
            db.add(cfg)
            db.commit()
            db.refresh(cfg)
        return cfg

    def _add_log(self, db: Session, level: str, message: str) -> BotLog:
        entry = BotLog(level=level, message=message)
        db.add(entry)
        db.commit()
        db.refresh(entry)
        return entry

    async def _sync_exchange_balance(self, symbol: str, mode: str) -> bool:
        if mode not in ("testnet", "live"):
            return False
        res = await self.market.fetch_binance_spot_balances(
            symbol=symbol,
            use_testnet=(mode == "testnet"),
        )
        if res is not None:
            self.exchange_usdt_free, self.exchange_base_free = res
            return True
        return False

    def _get_open_position(self, db: Session, mode: str | None = None) -> Trade | None:
        stmt = select(Trade).where(Trade.status == "OPEN")
        if mode is not None:
            stmt = stmt.where(Trade.mode == mode)
        return db.execute(stmt.order_by(desc(Trade.id))).scalars().first()

    def _compute_metrics(self, db: Session, cfg: BotConfig, open_pos: Trade | None) -> MetricsSchema:
        closed_trades = db.execute(
            select(Trade)
            .where(Trade.status == "CLOSED", Trade.mode == cfg.mode)
            .order_by(Trade.closed_at)
        ).scalars().all()

        realized_pnl = sum(t.pnl_usdt for t in closed_trades)
        wins = [t for t in closed_trades if t.pnl_usdt > 0]
        losses = [t for t in closed_trades if t.pnl_usdt <= 0]
        total_trades = len(closed_trades)
        win_rate = (len(wins) / total_trades * 100.0) if total_trades else 0.0

        gross_profit = sum(t.pnl_usdt for t in wins)
        gross_loss = abs(sum(t.pnl_usdt for t in losses))
        profit_factor = (
            round(gross_profit / gross_loss, 2)
            if gross_loss > 0
            else (round(gross_profit, 2) if gross_profit > 0 else 0.0)
        )

        price = self.last_price or (open_pos.entry_price if open_pos else 0.0)
        if open_pos and price > 0:
            margin = open_pos.margin_usdt if open_pos.margin_usdt > 0 else (open_pos.quantity * open_pos.entry_price)
            direction = -1.0 if is_short_side(open_pos.side) else 1.0
            unrealized_pnl = max(
                -margin,
                (price - open_pos.entry_price) * open_pos.quantity * direction - open_pos.fees_usdt,
            )
            position_value = max(0.0, margin + unrealized_pnl)
        else:
            position_value = 0.0
            unrealized_pnl = 0.0

        if cfg.mode in ("testnet", "live"):
            cash = self.exchange_usdt_free if self.exchange_usdt_free is not None else 0.0
            equity = cash + position_value
            base_equity = self.session_start_equity if self.session_start_equity is not None else equity
            session_pnl = equity - base_equity
            session_pnl_pct = (session_pnl / base_equity * 100.0) if base_equity > 0 else 0.0
            peak = base_equity
            max_dd = ((peak - equity) / peak * 100.0) if peak > 0 and equity < peak else 0.0
        else:
            cash = cfg.paper_cash
            equity = cash + position_value
            base_equity = self.session_start_equity or cfg.initial_capital
            session_pnl = equity - base_equity
            session_pnl_pct = (session_pnl / base_equity * 100.0) if base_equity > 0 else 0.0

            snaps = db.execute(select(EquitySnapshot.equity_usdt).order_by(EquitySnapshot.id)).scalars().all()
            peak = cfg.initial_capital
            max_dd = 0.0
            for eq in list(snaps) + [equity]:
                if eq > peak:
                    peak = eq
                if peak > 0:
                    dd = (peak - eq) / peak * 100.0
                    if dd > max_dd:
                        max_dd = dd

        return MetricsSchema(
            equity_usdt=round(equity, 2),
            cash_usdt=round(cash, 2),
            position_value_usdt=round(position_value, 2),
            realized_pnl_usdt=round(realized_pnl, 2),
            unrealized_pnl_usdt=round(unrealized_pnl, 2),
            session_pnl_usdt=round(session_pnl, 2),
            session_pnl_pct=round(session_pnl_pct, 2),
            total_trades=total_trades,
            winning_trades=len(wins),
            losing_trades=len(losses),
            win_rate_pct=round(win_rate, 2),
            max_drawdown_pct=round(max_dd, 2),
            profit_factor=profit_factor,
        )

    def _get_remaining_seconds(self, cfg: BotConfig) -> int | None:
        if self.status != "RUNNING" or self.session_started_at is None or cfg.session_duration_minutes <= 0:
            return None
        elapsed = (datetime.now(timezone.utc) - self.session_started_at).total_seconds()
        total = cfg.session_duration_minutes * 60
        return max(0, int(total - elapsed))

    def build_state(self) -> BotStateSchema:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            open_pos = self._get_open_position(db, mode=cfg.mode)
            metrics = self._compute_metrics(db, cfg, open_pos)
            remaining = self._get_remaining_seconds(cfg)
            return BotStateSchema(
                status=self.status,  # type: ignore[arg-type]
                feed_status=self.feed_status,  # type: ignore[arg-type]
                last_price=self.last_price,
                price_change_24h_pct=self.price_change_24h_pct,
                last_signal=self.last_signal,
                last_signal_reason=self.last_signal_reason,
                session_started_at=self.session_started_at,
                session_remaining_seconds=remaining,
                api_keys_configured=self.market.has_api_keys(),
                config=BotConfigSchema.model_validate(cfg),
                open_position=TradeSchema.model_validate(open_pos) if open_pos else None,
                metrics=metrics,
                indicators=self.indicators,
            )

    def get_trades(self, limit: int = 100) -> list[TradeSchema]:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            rows = (
                db.execute(
                    select(Trade)
                    .where(Trade.mode == cfg.mode)
                    .order_by(desc(Trade.id))
                    .limit(limit)
                )
                .scalars()
                .all()
            )
            return [TradeSchema.model_validate(r) for r in rows]

    def get_logs(self, limit: int = 80) -> list[BotLogSchema]:
        with SessionLocal() as db:
            rows = db.execute(select(BotLog).order_by(desc(BotLog.id)).limit(limit)).scalars().all()
            return [BotLogSchema.model_validate(r) for r in rows]

    async def start_background_loop(self) -> None:
        if self._loop_task is None or self._loop_task.done():
            self._loop_task = asyncio.create_task(self._run_loop())

    async def shutdown(self) -> None:
        if self._loop_task:
            self._loop_task.cancel()
            try:
                await self._loop_task
            except asyncio.CancelledError:
                pass
        await self.market.close()

    async def _run_loop(self) -> None:
        while True:
            poll_seconds = 3
            try:
                async with self._lock:
                    poll_seconds = await self._tick()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                with SessionLocal() as db:
                    self._add_log(db, "ERROR", f"Error en ciclo del motor: {exc}")
            await self.broadcast_snapshot()
            await asyncio.sleep(max(1, poll_seconds))

    async def _tick(self) -> int:
        self._tick_counter += 1
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            prefer_sim = cfg.data_source == "simulated"
            candles_limit = 260 if cfg.use_ema200_filter else 200
            candles, feed_status = await self.market.fetch_candles(
                cfg.symbol,
                cfg.timeframe,
                limit=candles_limit,
                prefer_simulated=prefer_sim,
            )
            self.feed_status = feed_status
            self.candles = candles
            if candles:
                self.last_price = candles[-1].close

            # Fetch 24h change every 5 ticks to stay light on requests
            if self._tick_counter % 5 == 1 or self.price_change_24h_pct is None:
                self.price_change_24h_pct = await self.market.fetch_24h_change(
                    cfg.symbol, prefer_simulated=(feed_status == "SIMULATED")
                )

            sig = evaluate_strategy(
                candles,
                strategy=cfg.strategy,
                ema_fast=cfg.ema_fast,
                ema_slow=cfg.ema_slow,
                rsi_period=cfg.rsi_period,
                rsi_oversold=cfg.rsi_oversold,
                rsi_overbought=cfg.rsi_overbought,
                bb_period=cfg.bb_period,
                bb_std=cfg.bb_std,
                supertrend_period=cfg.supertrend_period,
                supertrend_mult=cfg.supertrend_mult,
                adx_period=cfg.adx_period,
                adx_threshold=cfg.adx_threshold,
                volume_mult=cfg.volume_mult,
            )
            self.indicators = sig.indicators
            self.last_signal = sig.action
            self.last_signal_reason = sig.reason

            open_pos = self._get_open_position(db, mode=cfg.mode)

            # Sync real Binance wallet balance automatically when in Demo/Live mode
            if cfg.mode in ("testnet", "live") and (
                self.exchange_usdt_free is None or self._tick_counter % 5 == 1
            ):
                await self._sync_exchange_balance(cfg.symbol, cfg.mode)

            # Monitor server-side OCO order status when open in Demo/Live
            if (
                open_pos
                and cfg.mode in ("testnet", "live")
                and open_pos.exchange_oco_id
                and self._tick_counter % 2 == 0
            ):
                oco_status = await self.market.get_binance_spot_oco_status(
                    open_pos.exchange_oco_id,
                    use_testnet=(cfg.mode == "testnet"),
                )
                if oco_status and oco_status.get("done"):
                    if oco_status.get("filled"):
                        leg_type = str(oco_status.get("leg_type", ""))
                        is_sl = "STOP_LOSS" in leg_type
                        fill_px = float(oco_status.get("fill_price") or self.last_price or open_pos.entry_price)
                        oid = oco_status.get("order_id")
                        reason = (
                            f"Stop Loss ejecutado en Binance (OCO #{oid})"
                            if is_sl
                            else f"Take Profit ejecutado en Binance (OCO #{oid})"
                        )
                        open_pos.exchange_oco_id = None
                        await self._finalize_closed_position(db, cfg, open_pos, fill_px, reason, liquidated=False)
                        if is_sl and cfg.cooldown_candles > 0 and candles:
                            step = TIMEFRAME_SECONDS.get(cfg.timeframe, 300)
                            self._cooldown_until_candle_time = candles[-1].time + cfg.cooldown_candles * step
                        await self._sync_exchange_balance(cfg.symbol, cfg.mode)
                        open_pos = None
                    else:
                        open_pos.exchange_oco_id = None
                        db.commit()
                        self._add_log(
                            db,
                            "WARN",
                            "Orden OCO cancelada externamente en Binance; continúa la vigilancia local de SL/TP.",
                        )

            # Record equity snapshot periodically while running (paper mode)
            if self.status == "RUNNING" and cfg.mode == "paper" and self._tick_counter % 4 == 0:
                metrics = self._compute_metrics(db, cfg, open_pos)
                db.add(
                    EquitySnapshot(
                        symbol=cfg.symbol,
                        equity_usdt=metrics.equity_usdt,
                        cash_usdt=metrics.cash_usdt,
                        unrealized_pnl=metrics.unrealized_pnl_usdt,
                    )
                )
                db.commit()

            if self.status != "RUNNING" or self.last_price is None:
                return cfg.poll_interval_seconds

            # 1. Check Session Timer (1-4h local session)
            remaining = self._get_remaining_seconds(cfg)
            if remaining is not None and remaining <= 0:
                self._add_log(
                    db,
                    "WARN",
                    f"Tiempo de sesión cumplido ({cfg.session_duration_minutes} min). Deteniendo bot.",
                )
                if open_pos and cfg.auto_close_on_session_end:
                    await self._close_position_internal(
                        db, cfg, open_pos, self.last_price, "Fin de sesión programada"
                    )
                self.status = "STOPPED"
                self.session_started_at = None
                return cfg.poll_interval_seconds

            # 2. Trailing stop + Check Liquidation / Stop Loss / Take Profit on open position
            if open_pos and open_pos.symbol == cfg.symbol:
                if self.risk.update_trailing_stop(open_pos, self.last_price, cfg.trailing_stop_pct):
                    db.commit()
                triggered, is_liq, exit_reason = self.risk.check_exit_triggers(open_pos, self.last_price)
                if triggered:
                    await self._close_position_internal(
                        db, cfg, open_pos, self.last_price, exit_reason, liquidated=is_liq
                    )
                    if (is_liq or exit_reason.startswith("Stop Loss")) and cfg.cooldown_candles > 0 and candles:
                        step = TIMEFRAME_SECONDS.get(cfg.timeframe, 300)
                        self._cooldown_until_candle_time = candles[-1].time + cfg.cooldown_candles * step
                        self._add_log(
                            db,
                            "INFO",
                            f"Cooldown activado por {cfg.cooldown_candles} velas tras Stop Loss/Liquidación.",
                        )
                    return cfg.poll_interval_seconds

            # 3. Check Max Session Loss limit
            metrics = self._compute_metrics(db, cfg, open_pos)
            if metrics.session_pnl_pct <= -abs(cfg.max_session_loss_pct):
                self._add_log(
                    db,
                    "WARN",
                    f"Límite de pérdida de sesión ({metrics.session_pnl_pct:.2f}%) superado. Pausando bot por seguridad.",
                )
                if open_pos:
                    await self._close_position_internal(
                        db, cfg, open_pos, self.last_price, "Límite de pérdida de sesión"
                    )
                self.status = "PAUSED"
                return cfg.poll_interval_seconds

            # 4. Act on strategy signal once per closed candle
            closed_candle_time = candles[-2].time if len(candles) >= 2 else None
            if closed_candle_time != self._last_signal_candle_time and sig.action in ("BUY", "SELL"):
                self._last_signal_candle_time = closed_candle_time
                self._add_log(db, "SIGNAL", f"[{cfg.symbol}] {sig.action}: {sig.reason}")

                in_cooldown = (
                    self._cooldown_until_candle_time is not None
                    and bool(candles)
                    and candles[-1].time < self._cooldown_until_candle_time
                )
                ema200_last = self.indicators.ema_200_last

                if sig.action == "BUY":
                    if open_pos is not None and open_pos.symbol == cfg.symbol and is_short_side(open_pos.side):
                        await self._close_position_internal(db, cfg, open_pos, self.last_price, f"Cierre SHORT: {sig.reason}")
                        open_pos = None
                        metrics = self._compute_metrics(db, cfg, None)

                    if open_pos is None:
                        if in_cooldown:
                            self._add_log(db, "INFO", "Entrada LONG omitida: cooldown post-SL activo.")
                        elif cfg.use_ema200_filter and ema200_last is not None and self.last_price <= ema200_last:
                            self._add_log(
                                db,
                                "INFO",
                                f"Entrada LONG bloqueada por filtro EMA 200 ({self.last_price:.2f} ≤ {ema200_last:.2f}).",
                            )
                        else:
                            avail_cash = (
                                (self.exchange_usdt_free or 0.0)
                                if cfg.mode in ("testnet", "live")
                                else cfg.paper_cash
                            )
                            check = self.risk.check_entry(
                                cfg,
                                available_cash=avail_cash,
                                session_pnl_pct=metrics.session_pnl_pct,
                                has_open_position=False,
                            )
                            if check.allowed:
                                await self._open_position_internal(
                                    db, cfg, self.last_price, check.order_amount_usdt, sig.reason, side="LONG"
                                )
                            else:
                                self._add_log(db, "WARN", f"Entrada LONG bloqueada por Risk Manager: {check.reason}")

                elif sig.action == "SELL":
                    if open_pos is not None and open_pos.symbol == cfg.symbol and not is_short_side(open_pos.side):
                        await self._close_position_internal(db, cfg, open_pos, self.last_price, sig.reason)
                        open_pos = None
                        metrics = self._compute_metrics(db, cfg, None)

                    if cfg.allow_short and open_pos is None:
                        if in_cooldown:
                            self._add_log(db, "INFO", "Entrada SHORT omitida: cooldown post-SL activo.")
                        elif cfg.use_ema200_filter and ema200_last is not None and self.last_price >= ema200_last:
                            self._add_log(
                                db,
                                "INFO",
                                f"Entrada SHORT bloqueada por filtro EMA 200 ({self.last_price:.2f} ≥ {ema200_last:.2f}).",
                            )
                        else:
                            avail_cash = (
                                (self.exchange_usdt_free or 0.0)
                                if cfg.mode in ("testnet", "live")
                                else cfg.paper_cash
                            )
                            check = self.risk.check_entry(
                                cfg,
                                available_cash=avail_cash,
                                session_pnl_pct=metrics.session_pnl_pct,
                                has_open_position=False,
                            )
                            if check.allowed:
                                await self._open_position_internal(
                                    db, cfg, self.last_price, check.order_amount_usdt, sig.reason, side="SHORT"
                                )
                            else:
                                self._add_log(db, "WARN", f"Entrada SHORT bloqueada por Risk Manager: {check.reason}")

            return cfg.poll_interval_seconds

    async def _open_position_internal(
        self,
        db: Session,
        cfg: BotConfig,
        price: float,
        margin_usdt: float,
        reason: str,
        side: str = "LONG",
    ) -> Trade:
        fee_rate = cfg.fee_pct / 100.0
        fill_price = price
        leverage = max(1, cfg.leverage)
        notional_usdt = margin_usdt * leverage
        binance_order_id: int | str | None = None

        if cfg.mode in ("testnet", "live"):
            if leverage > 1 or is_short_side(side):
                raise RuntimeError(
                    "El apalancamiento (>1x) y los Shorts solo están habilitados en Paper Trading / Backtest (Spot live no admite margen)."
                )
            order = await self.market.place_binance_spot_market_order(
                symbol=cfg.symbol,
                side="BUY",
                quote_order_qty=margin_usdt,
                use_testnet=(cfg.mode == "testnet"),
            )
            binance_order_id = order.get("orderId")
            executed_qty = float(order.get("executedQty", 0))
            cummulative_quote = float(order.get("cummulativeQuoteQty", margin_usdt))
            if executed_qty > 0:
                base_asset = normalize_symbol(cfg.symbol).split("/")[0]
                base_commission = sum(
                    float(f.get("commission", 0.0))
                    for f in order.get("fills", [])
                    if str(f.get("commissionAsset", "")).upper() == base_asset
                )
                net_qty = max(0.0, executed_qty - base_commission)
                fill_price = cummulative_quote / executed_qty
                qty = net_qty if net_qty > 0 else executed_qty
                entry_fee = cummulative_quote * fee_rate
            else:
                entry_fee = notional_usdt * fee_rate
                qty = notional_usdt / fill_price
        else:
            entry_fee = notional_usdt * fee_rate
            qty = notional_usdt / fill_price
            cfg.paper_cash = max(0.0, cfg.paper_cash - margin_usdt)

        sl, tp, liq = self.risk.calculate_levels(fill_price, cfg, side=side, atr=self.indicators.atr_last)

        exchange_oco_id: int | None = None
        if cfg.mode in ("testnet", "live"):
            await self._sync_exchange_balance(cfg.symbol, cfg.mode)
            if cfg.use_exchange_oco and sl is not None and tp is not None and sl < fill_price < tp:
                oco_qty = min(qty, self.exchange_base_free) if (self.exchange_base_free and self.exchange_base_free > 0) else qty
                try:
                    oco = await self.market.place_binance_spot_oco_sell(
                        symbol=cfg.symbol,
                        quantity=oco_qty,
                        take_profit=tp,
                        stop_loss=sl,
                        use_testnet=(cfg.mode == "testnet"),
                    )
                    raw_oco_id = oco.get("orderListId")
                    if raw_oco_id is not None:
                        exchange_oco_id = int(raw_oco_id)
                        self._add_log(
                            db,
                            "TRADE",
                            f"🛡 OCO colocada en Binance #{exchange_oco_id} | SL: ${sl:,.4f} | TP: ${tp:,.4f}",
                        )
                    await self._sync_exchange_balance(cfg.symbol, cfg.mode)
                except Exception as exc:
                    self._add_log(
                        db,
                        "WARN",
                        f"No se pudo colocar OCO en Binance (se mantiene vigilancia local SL/TP): {exc}",
                    )

        trade = Trade(
            symbol=cfg.symbol,
            side=side,
            mode=cfg.mode,
            strategy=cfg.strategy,
            status="OPEN",
            leverage=leverage,
            margin_usdt=round(margin_usdt, 2),
            quantity=round(qty, 8),
            entry_price=round(fill_price, 6),
            stop_loss=sl,
            take_profit=tp,
            liquidation_price=liq,
            exchange_oco_id=exchange_oco_id,
            fees_usdt=round(entry_fee, 4),
            reason=reason[:120],
        )
        db.add(trade)
        db.commit()
        db.refresh(trade)
        liq_txt = f" | LIQ: ${liq:,.4f}" if liq else ""
        ord_txt = f" | Binance #{binance_order_id}" if binance_order_id else ""
        self._add_log(
            db,
            "TRADE",
            f"ABRIR {side} {leverage}x {cfg.symbol} ({cfg.mode.upper()}) | Margen: ${margin_usdt:,.2f} (Exp: ${notional_usdt:,.0f}) @ ${trade.entry_price:,.4f} | SL: ${sl:,.4f} | TP: ${tp:,.4f}{liq_txt}{ord_txt}",
        )
        return trade

    async def _finalize_closed_position(
        self,
        db: Session,
        cfg: BotConfig,
        pos: Trade,
        fill_price: float,
        reason: str,
        liquidated: bool = False,
        binance_order_id: int | str | None = None,
    ) -> Trade:
        fee_rate = cfg.fee_pct / 100.0
        margin = pos.margin_usdt if pos.margin_usdt > 0 else (pos.quantity * pos.entry_price)
        if liquidated:
            exit_fee = 0.0
            total_fees = pos.fees_usdt
            pnl_usdt = -margin
            pnl_pct = -100.0
            returned_cash = 0.0
        else:
            direction = -1.0 if is_short_side(pos.side) else 1.0
            gross_pnl = (fill_price - pos.entry_price) * pos.quantity * direction
            exit_fee = (pos.quantity * fill_price) * fee_rate
            total_fees = pos.fees_usdt + exit_fee
            pnl_usdt = max(-margin, gross_pnl - total_fees)
            pnl_pct = (pnl_usdt / margin * 100.0) if margin > 0 else 0.0
            returned_cash = max(0.0, margin + pnl_usdt)

        if cfg.mode == "paper":
            cfg.paper_cash += returned_cash
        pos.status = "CLOSED"
        pos.exit_price = round(fill_price, 6)
        pos.fees_usdt = round(total_fees, 4)
        pos.pnl_usdt = round(pnl_usdt, 2)
        pos.pnl_pct = round(pnl_pct, 2)
        pos.reason = reason[:120]
        pos.closed_at = utcnow()
        pos.exchange_oco_id = None

        db.commit()
        db.refresh(pos)
        sign = "+" if pnl_usdt >= 0 else ""
        ord_txt = f" | Binance #{binance_order_id}" if binance_order_id else ""
        self._add_log(
            db,
            "WARN" if liquidated else "TRADE",
            f"CERRAR {pos.side} {pos.leverage}x {pos.symbol} @ ${fill_price:,.4f} | PnL: {sign}${pnl_usdt:.2f} (ROE {sign}{pnl_pct:.2f}%) | {reason}{ord_txt}",
        )
        return pos

    async def _close_position_internal(
        self,
        db: Session,
        cfg: BotConfig,
        pos: Trade,
        price: float,
        reason: str,
        liquidated: bool = False,
    ) -> Trade:
        fill_price = price
        binance_order_id: int | str | None = None

        if cfg.mode in ("testnet", "live") and not liquidated:
            if pos.exchange_oco_id:
                await self.market.cancel_binance_spot_oco(
                    pos.symbol,
                    pos.exchange_oco_id,
                    use_testnet=(cfg.mode == "testnet"),
                )
                pos.exchange_oco_id = None
                db.commit()
                await asyncio.sleep(0.2)

            bal = await self.market.fetch_binance_spot_balances(
                pos.symbol,
                use_testnet=(cfg.mode == "testnet"),
            )
            sell_qty = min(pos.quantity, bal[1]) if bal is not None else pos.quantity
            if bal is not None and sell_qty <= 0:
                self._add_log(
                    db,
                    "WARN",
                    f"No había saldo disponible de {pos.symbol.split('/')[0]} en Binance; se cierra el registro local.",
                )
                reason = f"{reason} (sincronizado local, sin saldo en Binance)"
            else:
                try:
                    order = await self.market.place_binance_spot_market_order(
                        symbol=pos.symbol,
                        side="SELL",
                        quantity=sell_qty,
                        use_testnet=(cfg.mode == "testnet"),
                    )
                    binance_order_id = order.get("orderId")
                    executed_qty = float(order.get("executedQty", sell_qty))
                    cummulative_quote = float(order.get("cummulativeQuoteQty", executed_qty * price))
                    if executed_qty > 0:
                        fill_price = cummulative_quote / executed_qty
                except ValueError as exc:
                    self._add_log(
                        db,
                        "WARN",
                        f"Cantidad remanente en Binance menor al mínimo ({exc}); se cierra el registro local.",
                    )
                    reason = f"{reason} (polvo remanente < minQty)"
                except RuntimeError as exc:
                    self._add_log(db, "ERROR", f"Error cerrando orden en Binance: {exc}")
                    raise

        closed = await self._finalize_closed_position(
            db,
            cfg,
            pos,
            fill_price,
            reason,
            liquidated=liquidated,
            binance_order_id=binance_order_id,
        )
        if cfg.mode in ("testnet", "live"):
            await self._sync_exchange_balance(pos.symbol, cfg.mode)
        return closed

    async def start_bot(self) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                cfg = self._get_or_create_config(db)
                if cfg.mode in ("testnet", "live") and not self.market.has_api_keys():
                    raise ValueError(
                        "Para operar en modo Testnet o Live debés configurar BINANCE_API_KEY y BINANCE_API_SECRET en backend/.env"
                    )
                if cfg.mode in ("testnet", "live"):
                    await self._sync_exchange_balance(cfg.symbol, cfg.mode)
                open_pos = self._get_open_position(db, mode=cfg.mode)
                metrics = self._compute_metrics(db, cfg, open_pos)
                if self.status == "STOPPED":
                    self.session_started_at = datetime.now(timezone.utc)
                    self.session_start_equity = metrics.equity_usdt
                self.status = "RUNNING"
                dur_label = f"{cfg.session_duration_minutes} min" if cfg.session_duration_minutes > 0 else "sin límite"
                self._add_log(
                    db,
                    "INFO",
                    f"Sesión iniciada | Par: {cfg.symbol} ({cfg.timeframe}) | Estrategia: {cfg.strategy} | Modo: {cfg.mode.upper()} | Duración: {dur_label}",
                )
        await self.broadcast_snapshot()
        return self.build_state()

    async def pause_bot(self) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                self.status = "PAUSED"
                self._add_log(db, "INFO", "Bot pausado manualmente. No se abrirán nuevas operaciones.")
        await self.broadcast_snapshot()
        return self.build_state()

    async def stop_bot(self) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                self.status = "STOPPED"
                self.session_started_at = None
                self._add_log(db, "INFO", "Sesión detenida manualmente.")
        await self.broadcast_snapshot()
        return self.build_state()

    async def emergency_stop(self) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                cfg = self._get_or_create_config(db)
                open_pos = self._get_open_position(db, mode=cfg.mode)
                if open_pos:
                    price = self.last_price or open_pos.entry_price
                    await self._close_position_internal(db, cfg, open_pos, price, "KILL SWITCH (cierre de emergencia)")
                self.status = "STOPPED"
                self.session_started_at = None
                self._add_log(db, "WARN", "KILL SWITCH activado: posiciones cerradas y motor detenido.")
        await self.broadcast_snapshot()
        return self.build_state()

    async def update_config(self, payload: BotConfigUpdate) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                cfg = self._get_or_create_config(db)
                open_pos = self._get_open_position(db, mode=cfg.mode)
                updates = payload.model_dump(exclude_none=True)

                if "symbol" in updates:
                    new_sym = normalize_symbol(updates["symbol"])
                    if open_pos and open_pos.symbol != new_sym:
                        raise ValueError(
                            f"Cerrá la posición abierta en {open_pos.symbol} antes de cambiar al par {new_sym}."
                        )
                    updates["symbol"] = new_sym

                if "mode" in updates and updates["mode"] in ("testnet", "live") and not self.market.has_api_keys():
                    raise ValueError(
                        "Faltan BINANCE_API_KEY y BINANCE_API_SECRET en backend/.env para activar modo Testnet/Live."
                    )

                next_mode = updates.get("mode", cfg.mode)
                if next_mode in ("testnet", "live"):
                    if updates.get("leverage", cfg.leverage) > 1 or updates.get("allow_short", cfg.allow_short):
                        updates["leverage"] = 1
                        updates["allow_short"] = False
                        self._add_log(
                            db,
                            "INFO",
                            "Modo Spot Demo/Live activado: apalancamiento ajustado a 1x y SHORT desactivado automáticamente.",
                        )

                mode_changed = next_mode != cfg.mode

                new_fast = updates.get("ema_fast", cfg.ema_fast)
                new_slow = updates.get("ema_slow", cfg.ema_slow)
                if new_fast >= new_slow:
                    raise ValueError("EMA rápida debe ser menor que EMA lenta.")

                symbol_or_tf_changed = (
                    updates.get("symbol", cfg.symbol) != cfg.symbol
                    or updates.get("timeframe", cfg.timeframe) != cfg.timeframe
                    or updates.get("data_source", cfg.data_source) != cfg.data_source
                )

                for field, value in updates.items():
                    setattr(cfg, field, value)
                db.commit()
                db.refresh(cfg)

                if symbol_or_tf_changed:
                    self._last_signal_candle_time = None
                    self.price_change_24h_pct = None
                    await self._tick()

                if cfg.mode in ("testnet", "live") and (mode_changed or symbol_or_tf_changed or self.exchange_usdt_free is None):
                    synced = await self._sync_exchange_balance(cfg.symbol, cfg.mode)
                    if mode_changed:
                        self.session_start_equity = self.exchange_usdt_free if synced else None
                        if synced and self.exchange_usdt_free is not None:
                            self._add_log(
                                db,
                                "INFO",
                                f"Saldo Binance sincronizado: ${self.exchange_usdt_free:,.2f} USDT libres.",
                            )
                elif mode_changed and cfg.mode == "paper":
                    self.session_start_equity = cfg.initial_capital

                self._add_log(
                    db,
                    "INFO",
                    f"Configuración actualizada: {cfg.symbol} · {cfg.timeframe} · {cfg.strategy} · {cfg.leverage}x{' (Long/Short)' if cfg.allow_short else ' (Long)'} · Modo {cfg.mode.upper()}",
                )
        await self.broadcast_snapshot()
        return self.build_state()

    async def execute_manual_order(self, action: str, amount_usdt: float | None = None) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                cfg = self._get_or_create_config(db)
                open_pos = self._get_open_position(db, mode=cfg.mode)
                if self.last_price is None:
                    await self._tick()
                if self.last_price is None:
                    raise ValueError("Sin precio de mercado disponible todavía.")

                if action in ("BUY", "SHORT"):
                    side = "SHORT" if action == "SHORT" else "LONG"
                    if side == "SHORT" and cfg.mode in ("testnet", "live"):
                        raise ValueError("Las posiciones SHORT manuales solo están disponibles en modo Paper.")
                    if cfg.mode in ("testnet", "live"):
                        await self._sync_exchange_balance(cfg.symbol, cfg.mode)
                    avail_cash = (
                        (self.exchange_usdt_free or 0.0)
                        if cfg.mode in ("testnet", "live")
                        else cfg.paper_cash
                    )
                    metrics = self._compute_metrics(db, cfg, open_pos)
                    check = self.risk.check_entry(
                        cfg,
                        available_cash=avail_cash,
                        session_pnl_pct=metrics.session_pnl_pct,
                        has_open_position=open_pos is not None,
                        custom_amount_usdt=amount_usdt,
                    )
                    if not check.allowed:
                        raise ValueError(check.reason)
                    await self._open_position_internal(
                        db,
                        cfg,
                        self.last_price,
                        check.order_amount_usdt,
                        f"Orden {side} manual desde panel",
                        side=side,
                    )
                elif action == "CLOSE":
                    if open_pos is None:
                        raise ValueError("No hay ninguna posición abierta para cerrar.")
                    await self._close_position_internal(
                        db, cfg, open_pos, self.last_price, "Cierre manual desde panel"
                    )
        await self.broadcast_snapshot()
        return self.build_state()

    async def reset_paper_account(self, initial_capital: float) -> BotStateSchema:
        async with self._lock:
            with SessionLocal() as db:
                cfg = self._get_or_create_config(db)
                self.status = "STOPPED"
                self.session_started_at = None
                self.session_start_equity = initial_capital
                self._cooldown_until_candle_time = None
                cfg.initial_capital = initial_capital
                cfg.paper_cash = initial_capital
                if cfg.trade_amount_usdt > initial_capital:
                    cfg.trade_amount_usdt = round(initial_capital, 2)
                db.query(Trade).filter(Trade.mode == "paper").delete()
                db.query(EquitySnapshot).delete()
                db.query(BotLog).delete()
                db.commit()
                self._add_log(
                    db,
                    "INFO",
                    f"Cuenta Paper reiniciada con capital inicial de ${initial_capital:,.2f} USDT.",
                )
        await self.broadcast_snapshot()
        return self.build_state()

    def _resolve_backtest_limit(self, timeframe: str, candles_limit: int, days: float | None) -> int:
        if days is not None:
            step = TIMEFRAME_SECONDS.get(timeframe, 300)
            return min(10000, max(120, int(days * 86400 / step)))
        return min(10000, max(80, candles_limit))

    async def run_backtest_request(self, req: BacktestRequest) -> BacktestResultSchema:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            symbol = normalize_symbol(req.symbol) if req.symbol else cfg.symbol
            timeframe = req.timeframe or cfg.timeframe
            strategy = req.strategy or cfg.strategy
            prefer_sim = cfg.data_source == "simulated"
            resolved_limit = self._resolve_backtest_limit(timeframe, req.candles_limit, req.days)
            candles, _, cache_used = await self.market.fetch_historical_candles(
                symbol,
                timeframe,
                limit=resolved_limit,
                prefer_simulated=prefer_sim,
            )
            result = run_backtest(
                candles=candles,
                symbol=symbol,
                timeframe=timeframe,
                strategy=strategy,
                initial_capital=cfg.initial_capital,
                trade_amount_usdt=cfg.trade_amount_usdt,
                stop_loss_pct=cfg.stop_loss_pct,
                take_profit_pct=cfg.take_profit_pct,
                fee_pct=cfg.fee_pct,
                leverage=cfg.leverage,
                allow_short=cfg.allow_short,
                ema_fast=cfg.ema_fast,
                ema_slow=cfg.ema_slow,
                rsi_period=cfg.rsi_period,
                rsi_oversold=cfg.rsi_oversold,
                rsi_overbought=cfg.rsi_overbought,
                bb_period=cfg.bb_period,
                bb_std=cfg.bb_std,
                supertrend_period=cfg.supertrend_period,
                supertrend_mult=cfg.supertrend_mult,
                adx_period=cfg.adx_period,
                adx_threshold=cfg.adx_threshold,
                volume_mult=cfg.volume_mult,
                trailing_stop_pct=cfg.trailing_stop_pct,
                use_atr_sl_tp=cfg.use_atr_sl_tp,
                atr_sl_mult=cfg.atr_sl_mult,
                atr_tp_mult=cfg.atr_tp_mult,
                use_ema200_filter=cfg.use_ema200_filter,
                cooldown_candles=cfg.cooldown_candles,
                cache_used=cache_used,
            )
            self._add_log(
                db,
                "INFO",
                f"Backtest {symbol} ({timeframe}, {strategy}, {result.candles_tested} velas / ~{result.days_covered}d): Retorno {result.total_return_pct:+.2f}% | Trades: {result.total_trades} | WinRate: {result.win_rate_pct:.1f}%",
            )
            return result

    async def compare_strategies_backtest(self, req: BacktestCompareRequest) -> list[BacktestResultSchema]:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            symbol = normalize_symbol(req.symbol) if req.symbol else cfg.symbol
            timeframe = req.timeframe or cfg.timeframe
            prefer_sim = cfg.data_source == "simulated"
            resolved_limit = self._resolve_backtest_limit(timeframe, req.candles_limit, req.days)
            candles, _, cache_used = await self.market.fetch_historical_candles(
                symbol,
                timeframe,
                limit=resolved_limit,
                prefer_simulated=prefer_sim,
            )
            results: list[BacktestResultSchema] = []
            for strat in ALL_STRATEGIES:
                res = run_backtest(
                    candles=candles,
                    symbol=symbol,
                    timeframe=timeframe,
                    strategy=strat,
                    initial_capital=cfg.initial_capital,
                    trade_amount_usdt=cfg.trade_amount_usdt,
                    stop_loss_pct=cfg.stop_loss_pct,
                    take_profit_pct=cfg.take_profit_pct,
                    fee_pct=cfg.fee_pct,
                    leverage=cfg.leverage,
                    allow_short=cfg.allow_short,
                    ema_fast=cfg.ema_fast,
                    ema_slow=cfg.ema_slow,
                    rsi_period=cfg.rsi_period,
                    rsi_oversold=cfg.rsi_oversold,
                    rsi_overbought=cfg.rsi_overbought,
                    bb_period=cfg.bb_period,
                    bb_std=cfg.bb_std,
                    supertrend_period=cfg.supertrend_period,
                    supertrend_mult=cfg.supertrend_mult,
                    adx_period=cfg.adx_period,
                    adx_threshold=cfg.adx_threshold,
                    volume_mult=cfg.volume_mult,
                    trailing_stop_pct=cfg.trailing_stop_pct,
                    use_atr_sl_tp=cfg.use_atr_sl_tp,
                    atr_sl_mult=cfg.atr_sl_mult,
                    atr_tp_mult=cfg.atr_tp_mult,
                    use_ema200_filter=cfg.use_ema200_filter,
                    cooldown_candles=cfg.cooldown_candles,
                    cache_used=cache_used,
                )
                results.append(res)
            results.sort(key=lambda r: r.total_return_pct, reverse=True)
            best = results[0] if results else None
            if best:
                self._add_log(
                    db,
                    "INFO",
                    f"Comparación 6 estrategias en {symbol} ({timeframe}, ~{best.days_covered}d): mejor → {best.strategy} ({best.total_return_pct:+.2f}%)",
                )
            return results

    async def scan_pairs_backtest(self, req: BacktestScanRequest) -> list[BacktestScanItem]:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            timeframe = req.timeframe or cfg.timeframe
            strategy = req.strategy or cfg.strategy
            prefer_sim = cfg.data_source == "simulated"
            resolved_limit = self._resolve_backtest_limit(timeframe, req.candles_limit, req.days)
            snap = {
                "initial_capital": cfg.initial_capital,
                "trade_amount_usdt": cfg.trade_amount_usdt,
                "stop_loss_pct": cfg.stop_loss_pct,
                "take_profit_pct": cfg.take_profit_pct,
                "fee_pct": cfg.fee_pct,
                "leverage": cfg.leverage,
                "allow_short": cfg.allow_short,
                "ema_fast": cfg.ema_fast,
                "ema_slow": cfg.ema_slow,
                "rsi_period": cfg.rsi_period,
                "rsi_oversold": cfg.rsi_oversold,
                "rsi_overbought": cfg.rsi_overbought,
                "bb_period": cfg.bb_period,
                "bb_std": cfg.bb_std,
                "supertrend_period": cfg.supertrend_period,
                "supertrend_mult": cfg.supertrend_mult,
                "adx_period": cfg.adx_period,
                "adx_threshold": cfg.adx_threshold,
                "volume_mult": cfg.volume_mult,
                "trailing_stop_pct": cfg.trailing_stop_pct,
                "use_atr_sl_tp": cfg.use_atr_sl_tp,
                "atr_sl_mult": cfg.atr_sl_mult,
                "atr_tp_mult": cfg.atr_tp_mult,
                "use_ema200_filter": cfg.use_ema200_filter,
                "cooldown_candles": cfg.cooldown_candles,
            }

        names_map = {p["symbol"]: str(p["name"]) for p in DEFAULT_PAIRS}
        if req.symbols:
            symbols = [normalize_symbol(s) for s in req.symbols if s.strip()]
        else:
            symbols = [str(p["symbol"]) for p in DEFAULT_PAIRS]

        sem = asyncio.Semaphore(3)

        async def _eval_pair(sym: str) -> BacktestScanItem:
            async with sem:
                candles, _, cache_used = await self.market.fetch_historical_candles(
                    sym,
                    timeframe,
                    limit=resolved_limit,
                    prefer_simulated=prefer_sim,
                )
            res = run_backtest(
                candles=candles,
                symbol=sym,
                timeframe=timeframe,
                strategy=strategy,
                initial_capital=float(snap["initial_capital"]),
                trade_amount_usdt=float(snap["trade_amount_usdt"]),
                stop_loss_pct=float(snap["stop_loss_pct"]),
                take_profit_pct=float(snap["take_profit_pct"]),
                fee_pct=float(snap["fee_pct"]),
                leverage=int(snap["leverage"]),
                allow_short=bool(snap["allow_short"]),
                ema_fast=int(snap["ema_fast"]),
                ema_slow=int(snap["ema_slow"]),
                rsi_period=int(snap["rsi_period"]),
                rsi_oversold=float(snap["rsi_oversold"]),
                rsi_overbought=float(snap["rsi_overbought"]),
                bb_period=int(snap["bb_period"]),
                bb_std=float(snap["bb_std"]),
                supertrend_period=int(snap["supertrend_period"]),
                supertrend_mult=float(snap["supertrend_mult"]),
                adx_period=int(snap["adx_period"]),
                adx_threshold=float(snap["adx_threshold"]),
                volume_mult=float(snap["volume_mult"]),
                trailing_stop_pct=float(snap["trailing_stop_pct"]),
                use_atr_sl_tp=bool(snap["use_atr_sl_tp"]),
                atr_sl_mult=float(snap["atr_sl_mult"]),
                atr_tp_mult=float(snap["atr_tp_mult"]),
                use_ema200_filter=bool(snap["use_ema200_filter"]),
                cooldown_candles=int(snap["cooldown_candles"]),
                cache_used=cache_used,
            )

            above_ema200: bool | None = None
            adx_last: float | None = None
            if len(candles) >= 200:
                closes_tail = [c.close for c in candles[-260:]]
                ema200_vals = calc_ema(closes_tail, 200)
                if ema200_vals and ema200_vals[-1] is not None:
                    above_ema200 = closes_tail[-1] > ema200_vals[-1]
            if len(candles) >= int(snap["adx_period"]) * 2 + 2:
                adx_vals = calc_adx(candles[-100:], int(snap["adx_period"]))
                if adx_vals and adx_vals[-1] is not None:
                    adx_last = round(adx_vals[-1], 1)

            return BacktestScanItem(
                symbol=sym,
                name=names_map.get(sym, sym.split("/")[0]),
                timeframe=timeframe,
                strategy=strategy,
                candles_tested=res.candles_tested,
                days_covered=res.days_covered,
                cache_used=res.cache_used,
                total_return_pct=res.total_return_pct,
                buy_and_hold_pct=res.buy_and_hold_pct,
                alpha_vs_bh_pct=res.alpha_vs_bh_pct,
                final_equity=res.final_equity,
                total_trades=res.total_trades,
                win_rate_pct=res.win_rate_pct,
                profit_factor=res.profit_factor,
                max_drawdown_pct=res.max_drawdown_pct,
                fees_paid_usdt=res.fees_paid_usdt,
                above_ema200=above_ema200,
                adx_last=adx_last,
            )

        items = list(await asyncio.gather(*[_eval_pair(s) for s in symbols]))
        items.sort(key=lambda x: x.total_return_pct, reverse=True)
        if items:
            best = items[0]
            with SessionLocal() as db:
                self._add_log(
                    db,
                    "INFO",
                    f"Escáner {len(items)} pares ({timeframe}, {strategy}, ~{best.days_covered}d): mejor → {best.symbol} ({best.total_return_pct:+.2f}% vs B&H {best.buy_and_hold_pct:+.2f}%)",
                )
        return items

    async def get_exchange_account_overview(self, symbol: str | None = None) -> ExchangeAccountSchema:
        with SessionLocal() as db:
            cfg = self._get_or_create_config(db)
            target_symbol = normalize_symbol(symbol) if symbol else cfg.symbol
            use_testnet = cfg.mode != "live"
        return await self.market.fetch_binance_account_overview(
            symbol=target_symbol,
            use_testnet=use_testnet,
        )

    async def broadcast_snapshot(self) -> None:
        if not self.ws_manager._connections:
            return
        state = self.build_state()
        payload = {
            "type": "snapshot",
            "state": state.model_dump(mode="json"),
            "candles": [c.model_dump(mode="json") for c in self.candles],
            "trades": [t.model_dump(mode="json") for t in self.get_trades(50)],
            "logs": [l.model_dump(mode="json") for l in self.get_logs(60)],
        }
        await self.ws_manager.broadcast(payload)


trading_engine = TradingEngine()
