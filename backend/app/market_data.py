import hashlib
import hmac
import math
import random
import threading
import time
from decimal import Decimal, ROUND_DOWN
from typing import Any
from urllib.parse import urlencode

import httpx
from sqlalchemy import desc, select
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .config import settings
from .database import SessionLocal
from .models import CandleCache
from .schemas import (
    CandleSchema,
    ExchangeAccountSchema,
    ExchangeBalanceItem,
    ExchangeOrderItem,
)

BINANCE_PUBLIC_BASES = [
    "https://data-api.binance.vision",
    "https://api.binance.com",
]

DEFAULT_PAIRS = [
    {"symbol": "BTC/USDT", "name": "Bitcoin", "base_price": 88500.0},
    {"symbol": "ETH/USDT", "name": "Ethereum", "base_price": 2950.0},
    {"symbol": "SOL/USDT", "name": "Solana", "base_price": 175.0},
    {"symbol": "BNB/USDT", "name": "BNB", "base_price": 620.0},
    {"symbol": "XRP/USDT", "name": "XRP", "base_price": 2.35},
    {"symbol": "ADA/USDT", "name": "Cardano", "base_price": 0.78},
    {"symbol": "DOGE/USDT", "name": "Dogecoin", "base_price": 0.24},
    {"symbol": "AVAX/USDT", "name": "Avalanche", "base_price": 32.0},
    {"symbol": "LINK/USDT", "name": "Chainlink", "base_price": 18.5},
    {"symbol": "ARB/USDT", "name": "Arbitrum", "base_price": 0.65},
]

TIMEFRAME_SECONDS = {
    "1m": 60,
    "3m": 180,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "4h": 14400,
}


def normalize_symbol(symbol: str) -> str:
    clean = symbol.strip().upper().replace("-", "/")
    if "/" not in clean:
        if clean.endswith("USDT"):
            clean = f"{clean[:-4]}/USDT"
        else:
            clean = f"{clean}/USDT"
    return clean


def to_binance_symbol(symbol: str) -> str:
    return normalize_symbol(symbol).replace("/", "")


class SimulatedFeed:
    """Deterministic-feeling geometric random walk fallback so paper trading always works offline."""

    def __init__(self) -> None:
        self._series: dict[tuple[str, str], list[CandleSchema]] = {}

    def _base_price_for(self, symbol: str) -> float:
        for item in DEFAULT_PAIRS:
            if item["symbol"] == symbol:
                return float(item["base_price"])
        return 100.0

    def get_candles(self, symbol: str, timeframe: str, limit: int = 200) -> list[CandleSchema]:
        key = (symbol, timeframe)
        step = TIMEFRAME_SECONDS.get(timeframe, 60)
        now_bucket = int(time.time() // step) * step

        if key not in self._series or len(self._series[key]) < limit:
            price = self._base_price_for(symbol)
            candles: list[CandleSchema] = []
            start_ts = now_bucket - (limit - 1) * step
            trend_phase = random.uniform(0, math.tau)
            for i in range(limit):
                ts = start_ts + i * step
                # Gentle cyclic wave + realistic volatility so indicators produce real crossovers
                wave = math.sin(trend_phase + i * 0.14) * 0.0018
                noise = random.gauss(0, 0.0022)
                open_p = price
                close_p = max(open_p * (1 + wave + noise), 0.0001)
                spread = abs(close_p - open_p) + open_p * random.uniform(0.0006, 0.0022)
                high_p = max(open_p, close_p) + spread * random.uniform(0.2, 0.7)
                low_p = max(min(open_p, close_p) - spread * random.uniform(0.2, 0.7), 0.0001)
                vol = random.uniform(15.0, 220.0)
                candles.append(
                    CandleSchema(
                        time=ts,
                        open=round(open_p, 6),
                        high=round(high_p, 6),
                        low=round(low_p, 6),
                        close=round(close_p, 6),
                        volume=round(vol, 4),
                    )
                )
                price = close_p
            self._series[key] = candles
        else:
            candles = self._series[key]
            last = candles[-1]
            # Update current live candle or roll over to a new bucket
            delta = random.gauss(0, 0.0012)
            new_close = max(last.close * (1 + delta), 0.0001)
            if now_bucket > last.time:
                next_open = last.close
                candles.append(
                    CandleSchema(
                        time=now_bucket,
                        open=round(next_open, 6),
                        high=round(max(next_open, new_close), 6),
                        low=round(min(next_open, new_close), 6),
                        close=round(new_close, 6),
                        volume=round(random.uniform(5.0, 60.0), 4),
                    )
                )
                if len(candles) > max(limit, 400):
                    del candles[: len(candles) - max(limit, 400)]
            else:
                candles[-1] = CandleSchema(
                    time=last.time,
                    open=last.open,
                    high=round(max(last.high, new_close), 6),
                    low=round(min(last.low, new_close), 6),
                    close=round(new_close, 6),
                    volume=round(last.volume + random.uniform(0.5, 8.0), 4),
                )

        return self._series[key][-limit:]


class MarketDataClient:
    def __init__(self) -> None:
        self._client = httpx.AsyncClient(timeout=8.0)
        self._sim = SimulatedFeed()
        self._active_base: str = BINANCE_PUBLIC_BASES[0]
        self._cache_lock = threading.Lock()
        self._symbol_filters_cache: dict[tuple[str, str], tuple[float, float, float]] = {}
        self._time_offset_ms: dict[str, int] = {}

    async def close(self) -> None:
        await self._client.aclose()

    async def fetch_candles(
        self,
        symbol: str,
        timeframe: str = "1m",
        limit: int = 200,
        prefer_simulated: bool = False,
    ) -> tuple[list[CandleSchema], str]:
        """Returns (candles, feed_status: 'LIVE_BINANCE' | 'SIMULATED')."""
        norm = normalize_symbol(symbol)
        if prefer_simulated:
            return self._sim.get_candles(norm, timeframe, limit), "SIMULATED"

        binance_sym = to_binance_symbol(norm)
        bases = [self._active_base] + [b for b in BINANCE_PUBLIC_BASES if b != self._active_base]

        for base in bases:
            try:
                resp = await self._client.get(
                    f"{base}/api/v3/klines",
                    params={"symbol": binance_sym, "interval": timeframe, "limit": limit},
                )
                if resp.status_code == 200:
                    raw = resp.json()
                    if isinstance(raw, list) and raw:
                        self._active_base = base
                        candles = [
                            CandleSchema(
                                time=int(item[0] // 1000),
                                open=float(item[1]),
                                high=float(item[2]),
                                low=float(item[3]),
                                close=float(item[4]),
                                volume=float(item[5]),
                            )
                            for item in raw
                        ]
                        return candles, "LIVE_BINANCE"
            except Exception:
                continue

        # Fallback cleanly to simulated feed if offline or pair temporarily unreachable
        return self._sim.get_candles(norm, timeframe, limit), "SIMULATED"

    def _read_cached_candles(self, symbol: str, timeframe: str, limit: int) -> list[CandleSchema]:
        with self._cache_lock:
            with SessionLocal() as db:
                rows = (
                    db.execute(
                        select(CandleCache)
                        .where(CandleCache.symbol == symbol, CandleCache.timeframe == timeframe)
                        .order_by(desc(CandleCache.open_time))
                        .limit(limit)
                    )
                    .scalars()
                    .all()
                )
        rows.reverse()
        return [
            CandleSchema(
                time=r.open_time,
                open=r.open,
                high=r.high,
                low=r.low,
                close=r.close,
                volume=r.volume,
            )
            for r in rows
        ]

    def _upsert_cached_candles(self, symbol: str, timeframe: str, candles: list[CandleSchema]) -> None:
        if not candles:
            return
        rows = [
            {
                "symbol": symbol,
                "timeframe": timeframe,
                "open_time": c.time,
                "open": c.open,
                "high": c.high,
                "low": c.low,
                "close": c.close,
                "volume": c.volume,
            }
            for c in candles
        ]
        chunk_size = 400
        with self._cache_lock:
            with SessionLocal() as db:
                for i in range(0, len(rows), chunk_size):
                    chunk = rows[i : i + chunk_size]
                    stmt = sqlite_insert(CandleCache).values(chunk)
                    stmt = stmt.on_conflict_do_update(
                        index_elements=["symbol", "timeframe", "open_time"],
                        set_={
                            "open": stmt.excluded.open,
                            "high": stmt.excluded.high,
                            "low": stmt.excluded.low,
                            "close": stmt.excluded.close,
                            "volume": stmt.excluded.volume,
                        },
                    )
                    db.execute(stmt)
                db.commit()

    async def fetch_historical_candles(
        self,
        symbol: str,
        timeframe: str = "5m",
        limit: int = 2000,
        prefer_simulated: bool = False,
    ) -> tuple[list[CandleSchema], str, bool]:
        """Returns (candles, feed_status, cache_used). Paginates Binance up to 10,000 candles with SQLite cache."""
        norm = normalize_symbol(symbol)
        target = max(60, min(limit, 10000))
        if prefer_simulated:
            return self._sim.get_candles(norm, timeframe, target), "SIMULATED", False

        step = TIMEFRAME_SECONDS.get(timeframe, 300)
        cached = self._read_cached_candles(norm, timeframe, target)
        now_ts = time.time()
        if len(cached) >= target and (now_ts - cached[-1].time) <= step * 2:
            return cached[-target:], "LIVE_BINANCE", True

        binance_sym = to_binance_symbol(norm)
        bases = [self._active_base] + [b for b in BINANCE_PUBLIC_BASES if b != self._active_base]
        fetched_by_time: dict[int, CandleSchema] = {}
        end_time_ms: int | None = None
        max_pages = min(11, (target // 1000) + 2)

        for _ in range(max_pages):
            remaining = target - len(fetched_by_time)
            if remaining <= 0:
                break
            page_limit = min(1000, max(remaining, 1))
            params: dict[str, Any] = {
                "symbol": binance_sym,
                "interval": timeframe,
                "limit": page_limit,
            }
            if end_time_ms is not None:
                params["endTime"] = end_time_ms

            page_candles: list[CandleSchema] = []
            for base in bases:
                try:
                    resp = await self._client.get(f"{base}/api/v3/klines", params=params)
                    if resp.status_code == 200:
                        raw = resp.json()
                        if isinstance(raw, list) and raw:
                            self._active_base = base
                            page_candles = [
                                CandleSchema(
                                    time=int(item[0] // 1000),
                                    open=float(item[1]),
                                    high=float(item[2]),
                                    low=float(item[3]),
                                    close=float(item[4]),
                                    volume=float(item[5]),
                                )
                                for item in raw
                            ]
                            break
                except Exception:
                    continue

            if not page_candles:
                break

            oldest_ts = min(c.time for c in page_candles)
            prev_count = len(fetched_by_time)
            for c in page_candles:
                fetched_by_time[c.time] = c
            if len(fetched_by_time) == prev_count:
                break
            end_time_ms = oldest_ts * 1000 - 1

        if fetched_by_time:
            fresh_list = sorted(fetched_by_time.values(), key=lambda c: c.time)
            self._upsert_cached_candles(norm, timeframe, fresh_list)
            combined: dict[int, CandleSchema] = {c.time: c for c in cached}
            for c in fresh_list:
                combined[c.time] = c
            merged = sorted(combined.values(), key=lambda c: c.time)
            return merged[-target:], "LIVE_BINANCE", False

        if cached:
            return cached[-target:], "LIVE_BINANCE", True

        return self._sim.get_candles(norm, timeframe, target), "SIMULATED", False

    async def fetch_24h_change(self, symbol: str, prefer_simulated: bool = False) -> float | None:
        if prefer_simulated:
            return 0.0
        binance_sym = to_binance_symbol(symbol)
        try:
            resp = await self._client.get(
                f"{self._active_base}/api/v3/ticker/24hr",
                params={"symbol": binance_sym},
            )
            if resp.status_code == 200:
                data = resp.json()
                return float(data.get("priceChangePercent", 0.0))
        except Exception:
            return None
        return None

    def has_api_keys(self) -> bool:
        return bool(settings.binance_api_key.strip() and settings.binance_api_secret.strip())

    def _trade_base_url(self, use_testnet: bool) -> str:
        if use_testnet:
            return settings.binance_testnet_base_url.rstrip("/")
        return "https://api.binance.com"

    async def _sync_server_time(self, base_url: str, force: bool = False) -> int:
        if not force and base_url in self._time_offset_ms:
            return self._time_offset_ms[base_url]
        try:
            resp = await self._client.get(f"{base_url}/api/v3/time")
            if resp.status_code == 200:
                server_time = int(resp.json().get("serverTime", 0))
                if server_time > 0:
                    offset = server_time - int(time.time() * 1000)
                    self._time_offset_ms[base_url] = offset
                    return offset
        except Exception:
            pass
        return self._time_offset_ms.get(base_url, 0)

    def _sign_query(self, params: dict[str, Any], offset_ms: int = 0) -> str:
        signed_params = {
            **params,
            "timestamp": int(time.time() * 1000) + offset_ms,
            "recvWindow": 15000,
        }
        query = urlencode(signed_params)
        signature = hmac.new(
            settings.binance_api_secret.encode("utf-8"),
            query.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return f"{query}&signature={signature}"

    async def _signed_request(
        self,
        method: str,
        base_url: str,
        path: str,
        params: dict[str, Any],
    ) -> httpx.Response:
        headers = {"X-MBX-APIKEY": settings.binance_api_key}
        offset = await self._sync_server_time(base_url)
        signed_query = self._sign_query(params, offset_ms=offset)
        url = f"{base_url}{path}?{signed_query}"
        resp = await self._client.request(method, url, headers=headers)
        if resp.status_code == 400 and "-1021" in resp.text:
            offset = await self._sync_server_time(base_url, force=True)
            signed_query = self._sign_query(params, offset_ms=offset)
            url = f"{base_url}{path}?{signed_query}"
            resp = await self._client.request(method, url, headers=headers)
        return resp

    async def _get_symbol_filters(self, base_url: str, binance_sym: str) -> tuple[float, float, float] | None:
        """Returns cached (step_size, min_qty, tick_size) from Binance exchangeInfo."""
        key = (base_url, binance_sym)
        cached = self._symbol_filters_cache.get(key)
        if cached is not None:
            return cached
        try:
            resp = await self._client.get(
                f"{base_url}/api/v3/exchangeInfo",
                params={"symbol": binance_sym},
            )
            if resp.status_code == 200:
                symbols = resp.json().get("symbols", [])
                if symbols:
                    step_size = 0.0
                    min_qty = 0.0
                    tick_size = 0.0
                    for f in symbols[0].get("filters", []):
                        ftype = f.get("filterType")
                        if ftype in ("LOT_SIZE", "MARKET_LOT_SIZE"):
                            parsed_step = float(f.get("stepSize", 0))
                            parsed_min = float(f.get("minQty", 0))
                            if parsed_step > step_size:
                                step_size = parsed_step
                            if parsed_min > min_qty:
                                min_qty = parsed_min
                        elif ftype == "PRICE_FILTER":
                            parsed_tick = float(f.get("tickSize", 0))
                            if parsed_tick > 0:
                                tick_size = parsed_tick
                    if step_size > 0 or tick_size > 0:
                        info = (step_size, min_qty, tick_size)
                        self._symbol_filters_cache[key] = info
                        return info
        except Exception:
            pass
        return None

    async def _format_sell_quantity(self, base_url: str, binance_sym: str, quantity: float) -> str:
        filters = await self._get_symbol_filters(base_url, binance_sym)
        if filters and filters[0] > 0:
            step_dec = Decimal(str(filters[0]))
            min_qty_dec = Decimal(str(filters[1])) if filters[1] > 0 else Decimal("0")
            qty_dec = Decimal(str(max(0.0, quantity)))
            truncated = (qty_dec // step_dec) * step_dec
            precision = max(0, -step_dec.normalize().as_tuple().exponent)
            if truncated <= 0 or (min_qty_dec > 0 and truncated < min_qty_dec):
                raise ValueError(
                    "La cantidad disponible en Binance es menor al mínimo permitido (LOT_SIZE/polvo)."
                )
            return f"{truncated.quantize(Decimal(10) ** -precision, rounding=ROUND_DOWN):.{precision}f}"

        return f"{quantity:.5f}"

    async def _format_price(self, base_url: str, binance_sym: str, price: float) -> str:
        filters = await self._get_symbol_filters(base_url, binance_sym)
        if filters and filters[2] > 0:
            tick_dec = Decimal(str(filters[2]))
            price_dec = Decimal(str(max(0.0, price)))
            truncated = (price_dec // tick_dec) * tick_dec
            precision = max(0, -tick_dec.normalize().as_tuple().exponent)
            return f"{truncated.quantize(Decimal(10) ** -precision, rounding=ROUND_DOWN):.{precision}f}"
        if price >= 1000:
            return f"{price:.2f}"
        if price >= 1:
            return f"{price:.4f}"
        return f"{price:.6f}"

    async def place_binance_spot_oco_sell(
        self,
        symbol: str,
        quantity: float,
        take_profit: float,
        stop_loss: float,
        use_testnet: bool = True,
    ) -> dict[str, Any]:
        """Places a native server-side Spot OCO SELL order (TP LIMIT_MAKER + SL STOP_LOSS_LIMIT)."""
        if not self.has_api_keys():
            raise RuntimeError("Faltan BINANCE_API_KEY y BINANCE_API_SECRET en backend/.env")

        base_url = self._trade_base_url(use_testnet)
        binance_sym = to_binance_symbol(symbol)
        qty_str = await self._format_sell_quantity(base_url, binance_sym, quantity)
        tp_str = await self._format_price(base_url, binance_sym, take_profit)
        sl_stop_str = await self._format_price(base_url, binance_sym, stop_loss)
        sl_limit_raw = stop_loss * 0.997
        sl_limit_str = await self._format_price(base_url, binance_sym, sl_limit_raw)

        if Decimal(sl_limit_str) >= Decimal(sl_stop_str):
            filters = await self._get_symbol_filters(base_url, binance_sym)
            tick = Decimal(str(filters[2])) if (filters and filters[2] > 0) else Decimal("0.01")
            adjusted = max(tick, Decimal(sl_stop_str) - tick)
            sl_limit_str = await self._format_price(base_url, binance_sym, float(adjusted))

        params: dict[str, Any] = {
            "symbol": binance_sym,
            "side": "SELL",
            "quantity": qty_str,
            "aboveType": "LIMIT_MAKER",
            "abovePrice": tp_str,
            "belowType": "STOP_LOSS_LIMIT",
            "belowStopPrice": sl_stop_str,
            "belowPrice": sl_limit_str,
            "belowTimeInForce": "GTC",
        }
        resp = await self._signed_request("POST", base_url, "/api/v3/orderList/oco", params)
        if resp.status_code >= 400:
            raise RuntimeError(f"Error OCO Binance ({resp.status_code}): {resp.text}")
        return resp.json()

    async def cancel_binance_spot_oco(
        self,
        symbol: str,
        order_list_id: int,
        use_testnet: bool = True,
    ) -> dict[str, Any] | None:
        if not self.has_api_keys():
            return None
        base_url = self._trade_base_url(use_testnet)
        binance_sym = to_binance_symbol(symbol)
        try:
            resp = await self._signed_request(
                "DELETE",
                base_url,
                "/api/v3/orderList",
                {"symbol": binance_sym, "orderListId": int(order_list_id)},
            )
            if resp.status_code == 200:
                return resp.json()
            return None
        except Exception:
            return None

    async def get_binance_spot_oco_status(
        self,
        order_list_id: int,
        use_testnet: bool = True,
    ) -> dict[str, Any] | None:
        if not self.has_api_keys():
            return None
        base_url = self._trade_base_url(use_testnet)
        try:
            resp = await self._signed_request(
                "GET",
                base_url,
                "/api/v3/orderList",
                {"orderListId": int(order_list_id)},
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            list_status = str(data.get("listOrderStatus", ""))
            if list_status != "ALL_DONE":
                return {"done": False, "filled": False}

            symbol = str(data.get("symbol", ""))
            for child in data.get("orders", []):
                oid = child.get("orderId")
                if not oid or not symbol:
                    continue
                ord_resp = await self._signed_request(
                    "GET",
                    base_url,
                    "/api/v3/order",
                    {"symbol": symbol, "orderId": int(oid)},
                )
                if ord_resp.status_code == 200:
                    ord_data = ord_resp.json()
                    if str(ord_data.get("status", "")) == "FILLED":
                        exec_qty = float(ord_data.get("executedQty", 0.0))
                        quote_qty = float(ord_data.get("cummulativeQuoteQty", 0.0))
                        fill_price = (quote_qty / exec_qty) if exec_qty > 0 else float(ord_data.get("price", 0.0))
                        return {
                            "done": True,
                            "filled": True,
                            "leg_type": str(ord_data.get("type", "")),
                            "fill_price": fill_price,
                            "executed_qty": exec_qty,
                            "order_id": int(oid),
                        }
            return {"done": True, "filled": False}
        except Exception:
            return None

    async def place_binance_spot_market_order(
        self,
        symbol: str,
        side: str,
        quote_order_qty: float | None = None,
        quantity: float | None = None,
        use_testnet: bool = True,
    ) -> dict[str, Any]:
        """Signed Spot MARKET order for Binance Demo/Testnet or Live."""
        if not self.has_api_keys():
            raise RuntimeError("Faltan BINANCE_API_KEY y BINANCE_API_SECRET en backend/.env")

        base_url = self._trade_base_url(use_testnet)
        binance_sym = to_binance_symbol(symbol)
        params: dict[str, Any] = {
            "symbol": binance_sym,
            "side": side.upper(),
            "type": "MARKET",
        }
        if quote_order_qty is not None:
            params["quoteOrderQty"] = f"{quote_order_qty:.2f}"
        elif quantity is not None:
            params["quantity"] = await self._format_sell_quantity(base_url, binance_sym, quantity)
        else:
            raise ValueError("Debe especificarse quote_order_qty o quantity")

        resp = await self._signed_request("POST", base_url, "/api/v3/order", params)
        if resp.status_code >= 400:
            raise RuntimeError(f"Error Binance ({resp.status_code}): {resp.text}")
        return resp.json()

    async def fetch_binance_spot_balances(
        self,
        symbol: str,
        use_testnet: bool = True,
    ) -> tuple[float, float] | None:
        """Returns (usdt_free, base_asset_free) from Binance Demo/Testnet or Live."""
        if not self.has_api_keys():
            return None
        base_url = self._trade_base_url(use_testnet)
        base_asset = normalize_symbol(symbol).split("/")[0]
        try:
            resp = await self._signed_request("GET", base_url, "/api/v3/account", {})
            if resp.status_code != 200:
                return None
            usdt_free = 0.0
            base_free = 0.0
            for b in resp.json().get("balances", []):
                asset = str(b.get("asset", "")).upper()
                if asset == "USDT":
                    usdt_free = float(b.get("free", 0.0))
                elif asset == base_asset:
                    base_free = float(b.get("free", 0.0))
            return usdt_free, base_free
        except Exception:
            return None

    async def fetch_binance_account_overview(
        self,
        symbol: str,
        use_testnet: bool = True,
    ) -> ExchangeAccountSchema:
        base_url = self._trade_base_url(use_testnet)
        mode_label = "demo/testnet" if use_testnet else "live"
        if not self.has_api_keys():
            return ExchangeAccountSchema(
                connected=False,
                endpoint=base_url,
                mode=mode_label,
                error="Faltan BINANCE_API_KEY y BINANCE_API_SECRET en backend/.env",
            )

        try:
            acc_resp = await self._signed_request("GET", base_url, "/api/v3/account", {})
            if acc_resp.status_code >= 400:
                return ExchangeAccountSchema(
                    connected=False,
                    endpoint=base_url,
                    mode=mode_label,
                    error=f"Error Binance ({acc_resp.status_code}): {acc_resp.text}",
                )

            acc_data = acc_resp.json()
            raw_balances = acc_data.get("balances", [])
            balances: list[ExchangeBalanceItem] = []
            for b in raw_balances:
                free = float(b.get("free", 0.0))
                locked = float(b.get("locked", 0.0))
                if free + locked > 0:
                    balances.append(
                        ExchangeBalanceItem(
                            asset=str(b.get("asset", "")),
                            free=free,
                            locked=locked,
                        )
                    )
            balances.sort(key=lambda x: (0 if x.asset == "USDT" else 1, -(x.free + x.locked)))
            balances = balances[:15]

            recent_orders: list[ExchangeOrderItem] = []
            binance_sym = to_binance_symbol(symbol)
            ord_resp = await self._signed_request(
                "GET", base_url, "/api/v3/allOrders", {"symbol": binance_sym, "limit": 15}
            )
            if ord_resp.status_code == 200 and isinstance(ord_resp.json(), list):
                raw_orders = sorted(ord_resp.json(), key=lambda o: int(o.get("time", 0)), reverse=True)
                for o in raw_orders:
                    exec_qty = float(o.get("executedQty", 0.0))
                    quote_qty = float(o.get("cummulativeQuoteQty", 0.0))
                    avg_price = (quote_qty / exec_qty) if exec_qty > 0 else float(o.get("price", 0.0))
                    recent_orders.append(
                        ExchangeOrderItem(
                            order_id=int(o.get("orderId", 0)),
                            symbol=str(o.get("symbol", binance_sym)),
                            side=str(o.get("side", "")),
                            order_type=str(o.get("type", "")),
                            status=str(o.get("status", "")),
                            executed_qty=exec_qty,
                            quote_qty=round(quote_qty, 4),
                            avg_price=round(avg_price, 6),
                            time=int(o.get("time", 0)),
                        )
                    )

            return ExchangeAccountSchema(
                connected=True,
                endpoint=base_url,
                mode=mode_label,
                can_trade=bool(acc_data.get("canTrade", False)),
                account_type=str(acc_data.get("accountType", "")),
                balances=balances,
                recent_orders=recent_orders,
            )
        except Exception as exc:
            return ExchangeAccountSchema(
                connected=False,
                endpoint=base_url,
                mode=mode_label,
                error=f"No se pudo conectar con {base_url}: {exc}",
            )
