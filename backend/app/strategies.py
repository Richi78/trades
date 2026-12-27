import math
from dataclasses import dataclass

from .schemas import BacktestResultSchema, BacktestTradeItem, CandleSchema, IndicatorSeriesSchema

ALL_STRATEGIES = [
    "supertrend_vwap",
    "squeeze_breakout",
    "trend_pullback",
    "ema_cross",
    "rsi_reversion",
    "bb_breakout",
]


@dataclass
class StrategySignal:
    action: str  # BUY | SELL | HOLD
    reason: str
    indicators: IndicatorSeriesSchema


@dataclass
class _PrecomputedIndicators:
    fast_series: list[float | None]
    slow_series: list[float | None]
    trend_series: list[float | None]
    ema_200_series: list[float | None]
    rsi_series: list[float | None]
    bb_upper: list[float | None]
    bb_mid: list[float | None]
    bb_lower: list[float | None]
    bws: list[float | None]
    avg_bw_series: list[float | None]
    vol_sma: list[float | None]
    atr_series: list[float | None]
    adx_series: list[float | None]
    vwap_series: list[float | None]
    st_values: list[float | None]
    st_dirs: list[int]


def calc_ema(values: list[float], period: int) -> list[float | None]:
    if not values or period <= 0:
        return []
    result: list[float | None] = [None] * len(values)
    if len(values) < period:
        return result
    sma = sum(values[:period]) / period
    result[period - 1] = sma
    k = 2.0 / (period + 1)
    prev = sma
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1.0 - k)
        result[i] = prev
    return result


def calc_sma(values: list[float], period: int) -> list[float | None]:
    result: list[float | None] = [None] * len(values)
    if len(values) < period or period <= 0:
        return result
    window_sum = sum(values[:period])
    result[period - 1] = window_sum / period
    for i in range(period, len(values)):
        window_sum += values[i] - values[i - period]
        result[i] = window_sum / period
    return result


def calc_rsi(values: list[float], period: int = 14) -> list[float | None]:
    result: list[float | None] = [None] * len(values)
    if len(values) <= period or period <= 0:
        return result

    gains: list[float] = []
    losses: list[float] = []
    for i in range(1, period + 1):
        diff = values[i] - values[i - 1]
        gains.append(max(diff, 0.0))
        losses.append(max(-diff, 0.0))

    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period

    def to_rsi(g: float, l: float) -> float:
        if l == 0:
            return 100.0
        rs = g / l
        return 100.0 - (100.0 / (1.0 + rs))

    result[period] = to_rsi(avg_gain, avg_loss)
    for i in range(period + 1, len(values)):
        diff = values[i] - values[i - 1]
        gain = max(diff, 0.0)
        loss = max(-diff, 0.0)
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        result[i] = to_rsi(avg_gain, avg_loss)
    return result


def calc_bollinger(
    values: list[float],
    period: int = 20,
    std_mult: float = 2.0,
) -> tuple[list[float | None], list[float | None], list[float | None]]:
    mid = calc_sma(values, period)
    upper: list[float | None] = [None] * len(values)
    lower: list[float | None] = [None] * len(values)
    for i in range(period - 1, len(values)):
        mean = mid[i]
        if mean is None:
            continue
        window = values[i - period + 1 : i + 1]
        variance = sum((x - mean) ** 2 for x in window) / period
        std = math.sqrt(variance)
        upper[i] = mean + std_mult * std
        lower[i] = mean - std_mult * std
    return upper, mid, lower


def calc_atr(candles: list[CandleSchema], period: int = 14) -> list[float | None]:
    n = len(candles)
    result: list[float | None] = [None] * n
    if n <= period or period <= 0:
        return result

    trs: list[float] = [candles[0].high - candles[0].low]
    for i in range(1, n):
        c = candles[i]
        prev_close = candles[i - 1].close
        tr = max(
            c.high - c.low,
            abs(c.high - prev_close),
            abs(c.low - prev_close),
        )
        trs.append(tr)

    atr = sum(trs[1 : period + 1]) / period
    result[period] = atr
    for i in range(period + 1, n):
        atr = (atr * (period - 1) + trs[i]) / period
        result[i] = atr
    return result


def calc_adx(candles: list[CandleSchema], period: int = 14) -> list[float | None]:
    n = len(candles)
    result: list[float | None] = [None] * n
    if n < period * 2 + 1 or period <= 0:
        return result

    trs: list[float] = [0.0]
    plus_dm: list[float] = [0.0]
    minus_dm: list[float] = [0.0]

    for i in range(1, n):
        c = candles[i]
        prev = candles[i - 1]
        tr = max(c.high - c.low, abs(c.high - prev.close), abs(c.low - prev.close))
        up_move = c.high - prev.high
        down_move = prev.low - c.low
        pdm = up_move if (up_move > down_move and up_move > 0) else 0.0
        mdm = down_move if (down_move > up_move and down_move > 0) else 0.0
        trs.append(tr)
        plus_dm.append(pdm)
        minus_dm.append(mdm)

    smooth_tr = sum(trs[1 : period + 1])
    smooth_pdm = sum(plus_dm[1 : period + 1])
    smooth_mdm = sum(minus_dm[1 : period + 1])

    dxs: list[float] = []
    for i in range(period, n):
        if i > period:
            smooth_tr = smooth_tr - (smooth_tr / period) + trs[i]
            smooth_pdm = smooth_pdm - (smooth_pdm / period) + plus_dm[i]
            smooth_mdm = smooth_mdm - (smooth_mdm / period) + minus_dm[i]

        if smooth_tr <= 0:
            dx = 0.0
        else:
            pdi = 100.0 * (smooth_pdm / smooth_tr)
            mdi = 100.0 * (smooth_mdm / smooth_tr)
            denom = pdi + mdi
            dx = (100.0 * abs(pdi - mdi) / denom) if denom > 0 else 0.0
        dxs.append(dx)

    if len(dxs) < period:
        return result

    adx = sum(dxs[:period]) / period
    first_idx = period * 2 - 1
    if first_idx < n:
        result[first_idx] = adx
    for j in range(period, len(dxs)):
        adx = (adx * (period - 1) + dxs[j]) / period
        idx = period + j
        if idx < n:
            result[idx] = adx
    return result


def calc_vwap(candles: list[CandleSchema]) -> list[float | None]:
    """Session daily VWAP: resets cumulative volume & PV at each UTC day boundary."""
    result: list[float | None] = [None] * len(candles)
    cum_pv = 0.0
    cum_vol = 0.0
    current_day: int | None = None
    for i, c in enumerate(candles):
        day = c.time // 86400
        if current_day is None or day != current_day:
            current_day = day
            cum_pv = 0.0
            cum_vol = 0.0
        typical = (c.high + c.low + c.close) / 3.0
        vol = max(c.volume, 0.0)
        cum_pv += typical * vol
        cum_vol += vol
        result[i] = (cum_pv / cum_vol) if cum_vol > 0 else typical
    return result


def calc_supertrend(
    candles: list[CandleSchema],
    period: int = 10,
    multiplier: float = 3.0,
) -> tuple[list[float | None], list[int]]:
    n = len(candles)
    atr_series = calc_atr(candles, period)
    st_values: list[float | None] = [None] * n
    st_dirs: list[int] = [0] * n

    final_upper: list[float | None] = [None] * n
    final_lower: list[float | None] = [None] * n

    for i in range(n):
        atr = atr_series[i]
        if atr is None:
            continue
        hl2 = (candles[i].high + candles[i].low) / 2.0
        basic_upper = hl2 + multiplier * atr
        basic_lower = hl2 - multiplier * atr

        if i == 0 or final_upper[i - 1] is None or final_lower[i - 1] is None:
            final_upper[i] = basic_upper
            final_lower[i] = basic_lower
            st_dirs[i] = 1
            st_values[i] = basic_lower
            continue

        prev_fu = final_upper[i - 1]
        prev_fl = final_lower[i - 1]
        prev_close = candles[i - 1].close
        assert prev_fu is not None and prev_fl is not None

        fu = basic_upper if (basic_upper < prev_fu or prev_close > prev_fu) else prev_fu
        fl = basic_lower if (basic_lower > prev_fl or prev_close < prev_fl) else prev_fl
        final_upper[i] = fu
        final_lower[i] = fl

        prev_st = st_values[i - 1]
        if prev_st == prev_fu:
            if candles[i].close > fu:
                st_dirs[i] = 1
                st_values[i] = fl
            else:
                st_dirs[i] = -1
                st_values[i] = fu
        else:
            if candles[i].close < fl:
                st_dirs[i] = -1
                st_values[i] = fu
            else:
                st_dirs[i] = 1
                st_values[i] = fl

    return st_values, st_dirs


def _pack_series(candles: list[CandleSchema], series: list[float | None]) -> list[dict[str, float | int]]:
    return [
        {"time": candles[i].time, "value": round(val, 6)}
        for i, val in enumerate(series)
        if val is not None
    ]


def _pack_supertrend(
    candles: list[CandleSchema],
    st_values: list[float | None],
    st_dirs: list[int],
) -> list[dict[str, float | int | str]]:
    out: list[dict[str, float | int | str]] = []
    for i, val in enumerate(st_values):
        if val is None or st_dirs[i] == 0:
            continue
        out.append(
            {
                "time": candles[i].time,
                "value": round(val, 6),
                "color": "#10b981" if st_dirs[i] == 1 else "#f43f5e",
            }
        )
    return out


def _precompute_indicators(
    candles: list[CandleSchema],
    closes: list[float],
    volumes: list[float],
    ema_fast: int,
    ema_slow: int,
    rsi_period: int,
    bb_period: int,
    bb_std: float,
    supertrend_period: int,
    supertrend_mult: float,
    adx_period: int,
) -> _PrecomputedIndicators:
    fast_series = calc_ema(closes, ema_fast)
    slow_series = calc_ema(closes, ema_slow)
    trend_series = calc_ema(closes, 50)
    ema_200_series = calc_ema(closes, 200)
    rsi_series = calc_rsi(closes, rsi_period)
    bb_upper, bb_mid, bb_lower = calc_bollinger(closes, bb_period, bb_std)
    vol_sma = calc_sma(volumes, 20)

    bws: list[float | None] = [None] * len(candles)
    for i in range(len(candles)):
        u, m, l = bb_upper[i], bb_mid[i], bb_lower[i]
        if u is not None and m is not None and l is not None and m > 0:
            bws[i] = (u - l) / m
    bw_values = [x if x is not None else 0.0 for x in bws]
    avg_bw_series = calc_sma(bw_values, 20)

    atr_series = calc_atr(candles, 14)
    adx_series = calc_adx(candles, adx_period)
    vwap_series = calc_vwap(candles)
    st_values, st_dirs = calc_supertrend(candles, supertrend_period, supertrend_mult)

    return _PrecomputedIndicators(
        fast_series=fast_series,
        slow_series=slow_series,
        trend_series=trend_series,
        ema_200_series=ema_200_series,
        rsi_series=rsi_series,
        bb_upper=bb_upper,
        bb_mid=bb_mid,
        bb_lower=bb_lower,
        bws=bws,
        avg_bw_series=avg_bw_series,
        vol_sma=vol_sma,
        atr_series=atr_series,
        adx_series=adx_series,
        vwap_series=vwap_series,
        st_values=st_values,
        st_dirs=st_dirs,
    )


def _evaluate_at_index(
    candles: list[CandleSchema],
    closes: list[float],
    volumes: list[float],
    pre: _PrecomputedIndicators,
    strategy: str,
    idx: int,
    prev_idx: int,
    ema_fast: int,
    ema_slow: int,
    rsi_oversold: float,
    rsi_overbought: float,
    adx_threshold: float,
    volume_mult: float,
) -> tuple[str, str]:
    """O(1) signal evaluation at a closed candle index using precomputed indicator arrays."""
    if strategy == "supertrend_vwap":
        st_dir_now = pre.st_dirs[idx]
        st_dir_prev = pre.st_dirs[prev_idx]
        vwap_now = pre.vwap_series[idx]
        vwap_prev = pre.vwap_series[prev_idx]
        adx_now = pre.adx_series[idx]
        adx_prev = pre.adx_series[prev_idx]
        close_now = closes[idx]
        close_prev = closes[prev_idx]

        if st_dir_now == 0 or vwap_now is None or vwap_prev is None or adx_now is None or adx_prev is None:
            return "HOLD", "Calculando Supertrend, VWAP y ADX"

        bull_now = st_dir_now == 1 and close_now > vwap_now and adx_now >= adx_threshold
        bull_prev = st_dir_prev == 1 and close_prev > vwap_prev and adx_prev >= adx_threshold
        bear_now = st_dir_now == -1 and close_now < vwap_now and adx_now >= adx_threshold
        bear_prev = st_dir_prev == -1 and close_prev < vwap_prev and adx_prev >= adx_threshold

        if bull_now and not bull_prev:
            return "BUY", f"Supertrend Alcista + sobre VWAP ({close_now:.2f} > {vwap_now:.2f}) · ADX {adx_now:.1f}"
        if (bear_now and not bear_prev) or (st_dir_prev == 1 and st_dir_now == -1):
            return "SELL", f"Supertrend Bajista + bajo VWAP ({close_now:.2f}) · ADX {adx_now:.1f}"
        st_lbl = "Alcista" if st_dir_now == 1 else "Bajista"
        vwap_lbl = "sobre" if close_now > vwap_now else "bajo"
        adx_note = "tendencia activa" if adx_now >= adx_threshold else "mercado lateral (esperando ADX)"
        return "HOLD", f"Supertrend {st_lbl} · precio {vwap_lbl} VWAP · ADX {adx_now:.1f} ({adx_note})"

    if strategy == "squeeze_breakout":
        upper_now, mid_now, lower_now = pre.bb_upper[idx], pre.bb_mid[idx], pre.bb_lower[idx]
        mid_prev = pre.bb_mid[prev_idx]
        v_sma_now = pre.vol_sma[idx]
        bw_prev = pre.bws[prev_idx]
        avg_bw_prev = pre.avg_bw_series[prev_idx]
        if None in (upper_now, mid_now, lower_now, mid_prev, v_sma_now, bw_prev, avg_bw_prev):
            return "HOLD", "Calculando compresión Bollinger y volumen"

        assert upper_now is not None and mid_now is not None and lower_now is not None
        assert mid_prev is not None and v_sma_now is not None and bw_prev is not None and avg_bw_prev is not None

        close_now = closes[idx]
        close_prev = closes[prev_idx]
        squeezed = avg_bw_prev > 0 and bw_prev <= avg_bw_prev * 1.08
        vol_ratio = (volumes[idx] / v_sma_now) if v_sma_now > 0 else 0.0

        if squeezed and close_now > upper_now and vol_ratio >= volume_mult:
            return "BUY", f"Ruptura alcista post-squeeze ({close_now:.2f} > {upper_now:.2f}) · Vol {vol_ratio:.1f}x"
        if squeezed and close_now < lower_now and vol_ratio >= volume_mult:
            return "SELL", f"Ruptura bajista post-squeeze ({close_now:.2f} < {lower_now:.2f}) · Vol {vol_ratio:.1f}x"
        if close_prev >= mid_prev and close_now < mid_now:
            return "SELL", f"Pérdida de media central BB ({close_now:.2f} < {mid_now:.2f})"
        sq_lbl = "COMPRIMIDO (listo)" if squeezed else "expandido"
        return "HOLD", f"Canal BB {sq_lbl} · Vol {vol_ratio:.1f}x (requiere ≥ {volume_mult:.1f}x)"

    if strategy == "trend_pullback":
        ema_t = pre.trend_series[idx]
        ema_m = pre.slow_series[idx]
        r_now, r_prev = pre.rsi_series[idx], pre.rsi_series[prev_idx]
        c_now, c_prev = candles[idx], candles[prev_idx]

        if None in (ema_t, ema_m, r_now, r_prev):
            return "HOLD", "Calculando EMA50, EMA21 y RSI"
        assert ema_t is not None and ema_m is not None and r_now is not None and r_prev is not None

        if c_now.close > ema_t and ema_m > ema_t:
            touched = r_prev <= 46.0 or c_prev.low <= ema_m
            if touched and r_now > r_prev and c_now.close > ema_m:
                return "BUY", f"Pullback alcista sobre EMA50 ({c_now.close:.2f} > {ema_m:.2f}) · RSI girando ({r_prev:.1f} → {r_now:.1f})"
            return "HOLD", f"Tendencia alcista (sobre EMA50). Esperando pullback a EMA21 ({ema_m:.2f}) · RSI {r_now:.1f}"

        if c_now.close < ema_t and ema_m < ema_t:
            touched = r_prev >= 54.0 or c_prev.high >= ema_m
            if touched and r_now < r_prev and c_now.close < ema_m:
                return "SELL", f"Pullback bajista bajo EMA50 ({c_now.close:.2f} < {ema_m:.2f}) · RSI girando ({r_prev:.1f} → {r_now:.1f})"
            return "HOLD", f"Tendencia bajista (bajo EMA50). Esperando rebote a EMA21 ({ema_m:.2f}) · RSI {r_now:.1f}"

        return "HOLD", f"Sin alineación EMA21/EMA50 ({ema_m:.2f} vs {ema_t:.2f}) · RSI {r_now:.1f}"

    if strategy == "ema_cross":
        f_now, s_now = pre.fast_series[idx], pre.slow_series[idx]
        f_prev, s_prev = pre.fast_series[prev_idx], pre.slow_series[prev_idx]
        if None in (f_now, s_now, f_prev, s_prev):
            return "HOLD", "Calculando EMAs"
        assert f_now is not None and s_now is not None and f_prev is not None and s_prev is not None
        if f_prev <= s_prev and f_now > s_now:
            return "BUY", f"Cruce alcista EMA{ema_fast} ({f_now:.2f}) > EMA{ema_slow} ({s_now:.2f})"
        if f_prev >= s_prev and f_now < s_now:
            return "SELL", f"Cruce bajista EMA{ema_fast} ({f_now:.2f}) < EMA{ema_slow} ({s_now:.2f})"
        bias = "alcista" if f_now > s_now else "bajista"
        return "HOLD", f"Tendencia {bias} (EMA{ema_fast}: {f_now:.2f} / EMA{ema_slow}: {s_now:.2f})"

    if strategy == "rsi_reversion":
        r_now, r_prev = pre.rsi_series[idx], pre.rsi_series[prev_idx]
        if r_now is None or r_prev is None:
            return "HOLD", "Calculando RSI"
        if r_prev <= rsi_oversold and r_now > rsi_oversold:
            return "BUY", f"RSI saliendo de sobreventa ({r_prev:.1f} → {r_now:.1f})"
        if r_now >= rsi_overbought:
            return "SELL", f"RSI en sobrecompra ({r_now:.1f} ≥ {rsi_overbought:.0f})"
        return "HOLD", f"RSI neutral en {r_now:.1f} (rango {rsi_oversold:.0f}-{rsi_overbought:.0f})"

    if strategy == "bb_breakout":
        upper_now, lower_now, mid_now = pre.bb_upper[idx], pre.bb_lower[idx], pre.bb_mid[idx]
        close_now = closes[idx]
        close_prev = closes[prev_idx]
        lower_prev = pre.bb_lower[prev_idx]
        if None in (upper_now, lower_now, mid_now, lower_prev):
            return "HOLD", "Calculando Bandas de Bollinger"
        assert upper_now is not None and lower_now is not None and mid_now is not None and lower_prev is not None
        if close_prev <= lower_prev and close_now > lower_now:
            return "BUY", f"Rebote desde banda inferior BB ({close_now:.2f} > {lower_now:.2f})"
        if close_now >= upper_now:
            return "SELL", f"Precio alcanzó banda superior BB ({close_now:.2f} ≥ {upper_now:.2f})"
        return "HOLD", f"Precio dentro del canal BB ({lower_now:.2f} - {upper_now:.2f})"

    return "HOLD", f"Estrategia desconocida: {strategy}"


def evaluate_strategy(
    candles: list[CandleSchema],
    strategy: str,
    ema_fast: int = 9,
    ema_slow: int = 21,
    rsi_period: int = 14,
    rsi_oversold: float = 30.0,
    rsi_overbought: float = 70.0,
    bb_period: int = 20,
    bb_std: float = 2.0,
    supertrend_period: int = 10,
    supertrend_mult: float = 3.0,
    adx_period: int = 14,
    adx_threshold: float = 22.0,
    volume_mult: float = 1.5,
) -> StrategySignal:
    closes = [c.close for c in candles]
    volumes = [c.volume for c in candles]
    pre = _precompute_indicators(
        candles=candles,
        closes=closes,
        volumes=volumes,
        ema_fast=ema_fast,
        ema_slow=ema_slow,
        rsi_period=rsi_period,
        bb_period=bb_period,
        bb_std=bb_std,
        supertrend_period=supertrend_period,
        supertrend_mult=supertrend_mult,
        adx_period=adx_period,
    )

    last_rsi = pre.rsi_series[-1] if pre.rsi_series else None
    last_adx = pre.adx_series[-1] if pre.adx_series else None
    last_atr = pre.atr_series[-1] if pre.atr_series else None
    last_vwap = pre.vwap_series[-1] if pre.vwap_series else None
    last_ema200 = pre.ema_200_series[-1] if pre.ema_200_series else None

    indicators = IndicatorSeriesSchema(
        ema_fast=_pack_series(candles, pre.fast_series),
        ema_slow=_pack_series(candles, pre.slow_series),
        ema_trend=_pack_series(candles, pre.trend_series),
        ema_200=_pack_series(candles, pre.ema_200_series),
        bb_upper=_pack_series(candles, pre.bb_upper),
        bb_mid=_pack_series(candles, pre.bb_mid),
        bb_lower=_pack_series(candles, pre.bb_lower),
        vwap=_pack_series(candles, pre.vwap_series),
        supertrend=_pack_supertrend(candles, pre.st_values, pre.st_dirs),
        rsi_last=round(last_rsi, 2) if last_rsi is not None else None,
        adx_last=round(last_adx, 2) if last_adx is not None else None,
        atr_last=round(last_atr, 6) if last_atr is not None else None,
        vwap_last=round(last_vwap, 6) if last_vwap is not None else None,
        ema_200_last=round(last_ema200, 6) if last_ema200 is not None else None,
    )

    min_needed = max(ema_slow, rsi_period, bb_period, supertrend_period, adx_period * 2, 50 if strategy == "trend_pullback" else 25) + 3
    if len(candles) < min_needed:
        return StrategySignal("HOLD", "Cargando historial suficiente de velas", indicators)

    action, reason = _evaluate_at_index(
        candles=candles,
        closes=closes,
        volumes=volumes,
        pre=pre,
        strategy=strategy,
        idx=len(candles) - 2,
        prev_idx=len(candles) - 3,
        ema_fast=ema_fast,
        ema_slow=ema_slow,
        rsi_oversold=rsi_oversold,
        rsi_overbought=rsi_overbought,
        adx_threshold=adx_threshold,
        volume_mult=volume_mult,
    )
    return StrategySignal(action, reason, indicators)


def _downsample_equity_curve(curve: list[dict[str, float | int]], max_points: int = 300) -> list[dict[str, float | int]]:
    if len(curve) <= 350:
        return curve
    step = (len(curve) - 1) / (max_points - 1)
    sampled = [curve[int(round(i * step))] for i in range(max_points - 1)]
    sampled.append(curve[-1])
    return sampled


def run_backtest(
    candles: list[CandleSchema],
    symbol: str,
    timeframe: str,
    strategy: str,
    initial_capital: float,
    trade_amount_usdt: float,
    stop_loss_pct: float,
    take_profit_pct: float,
    fee_pct: float,
    leverage: int = 1,
    allow_short: bool = False,
    ema_fast: int = 9,
    ema_slow: int = 21,
    rsi_period: int = 14,
    rsi_oversold: float = 30.0,
    rsi_overbought: float = 70.0,
    bb_period: int = 20,
    bb_std: float = 2.0,
    supertrend_period: int = 10,
    supertrend_mult: float = 3.0,
    adx_period: int = 14,
    adx_threshold: float = 22.0,
    volume_mult: float = 1.5,
    trailing_stop_pct: float = 0.0,
    use_atr_sl_tp: bool = False,
    atr_sl_mult: float = 1.5,
    atr_tp_mult: float = 3.0,
    use_ema200_filter: bool = False,
    cooldown_candles: int = 0,
    cache_used: bool = False,
) -> BacktestResultSchema:
    cash = initial_capital
    fee_rate = fee_pct / 100.0
    slippage = 0.0004  # 0.04% realistic slippage
    mmr = 0.005  # 0.5% isolated maintenance margin

    position_side = ""  # "LONG" | "SHORT" | ""
    position_qty = 0.0
    position_margin = 0.0
    entry_price = 0.0
    entry_time = 0
    entry_fee = 0.0
    stop_loss = 0.0
    take_profit = 0.0
    liq_price: float | None = None

    trades: list[BacktestTradeItem] = []
    equity_curve: list[dict[str, float | int]] = []
    peak_equity = initial_capital
    max_dd = 0.0
    total_fees = 0.0

    closes = [c.close for c in candles]
    volumes = [c.volume for c in candles]
    pre = _precompute_indicators(
        candles=candles,
        closes=closes,
        volumes=volumes,
        ema_fast=ema_fast,
        ema_slow=ema_slow,
        rsi_period=rsi_period,
        bb_period=bb_period,
        bb_std=bb_std,
        supertrend_period=supertrend_period,
        supertrend_mult=supertrend_mult,
        adx_period=adx_period,
    )

    def close_position(exit_px: float, exit_ts: int, reason: str, liquidated: bool = False) -> None:
        nonlocal cash, position_side, position_qty, position_margin, total_fees
        if liquidated:
            pnl_usdt = -position_margin
            pnl_pct = -100.0
        else:
            direction = -1.0 if position_side == "SHORT" else 1.0
            gross_pnl = (exit_px - entry_price) * position_qty * direction
            exit_fee = (position_qty * exit_px) * fee_rate
            total_fees += exit_fee
            pnl_usdt = max(-position_margin, gross_pnl - entry_fee - exit_fee)
            pnl_pct = (pnl_usdt / position_margin * 100.0) if position_margin > 0 else 0.0
            cash += max(0.0, position_margin + pnl_usdt)

        trades.append(
            BacktestTradeItem(
                side=position_side,
                leverage=leverage,
                entry_time=entry_time,
                exit_time=exit_ts,
                entry_price=round(entry_price, 6),
                exit_price=round(exit_px, 6),
                pnl_usdt=round(pnl_usdt, 2),
                pnl_pct=round(pnl_pct, 2),
                reason=reason,
            )
        )
        position_side = ""
        position_qty = 0.0
        position_margin = 0.0

    def open_position(side: str, ref_price: float, ts: int, atr_val: float | None) -> None:
        nonlocal cash, position_side, position_qty, position_margin, entry_price, entry_time, entry_fee, stop_loss, take_profit, liq_price, total_fees
        margin = min(trade_amount_usdt, cash)
        if margin < 5.0:
            return
        fill_price = ref_price * (1.0 - slippage) if side == "SHORT" else ref_price * (1.0 + slippage)
        notional = margin * leverage
        entry_fee = notional * fee_rate
        total_fees += entry_fee
        position_side = side
        position_margin = margin
        position_qty = notional / fill_price
        entry_price = fill_price
        entry_time = ts
        cash -= margin

        if use_atr_sl_tp and atr_val is not None and atr_val > 0:
            if side == "SHORT":
                stop_loss = entry_price + atr_sl_mult * atr_val
                take_profit = max(0.000001, entry_price - atr_tp_mult * atr_val)
            else:
                stop_loss = max(0.000001, entry_price - atr_sl_mult * atr_val)
                take_profit = entry_price + atr_tp_mult * atr_val
        elif side == "SHORT":
            stop_loss = entry_price * (1.0 + stop_loss_pct / 100.0)
            take_profit = entry_price * (1.0 - take_profit_pct / 100.0)
        else:
            stop_loss = entry_price * (1.0 - stop_loss_pct / 100.0)
            take_profit = entry_price * (1.0 + take_profit_pct / 100.0)

        if side == "SHORT":
            liq_price = entry_price * (1.0 + (1.0 / leverage) - mmr) if leverage > 1 else None
        else:
            liq_price = max(0.0, entry_price * (1.0 - (1.0 / leverage) + mmr)) if leverage > 1 else None

    warmup = max(ema_slow, rsi_period, bb_period, supertrend_period, adx_period * 2, 50 if strategy == "trend_pullback" else 25) + 3
    if use_ema200_filter and len(candles) > 220:
        warmup = max(warmup, 202)

    cooldown_remaining = 0

    for i in range(warmup, len(candles)):
        candle = candles[i]
        if cooldown_remaining > 0:
            cooldown_remaining -= 1

        # 1. Check Liquidation / SL / TP intrabar on open position
        if position_qty > 0:
            if position_side == "LONG":
                if liq_price is not None and candle.low <= liq_price:
                    close_position(liq_price, candle.time, f"Liquidación {leverage}x", liquidated=True)
                    if cooldown_candles > 0:
                        cooldown_remaining = cooldown_candles
                elif candle.low <= stop_loss:
                    reason = "Trailing Stop" if trailing_stop_pct > 0 and stop_loss > entry_price else "Stop Loss"
                    close_position(stop_loss * (1.0 - slippage), candle.time, reason)
                    if reason == "Stop Loss" and cooldown_candles > 0:
                        cooldown_remaining = cooldown_candles
                elif candle.high >= take_profit:
                    close_position(take_profit * (1.0 - slippage), candle.time, "Take Profit")
                elif trailing_stop_pct > 0:
                    candidate = candle.high * (1.0 - trailing_stop_pct / 100.0)
                    if candidate > stop_loss:
                        stop_loss = candidate
            else:  # SHORT
                if liq_price is not None and candle.high >= liq_price:
                    close_position(liq_price, candle.time, f"Liquidación {leverage}x", liquidated=True)
                    if cooldown_candles > 0:
                        cooldown_remaining = cooldown_candles
                elif candle.high >= stop_loss:
                    reason = "Trailing Stop" if trailing_stop_pct > 0 and stop_loss < entry_price else "Stop Loss"
                    close_position(stop_loss * (1.0 + slippage), candle.time, reason)
                    if reason == "Stop Loss" and cooldown_candles > 0:
                        cooldown_remaining = cooldown_candles
                elif candle.low <= take_profit:
                    close_position(take_profit * (1.0 + slippage), candle.time, "Take Profit")
                elif trailing_stop_pct > 0:
                    candidate = candle.low * (1.0 + trailing_stop_pct / 100.0)
                    if candidate < stop_loss:
                        stop_loss = candidate

        # 2. Evaluate strategy signal on previous closed candle (i - 1 vs i - 2) -> O(1), no lookahead
        action, _reason = _evaluate_at_index(
            candles=candles,
            closes=closes,
            volumes=volumes,
            pre=pre,
            strategy=strategy,
            idx=i - 1,
            prev_idx=i - 2,
            ema_fast=ema_fast,
            ema_slow=ema_slow,
            rsi_oversold=rsi_oversold,
            rsi_overbought=rsi_overbought,
            adx_threshold=adx_threshold,
            volume_mult=volume_mult,
        )

        ema200_val = pre.ema_200_series[i - 1]
        atr_val = pre.atr_series[i - 1]
        allow_long_entry = (not use_ema200_filter) or ema200_val is None or closes[i - 1] > ema200_val
        allow_short_entry = (not use_ema200_filter) or ema200_val is None or closes[i - 1] < ema200_val

        if action == "BUY":
            if position_side == "SHORT":
                close_position(candle.close * (1.0 + slippage), candle.time, "Señal de reversión BUY")
            if position_qty == 0 and cash >= 5.0 and cooldown_remaining == 0 and allow_long_entry:
                open_position("LONG", candle.close, candle.time, atr_val)

        elif action == "SELL":
            if position_side == "LONG":
                close_position(candle.close * (1.0 - slippage), candle.time, "Señal de salida SELL")
            if allow_short and position_qty == 0 and cash >= 5.0 and cooldown_remaining == 0 and allow_short_entry:
                open_position("SHORT", candle.close, candle.time, atr_val)

        if position_qty > 0:
            direction = -1.0 if position_side == "SHORT" else 1.0
            unreal = (candle.close - entry_price) * position_qty * direction - entry_fee
            pos_equity = max(0.0, position_margin + unreal)
        else:
            pos_equity = 0.0

        equity = cash + pos_equity
        if equity > peak_equity:
            peak_equity = equity
        dd = ((peak_equity - equity) / peak_equity * 100.0) if peak_equity > 0 else 0.0
        if dd > max_dd:
            max_dd = dd
        equity_curve.append({"time": candle.time, "value": round(equity, 2)})

    # Mark-to-market final equity
    final_price = candles[-1].close if candles else 0.0
    if position_qty > 0:
        direction = -1.0 if position_side == "SHORT" else 1.0
        unreal = (final_price - entry_price) * position_qty * direction - entry_fee
        final_equity = cash + max(0.0, position_margin + unreal)
    else:
        final_equity = cash

    wins = [t for t in trades if t.pnl_usdt > 0]
    losses = [t for t in trades if t.pnl_usdt <= 0]
    gross_profit = sum(t.pnl_usdt for t in wins)
    gross_loss = abs(sum(t.pnl_usdt for t in losses))
    profit_factor = round(gross_profit / gross_loss, 2) if gross_loss > 0 else (round(gross_profit, 2) if gross_profit > 0 else 0.0)
    win_rate = round((len(wins) / len(trades) * 100.0), 2) if trades else 0.0
    total_return = round(((final_equity - initial_capital) / initial_capital * 100.0), 2) if initial_capital > 0 else 0.0
    days_covered = round((candles[-1].time - candles[0].time) / 86400.0, 2) if len(candles) >= 2 else 0.0
    if warmup < len(candles) and candles[warmup].close > 0:
        buy_and_hold_pct = round(((candles[-1].close - candles[warmup].close) / candles[warmup].close) * 100.0, 2)
    else:
        buy_and_hold_pct = 0.0
    alpha_vs_bh_pct = round(total_return - buy_and_hold_pct, 2)

    return BacktestResultSchema(
        symbol=symbol,
        timeframe=timeframe,
        strategy=strategy,
        leverage=leverage,
        allow_short=allow_short,
        candles_tested=len(candles),
        days_covered=days_covered,
        cache_used=cache_used,
        initial_capital=round(initial_capital, 2),
        final_equity=round(final_equity, 2),
        total_return_pct=total_return,
        buy_and_hold_pct=buy_and_hold_pct,
        alpha_vs_bh_pct=alpha_vs_bh_pct,
        total_trades=len(trades),
        win_rate_pct=win_rate,
        profit_factor=profit_factor,
        max_drawdown_pct=round(max_dd, 2),
        fees_paid_usdt=round(total_fees, 2),
        equity_curve=_downsample_equity_curve(equity_curve),
        trades=trades,
    )
